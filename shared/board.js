// Frontend (lokal rejim) va backend (Netlify Function) uchun umumiy mantiq.
// Barcha o'zgarishlar shu yerda tekshiriladi, shuning uchun ikkala tomonda ham
// qoidalar bir xil ishlaydi.

export const STATUSES = ["todo", "doing", "done"];
export const PRIORITIES = ["low", "medium", "high"];
/** Admin bajarilgan vazifaning natijasini qo'lda belgilashi mumkin (hisobot uchun). */
export const RESULT_OVERRIDES = ["onTime", "late"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Deadline soati "HH:MM" (ixtiyoriy). Bo'sh bo'lsa — kun oxirigacha. */
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TASHKENT_OFFSET_MS = 5 * 3_600_000; // Toshkent UTC+5, yozgi vaqt yo'q

/**
 * Deadline'ning aniq payti (ms, Toshkent vaqti bo'yicha).
 * Soat berilmagan bo'lsa — o'sha kunning oxiri (23:59:59).
 */
export function deadlineMs(deadline, time) {
  const [y, m, d] = deadline.split("-").map(Number);
  if (TIME_RE.test(time ?? "")) {
    const [hh, mm] = time.split(":").map(Number);
    return Date.UTC(y, m - 1, d, hh, mm) - TASHKENT_OFFSET_MS;
  }
  return Date.UTC(y, m - 1, d + 1) - 1 - TASHKENT_OFFSET_MS;
}

/** Bajarilmagan vazifaning deadline payti (soati bilan) o'tib ketganmi. */
export const isPastDeadline = (task, nowMs = Date.now()) => nowMs > deadlineMs(task.deadline, task.deadlineTime);

/** Bajarilgan vazifa avtomatik qaysi natijaga tushadi: deadline (soati bilan) o'tmasdan yopilgan bo'lsa — o'z vaqtida. */
export function autoResult(task, closedAtIso) {
  if (!closedAtIso) return "onTime";
  return Date.parse(closedAtIso) <= deadlineMs(task.deadline, task.deadlineTime) ? "onTime" : "late";
}

export class BoardError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + Math.random().toString(36).slice(2);

export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isoInDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

const cleanText = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Birinchi ochilganda yaratiladigan boshlang'ich ma'lumot (4 xodim + namunalar). */
export function createDefaultBoard() {
  const now = new Date().toISOString();
  const members = [1, 2, 3, 4].map((i) => ({ id: `m${i}`, name: `Xodim ${i}`, role: "" }));
  const examples = [
    ["Oylik hisobotni tayyorlash", "Namuna vazifa — o'chirib tashlashingiz mumkin.", "m1", -1, "high", "doing"],
    ["Mijozlar bazasini yangilash", "", "m2", 2, "medium", "todo"],
    ["Ombor qoldig'ini tekshirish", "", "m3", 6, "low", "todo"],
    ["Shartnomalarni imzolatish", "", "m4", 0, "high", "doing"],
  ];
  const tasks = examples.map(([title, description, assigneeId, days, priority, status]) => ({
    id: uid(),
    title,
    description,
    assigneeId,
    deadline: isoInDays(days),
    priority,
    status,
    createdAt: now,
    completedAt: null,
  }));
  return { members, tasks, updatedAt: now };
}

const touch = (board) => ({ ...board, updatedAt: new Date().toISOString() });

function assertObject(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new BoardError("Noto'g'ri so'rov");
  }
}

function buildTask(input, board, base = {}) {
  assertObject(input);
  const src = { ...base, ...input };
  const title = cleanText(src.title, 200);
  if (!title) throw new BoardError("Vazifa nomini kiriting");
  if (!board.members.some((m) => m.id === src.assigneeId)) {
    throw new BoardError("Mas'ul xodimni tanlang");
  }
  if (!DATE_RE.test(src.deadline ?? "")) throw new BoardError("Deadline sanasini kiriting");
  const deadlineTime = typeof src.deadlineTime === "string" ? src.deadlineTime.trim() : "";
  if (deadlineTime && !TIME_RE.test(deadlineTime)) throw new BoardError("Deadline soatini to'g'ri kiriting (masalan 18:00)");

  const status = STATUSES.includes(src.status) ? src.status : "todo";
  let completedAt = null;
  if (status === "done") {
    // Admin keyinroq tasdiqlasa ham — yopilgan vaqt xodim "bajardim" degan payt hisoblanadi
    completedAt =
      base.status === "done" && base.completedAt ? base.completedAt : base.doneRequestedAt ?? new Date().toISOString();
  }

  // Xodim botda "Bajarildi" bosganda — admin tasdiqlashini kutadi (doneRequestedAt).
  // Holat o'zgarsa (tasdiqlansa yoki qaytarilsa) yoki doneRequested:false bo'lsa — tozalanadi.
  let doneRequestedAt = null;
  if (status !== "done") {
    if (input.doneRequested === true) doneRequestedAt = base.doneRequestedAt ?? new Date().toISOString();
    else if (input.doneRequested !== false && status === base.status && src.assigneeId === base.assigneeId) {
      doneRequestedAt = base.doneRequestedAt ?? null;
    }
  }

  // Admin qarori (hisobot uchun): kechikib bajarilgan vazifani "o'z vaqtida" deb hisoblash
  // yoki aksincha — izoh bilan. Faqat bajarilgan vazifalarda saqlanadi; qayta ochilsa tozalanadi.
  let resultOverride = null;
  let resultNote = "";
  let resultSetAt = null;
  if (status === "done") {
    resultOverride = RESULT_OVERRIDES.includes(src.resultOverride) ? src.resultOverride : null;
    resultNote = resultOverride ? cleanText(src.resultNote, 500) : "";
    if (resultOverride && !resultNote) throw new BoardError("Sababini izohda yozing");
    const changed = resultOverride !== (base.resultOverride ?? null) || resultNote !== (base.resultNote ?? "");
    resultSetAt = resultOverride ? (changed ? new Date().toISOString() : base.resultSetAt ?? new Date().toISOString()) : null;
  }

  // Bajarilgan vazifa qayta ishlashga qaytarilsa — tarixga yoziladi (sabab, eski yopilgan sana va deadline)
  let returns = Array.isArray(base.returns) ? base.returns : [];
  if (base.status === "done" && status !== "done") {
    returns = [
      ...returns,
      {
        at: new Date().toISOString(),
        reason: cleanText(input.returnReason, 500),
        completedAt: base.completedAt ?? null,
        deadlineBefore: base.deadline,
        deadlineAfter: src.deadline,
        timeBefore: base.deadlineTime ?? "",
        timeAfter: deadlineTime,
        resultOverride: base.resultOverride ?? null,
      },
    ].slice(-20);
  }

  return {
    id: base.id ?? uid(),
    title,
    description: cleanText(src.description, 2000),
    assigneeId: src.assigneeId,
    deadline: src.deadline,
    deadlineTime,
    priority: PRIORITIES.includes(src.priority) ? src.priority : "medium",
    status,
    createdAt: base.createdAt ?? new Date().toISOString(),
    completedAt,
    doneRequestedAt,
    resultOverride,
    resultNote,
    resultSetAt,
    returns,
  };
}

/**
 * Yangi vazifa. `assigneeIds` berilsa — har bir xodimga alohida (bir xil) vazifa yaratiladi:
 * har biri o'z holati, natijasi va hisoboti bilan, umumiy emas.
 */
export function addTask(board, input) {
  assertObject(input);
  const ids = Array.isArray(input.assigneeIds) ? [...new Set(input.assigneeIds)] : [input.assigneeId];
  if (ids.length === 0) throw new BoardError("Kamida bitta xodimni tanlang");
  if (ids.length > 30) throw new BoardError("Xodimlar soni juda ko'p");
  const { assigneeIds: _ids, ...rest } = input;
  const tasks = ids.map((assigneeId) => buildTask({ ...rest, assigneeId }, board));
  return touch({ ...board, tasks: [...board.tasks, ...tasks] });
}

export function updateTask(board, id, input) {
  const existing = board.tasks.find((t) => t.id === id);
  if (!existing) throw new BoardError("Vazifa topilmadi", 404);
  const task = buildTask(input, board, existing);
  return touch({ ...board, tasks: board.tasks.map((t) => (t.id === id ? task : t)) });
}

export function deleteTask(board, id) {
  if (!board.tasks.some((t) => t.id === id)) throw new BoardError("Vazifa topilmadi", 404);
  return touch({ ...board, tasks: board.tasks.filter((t) => t.id !== id) });
}

export function setMembers(board, list) {
  if (!Array.isArray(list) || list.length === 0) throw new BoardError("Kamida bitta xodim bo'lishi kerak");
  if (list.length > 30) throw new BoardError("Xodimlar soni juda ko'p");

  const members = list.map((m) => {
    assertObject(m);
    const name = cleanText(m.name, 60);
    if (!name) throw new BoardError("Xodim ismini kiriting");
    return {
      id: typeof m.id === "string" && m.id ? m.id : uid(),
      name,
      role: cleanText(m.role, 60),
    };
  });

  const keptIds = new Set(members.map((m) => m.id));
  for (const removed of board.members.filter((m) => !keptIds.has(m.id))) {
    if (board.tasks.some((t) => t.assigneeId === removed.id)) {
      throw new BoardError(
        `${removed.name}ga vazifalar biriktirilgan. Avval ularni boshqa xodimga o'tkazing yoki o'chiring.`
      );
    }
  }
  return touch({ ...board, members });
}
