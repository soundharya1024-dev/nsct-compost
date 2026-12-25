import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Calculator,
  Camera,
  Check,
  ClipboardPlus,
  Cpu,
  Download,
  Edit3,
  FileText,
  History,
  MessageSquare,
  MoreVertical,
  Settings2,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { api, type PileDetailResponse } from '../api';
import { StageAssessmentCard } from './StageAssessmentCard';
import { CompostJourneyBar } from './CompostJourneyBar';
import { DailyTasksCard } from './DailyTasksCard';
import { CompostAssistantPanel } from './CompostAssistantPanel';
import { ManualCheckModal } from './ManualCheckModal';
import { ActionLogModal } from './ActionLogModal';
import { ChartsPanel } from './ChartsPanel';
import { SensorsPanel } from './SensorsPanel';
import { PileModal } from './SitePileModals';
import {
  ACTION_LABELS,
  APPEARANCE_LABELS,
  formatDateTime,
  methodLabel,
  MOISTURE_LABELS,
  SMELL_LABELS,
} from '../utils/format';
import { formatTempExact } from '@shared/stageEngine';
import type { ActionRecord, CheckRecord, DailyTaskItem, User } from '@shared/types';

export function PileWorkspace({
  pileId,
  user,
  onBack,
  onOpenGlossary,
  onOpenCalculator,
  onNotify,
  onSitesChanged,
}: {
  pileId: string;
  user: User;
  onBack: () => void;
  onOpenGlossary: (term?: string) => void;
  onOpenCalculator?: (pileId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  onSitesChanged: () => void;
}) {
  const [detail, setDetail] = useState<PileDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'overview' | 'charts' | 'assistant' | 'sensors' | 'reminders'>('overview');
  const [menuOpen, setMenuOpen] = useState(false);

  const [showCheckModal, setShowCheckModal] = useState(false);
  const [editingCheck, setEditingCheck] = useState<CheckRecord | undefined>(undefined);
  const [showActionModal, setShowActionModal] = useState(false);
  const [editingAction, setEditingAction] = useState<ActionRecord | undefined>(undefined);
  const [showEditPile, setShowEditPile] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; label: string; date: string } | null>(null);

  const [remTitle, setRemTitle] = useState('');
  const [remFocus, setRemFocus] = useState<
    'general_check' | 'temperature' | 'moisture' | 'smell' | 'appearance'
  >('general_check');
  const [remDays, setRemDays] = useState('3');

  async function loadDetail() {
    setLoading(true);
    setError('');
    try {
      const res = await api.getPileDetail(pileId);
      setDetail(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDetail();
  }, [pileId]);

  const timeline = useMemo(() => {
    if (!detail) return [];
    const items: Array<
      | { kind: 'check'; time: string; record: CheckRecord }
      | { kind: 'action'; time: string; record: ActionRecord }
      | { kind: 'sensor'; time: string; record: PileDetailResponse['sensorReadings'][number] }
    > = [
      ...detail.checks.map((c) => ({ kind: 'check' as const, time: c.observedAt, record: c })),
      ...detail.actions.map((a) => ({ kind: 'action' as const, time: a.performedAt, record: a })),
      ...detail.sensorReadings.map((s) => ({
        kind: 'sensor' as const,
        time: s.recordedAt,
        record: s,
      })),
    ];
    return items.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  }, [detail]);

  const progressPhotos = useMemo(() => {
    if (!detail) return [];
    const list: Array<{ id: string; url: string; date: string; label: string }> = [];
    if (detail.pile.coverPhotoUrl) {
      list.push({
        id: 'cover',
        url: detail.pile.coverPhotoUrl,
        date: detail.pile.startDate,
        label: 'Start / Cover',
      });
    }
    const oldestFirst = [...detail.checks].sort(
      (a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt)
    );
    for (const c of oldestFirst) {
      const dateStr = formatDateTime(c.observedAt, detail.site.timeZone);
      c.appearancePhotoUrls.forEach((url, idx) => {
        list.push({
          id: `${c.id}_app_${idx}`,
          url,
          date: dateStr,
          label: c.appearance ? APPEARANCE_LABELS[c.appearance] : 'Check photo',
        });
      });
      if (c.phPhotoUrl) {
        list.push({
          id: `${c.id}_ph`,
          url: c.phPhotoUrl,
          date: dateStr,
          label: c.phKitColorLabel ? `pH: ${c.phKitColorLabel}` : 'pH test photo',
        });
      }
    }
    return list;
  }, [detail]);

  if (loading && !detail) {
    return <div className="card">Loading...</div>;
  }

  if (error || !detail) {
    return (
      <div className="card form-stack">
        <div className="callout callout-caution">{error || 'Could not load pile.'}</div>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>
    );
  }

  const {
    pile,
    site,
    checks,
    sensors,
    sensorReadings,
    reminders,
    assessment,
    analysis,
    alerts,
    taskCompletions,
    applicableRules,
  } = detail;
  const canEdit = site.role === 'owner' || site.role === 'editor';
  const freshSensors = sensorReadings.filter(
    (s) => !s.isStale && s.connectionStatus !== 'disconnected' && s.dataQuality !== 'invalid'
  );
  const staleSensors = sensorReadings.filter(
    (s) => s.isStale || s.connectionStatus === 'disconnected' || s.dataQuality === 'invalid'
  );

  async function handleToggleTask(task: DailyTaskItem, existingCompletionId?: string) {
    if (existingCompletionId) {
      const res = await api.uncompleteTask(existingCompletionId);
      setDetail(res.detail);
      onNotify(`Unmarked "${task.title}".`);
    } else {
      const res = await api.completeTask(pile.id, {
        taskKey: task.taskKey,
        taskTitle: task.title,
      });
      setDetail(res.detail);
      onNotify(`Completed "${task.title}".`);
    }
    onSitesChanged();
  }

  async function handleDeleteCheck(id: string) {
    const res = await api.deleteCheck(id);
    setDetail(res.detail);
    onNotify('Check deleted.');
    onSitesChanged();
  }

  async function handleDeleteAction(id: string) {
    const res = await api.deleteAction(id);
    setDetail(res.detail);
    onNotify('Action deleted.');
    onSitesChanged();
  }

  async function handleAddPileReminder(e: React.FormEvent) {
    e.preventDefault();
    await api.createReminder(pile.id, {
      focus: remFocus,
      title: remTitle.trim() || `Check ${remFocus.replace(/_/g, ' ')}`,
      cadenceDays: Number(remDays || 3),
    });
    setRemTitle('');
    await loadDetail();
    onNotify('Reminder saved.');
  }

  return (
    <div className="form-stack" style={{ gap: 16 }}>
      {/* Clean Pile Header Bar with Primary CTAs on Desktop & Mobile */}
      <div className="row-between" style={{ gap: 14 }}>
        <div className="row-wrap" style={{ gap: 12, minWidth: 0, flexWrap: 'nowrap' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={onBack}
            aria-label="Back to all piles"
          >
            <ArrowLeft size={20} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="row-wrap" style={{ gap: 8, marginBottom: 2 }}>
              <span className="pill pill-manual">{methodLabel(pile.method)}</span>
              <span className="field-hint">{site.name}</span>
            </div>
            <h1 style={{ margin: 0, fontSize: '1.55rem' }}>{pile.name}</h1>
          </div>
        </div>

        <div className="row-wrap" style={{ gap: 8 }}>
          {canEdit && (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingCheck(undefined);
                  setShowCheckModal(true);
                }}
              >
                <ClipboardPlus size={18} /> Log Check
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  setEditingAction(undefined);
                  setShowActionModal(true);
                }}
              >
                <Wrench size={17} /> Log Action
              </button>
              {onOpenCalculator && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onOpenCalculator(pile.id)}
                >
                  <Calculator size={16} /> Calculate
                </button>
              )}
            </>
          )}

          <div className="menu-wrap">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Pile options and exports"
              aria-expanded={menuOpen}
            >
              <MoreVertical size={20} />
            </button>
            {menuOpen && (
              <div className="menu-dropdown" role="menu">
                {canEdit && (
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowEditPile(true);
                    }}
                  >
                    <Settings2 size={16} /> Edit Pile / Method
                  </button>
                )}
                <a
                  className="menu-item"
                  href={`/api/export/pdf?pileId=${encodeURIComponent(pile.id)}`}
                  download
                  onClick={() => setMenuOpen(false)}
                >
                  <FileText size={16} /> Download PDF
                </a>
                <a
                  className="menu-item"
                  href={`/api/export/csv?pileId=${encodeURIComponent(pile.id)}`}
                  download
                  onClick={() => setMenuOpen(false)}
                >
                  <Download size={16} /> Download CSV
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3-Level Simple / Detailed / Expert View (Observed Readings + Health + Readiness) */}
      <StageAssessmentCard
        pile={pile}
        timeZone={site.timeZone}
        latestCheck={checks[0]}
        freshSensors={freshSensors}
        staleSensors={staleSensors}
        sensors={sensors}
        assessment={assessment}
        analysis={analysis}
        onOpenGlossary={onOpenGlossary}
      />

      {/* Visual Composting Journey Stepper (Method-Aware) */}
      <CompostJourneyBar journey={analysis.journey} />

      {/* Clean 5-Segment Switcher */}
      <div className="tabs" role="tablist" aria-label="Pile sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className={`tab-btn ${tab === 'overview' ? 'active' : ''}`}
          onClick={() => setTab('overview')}
        >
          <History size={15} /> Tasks &amp; Log
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'charts'}
          className={`tab-btn ${tab === 'charts' ? 'active' : ''}`}
          onClick={() => setTab('charts')}
        >
          <BarChart3 size={15} /> Charts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'assistant'}
          className={`tab-btn ${tab === 'assistant' ? 'active' : ''}`}
          onClick={() => setTab('assistant')}
        >
          <MessageSquare size={15} /> Assistant
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sensors'}
          className={`tab-btn ${tab === 'sensors' ? 'active' : ''}`}
          onClick={() => setTab('sensors')}
        >
          <Cpu size={15} /> Sensors
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'reminders'}
          className={`tab-btn ${tab === 'reminders' ? 'active' : ''}`}
          onClick={() => setTab('reminders')}
        >
          <Bell size={15} /> Alerts
          {alerts.length > 0 && <span className="nav-dot-badge">{alerts.length}</span>}
        </button>
      </div>

      {/* TAB: TASKS & LOG / TIMELINE */}
      {tab === 'overview' && (
        <section className="form-stack" style={{ gap: 14 }} aria-label="Pile tasks and history">
          <DailyTasksCard
            tasks={analysis.dailyTasks}
            taskCompletions={taskCompletions}
            canEdit={canEdit}
            timeZone={site.timeZone}
            onToggleTask={handleToggleTask}
          />
          {/* Before & After Photo Progress Strip */}
          {progressPhotos.length > 0 && (
            <div className="card" style={{ padding: 16 }}>
              <div className="row-between" style={{ marginBottom: 10 }}>
                <span className="section-eyebrow">
                  <Camera size={14} /> Before &amp; After Progress Photos ({progressPhotos.length})
                </span>
                <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                  Oldest → Latest
                </span>
              </div>
              <div className="photo-strip">
                {progressPhotos.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    className="photo-card-btn"
                    onClick={() => setLightboxPhoto(p)}
                  >
                    <img src={p.url} alt={`${p.label} (${p.date})`} className="photo-card-img" />
                    <div style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                      {idx === 0 && progressPhotos.length > 1
                        ? 'Before'
                        : idx === progressPhotos.length - 1 && progressPhotos.length > 1
                          ? 'Latest'
                          : p.label}
                    </div>
                    <div
                      className="field-hint"
                      style={{
                        fontSize: '0.72rem',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {p.date}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="timeline">
          {timeline.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              <p className="field-hint" style={{ margin: 0 }}>
                No history yet. Tap <strong>+ Check</strong> above to add your first entry.
              </p>
            </div>
          ) : (
            timeline.map((item) => {
              if (item.kind === 'check') {
                const c = item.record;
                return (
                  <article key={`c_${c.id}`} className="timeline-item">
                    <div className="row-between">
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="pill pill-manual">
                          <UserCheck size={12} /> Check
                        </span>
                        {c.isEdited && <span className="pill pill-edited">Edited</span>}
                        <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                          {formatDateTime(c.observedAt, site.timeZone)}
                        </span>
                      </div>
                      {canEdit && (
                        <div className="row-wrap" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ minHeight: 32, padding: '4px 10px' }}
                            onClick={() => {
                              setEditingCheck(c);
                              setShowCheckModal(true);
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ minHeight: 32, padding: '4px 8px' }}
                            onClick={() => handleDeleteCheck(c.id)}
                            aria-label="Delete check"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="row-wrap" style={{ fontSize: '0.88rem', gap: 10 }}>
                      {c.temperatureReadings.length > 0 && (
                        <span className="mono">
                          <strong>{c.temperatureReadings.map(formatTempExact).join(', ')}</strong>
                        </span>
                      )}
                      {c.moistureLevel !== 'not_checked' && (
                        <span>{MOISTURE_LABELS[c.moistureLevel]}</span>
                      )}
                      {c.smell !== 'not_checked' && <span>· {SMELL_LABELS[c.smell]}</span>}
                      {c.appearance && <span>· {APPEARANCE_LABELS[c.appearance]}</span>}
                      {c.phTestMethod !== 'not_tested' && (
                        <span className="mono">
                          · pH {c.phValue != null ? c.phValue : c.phKitColorLabel || 'tested'}
                        </span>
                      )}
                      {c.cnRatio != null && <span className="mono">· C:N {c.cnRatio}:1</span>}
                      {c.oxygenPercent != null && <span className="mono">· O₂ {c.oxygenPercent}%</span>}
                      {c.ecMsCm != null && <span className="mono">· EC {c.ecMsCm} mS/cm</span>}
                      {c.organicMatterPercent != null && (
                        <span className="mono">· OM {c.organicMatterPercent}%</span>
                      )}
                    </div>
                    {c.notes && (
                      <div className="field-hint" style={{ color: 'var(--ink-secondary)' }}>
                        {c.notes}
                      </div>
                    )}
                  </article>
                );
              }

              if (item.kind === 'action') {
                const a = item.record;
                return (
                  <article key={`a_${a.id}`} className="timeline-item kind-action">
                    <div className="row-between">
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="pill pill-attention">
                          <Wrench size={12} /> {ACTION_LABELS[a.actionType]}
                        </span>
                        {a.isEdited && <span className="pill pill-edited">Edited</span>}
                        <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                          {formatDateTime(a.performedAt, site.timeZone)}
                        </span>
                      </div>
                      {canEdit && (
                        <div className="row-wrap" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ minHeight: 32, padding: '4px 10px' }}
                            onClick={() => {
                              setEditingAction(a);
                              setShowActionModal(true);
                            }}
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ minHeight: 32, padding: '4px 8px' }}
                            onClick={() => handleDeleteAction(a.id)}
                            aria-label="Delete action"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                    {(a.amount || a.notes) && (
                      <div style={{ fontSize: '0.88rem' }}>
                        {a.amount ? <strong>{a.amount}</strong> : null}
                        {a.amount && a.notes ? ' — ' : ''}
                        {a.notes}
                      </div>
                    )}
                  </article>
                );
              }

              const sr = item.record;
              return (
                <article key={`s_${sr.id}`} className="timeline-item kind-sensor">
                  <div className="row-between">
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <span className="pill pill-sensor">
                        <Cpu size={12} /> Sensor
                      </span>
                      {sr.isStale && <span className="pill pill-stale">Stale</span>}
                      <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                        {formatDateTime(sr.recordedAt, site.timeZone)}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.88rem' }}>
                    <strong className="mono">
                      {sr.value}
                      {sr.unit}
                    </strong>{' '}
                    · {sr.deviceName} ({sr.probeLocation})
                  </div>
                </article>
              );
            })
          )}
          </div>
        </section>
      )}

      {/* TAB: CHARTS */}
      {tab === 'charts' && (
        <ChartsPanel
          pile={pile}
          timeZone={site.timeZone}
          checks={checks}
          sensorReadings={sensorReadings}
          applicableRules={applicableRules}
          preferredUnit={user.preferredTempUnit}
          healthHistory={analysis.healthHistory}
        />
      )}

      {/* TAB: PERSONAL COMPOST ASSISTANT */}
      {tab === 'assistant' && (
        <CompostAssistantPanel
          piles={[{ id: pile.id, name: pile.name, method: pile.method }]}
          defaultPileId={pile.id}
        />
      )}

      {/* TAB: SENSORS */}
      {tab === 'sensors' && (
        <SensorsPanel
          pile={pile}
          timeZone={site.timeZone}
          canEdit={canEdit}
          sensors={sensors}
          sensorReadings={sensorReadings}
          onChanged={(nextDetail) => {
            if (nextDetail) setDetail(nextDetail);
            else loadDetail();
            onSitesChanged();
          }}
          onOpenGlossary={onOpenGlossary}
        />
      )}

      {/* TAB: SMART ALERTS & REMINDERS */}
      {tab === 'reminders' && (
        <div className="form-stack" style={{ gap: 16 }}>
          <section className="card form-stack" style={{ gap: 12 }}>
            <h3 style={{ margin: 0 }}>Smart Alerts for {pile.name} ({alerts.length})</h3>
            {alerts.length === 0 ? (
              <div className="card-subtle field-hint">
                No active smart alerts for this batch right now.
              </div>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  className={`callout ${
                    a.urgency === 'High'
                      ? 'callout-caution'
                      : a.urgency === 'Medium'
                        ? 'callout-attention'
                        : 'callout-info'
                  }`}
                >
                  <AlertTriangle size={19} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div className="row-between">
                      <strong>{a.title}</strong>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span
                          className={`pill ${
                            a.urgency === 'High'
                              ? 'pill-caution'
                              : a.urgency === 'Medium'
                                ? 'pill-attention'
                                : 'pill-neutral'
                          }`}
                        >
                          Urgency: {a.urgency}
                        </span>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          style={{ minHeight: 32, padding: '4px 10px' }}
                          onClick={async () => {
                            await api.acknowledgeAlert(a.fingerprint);
                            loadDetail();
                            onSitesChanged();
                          }}
                        >
                          <Check size={14} /> Acknowledge
                        </button>
                      </div>
                    </div>
                    <div className="smart-alert-grid" style={{ marginTop: 8 }}>
                      <div>
                        <span className="mini-stat-label">What happened?</span>
                        <div style={{ fontSize: '0.88rem' }}>{a.whatHappened}</div>
                      </div>
                      <div>
                        <span className="mini-stat-label">Why is it important?</span>
                        <div style={{ fontSize: '0.88rem' }}>{a.whyImportant}</div>
                      </div>
                      <div>
                        <span className="mini-stat-label">What should I do?</span>
                        <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>{a.whatToDo}</div>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>

          <div className="card form-stack">
            <h3 style={{ margin: 0 }}>Check Reminders</h3>
          {canEdit && (
            <form onSubmit={handleAddPileReminder} className="form-stack" style={{ gap: 10 }}>
              <div className="grid-2">
                <select
                  className="select"
                  value={remFocus}
                  onChange={(e) => setRemFocus(e.target.value as typeof remFocus)}
                  aria-label="Reminder focus"
                >
                  <option value="general_check">Full check</option>
                  <option value="temperature">Temperature</option>
                  <option value="moisture">Moisture</option>
                  <option value="smell">Smell</option>
                  <option value="appearance">Texture</option>
                </select>
                <input
                  type="number"
                  min="1"
                  max="180"
                  className="input mono"
                  value={remDays}
                  onChange={(e) => setRemDays(e.target.value)}
                  placeholder="Every N days"
                  aria-label="Every N days"
                />
              </div>
              <div className="row-wrap">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Reminder title (e.g., Check moisture)"
                />
                <button type="submit" className="btn btn-primary">
                  Add
                </button>
              </div>
            </form>
          )}
          {reminders.length === 0 ? (
            <p className="field-hint" style={{ margin: 0 }}>
              No reminders yet.
            </p>
          ) : (
            reminders.map((r) => (
              <div key={r.id} className="card-subtle row-between">
                <div>
                  <strong>{r.title}</strong>
                  <div className="field-hint">
                    Every {r.cadenceDays}d {!r.enabled ? '· Off' : ''}
                  </div>
                </div>
                {canEdit && (
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        await api.updateReminder(r.id, { enabled: !r.enabled });
                        loadDetail();
                      }}
                    >
                      {r.enabled ? 'Off' : 'On'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        await api.deleteReminder(r.id);
                        loadDetail();
                      }}
                      aria-label={`Delete ${r.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {/* Modals */}
      {showCheckModal && (
        <ManualCheckModal
          pile={pile}
          applicableRules={applicableRules}
          preferredUnit={user.preferredTempUnit}
          initialCheck={editingCheck}
          onClose={() => {
            setShowCheckModal(false);
            setEditingCheck(undefined);
          }}
          onSaved={(updatedDetail) => {
            setDetail(updatedDetail);
            setShowCheckModal(false);
            setEditingCheck(undefined);
            onNotify(editingCheck ? 'Check updated.' : 'Check saved.');
            onSitesChanged();
          }}
          onOpenGlossary={onOpenGlossary}
        />
      )}

      {showActionModal && (
        <ActionLogModal
          pile={pile}
          initialAction={editingAction}
          onClose={() => {
            setShowActionModal(false);
            setEditingAction(undefined);
          }}
          onSaved={(updatedDetail) => {
            setDetail(updatedDetail);
            setShowActionModal(false);
            setEditingAction(undefined);
            onNotify(editingAction ? 'Action updated.' : 'Action saved.');
            onSitesChanged();
          }}
        />
      )}

      {showEditPile && (
        <PileModal
          siteId={site.id}
          initialPile={pile}
          onClose={() => setShowEditPile(false)}
          onSaved={(_updatedPile, methodChanged) => {
            setShowEditPile(false);
            loadDetail();
            onSitesChanged();
            onNotify(methodChanged ? 'Method updated — guidance refreshed.' : 'Pile saved.');
          }}
        />
      )}

      {/* Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Progress photo viewer"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="modal-panel"
            style={{ maxWidth: 640 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <strong>{lightboxPhoto.label}</strong>
                <div className="field-hint">{lightboxPhoto.date}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Close photo viewer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ alignItems: 'center' }}>
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.label}
                style={{ maxWidth: '100%', maxHeight: '68vh', borderRadius: 12 }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
