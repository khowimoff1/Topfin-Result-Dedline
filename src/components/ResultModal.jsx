// Admin: bajarilgan vazifaning hisobotdagi natijasini qo'lda belgilash (izoh bilan).
// Masalan, muhim sabab bilan kechikkan vazifani "o'z vaqtida" deb hisoblash.
import { useState } from "react";
import Modal from "./Modal.jsx";
import { tashkentDate } from "../../shared/report.js";
import { formatDate } from "../utils.js";

const daysBetween = (from, to) => {
  const utc = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
};

const OPTIONS = [
  { value: "", icon: "🤖", label: "Avtomatik", hint: "deadline va yopilgan kunga qarab" },
  { value: "onTime", icon: "✅", label: "O'z vaqtida deb hisoblash", hint: "masalan, kechikish uzrli sabab bilan" },
  { value: "late", icon: "⏰", label: "Kechikkan deb hisoblash", hint: "masalan, ish sifatsiz yoki chala topshirilgan" },
];

export default function ResultModal({ task, memberName, onSave, onClose }) {
  const [choice, setChoice] = useState(task.overridden ? task.result : "");
  const [note, setNote] = useState(task.note || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const closedOn = task.completedAt ? tashkentDate(task.completedAt) : task.deadline;
  const lateDays = daysBetween(task.deadline, closedOn);
  const autoText =
    task.autoResult === "onTime"
      ? "✅ O'z vaqtida"
      : `⏰ Kechikib — ${lateDays} kun kechikdi`;

  async function submit(e) {
    e.preventDefault();
    if (choice && !note.trim()) return setError("Sababini izohda yozing — xodim va hisobotni ko'rganlar uni ko'radi.");
    setSaving(true);
    setError("");
    try {
      await onSave(choice ? { resultOverride: choice, resultNote: note.trim() } : { resultOverride: null, resultNote: "" });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="Hisobotdagi natija" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="result-task">
          <b>{task.title}</b>
          <span className="muted small">
            👤 {memberName} · 📅 Deadline: {formatDate(task.deadline)} · Yopildi: {formatDate(closedOn)}
          </span>
          <span className="small">
            Avtomatik natija: <b>{autoText}</b>
          </span>
        </div>

        <div className="result-options" role="radiogroup" aria-label="Natija">
          {OPTIONS.map((o) => (
            <label key={o.value || "auto"} className={`result-option ${choice === o.value ? "active" : ""}`}>
              <input type="radio" name="result" value={o.value} checked={choice === o.value} onChange={() => setChoice(o.value)} />
              <span>
                <b>
                  {o.icon} {o.label}
                </b>
                <small className="muted">{o.hint}</small>
              </span>
            </label>
          ))}
        </div>

        {choice && (
          <label>
            Izoh (sabab) *
            <textarea
              rows={3}
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Masalan: mijoz hujjatlarni kech yubordi, xodimning aybi yo'q"
              maxLength={500}
            />
          </label>
        )}

        {error && <p className="form-error">{error}</p>}

        <footer className="modal-foot">
          <span className="muted small">Xodimga Telegram orqali xabar boradi</span>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saqlanmoqda…" : "Saqlash"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
