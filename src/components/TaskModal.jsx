import { useState } from "react";
import Modal from "./Modal.jsx";
import { ReturnHistory } from "./ReturnModal.jsx";
import { toISODate } from "../../shared/board.js";
import { PRIORITY_LABELS, STATUS_LABELS, memberColor } from "../utils.js";

// Tez tanlash: "" — soatsiz (kun oxirigacha)
const TIME_PRESETS = ["", "10:00", "13:00", "18:00"];

function emptyTask(members, assigneeId) {
  const inAWeek = new Date();
  inAWeek.setDate(inAWeek.getDate() + 7);
  return {
    title: "",
    description: "",
    assigneeId: assigneeId ?? members[0]?.id ?? "",
    // Yangi vazifani bir nechta xodimga berish mumkin — har biriga alohida nusxa yaratiladi
    assigneeIds: [assigneeId ?? members[0]?.id].filter(Boolean),
    deadline: toISODate(inAWeek),
    deadlineTime: "",
    priority: "medium",
    status: "todo",
  };
}

export default function TaskModal({ task, members, defaultAssignee, readOnly, onSave, onDelete, onReturn, onClose }) {
  const isNew = !task?.id;
  const wasDone = task?.status === "done";
  const history = task?.returns ?? [];
  const [form, setForm] = useState(() => (isNew ? emptyTask(members, defaultAssignee) : { ...task }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const picked = form.assigneeIds ?? [];
  const allPicked = members.length > 0 && picked.length === members.length;
  const togglePick = (id) =>
    setForm((f) => {
      const ids = f.assigneeIds.includes(id) ? f.assigneeIds.filter((x) => x !== id) : [...f.assigneeIds, id];
      // Tanlash tartibi emas, ro'yxatdagi tartib saqlanadi
      return { ...f, assigneeIds: members.map((m) => m.id).filter((x) => ids.includes(x)) };
    });
  const toggleAll = () => setForm((f) => ({ ...f, assigneeIds: allPicked ? [] : members.map((m) => m.id) }));

  async function submit(e) {
    e.preventDefault();
    if (!form.title.trim()) return setError("Vazifa nomini kiriting");
    if (isNew && picked.length === 0) return setError("Kamida bitta mas'ul xodimni tanlang");
    if (wasDone && form.status !== "done" && onReturn) {
      return setError("Bajarilgan vazifani qaytarish uchun pastdagi «↩️ Qayta ishlashga qaytarish» tugmasini bosing — sabab va deadline so'raladi.");
    }
    setSaving(true);
    setError("");
    try {
      await onSave(isNew ? { ...form, assigneeId: picked[0] } : form);
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const prioritySelect = (
    <label>
      Muhimlik
      <select value={form.priority} onChange={set("priority")}>
        {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <Modal title={readOnly ? "Vazifa" : isNew ? "Yangi vazifa" : "Vazifani tahrirlash"} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <fieldset className="fields" disabled={readOnly}>
        <label>
          Vazifa nomi *
          <input autoFocus value={form.title} onChange={set("title")} placeholder="Masalan: Hisobotni topshirish" maxLength={200} />
        </label>

        <label>
          Izoh
          <textarea rows={3} value={form.description} onChange={set("description")} placeholder="Qo'shimcha ma'lumot (ixtiyoriy)" maxLength={2000} />
        </label>

        {isNew && (
          <div className="field">
            <span className="field-head">
              Mas'ul xodim(lar) *
              <button type="button" className="link-btn" onClick={toggleAll}>
                {allPicked ? "Tanlovni tozalash" : "Hammasini tanlash"}
              </button>
            </span>
            <div className="member-picks" role="group" aria-label="Mas'ul xodimlar">
              {members.map((m, i) => {
                const on = picked.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={on}
                    className={`member-pick ${on ? "active" : ""}`}
                    onClick={() => togglePick(m.id)}
                  >
                    <span className="pick-dot" style={{ background: memberColor(i) }} aria-hidden="true">
                      {on ? "✓" : ""}
                    </span>
                    {m.name}
                  </button>
                );
              })}
            </div>
            {picked.length > 1 && (
              <small className="pick-note">
                {picked.length} ta xodimga <b>alohida</b> vazifa yaratiladi — har biri o'zi bajaradi va hisobotda alohida hisoblanadi.
              </small>
            )}
          </div>
        )}

        <div className="form-row">
          {!isNew && (
            <label>
              Mas'ul xodim *
              <select value={form.assigneeId} onChange={set("assigneeId")}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="field">
            <span>Deadline *</span>
            <div className="date-time">
              <input type="date" value={form.deadline} onChange={set("deadline")} required aria-label="Deadline sanasi" />
              <input
                type="time"
                value={form.deadlineTime ?? ""}
                onChange={set("deadlineTime")}
                aria-label="Deadline soati (ixtiyoriy)"
                title="Soat — ixtiyoriy. Bo'sh qolsa, kun oxirigacha."
              />
            </div>
            <div className="time-chips">
              {TIME_PRESETS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`time-chip ${(form.deadlineTime ?? "") === t ? "active" : ""}`}
                  onClick={() => setForm((f) => ({ ...f, deadlineTime: t }))}
                >
                  {t || "Kun oxiri"}
                </button>
              ))}
            </div>
          </div>
          {isNew && prioritySelect}
        </div>

        <div className="form-row">
          {!isNew && prioritySelect}
          <label>
            Holat
            <select value={form.status} onChange={set("status")}>
              {Object.entries(STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>

        </fieldset>

        {history.length > 0 && (
          <details className="return-history">
            <summary>↩️ Qayta ishlashga qaytarilgan: {history.length} marta</summary>
            <ReturnHistory returns={history} />
          </details>
        )}

        {error && <p className="form-error">{error}</p>}

        {readOnly ? (
          <footer className="modal-foot">
            <span className="spacer" />
            <button type="button" className="btn" onClick={onClose}>
              Yopish
            </button>
          </footer>
        ) : (
        <footer className="modal-foot">
          {!isNew && (
            <button type="button" className="btn btn-danger-ghost" onClick={() => onDelete(task)}>
              O'chirish
            </button>
          )}
          {wasDone && onReturn && (
            <button type="button" className="btn" onClick={() => onReturn(task)}>
              ↩️ Qayta ishlashga qaytarish
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saqlanmoqda…" : "Saqlash"}
          </button>
        </footer>
        )}
      </form>
    </Modal>
  );
}
