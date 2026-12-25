import React, { useState } from 'react';
import { Check, CheckSquare, ChevronDown, ChevronUp, Clock, Square } from 'lucide-react';
import { formatDateTime } from '../utils/format';
import type { DailyTaskItem, TaskCompletionRecord } from '@shared/types';

export function DailyTasksCard({
  tasks,
  taskCompletions = [],
  canEdit = true,
  timeZone,
  showPileName = false,
  onToggleTask,
  onOpenPile,
}: {
  tasks: DailyTaskItem[];
  taskCompletions?: TaskCompletionRecord[];
  canEdit?: boolean;
  timeZone?: string;
  showPileName?: boolean;
  onToggleTask: (task: DailyTaskItem, completionId?: string) => Promise<void>;
  onOpenPile?: (pileId: string) => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const todayPrefix = new Date().toISOString().slice(0, 10);

  async function handleToggle(task: DailyTaskItem) {
    if (!canEdit || busyKey) return;
    setBusyKey(task.id);
    try {
      const todayMatch = taskCompletions.find(
        (c) =>
          c.pileId === task.pileId &&
          c.taskKey === task.taskKey &&
          c.completedAt.startsWith(todayPrefix)
      );
      await onToggleTask(task, task.completedToday ? todayMatch?.id : undefined);
    } finally {
      setBusyKey(null);
    }
  }

  const completedCount = tasks.filter((t) => t.completedToday).length;

  return (
    <section className="card form-stack" style={{ gap: 12 }} aria-labelledby="daily-tasks-heading">
      <div className="row-between">
        <div>
          <span className="section-eyebrow">
            <CheckSquare size={13} /> Today&apos;s Compost Tasks
          </span>
          <h3 id="daily-tasks-heading" style={{ margin: '2px 0 0', fontSize: '1.15rem' }}>
            What to do today
          </h3>
        </div>
        {tasks.length > 0 && (
          <span className="pill pill-manual mono">
            {completedCount}/{tasks.length} done
          </span>
        )}
      </div>

      {tasks.length > 0 && (
        <div className="progress-bar-bg" style={{ height: 7 }} aria-hidden="true">
          <div
            className="progress-bar-fill"
            style={{ width: `${Math.round((completedCount / tasks.length) * 100)}%` }}
          />
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="card-subtle" style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
          No urgent tasks right now. Log a check when you next visit your compost.
        </div>
      ) : (
        <div className="form-stack" style={{ gap: 8 }}>
          {tasks.map((task) => {
            const isBusy = busyKey === task.id;
            return (
              <div
                key={task.id}
                className={`task-row ${task.completedToday ? 'done' : ''} ${
                  task.priority === 'high' && !task.completedToday ? 'priority-high' : ''
                }`}
              >
                <button
                  type="button"
                  className="task-check-btn"
                  disabled={!canEdit || isBusy}
                  onClick={() => handleToggle(task)}
                  aria-pressed={task.completedToday}
                  aria-label={`${task.completedToday ? 'Unmark' : 'Mark'} "${task.title}" completed`}
                >
                  {task.completedToday ? (
                    <span className="task-box checked">
                      <Check size={15} />
                    </span>
                  ) : (
                    <span className="task-box">
                      <Square size={15} style={{ opacity: 0 }} />
                    </span>
                  )}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <span className={`task-title ${task.completedToday ? 'strike' : ''}`}>
                      {task.title}
                    </span>
                    {task.priority === 'high' && !task.completedToday && (
                      <span className="pill pill-attention" style={{ fontSize: '0.7rem' }}>
                        Priority
                      </span>
                    )}
                    {showPileName && onOpenPile && (
                      <button
                        type="button"
                        className="pill pill-neutral"
                        style={{ cursor: 'pointer', fontSize: '0.72rem' }}
                        onClick={() => onOpenPile(task.pileId)}
                      >
                        {task.pileName}
                      </button>
                    )}
                  </div>
                  <div className="field-hint" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                    {task.reason}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {taskCompletions.length > 0 && (
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
          >
            <Clock size={14} />
            {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            Completed history ({taskCompletions.length})
          </button>
          {showHistory && (
            <div className="form-stack" style={{ gap: 6, marginTop: 10 }}>
              {taskCompletions.slice(0, 8).map((c) => (
                <div
                  key={c.id}
                  className="card-subtle row-between"
                  style={{ padding: '8px 12px', fontSize: '0.84rem' }}
                >
                  <span>
                    <strong>{c.taskTitle}</strong>
                    {c.pileName ? ` · ${c.pileName}` : ''}
                  </span>
                  <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                    {formatDateTime(c.completedAt, timeZone)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
