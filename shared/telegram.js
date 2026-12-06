// Telegram bot: xodimlarni ulash, vazifa xabarlari, tugmalar, buyruqlar va ertalabki eslatma.
// Faqat serverda ishlaydi. Bot tokeni: TELEGRAM_BOT_TOKEN.
//
// Bot nima qiladi:
//  - xodimga yangi vazifa belgilansa / deadline o'zgarsa / vazifa o'tkazilsa yoki bekor qilinsa — xabar
//  - xabardagi tugmalar: "▶️ Boshladim", "✅ Bajarildi" — saytdagi holat ham o'zgaradi
//  - xodim "Bajarildi" bossa — admin'ga "Rostdan bajarildimi?" (Tasdiqlash / Qaytarish) boradi;
//    admin tasdiqlamaguncha vazifa yopilmaydi
//  - /vazifalar, /bugun — xodimning o'z vazifalari; /hammasi — admin uchun umumiy holat
//  - har kuni ertalab — kun gapi (motivatsiya) + bugungi, ertangi va kechikkan vazifalar
//  - saytga yangi zayavka kelsa — admin'ga "Qabul qilish / Rad etish" tugmalari bilan xabar
import { createHash, createHmac } from "node:crypto";
import { safeEqual } from "./auth.js";
import { BoardError, isPastDeadline, updateTask } from "./board.js";
import { addLog, changeUserStatus, loadBoard, loadTelegram, loadUsers, nowIso } from "./store.js";
import { motivationOfDay } from "./motivation.js";
import { deadlineKey, lateLabel, lateOnClose, monthlyReport, shiftMonth } from "./report.js";

const TIME_ZONE = "Asia/Tashkent";
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const PRIORITY = { high: "🔥 Yuqori", medium: "O'rta", low: "Past" };
const STATUS = { todo: "Boshlanmagan", doing: "Jarayonda", done: "Bajarildi" };
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

export const BOT_COMMANDS = [
  { command: "vazifalar", description: "Mening faol vazifalarim" },
  { command: "bugun", description: "Bugungi, ertangi va kechikkan vazifalar" },
  { command: "hammasi", description: "Umumiy holat (admin uchun)" },
  { command: "hisobot", description: "Shu oy natijasi (foizda)" },
  { command: "yordam", description: "Bot haqida" },
];

// ---------- Yordamchilar ----------

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function daysBetween(fromIso, toIso) {
  const utc = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(toIso) - utc(fromIso)) / 86_400_000);
}

const fmtDate = (iso) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d}-${MONTHS[m - 1]}`;
};

/** "5-dekabr" yoki soati bo'lsa "5-dekabr, 18:00 gacha" */
const fmtDeadline = (task) => `${fmtDate(task.deadline)}${task.deadlineTime ? `, ${task.deadlineTime} gacha` : ""}`;
const sameDeadline = (a, b) => a.deadline === b.deadline && (a.deadlineTime ?? "") === (b.deadlineTime ?? "");

function leftLabel(task, today) {
  if (task.status === "done") return "✅ Bajarildi";
  const d = daysBetween(today, task.deadline);
  if (d < 0) return `🔴 ${-d} kun kechikdi`;
  if (isPastDeadline(task)) return `🔴 Kechikdi (${task.deadlineTime || "kun"} o'tdi)`;
  if (d === 0) return task.deadlineTime ? `🟠 Bugun ${task.deadlineTime} gacha!` : "🟠 Bugun!";
  if (d === 1) return task.deadlineTime ? `🟡 Ertaga ${task.deadlineTime} gacha` : "🟡 Ertaga";
  if (d <= 3) return `🟡 ${d} kun qoldi`;
  return `🟢 ${d} kun qoldi`;
}

const sortActive = (tasks) =>
  tasks
    .filter((t) => t.status !== "done")
    .sort((a, b) => deadlineKey(a).localeCompare(deadlineKey(b)) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

const emailHash = (email) => createHash("sha256").update(email).digest("hex").slice(0, 16);

// ---------- Ulanish havolalari ----------

const sign = (secret, text) => createHmac("sha256", secret).update(`tg:${text}`).digest("base64url").slice(0, 10);

export const adminLinkCode = (secret) => `a_${sign(secret, "admin")}`;
export const memberLinkCode = (secret, memberId) => `m_${memberId}_${sign(secret, `m:${memberId}`)}`;
export const webhookSecret = (secret) => createHmac("sha256", secret).update("tg-webhook").digest("hex").slice(0, 32);

function parseLinkCode(secret, code) {
  if (!code) return null;
  if (code.startsWith("a_")) return safeEqual(code, adminLinkCode(secret)) ? { type: "admin" } : null;
  const match = /^m_(.+)_(.{10})$/.exec(code);
  if (!match) return null;
  return safeEqual(code, memberLinkCode(secret, match[1])) ? { type: "member", memberId: match[1] } : null;
}

// ---------- Telegram API ----------

/** Bot ulanmagan bo'lsa null qaytaradi — shunda xabarlar shunchaki yuborilmaydi. */
export function makeTelegram(auth, fetchImpl = globalThis.fetch) {
  if (!auth.telegramToken) return null;
  async function call(method, params = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${auth.telegramToken}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(params),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.description || "Telegram xatosi");
      return data.result;
    } finally {
      clearTimeout(timer);
    }
  }
  return { call, secret: auth.secret };
}

/** Xabar yuborish. Xatoda sayt ishini to'xtatmaydi — faqat log'ga yozadi. */
async function send(tg, chatId, text, keyboard) {
  try {
    return await tg.call("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(keyboard && { reply_markup: { inline_keyboard: keyboard } }),
    });
  } catch (err) {
    console.error("Telegram sendMessage:", err.message);
    return null;
  }
}

async function edit(tg, message, text, keyboard) {
  try {
    await tg.call("editMessageText", {
      chat_id: message.chat.id,
      message_id: message.message_id,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: keyboard ?? [] },
    });
  } catch (err) {
    if (!/not modified/i.test(err.message)) console.error("Telegram editMessageText:", err.message);
  }
}

async function notifyAdmins(tg, storage, text, keyboard, exceptChatId) {
  const { admins } = await loadTelegram(storage);
  await Promise.all(admins.filter((a) => a.chatId !== exceptChatId).map((a) => send(tg, a.chatId, text, keyboard)));
}

// ---------- Xabar matnlari ----------

const statusLabel = (task) => (task.doneRequestedAt ? "⏳ Admin tasdig'i kutilmoqda" : STATUS[task.status]);

function taskText(task, today, heading) {
  return [
    heading,
    "",
    `📌 <b>${esc(task.title)}</b>`,
    task.description && `<i>${esc(short(task.description, 500))}</i>`,
    `📅 Deadline: <b>${fmtDeadline(task)}</b> — ${leftLabel(task, today)}`,
    `⚡ Muhimlik: ${PRIORITY[task.priority]}`,
    `📍 Holat: <b>${statusLabel(task)}</b>`,
  ]
    .filter(Boolean)
    .join("\n");
}

function taskButtons(task) {
  if (task.doneRequestedAt) return []; // admin javobini kutyapti
  if (task.status === "done") return [[{ text: "↩️ Qayta ochish", callback_data: `s:${task.id}:doing` }]];
  const row = [];
  if (task.status === "todo") row.push({ text: "▶️ Boshladim", callback_data: `s:${task.id}:doing` });
  row.push({ text: "✅ Bajarildi", callback_data: `s:${task.id}:done` });
  return [row];
}

function taskListMessage(member, tasks, today) {
  const active = sortActive(tasks);
  if (active.length === 0) return { text: `🎉 <b>${esc(member.name)}</b>, faol vazifangiz yo'q!`, keyboard: [] };
  const lines = active.map((t, i) => `${i + 1}. <b>${esc(t.title)}</b>\n    📅 ${fmtDeadline(t)} — ${leftLabel(t, today)} · ${statusLabel(t)}`);
  const keyboard = active
    .slice(0, 15)
    .map((t, i) =>
      t.doneRequestedAt
        ? null
        : [
            ...(t.status === "todo" ? [{ text: `▶️ ${i + 1}. Boshladim`, callback_data: `l:${t.id}:doing` }] : []),
            { text: `✅ ${i + 1}. Bajarildi`, callback_data: `l:${t.id}:done` },
          ]
    )
    .filter(Boolean);
  return {
    text: `📋 <b>${esc(member.name)}</b>, faol vazifalaringiz (${active.length} ta):\n\n${lines.join("\n\n")}`,
    keyboard,
  };
}

function dueSoonText(tasks, today, withOwner) {
  const groups = { overdue: [], today: [], tomorrow: [] };
  for (const t of sortActive(tasks)) {
    const d = daysBetween(today, t.deadline);
    const owner = withOwner ? ` — ${esc(withOwner(t))}` : "";
    const line = `• ${esc(t.title)}${owner}`;
    if (d < 0) groups.overdue.push(`${line} <i>(${-d} kun)</i>`);
    else if (d === 0 && isPastDeadline(t)) groups.overdue.push(`${line} <i>(bugun ${t.deadlineTime || ""})</i>`);
    else if (d === 0) groups.today.push(t.deadlineTime ? `${line} <i>(${t.deadlineTime} gacha)</i>` : line);
    else if (d === 1) groups.tomorrow.push(t.deadlineTime ? `${line} <i>(${t.deadlineTime} gacha)</i>` : line);
  }
  const parts = [];
  if (groups.overdue.length) parts.push(`🔴 <b>Kechikkan:</b>\n${groups.overdue.join("\n")}`);
  if (groups.today.length) parts.push(`🟠 <b>Bugun:</b>\n${groups.today.join("\n")}`);
  if (groups.tomorrow.length) parts.push(`🟡 <b>Ertaga:</b>\n${groups.tomorrow.join("\n")}`);
  return parts.join("\n\n");
}

function overviewText(board, today) {
  const rows = board.members.map((m) => {
    const active = sortActive(board.tasks.filter((t) => t.assigneeId === m.id));
    const overdue = active.filter((t) => isPastDeadline(t)).length;
    const next = active[0] ? ` · eng yaqini: ${fmtDeadline(active[0])}` : "";
    return `👤 <b>${esc(m.name)}</b>: ${active.length} ta faol${overdue ? `, 🔴 ${overdue} ta kechikkan` : ""}${next}`;
  });
  const done = board.tasks.filter((t) => t.status === "done").length;
  const waiting = board.tasks.filter((t) => t.doneRequestedAt).length;
  const waitingLine = waiting ? `\n⏳ Tasdig'ingizni kutayotgan: ${waiting} ta` : "";
  return `📊 <b>Umumiy holat</b> (${fmtDate(today)})\n\n${rows.join("\n")}\n\n✅ Bajarilgan: ${done} ta${waitingLine}`;
}

const HELP_TEXT = [
  "🤖 <b>Deadline nazorati boti</b>",
  "",
  "Sizga vazifa belgilansa, deadline o'zgarsa yoki muddat yaqinlashsa — shu yerga xabar keladi.",
  "Xabardagi tugmalar bilan vazifani <b>boshlash</b> yoki <b>bajarildi</b> deb belgilash mumkin.",
  "«Bajarildi» bosilgach vazifa admin tasdiqlagandan keyin yopiladi.",
  "",
  "/vazifalar — faol vazifalarim",
  "/bugun — bugungi, ertangi va kechikkan vazifalar",
  "/hammasi — umumiy holat (admin uchun)",
  "/hisobot — shu oy natijasi (necha foiz bajarildi)",
].join("\n");

// ---------- Oylik hisobot ----------

const MEDALS = ["🥇", "🥈", "🥉"];

function memberSummary(m) {
  const parts = [];
  if (m.onTime) parts.push(`o'z vaqtida ${m.onTime}`);
  if (m.late) parts.push(`⏰ kechikib ${m.late}`);
  if (m.missed) parts.push(`❌ bajarilmagan ${m.missed}`);
  if (m.waiting) parts.push(`⏳ tasdiq kutmoqda ${m.waiting}`);
  if (m.upcoming) parts.push(`🕓 muddati kelmagan ${m.upcoming}`);
  return parts.join(" · ");
}

function teamReportText(report, final) {
  const { team } = report;
  const head = `📊 <b>${final ? "Oy yakuni" : "Oylik hisobot"} — ${report.label}</b>`;
  if (!team.total) return `${head}\n\nBu oyda deadline'i tushgan vazifa yo'q.`;
  let place = 0;
  const lines = report.members.map((m) => {
    if (!m.total) return `▫️ ${esc(m.name)} — bu oyda vazifa yo'q`;
    const mark = MEDALS[place] ?? `${place + 1}.`;
    place += 1;
    return `${mark} <b>${esc(m.name)}</b> — <b>${m.percent}%</b> (${m.done}/${m.total})\n      ${memberSummary(m)}`;
  });
  return [
    head,
    "",
    `👥 Jamoa: <b>${team.percent}%</b> bajarildi (${team.done}/${team.total}), o'z vaqtida ${team.onTimePercent}%`,
    "",
    lines.join("\n"),
    "",
    "<i>Hisobotga deadline'i shu oyga tushgan vazifalar kiradi.</i>",
  ].join("\n");
}

function memberReportText(report, m, final) {
  const head = `📊 <b>${final ? "Oy yakuni" : "Shu oy"} — ${report.label}</b>\n👤 ${esc(m.name)}`;
  if (!m.total) return `${head}\n\nBu oyda sizga deadline'i tushgan vazifa yo'q.`;
  const missed = m.tasks.filter((t) => t.result === "missed").map((t) => `   • ${esc(t.title)} (${fmtDeadline(t)})`);
  const cheer =
    m.percent >= 90 ? "🏆 Ajoyib natija! Rahmat!" : m.percent >= 70 ? "👍 Yaxshi natija!" : "💪 Keyingi oyda yanada yaxshi bo'ladi!";
  return [
    `${head}\n`,
    `✅ Bajarildi: <b>${m.done} / ${m.total}</b> — <b>${m.percent}%</b>`,
    `   ${memberSummary(m)}`,
    missed.length ? `\n❌ <b>Bajarilmagan:</b>\n${missed.join("\n")}` : "",
    final || !m.upcoming ? `\n${cheer}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Oylik hisobotni yuborish: admin'larga — butun jamoa, har bir xodimga — o'z natijasi. */
export async function sendMonthlyReport(tg, storage, monthKey, { final = false } = {}) {
  if (!tg) return { sent: 0 };
  const board = await loadBoard(storage);
  const { members, admins } = await loadTelegram(storage);
  const report = monthlyReport(board, monthKey, todayISO());
  const jobs = [];
  for (const m of report.members) {
    const chatId = members[m.id]?.chatId;
    if (chatId && m.total) jobs.push(send(tg, chatId, memberReportText(report, m, final)));
  }
  const teamText = teamReportText(report, final);
  for (const admin of admins) jobs.push(send(tg, admin.chatId, teamText));
  const results = await Promise.all(jobs);
  return { sent: results.filter(Boolean).length };
}

// ---------- "Bajarildi" ni admin tasdiqlashi ----------

const reviewButtons = (task) => [[
  { text: "✅ Ha, tasdiqlayman", callback_data: `r:${task.id}:ok` },
  { text: "↩️ Yo'q, qaytarish", callback_data: `r:${task.id}:no` },
]];

function reviewRequestText(task, memberName, today) {
  return taskText(task, today, `🙋 <b>${esc(memberName)}</b> vazifani <b>bajardim</b> dedi.\n\n❓ <b>Rostdan ham bajarildimi?</b>`);
}

/** Admin qarori va izohi haqida qator (bo'lmasa — bo'sh). */
function overrideLine(task) {
  if (!task.resultOverride) return "";
  const what = task.resultOverride === "onTime" ? "✅ «o'z vaqtida» deb hisoblandi" : "⏰ «kechikkan» deb hisoblandi";
  return `\n${what}${task.resultNote ? `\n💬 Admin izohi: <i>${esc(task.resultNote)}</i>` : ""}`;
}

/** Admin qaroridan keyin xodimga xabar. */
function reviewResultText(task, ok, today) {
  return ok
    ? taskText(task, today, `🎉 <b>Admin tasdiqladi!</b> Vazifa bajarildi deb yopildi. Rahmat 👏${overrideLine(task)}`)
    : taskText(task, today, "↩️ <b>Admin vazifani qaytardi</b> — hali to'liq bajarilmagan.\nTekshirib, tayyor bo'lgach yana «✅ Bajarildi»ni bosing.");
}

function lateQuestionText(task, memberName) {
  const late = lateLabel(lateOnClose(task)) || "biroz";
  return taskText(
    task,
    todayISO(),
    `🙋 <b>${esc(memberName)}</b> vazifani bajardim dedi.\n\n⏰ <b>Deadline'dan ${late} keyin bajarilgan.</b>\nHisobotda qanday hisoblansin?`
  );
}

const lateQuestionButtons = (task) => [
  [{ text: "⏰ Kechikkan deb qolsin", callback_data: `c:${task.id}:late` }],
  [{ text: "⏰ Kechikkan + izoh yozaman", callback_data: `c:${task.id}:latenote` }],
  [{ text: "✅ O'z vaqtida (uzrli sabab bilan)", callback_data: `c:${task.id}:ontime` }],
  [{ text: "↩️ Yo'q, qaytarish", callback_data: `r:${task.id}:no` }],
];

/**
 * Xodimning "bajardim" so'roviga admin javobi: tasdiqlash (extra — natija + izoh) yoki qaytarish.
 * Saqlaydi, jurnalga yozadi, admin xabarini yangilaydi, xodim va boshqa admin'larga xabar beradi.
 */
async function finishReview(tg, storage, task, ok, adminChatId, messageRef, extra = {}) {
  let board = await loadBoard(storage);
  board = updateTask(board, task.id, ok ? { status: "done", ...extra } : { status: "doing", doneRequested: false });
  await storage.set("board", board);
  const memberName = board.members.find((m) => m.id === task.assigneeId)?.name ?? "";
  const updated = board.tasks.find((t) => t.id === task.id);
  const today = todayISO();
  await addLog(storage, {
    type: ok ? "tg_confirm" : "tg_return",
    name: "Admin",
    detail: `${task.title} — ${memberName}${updated.resultOverride ? ` (${updated.resultOverride === "onTime" ? "o'z vaqtida" : "kechikkan"}: ${updated.resultNote})` : ""}`,
  });

  const verdict = ok ? `✅ <b>Tasdiqlandi</b> — vazifa yopildi.${overrideLine(updated)}` : "↩️ <b>Qaytarildi</b> — xodim qayta ishlaydi.";
  if (messageRef) await edit(tg, messageRef, taskText(updated, today, `🙋 <b>${esc(memberName)}</b> vazifani bajardim degan edi.\n\n${verdict}`));
  const { members } = await loadTelegram(storage);
  const memberChat = members[task.assigneeId]?.chatId;
  if (memberChat) await send(tg, memberChat, reviewResultText(updated, ok, today), taskButtons(updated));
  await notifyAdmins(
    tg,
    storage,
    `${ok ? "✅" : "↩️"} Admin <b>${esc(memberName)}</b>ning vazifasini ${ok ? "tasdiqladi" : "qaytardi"}:\n<b>${esc(task.title)}</b>${ok ? overrideLine(updated) : ""}`,
    null,
    adminChatId
  );
  return updated;
}

// ---------- Saytdagi o'zgarishlar haqida xabar ----------

/** Vazifa qo'shilgan / o'zgargan / o'chirilganda chaqiriladi (before yoki after null bo'lishi mumkin). */
export async function notifyTaskChange(tg, storage, board, before, after) {
  if (!tg) return;
  const { members } = await loadTelegram(storage);
  const today = todayISO();
  const nameOf = (id) => board.members.find((m) => m.id === id)?.name ?? "";
  const chatOf = (id) => members[id]?.chatId;
  const jobs = [];
  const tell = (memberId, text, keyboard) => chatOf(memberId) && jobs.push(send(tg, chatOf(memberId), text, keyboard));

  if (!before && after) {
    tell(after.assigneeId, taskText(after, today, `🆕 <b>${esc(nameOf(after.assigneeId))}, sizga yangi vazifa belgilandi!</b>`), taskButtons(after));
  } else if (before && !after) {
    tell(before.assigneeId, `🗑 Vazifa bekor qilindi:\n<b>${esc(before.title)}</b>`);
  } else if (before && after) {
    if (before.status === "done" && after.status !== "done" && before.assigneeId === after.assigneeId) {
      // Admin bajarilgan vazifani qayta ishlashga qaytardi (xato topildi)
      const last = after.returns?.at(-1);
      const deadlineLine = !sameDeadline(before, after)
        ? `📅 Yangi deadline: <b>${fmtDeadline(after)}</b> (avval ${fmtDeadline(before)} edi)`
        : `📅 Deadline o'zgarmadi: <b>${fmtDeadline(after)}</b>`;
      const heading = [
        `↩️ <b>${esc(nameOf(after.assigneeId))}, vazifa qayta ishlashga qaytarildi</b>`,
        last?.reason && `❗ Sabab: <i>${esc(last.reason)}</i>`,
        deadlineLine,
      ]
        .filter(Boolean)
        .join("\n");
      tell(after.assigneeId, taskText(after, today, heading), taskButtons(after));
    } else if (before.doneRequestedAt && !after.doneRequestedAt && before.assigneeId === after.assigneeId) {
      // Admin saytda tasdiqladi yoki qaytardi
      const ok = after.status === "done";
      tell(after.assigneeId, reviewResultText(after, ok, today), taskButtons(after));
    } else if (
      after.status === "done" &&
      before.status === "done" &&
      ((before.resultOverride ?? null) !== (after.resultOverride ?? null) || (before.resultNote ?? "") !== (after.resultNote ?? ""))
    ) {
      // Admin hisobot uchun natijani qo'lda belgiladi (izoh bilan)
      const heading = !after.resultOverride
        ? "ℹ️ <b>Admin vazifa natijasini avtomatik holatga qaytardi</b> (deadline bo'yicha hisoblanadi)."
        : `${after.resultOverride === "onTime" ? "✅" : "⏰"} <b>Admin vazifangizni «${
            after.resultOverride === "onTime" ? "o'z vaqtida bajarildi" : "kechikib bajarildi"
          }» deb hisobladi</b>\n💬 Izoh: <i>${esc(after.resultNote)}</i>`;
      tell(after.assigneeId, taskText(after, today, heading));
    } else if (before.assigneeId !== after.assigneeId) {
      tell(after.assigneeId, taskText(after, today, `🔁 <b>${esc(nameOf(after.assigneeId))}, sizga vazifa o'tkazildi!</b>`), taskButtons(after));
      tell(before.assigneeId, `↪️ <b>${esc(after.title)}</b> vazifasi ${esc(nameOf(after.assigneeId))}ga o'tkazildi.`);
    } else if (!sameDeadline(before, after)) {
      tell(after.assigneeId, taskText(after, today, `⏰ <b>Deadline o'zgardi:</b> ${fmtDeadline(before)} → ${fmtDeadline(after)}`), taskButtons(after));
    } else if (before.title !== after.title || before.description !== after.description || before.priority !== after.priority) {
      tell(after.assigneeId, taskText(after, today, "✏️ <b>Vazifa yangilandi</b>"), taskButtons(after));
    }
  }
  await Promise.all(jobs);
}

/** Saytga yangi zayavka kelganda admin'larga xabar. */
export async function notifyAccessRequest(tg, storage, user) {
  if (!tg) return;
  const key = emailHash(user.email);
  await notifyAdmins(
    tg,
    storage,
    `📨 <b>Yangi zayavka</b>\n\n👤 ${esc(user.name)}\n✉️ ${esc(user.email)}\n\nSaytga kirish uchun ruxsat so'radi.`,
    [[
      { text: "✅ Qabul qilish", callback_data: `u:${key}:approved` },
      { text: "⛔ Rad etish", callback_data: `u:${key}:rejected` },
    ]]
  );
}

// ---------- Ertalabki eslatma ----------

export async function sendDailyReminders(tg, storage) {
  if (!tg) return { sent: 0 };
  const board = await loadBoard(storage);
  const { members, admins } = await loadTelegram(storage);
  const today = todayISO();
  const quote = `💬 <i>${esc(motivationOfDay(today))}</i>`;
  const jobs = [];

  // Har bir xodimga: kun gapi + shoshilinch vazifalari (bo'lmasa — faol vazifalar soni)
  for (const member of board.members) {
    const chatId = members[member.id]?.chatId;
    if (!chatId) continue;
    const own = board.tasks.filter((t) => t.assigneeId === member.id);
    const activeCount = sortActive(own).length;
    const body =
      dueSoonText(own, today) ||
      (activeCount
        ? `✅ Bugun va ertaga muddati tugaydigan vazifangiz yo'q. Faol vazifalar: ${activeCount} ta.`
        : "🎉 Hozircha faol vazifangiz yo'q.");
    jobs.push(send(tg, chatId, `☀️ <b>Xayrli tong, ${esc(member.name)}!</b>\n\n${quote}\n\n${body}\n\nBarcha vazifalar: /vazifalar`));
  }

  // Admin'ga: kun gapi + jamoaning umumiy holati
  const nameOf = (t) => board.members.find((m) => m.id === t.assigneeId)?.name ?? "";
  const soon = dueSoonText(board.tasks, today, nameOf);
  const adminText = `☀️ <b>Xayrli tong!</b>\n\n${quote}\n\n${overviewText(board, today)}${soon ? `\n\n${soon}` : ""}`;
  for (const admin of admins) jobs.push(send(tg, admin.chatId, adminText));

  const results = await Promise.all(jobs);
  let sent = results.filter(Boolean).length;

  // Har oyning 1-kuni — o'tgan oy yakuni (kim necha foizga yopdi)
  if (today.endsWith("-01")) sent += (await sendMonthlyReport(tg, storage, shiftMonth(today.slice(0, 7), -1), { final: true })).sent;
  return { sent };
}

// ---------- Botga kelgan xabarlar (webhook) ----------

export async function handleTelegramUpdate(tg, storage, update) {
  if (update.callback_query) return onCallback(tg, storage, update.callback_query);
  if (update.message?.text && update.message.chat?.type === "private") return onMessage(tg, storage, update.message);
}

function whoIs(tgData, board, chatId) {
  const memberId = Object.keys(tgData.members).find((id) => tgData.members[id].chatId === chatId);
  return {
    member: memberId ? board.members.find((m) => m.id === memberId) ?? null : null,
    isAdmin: tgData.admins.some((a) => a.chatId === chatId),
  };
}

const tgName = (from) => [from?.first_name, from?.last_name].filter(Boolean).join(" ") || from?.username || "—";

async function onMessage(tg, storage, message) {
  const chatId = message.chat.id;
  const [rawCommand, payload] = message.text.trim().split(/\s+/, 2);
  const command = rawCommand.toLowerCase().replace(/@.*$/, "");
  const board = await loadBoard(storage);
  const tgData = await loadTelegram(storage);
  const today = todayISO();

  if (command === "/start" && payload) {
    const link = parseLinkCode(tg.secret, payload);
    const info = { chatId, name: tgName(message.from), username: message.from?.username ?? "", linkedAt: nowIso() };

    if (link?.type === "admin") {
      tgData.admins = [...tgData.admins.filter((a) => a.chatId !== chatId), info];
      await storage.set("telegram", tgData);
      await addLog(storage, { type: "tg_link", name: "Admin", detail: `Telegram: ${info.name}` });
      return send(tg, chatId, `✅ <b>Siz admin sifatida ulandingiz!</b>\n\nEndi bu yerga keladi:\n• yangi zayavkalar (qabul/rad tugmalari bilan)\n• xodim vazifani bajardim desa — tasdiqlash / qaytarish tugmalari bilan\n• har kuni ertalab umumiy holat\n\n/hammasi — umumiy holat\n/bugun — bugungi va kechikkan vazifalar`);
    }

    const member = link?.type === "member" && board.members.find((m) => m.id === link.memberId);
    if (member) {
      for (const id of Object.keys(tgData.members)) if (tgData.members[id].chatId === chatId) delete tgData.members[id];
      tgData.members[member.id] = info;
      await storage.set("telegram", tgData);
      await addLog(storage, { type: "tg_link", name: member.name, detail: `Telegram: ${info.name}` });
      await notifyAdmins(tg, storage, `🔗 <b>${esc(member.name)}</b> Telegram botga ulandi (${esc(info.name)}).`);
      const intro = `✅ <b>Salom, ${esc(member.name)}!</b>\n\nSiz «Deadline nazorati» botiga ulandingiz. Yangi vazifalar, deadline o'zgarishlari va ertalabki eslatmalar shu yerga keladi.`;
      await send(tg, chatId, intro);
      const list = taskListMessage(member, board.tasks.filter((t) => t.assigneeId === member.id), today);
      return send(tg, chatId, list.text, list.keyboard);
    }

    return send(tg, chatId, "⚠️ Bu havola eskirgan yoki noto'g'ri. Admin'dan yangi havola so'rang.");
  }

  const { member, isAdmin } = whoIs(tgData, board, chatId);

  // Admin kechikkan vazifaga izoh yozayotgan bo'lsa — bu xabar izoh hisoblanadi (1 soat ichida)
  const pending = isAdmin ? tgData.pendingNotes?.[chatId] : null;
  if (pending && !message.text.startsWith("/")) {
    delete tgData.pendingNotes[chatId];
    await storage.set("telegram", tgData);
    const task = board.tasks.find((t) => t.id === pending.taskId);
    if (Date.now() - new Date(pending.at).getTime() > 3_600_000) {
      return send(tg, chatId, "⌛ Izoh kutish vaqti tugadi. Vazifani saytdan yoki qaytadan tugma orqali yoping.");
    }
    if (!task?.doneRequestedAt) return send(tg, chatId, "ℹ️ Bu vazifa allaqachon hal qilingan.");
    const note = message.text.trim().slice(0, 500);
    const messageRef = pending.messageId ? { chat: { id: chatId }, message_id: pending.messageId } : null;
    await finishReview(tg, storage, task, true, chatId, messageRef, { resultOverride: pending.result, resultNote: note });
    return send(
      tg,
      chatId,
      `✅ Saqlandi: <b>${esc(task.title)}</b> — ${pending.result === "onTime" ? "«o'z vaqtida»" : "«kechikkan»"} deb hisoblandi.\n💬 <i>${esc(note)}</i>`
    );
  }
  if (pending && message.text.trim().toLowerCase() === "/bekor") {
    delete tgData.pendingNotes[chatId];
    await storage.set("telegram", tgData);
    return send(tg, chatId, "Bekor qilindi. Vazifa hali tasdiqlanmagan — tugmalar orqali qayta tanlashingiz mumkin.");
  }

  if (!member && !isAdmin) {
    return send(tg, chatId, "👋 Salom! Bu <b>Deadline nazorati</b> jamoa boti.\n\nUlanish uchun admin bergan <b>maxsus havolani</b> bosing.");
  }

  if (command === "/vazifalar" || command === "/tasks") {
    if (!member) return send(tg, chatId, "Siz admin sifatida ulangansiz. Umumiy holat: /hammasi");
    const list = taskListMessage(member, board.tasks.filter((t) => t.assigneeId === member.id), today);
    return send(tg, chatId, list.text, list.keyboard);
  }

  if (command === "/bugun" || command === "/today") {
    const nameOf = (t) => board.members.find((m) => m.id === t.assigneeId)?.name ?? "";
    const own = member ? dueSoonText(board.tasks.filter((t) => t.assigneeId === member.id), today) : "";
    const all = isAdmin ? dueSoonText(board.tasks, today, nameOf) : "";
    const parts = [];
    if (member) parts.push(own ? `👤 <b>Sizning vazifalaringiz:</b>\n\n${own}` : "🎉 Bugun va ertaga muddati tugaydigan vazifangiz yo'q.");
    if (isAdmin) parts.push(all ? `👥 <b>Butun jamoa:</b>\n\n${all}` : "👥 Jamoada bugun/ertaga muddati tugaydigan yoki kechikkan vazifa yo'q.");
    return send(tg, chatId, parts.join("\n\n———\n\n"));
  }

  if (command === "/hisobot" || command === "/report") {
    // "/hisobot" — shu oy, "/hisobot otgan" — o'tgan oy
    const previous = /^o.?tgan$/i.test(payload ?? "");
    const month = shiftMonth(today.slice(0, 7), previous ? -1 : 0);
    const report = monthlyReport(board, month, today);
    const parts = [];
    if (isAdmin) parts.push(teamReportText(report, previous));
    else {
      const own = report.members.find((m) => m.id === member.id);
      parts.push(memberReportText(report, own, previous));
    }
    if (!previous) parts.push("O'tgan oy: /hisobot otgan");
    return send(tg, chatId, parts.join("\n\n"));
  }

  if (command === "/hammasi" || command === "/all") {
    if (!isAdmin) return send(tg, chatId, "Bu buyruq faqat admin uchun. Sizning vazifalaringiz: /vazifalar");
    return send(tg, chatId, overviewText(board, today));
  }

  return send(tg, chatId, HELP_TEXT);
}

async function onCallback(tg, storage, query) {
  const answer = (text) => tg.call("answerCallbackQuery", { callback_query_id: query.id, text }).catch(() => {});
  const chatId = query.message?.chat?.id;
  const [kind, key, value] = String(query.data ?? "").split(":");
  const tgData = await loadTelegram(storage);
  let board = await loadBoard(storage);
  const { member, isAdmin } = whoIs(tgData, board, chatId);

  // Vazifa holatini o'zgartirish (s: bitta vazifa xabari, l: ro'yxat xabari)
  if (kind === "s" || kind === "l") {
    const task = board.tasks.find((t) => t.id === key);
    if (!task) return answer("Vazifa topilmadi — o'chirilgan bo'lishi mumkin");
    const isOwner = member && task.assigneeId === member.id;
    if (!isOwner && !isAdmin) return answer("Bu vazifa sizga tegishli emas");
    if (!["doing", "done"].includes(value)) return answer("Noto'g'ri buyruq");
    const today = todayISO();

    // Vazifa egasi "Bajarildi" bossa — darhol yopilmaydi, admin'ga tasdiqlash uchun boradi.
    // Bitta Telegram ham admin, ham xodim sifatida ulangan bo'lsa ham shunday (so'rov o'ziga ham keladi).
    if (value === "done" && isOwner && task.status !== "done") {
      if (!task.doneRequestedAt) {
        try {
          board = updateTask(board, task.id, { status: "doing", doneRequested: true });
        } catch (err) {
          return answer(err instanceof BoardError ? err.message : "Xatolik");
        }
        await storage.set("board", board);
        await addLog(storage, { type: "tg_review", name: member.name, detail: task.title });
        const pending = board.tasks.find((t) => t.id === key);
        await notifyAdmins(tg, storage, reviewRequestText(pending, member.name, today), reviewButtons(pending), isAdmin ? undefined : chatId);
      }
      const updated = board.tasks.find((t) => t.id === key);
      if (kind === "s") {
        await edit(tg, query.message, taskText(updated, today, "⏳ <b>Admin'ga yuborildi.</b> Tasdiqlagach vazifa yopiladi."), taskButtons(updated));
      } else {
        const list = taskListMessage(member, board.tasks.filter((t) => t.assigneeId === member.id), today);
        await edit(tg, query.message, list.text, list.keyboard);
      }
      return answer("⏳ Admin tasdiqlashi kutilmoqda");
    }

    if (task.doneRequestedAt && !isAdmin) return answer("⏳ Admin javobini kuting");

    if (task.status !== value) {
      try {
        board = updateTask(board, task.id, { status: value });
      } catch (err) {
        return answer(err instanceof BoardError ? err.message : "Xatolik");
      }
      await storage.set("board", board);
      const actor = isOwner ? member.name : "Admin";
      const action = value === "done" ? "bajardi" : task.status === "done" ? "qayta ochdi" : "boshladi";
      await addLog(storage, { type: `tg_${value}`, name: actor, detail: task.title });
      const icon = value === "done" ? "✅" : "▶️";
      await notifyAdmins(tg, storage, `${icon} <b>${esc(actor)}</b> vazifani ${action}:\n<b>${esc(task.title)}</b>`, null, chatId);
    }

    const updated = board.tasks.find((t) => t.id === key);
    if (kind === "s") {
      await edit(tg, query.message, taskText(updated, today, value === "done" ? "✅ <b>Bajarildi!</b> Rahmat 👏" : "▶️ <b>Jarayonda</b>"), taskButtons(updated));
    } else if (member) {
      const list = taskListMessage(member, board.tasks.filter((t) => t.assigneeId === member.id), today);
      await edit(tg, query.message, list.text, list.keyboard);
    }
    return answer(value === "done" ? "✅ Bajarildi deb belgilandi" : "▶️ Jarayonda deb belgilandi");
  }

  // Admin: xodim "bajardim" degan vazifani tasdiqlash / qaytarish
  if (kind === "r") {
    if (!isAdmin) return answer("Faqat admin uchun");
    if (!["ok", "no"].includes(value)) return answer("Noto'g'ri buyruq");
    const task = board.tasks.find((t) => t.id === key);
    if (!task) {
      await edit(tg, query.message, `${esc(query.message?.text ?? "")}\n\n🗑 Vazifa o'chirilgan`);
      return answer("Vazifa topilmadi");
    }
    const memberName = board.members.find((m) => m.id === task.assigneeId)?.name ?? "";
    if (!task.doneRequestedAt) {
      await edit(tg, query.message, taskText(task, todayISO(), `ℹ️ <b>${esc(memberName)}</b> — bu so'rov allaqachon hal qilingan.`));
      return answer("Allaqachon hal qilingan");
    }
    const ok = value === "ok";
    // Kechikkan bo'lsa — avval so'raymiz: kechikkan bo'lib qolsinmi yoki uzrli sabab bilan "o'z vaqtida"mi
    if (ok && lateOnClose(task)) {
      await edit(tg, query.message, lateQuestionText(task, memberName), lateQuestionButtons(task));
      return answer("⏰ Kechikkan vazifa — natijani tanlang");
    }
    await finishReview(tg, storage, task, ok, chatId, query.message);
    return answer(ok ? "✅ Tasdiqlandi" : "↩️ Xodimga qaytarildi");
  }

  // Admin: kechikkan vazifani yopish — c:<taskId>:late | latenote | ontime | back
  if (kind === "c") {
    if (!isAdmin) return answer("Faqat admin uchun");
    const task = board.tasks.find((t) => t.id === key);
    if (!task || !task.doneRequestedAt) {
      await edit(tg, query.message, `${esc(query.message?.text ?? "")}\n\nℹ️ Bu so'rov allaqachon hal qilingan`);
      return answer("Allaqachon hal qilingan");
    }
    const memberName = board.members.find((m) => m.id === task.assigneeId)?.name ?? "";
    if (value === "late") {
      await finishReview(tg, storage, task, true, chatId, query.message);
      return answer("⏰ Kechikkan deb yopildi");
    }
    if (value === "back") {
      delete tgData.pendingNotes?.[chatId];
      await storage.set("telegram", tgData);
      await edit(tg, query.message, lateQuestionText(task, memberName), lateQuestionButtons(task));
      return answer("");
    }
    if (value !== "latenote" && value !== "ontime") return answer("Noto'g'ri buyruq");
    // Izohni keyingi oddiy xabardan olamiz
    const result = value === "ontime" ? "onTime" : "late";
    tgData.pendingNotes = { ...(tgData.pendingNotes ?? {}), [chatId]: { taskId: task.id, result, messageId: query.message?.message_id, at: nowIso() } };
    await storage.set("telegram", tgData);
    const ask =
      result === "onTime"
        ? "✍️ <b>Uzrli sababni bitta xabar qilib yozing</b> — vazifa «o'z vaqtida» deb hisoblanadi.\n<i>Masalan: mijoz hujjatlarni kech yubordi.</i>"
        : "✍️ <b>Izohni bitta xabar qilib yozing</b> — vazifa «kechikkan» bo'lib qoladi.";
    await edit(tg, query.message, `${lateQuestionText(task, memberName)}\n\n${ask}`, [
      [{ text: "⬅️ Ortga", callback_data: `c:${task.id}:back` }],
    ]);
    return answer("Izohni yozing");
  }

  // Zayavkani qabul qilish / rad etish (faqat admin)
  if (kind === "u") {
    if (!isAdmin) return answer("Faqat admin uchun");
    const user = (await loadUsers(storage)).find((u) => emailHash(u.email) === key);
    if (!user) return answer("Foydalanuvchi topilmadi");
    if (user.status !== "pending") {
      await edit(tg, query.message, `${query.message.text ?? ""}\n\nℹ️ Allaqachon hal qilingan`);
      return answer("Bu zayavka allaqachon hal qilingan");
    }
    if (!["approved", "rejected"].includes(value)) return answer("Noto'g'ri buyruq");
    await changeUserStatus(storage, user.email, value);
    const result = value === "approved" ? "✅ <b>Qabul qilindi</b>" : "⛔ <b>Rad etildi</b>";
    await edit(tg, query.message, `📨 <b>Zayavka</b>\n\n👤 ${esc(user.name)}\n✉️ ${esc(user.email)}\n\n${result}`);
    return answer(value === "approved" ? "Ruxsat berildi" : "Rad etildi");
  }

  return answer("");
}

// ---------- Admin sozlamalari (sayt orqali) ----------

export async function telegramStatus(tg, storage, board, origin) {
  if (!tg) return { configured: false };
  const tgData = await loadTelegram(storage);
  let webhook = null;
  let error = "";
  try {
    if (!tgData.botUsername) {
      tgData.botUsername = (await tg.call("getMe")).username;
      await storage.set("telegram", tgData);
    }
    // Yangi buyruq qo'shilgan bo'lsa — bot menyusini yangilaymiz
    const commandsKey = BOT_COMMANDS.map((c) => c.command).join(",");
    if (tgData.commandsKey !== commandsKey) {
      await tg.call("setMyCommands", { commands: BOT_COMMANDS });
      tgData.commandsKey = commandsKey;
      await storage.set("telegram", tgData);
    }
    const info = await tg.call("getWebhookInfo");
    webhook = {
      connected: info.url === `${origin}/api/telegram/webhook`,
      url: info.url || "",
      lastError: info.last_error_message || "",
    };
  } catch (err) {
    error = `Telegram bilan bog'lanib bo'lmadi: ${err.message}`;
  }

  const link = (code) => (tgData.botUsername ? `https://t.me/${tgData.botUsername}?start=${code}` : "");
  return {
    configured: true,
    error,
    botUsername: tgData.botUsername,
    webhook,
    adminLink: link(adminLinkCode(tg.secret)),
    admins: tgData.admins,
    members: board.members.map((m) => ({
      id: m.id,
      name: m.name,
      link: link(memberLinkCode(tg.secret, m.id)),
      linked: tgData.members[m.id] ?? null,
    })),
  };
}

export async function setupWebhook(tg, storage, origin) {
  if (!origin.startsWith("https://")) {
    throw new BoardError("Botni faqat Netlify'dagi (https) saytdan ulash mumkin — kompyuterdagi saytdan emas.");
  }
  await tg.call("setWebhook", {
    url: `${origin}/api/telegram/webhook`,
    secret_token: webhookSecret(tg.secret),
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  await tg.call("setMyCommands", { commands: BOT_COMMANDS });
  const tgData = await loadTelegram(storage);
  tgData.botUsername = (await tg.call("getMe")).username;
  await storage.set("telegram", tgData);
}

export async function unlinkTelegram(storage, { memberId, adminChatId }) {
  const tgData = await loadTelegram(storage);
  if (memberId) delete tgData.members[memberId];
  if (adminChatId) tgData.admins = tgData.admins.filter((a) => a.chatId !== adminChatId);
  await storage.set("telegram", tgData);
}
