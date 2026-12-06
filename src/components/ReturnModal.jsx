// Admin: bajarilgan vazifada keyinroq xato topilsa — qayta ishlashga qaytarish.
// Deadline'ni saqlab qolish yoki yangisini belgilash mumkin; eski ma'lumotlar tarixda qoladi.
import { useState } from "react";
import Modal from "./Modal.jsx";
import { isPastDeadline, toISODate } from "../../shared/board.js";
import { formatDateTime, formatDeadline } from "../utils.js";

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

export default function ReturnModal({ task, memberName, onSave, onClose }) {
  const today = toISODate(new Date());
  const [reason, setReason] = useState("");
  const oldPassed = isPastDeadline(task);
  const [keepDeadline, setKeepDeadline] = useState(!oldPassed);
  const [deadline, setDeadline] = useState(task.deadline >= today ? task.deadline : inDays(2));
  const [time, setTime] = useState(task.deadlineTime ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const history = task.returns ?? [];

  async function submit(e) {
    e.preventDefault();
    if (!reason.trim()) return setError("Qanday xato topilganini yozing — xodim shu izohni ko'radi.");
    if (!keepDeadline && !deadline) return setError("Yangi deadline sanasini tanlang");
    setSaving(true);
    setError("");
    try {
      await onSave({
        status: "doing",
        returnReason: reason.trim(),
        deadline: keepDeadline ? task.deadline : deadline,
        deadlineTime: keepDeadline ? task.deadlineTime ?? "" : time,
      });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="↩️ Qayta ishlashga qaytarish" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="result-task">
          <b>{task.title}</b>
          <span className="muted small">
            👤 {memberName} · 📅 Deadline: {formatDeadline(task)}
            {task.completedAt && ` · ✅ Yopilgan: ${formatDateTime(task.completedAt)}`}
          </span>
          {history.length > 0 && <span className="small">↩️ Avval {history.length} marta qaytarilgan</span>}
        </div>

        <label>
          Qanday xato topildi? *
          <textarea
            rows={3}
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Masalan: aktdagi summalar bank ko'chirmasi bilan mos kelmadi"
            maxLength={500}
          />
        </label>

        <div className="result-options" role="radiogroup" aria-label="Deadline">
          <label className={`result-option ${keepDeadline ? "active" : ""}`}>
            <input type="radio" name="deadline" checked={keepDeadline} onChange={() => setKeepDeadline(true)} />
            <span>
              <b>📅 Eski deadline'ni saqlash — {formatDeadline(task)}</b>
              <small className="muted">
                {oldPassed
                  ? "Muddati o'tib ketgan — vazifa darhol «kechikkan» bo'lib ko'rinadi va hisobotda ham shunday hisoblanadi."
                  : "Sana o'zgarmaydi."}
              </small>
            </span>
          </label>
          <label className={`result-option ${!keepDeadline ? "active" : ""}`}>
            <input type="radio" name="deadline" checked={!keepDeadline} onChange={() => setKeepDeadline(false)} />
            <span>
              <b>🗓 Yangi deadline belgilash</b>
              <small className="muted">Xatoni tuzatish uchun yangi muddat beriladi.</small>
              {!keepDeadline && (
                <span className="date-time return-date">
                  <input type="date" value={deadline} min={today} onChange={(e) => setDeadline(e.target.value)} aria-label="Yangi deadline sanasi" />
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Soat (ixtiyoriy)" title="Soat — ixtiyoriy" />
                </span>
              )}
            </span>
          </label>
        </div>

        {history.length > 0 && (
          <details className="return-history">
            <summary>Qaytarishlar tarixi ({history.length})</summary>
            <ReturnHistory returns={history} />
          </details>
        )}

        {error && <p className="form-error">{error}</p>}

        <p className="muted small">Vazifa «Jarayonda» holatiga o'tadi, xodimga Telegram orqali sabab bilan xabar boradi.</p>

        <footer className="modal-foot">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saqlanmoqda…" : "↩️ Qaytarish"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

const fmtReturn = (deadline, time) => formatDeadline({ deadline, deadlineTime: time });

/** Vazifa necha marta, qachon va nima sababdan qaytarilgani. */
export function ReturnHistory({ returns }) {
  return (
    <ol className="return-list">
      {[...returns].reverse().map((r, i) => (
        <li key={r.at + i}>
          <span className="small">
            <b>{formatDateTime(r.at)}</b>
            {r.reason ? ` — ${r.reason}` : " — sababsiz"}
          </span>
          <span className="muted small">
            {r.completedAt && `Avval yopilgan: ${formatDateTime(r.completedAt)} · `}
            {r.deadlineAfter && (r.deadlineAfter !== r.deadlineBefore || (r.timeAfter ?? "") !== (r.timeBefore ?? ""))
              ? `Deadline: ${fmtReturn(r.deadlineBefore, r.timeBefore)} → ${fmtReturn(r.deadlineAfter, r.timeAfter)}`
              : `Deadline o'zgarmagan: ${fmtReturn(r.deadlineBefore, r.timeBefore)}`}
          </span>
        </li>
      ))}
    </ol>
  );
}
