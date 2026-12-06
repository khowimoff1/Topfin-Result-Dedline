import { PRIORITY_LABELS, STATUS_LABELS, deadlineInfo, formatDate } from "../utils.js";

export default function TaskCard({ task, canEdit, onEdit, onToggleDone, onDelete, onReview }) {
  const info = deadlineInfo(task);
  const done = task.status === "done";

  return (
    <article className={`task-card level-${info.level}`} onClick={() => onEdit(task)}>
      <div className="task-top">
        <button
          className={`check ${done ? "checked" : ""}`}
          disabled={!canEdit}
          title={done ? "Qayta ishlashga qaytarish (xato topilgan bo'lsa)" : "Bajarildi deb belgilash"}
          aria-label={done ? "Qayta ishlashga qaytarish" : "Bajarildi deb belgilash"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone(task);
          }}
        >
          {done ? "✓" : ""}
        </button>
        <h3 className={done ? "struck" : ""}>{task.title}</h3>
        {canEdit && (
        <button
          className="icon-btn danger"
          title="O'chirish"
          aria-label="O'chirish"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(task);
          }}
        >
          ✕
        </button>
        )}
      </div>

      {task.description && <p className="task-desc">{task.description}</p>}

      <div className="task-meta">
        <span className={`badge badge-${info.level}`}>{info.label}</span>
        <span className="muted">📅 {formatDate(task.deadline)}</span>
      </div>
      <div className="task-meta">
        <span className={`prio prio-${task.priority}`}>{PRIORITY_LABELS[task.priority]}</span>
        {!done && !task.doneRequestedAt && <span className={`status status-${task.status}`}>{STATUS_LABELS[task.status]}</span>}
      </div>

      {task.returns?.length > 0 && !done && (
        <p className="returned-note" title={task.returns.at(-1).reason || ""}>
          ↩️ Qaytarilgan{task.returns.length > 1 ? ` (${task.returns.length} marta)` : ""}
          {task.returns.at(-1).reason && `: ${task.returns.at(-1).reason}`}
        </p>
      )}

      {task.doneRequestedAt && (
        <div className="review-box" onClick={(e) => e.stopPropagation()}>
          <span className="review-text">
            ⏳ Xodim «bajardim» dedi{canEdit ? " — rostdan bajarildimi?" : ", admin tasdig'i kutilmoqda"}
          </span>
          {canEdit && (
            <span className="review-actions">
              <button className="btn btn-sm btn-success" onClick={() => onReview(task, true)}>
                ✅ Tasdiqlash
              </button>
              <button className="btn btn-sm" onClick={() => onReview(task, false)}>
                ↩️ Qaytarish
              </button>
            </span>
          )}
        </div>
      )}
    </article>
  );
}
