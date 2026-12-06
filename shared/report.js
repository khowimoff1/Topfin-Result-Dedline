// Oylik hisobot (svod): har bir xodim shu oyda qancha vazifani yopdi.
// Sayt (Hisobot oynasi) va Telegram bot (/hisobot, oy boshidagi xabar) bir xil hisobni ishlatadi.
//
// Qaysi vazifalar oyga kiradi: deadline'i shu oyga to'g'ri kelganlari.
//  - bajarildi      — status "done"
//  - o'z vaqtida    — deadline (soati berilgan bo'lsa — o'sha soat) o'tmasdan yopilgan
//  - kechikib       — deadline'dan keyin yopilgan
//    (admin izoh bilan natijani qo'lda o'zgartirishi mumkin: resultOverride + resultNote)
//  - tasdiq kutadi  — xodim "bajardim" degan, admin hali tasdiqlamagan
//  - bajarilmagan   — deadline o'tgan, hali yopilmagan
//  - muddati kelmagan — deadline hali oldinda (joriy oy uchun)

import { autoResult, deadlineMs } from "./board.js";

export const MONTH_NAMES = [
  "Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun",
  "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr",
];

const TIME_ZONE = "Asia/Tashkent";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** ISO vaqt → Toshkent bo'yicha sana (YYYY-MM-DD). */
export const tashkentDate = (iso) => dayFmt.format(new Date(iso));

/** "2026-11" → "Noyabr 2026" */
export function monthLabel(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** Oyni siljitish: shiftMonth("2026-01", -1) → "2025-12" */
export function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const dayNumber = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/**
 * Vazifa `closedIso` paytida yopilgan bo'lsa qanchaga kechikkan: null — o'z vaqtida.
 * { days: kalendar kunlari farqi, minutes: deadline paytidan beri o'tgan daqiqalar }
 */
export function lateness(task, closedIso) {
  const ms = Date.parse(closedIso) - deadlineMs(task.deadline, task.deadlineTime);
  if (!(ms > 0)) return null;
  const days = Math.max(0, Math.round(dayNumber(tashkentDate(closedIso)) - dayNumber(task.deadline)));
  return { days, minutes: Math.ceil(ms / 60_000) };
}

/**
 * Vazifa hozir yopilsa qanchaga kechikkan bo'ladi (null — o'z vaqtida).
 * Xodim "bajardim" degan bo'lsa — o'sha payt hisoblanadi (admin keyinroq tasdiqlasa ham).
 */
export function lateOnClose(task, deadline = task.deadline, deadlineTime = task.deadlineTime, nowIso = new Date().toISOString()) {
  return lateness({ deadline, deadlineTime }, task.doneRequestedAt ?? nowIso);
}

/** { days: 2 } → "2 kun"; o'sha kuni soatdan keyin → "3 soat 15 daqiqa" */
export function lateLabel(late) {
  if (!late) return "";
  if (late.days > 0) return `${late.days} kun`;
  const h = Math.floor(late.minutes / 60);
  const m = late.minutes % 60;
  return h ? `${h} soat${m ? ` ${m} daqiqa` : ""}` : `${m} daqiqa`;
}

/** Deadline'ni tartiblash kaliti: sana + soat (soatsiz — kun oxiri). */
export const deadlineKey = (t) => `${t.deadline} ${t.deadlineTime || "24:00"}`;

const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

function emptyRow() {
  return { total: 0, done: 0, onTime: 0, late: 0, waiting: 0, missed: 0, upcoming: 0, adjusted: 0, tasks: [] };
}

function finish(row) {
  return { ...row, percent: percent(row.done, row.total), onTimePercent: percent(row.onTime, row.total) };
}

/**
 * @param board    { members, tasks }
 * @param monthKey "YYYY-MM"
 * @param today    "YYYY-MM-DD" (Toshkent bo'yicha bugun)
 */
export function monthlyReport(board, monthKey, today) {
  const rows = new Map(board.members.map((m) => [m.id, emptyRow()]));
  const team = emptyRow();

  for (const task of board.tasks) {
    if (!task.deadline?.startsWith(`${monthKey}-`)) continue;
    const row = rows.get(task.assigneeId);
    if (!row) continue;

    let result;
    let auto = null;
    if (task.status === "done") {
      auto = autoResult(task, task.completedAt);
      // Admin izoh bilan qo'lda belgilagan bo'lsa — o'sha hisobga olinadi
      result = task.resultOverride ?? auto;
    } else if (task.doneRequestedAt) result = "waiting";
    else if (task.deadline < today) result = "missed";
    else result = "upcoming";

    for (const r of [row, team]) {
      r.total += 1;
      r[result] += 1;
      if (result === "onTime" || result === "late") r.done += 1;
      if (task.resultOverride && task.resultOverride !== auto) r.adjusted += 1;
    }
    row.tasks.push({
      id: task.id,
      title: task.title,
      deadline: task.deadline,
      deadlineTime: task.deadlineTime || "",
      completedAt: task.completedAt,
      result,
      autoResult: auto,
      overridden: Boolean(task.resultOverride),
      note: task.resultNote || "",
      returns: task.returns?.length ?? 0,
      lastReturnReason: task.returns?.at(-1)?.reason ?? "",
    });
  }

  const members = board.members.map((m) => {
    const row = finish(rows.get(m.id));
    row.tasks.sort((a, b) => deadlineKey(a).localeCompare(deadlineKey(b)));
    return { id: m.id, name: m.name, role: m.role, ...row };
  });
  // Eng yaxshi natija tepada
  const ranked = [...members].sort((a, b) => b.percent - a.percent || b.onTime - a.onTime || b.total - a.total);
  const { tasks: _all, ...teamTotals } = finish(team);
  return { month: monthKey, label: monthLabel(monthKey), members: ranked, team: teamTotals };
}

/**
 * So'nggi `count` oy bo'yicha har bir xodimning foizi (eski → yangi).
 * Natija: { months: ["2026-06", ...], members: [{ id, name, cells: [{ month, total, done, percent } | null] }] }
 */
export function trendReport(board, endMonth, count, today) {
  const months = Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  const reports = months.map((m) => monthlyReport(board, m, today));
  const cell = (r, id) => {
    const row = r.members.find((x) => x.id === id);
    return row?.total ? { month: r.month, total: row.total, done: row.done, percent: row.percent } : null;
  };
  return {
    months,
    team: reports.map((r) => (r.team.total ? { month: r.month, total: r.team.total, done: r.team.done, percent: r.team.percent } : null)),
    members: board.members.map((m) => ({ id: m.id, name: m.name, cells: reports.map((r) => cell(r, m.id)) })),
  };
}

/** Hisobotda tanlash mumkin bo'lgan oylar (vazifalar deadline'laridan + joriy oy), yangisi birinchi. */
export function reportMonths(board, today) {
  const set = new Set(board.tasks.map((t) => t.deadline?.slice(0, 7)).filter(Boolean));
  set.add(today.slice(0, 7));
  return [...set].sort().reverse();
}
