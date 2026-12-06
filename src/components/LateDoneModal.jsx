// Admin kechikkan vazifani "bajarildi" deb yopayotganda so'raladi:
// hisobotda kechikkan bo'lib qolsinmi yoki uzrli sabab bilan "o'z vaqtida" deb hisoblansinmi — izoh bilan.
import { useState } from "react";
import Modal from "./Modal.jsx";
import { formatDate } from "../utils.js";

export default function LateDoneModal({ task, memberName, lateDays, onConfirm, onClose }) {
  const [choice, setChoice] = useState("late");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const text = note.trim();
    if (choice === "onTime" && !text) return setError("Uzrli sababni izohda yozing — xodim va hisobotni ko'rganlar uni ko'radi.");
    setSaving(true);
    setError("");
    try {
      // Kechikkan + izohsiz — avtomatik natija (qo'lda belgilash shart emas)
      await onConfirm(choice === "late" && !text ? {} : { resultOverride: choice, resultNote: text });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="⏰ Vazifa kechikib bajarilgan" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="result-task late-box">
          <b>{task.title}</b>
          <span className="muted small">
            👤 {memberName} · 📅 Deadline: {formatDate(task.deadline)}
          </span>
          <span className="small">
            Deadline'dan <b>{lateDays} kun</b> keyin bajarildi. Hisobotda qanday hisoblansin?
          </span>
        </div>

        <div className="result-options" role="radiogroup" aria-label="Natija">
          <label className={`result-option ${choice === "late" ? "active" : ""}`}>
            <input type="radio" name="result" checked={choice === "late"} onChange={() => setChoice("late")} />
            <span>
              <b>⏰ Kechikkan deb qolsin</b>
              <small className="muted">Hisobotda «kechikib bajarildi» bo'lib turadi. Izoh ixtiyoriy.</small>
            </span>
          </label>
          <label className={`result-option ${choice === "onTime" ? "active" : ""}`}>
            <input type="radio" name="result" checked={choice === "onTime"} onChange={() => setChoice("onTime")} />
            <span>
              <b>✅ O'z vaqtida deb hisoblash</b>
              <small className="muted">Kechikish uzrli sabab bilan — xodim «kechikkan»lar qatorida qolmaydi. Izoh majburiy.</small>
            </span>
          </label>
        </div>

        <label>
          {choice === "onTime" ? "Uzrli sabab (izoh) *" : "Izoh (ixtiyoriy)"}
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              choice === "onTime" ? "Masalan: mijoz hujjatlarni kech yubordi, xodimning aybi yo'q" : "Masalan: oldindan ogohlantirmagan"
            }
            maxLength={500}
          />
        </label>

        {error && <p className="form-error">{error}</p>}

        <footer className="modal-foot">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saqlanmoqda…" : "✅ Bajarildi deb yopish"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
