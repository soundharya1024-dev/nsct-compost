import React, { useState } from 'react';
import { AlertTriangle, Bell, Check, Clock, Plus, Trash2 } from 'lucide-react';
import { api, type EnrichedSite } from '../api';
import { formatDateTime } from '../utils/format';
import type { AlertHistoryRecord, Reminder, SmartAlertItem, User } from '@shared/types';

export function RemindersAlertsView({
  user,
  sites,
  alerts,
  reminders,
  alertHistory = [],
  onRefresh,
  onOpenPile,
  onUserUpdated,
}: {
  user: User;
  sites: EnrichedSite[];
  alerts: SmartAlertItem[];
  reminders: Reminder[];
  alertHistory?: AlertHistoryRecord[];
  onRefresh: () => void;
  onOpenPile: (pileId: string) => void;
  onUserUpdated: (user: User) => void;
}) {
  const allPiles = sites.flatMap((s) =>
    s.piles.map((p) => ({ ...p, siteName: s.name, timeZone: s.timeZone }))
  );

  const [pileId, setPileId] = useState(allPiles[0]?.id || '');
  const [focus, setFocus] = useState<Reminder['focus']>('general_check');
  const [title, setTitle] = useState('');
  const [cadenceDays, setCadenceDays] = useState('3');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault();
    const targetPile = pileId || allPiles[0]?.id;
    if (!targetPile) return;
    setSaving(true);
    setError('');
    try {
      await api.createReminder(targetPile, {
        focus,
        title: title.trim() || `Check ${focus.replace(/_/g, ' ')}`,
        cadenceDays: Number(cadenceDays || 3),
        notes,
      });
      setTitle('');
      setNotes('');
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAcknowledge(fingerprint: string) {
    await api.acknowledgeAlert(fingerprint);
    onRefresh();
  }

  async function handleToggleRepeat(allowRepeatAlerts: boolean) {
    const res = await api.updatePreferences({ allowRepeatAlerts });
    onUserUpdated(res.user);
    onRefresh();
  }

  async function handleToggleReminder(rem: Reminder) {
    await api.updateReminder(rem.id, { enabled: !rem.enabled });
    onRefresh();
  }

  async function handleDeleteReminder(id: string) {
    await api.deleteReminder(id);
    onRefresh();
  }

  return (
    <div className="form-stack" style={{ gap: 20 }}>
      {/* Active Smart Alerts (4-part structured format) */}
      <section className="card" aria-labelledby="alerts-heading">
        <div className="card-header">
          <div>
            <h1 id="alerts-heading" style={{ margin: 0, fontSize: '1.5rem' }}>
              Smart Alerts &amp; Reminders
            </h1>
            <p className="field-hint" style={{ margin: '4px 0 0' }}>
              Every alert explains what happened, why it matters, what to do, and how urgent it is.
              Stale sensor readings never trigger compost-condition alerts, and acknowledged alerts
              do not spam unless you opt in.
            </p>
          </div>
          <label className="card-subtle row-wrap" style={{ padding: '8px 12px', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={user.allowRepeatAlerts}
              onChange={(e) => handleToggleRepeat(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
              Allow repeat alerts for ongoing issues
            </span>
          </label>
        </div>

        {alerts.length === 0 ? (
          <div className="card-subtle">
            <strong>No active alerts right now.</strong> When a compost reading needs attention, a
            sensor disconnects, or a scheduled reminder comes due, it will appear here clearly.
          </div>
        ) : (
          <div className="form-stack" style={{ gap: 12 }}>
            {alerts.map((a) => (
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
                <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <div className="row-between">
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <strong>
                        {a.title} — {a.pileName}
                      </strong>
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
                    </div>
                    <div className="row-wrap">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenPile(a.pileId)}
                      >
                        Open Batch
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => handleAcknowledge(a.fingerprint)}
                      >
                        <Check size={15} /> Acknowledge
                      </button>
                    </div>
                  </div>

                  <div className="smart-alert-grid" style={{ marginTop: 10 }}>
                    <div>
                      <div className="mini-stat-label">What happened?</div>
                      <p style={{ margin: '3px 0 0', fontSize: '0.89rem' }}>
                        {a.whatHappened || a.reason}
                      </p>
                    </div>
                    <div>
                      <div className="mini-stat-label">Why is it important?</div>
                      <p style={{ margin: '3px 0 0', fontSize: '0.89rem' }}>
                        {a.whyImportant || a.reason}
                      </p>
                    </div>
                    <div>
                      <div className="mini-stat-label">What should I do?</div>
                      <p style={{ margin: '3px 0 0', fontSize: '0.89rem', fontWeight: 700 }}>
                        {a.whatToDo || a.suggestedAction}
                      </p>
                    </div>
                    <div>
                      <div className="mini-stat-label">How urgent is it?</div>
                      <p style={{ margin: '3px 0 0', fontSize: '0.89rem', fontWeight: 700 }}>
                        {a.urgency} priority ({a.category})
                      </p>
                    </div>
                  </div>

                  {a.sourceNote && (
                    <div style={{ fontSize: '0.8rem', marginTop: 6, opacity: 0.85 }}>
                      Source: {a.sourceNote}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Reminders Manager */}
      <section className="card" aria-labelledby="reminders-heading">
        <h2 id="reminders-heading" style={{ marginBottom: 12 }}>
          Scheduled Check Reminders ({reminders.length})
        </h2>

        {allPiles.length === 0 ? (
          <p className="field-hint">Create a site and pile first to set up reminders.</p>
        ) : (
          <form onSubmit={handleCreateReminder} className="card-subtle form-stack" style={{ marginBottom: 16 }}>
            <strong className="row-wrap">
              <Bell size={16} /> Add a reminder
            </strong>
            {error && <div className="field-error">{error}</div>}
            <div className="grid-3">
              <div className="field">
                <label htmlFor="rem-pile">Batch</label>
                <select
                  id="rem-pile"
                  className="select"
                  value={pileId || allPiles[0]?.id}
                  onChange={(e) => setPileId(e.target.value)}
                >
                  {allPiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.siteName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="rem-focus">What to check</label>
                <select
                  id="rem-focus"
                  className="select"
                  value={focus}
                  onChange={(e) => setFocus(e.target.value as Reminder['focus'])}
                >
                  <option value="general_check">Full pile check</option>
                  <option value="temperature">Temperature</option>
                  <option value="moisture">Moisture (squeeze test)</option>
                  <option value="smell">Smell</option>
                  <option value="appearance">Appearance &amp; texture</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="rem-days">Every (days)</label>
                <input
                  id="rem-days"
                  type="number"
                  min="1"
                  max="180"
                  className="input mono"
                  value={cadenceDays}
                  onChange={(e) => setCadenceDays(e.target.value)}
                />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="rem-title">Reminder label</label>
                <input
                  id="rem-title"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Check center temperature & squeeze test"
                />
              </div>
              <div className="field">
                <label htmlFor="rem-notes">Notes (optional)</label>
                <input
                  id="rem-notes"
                  className="input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Bring gloves and watering can"
                />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Plus size={17} /> {saving ? 'Saving...' : 'Add Reminder'}
              </button>
            </div>
          </form>
        )}

        {reminders.length === 0 ? (
          <p className="field-hint">No reminders scheduled yet.</p>
        ) : (
          <div className="form-stack" style={{ gap: 10 }}>
            {reminders.map((r) => (
              <div key={r.id} className="card-subtle row-between">
                <div>
                  <div className="row-wrap">
                    <strong>{r.title}</strong>
                    <span className="pill pill-neutral">{r.pileName}</span>
                    <span className="pill pill-neutral">
                      Every {r.cadenceDays} day{r.cadenceDays === 1 ? '' : 's'}
                    </span>
                    {!r.enabled && <span className="pill pill-stale">Paused</span>}
                  </div>
                  <div className="field-hint">
                    Focus: {r.focus.replace(/_/g, ' ')} · Next due: {formatDateTime(r.nextDueAt)}
                    {r.notes ? ` · ${r.notes}` : ''}
                  </div>
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleToggleReminder(r)}
                  >
                    {r.enabled ? 'Turn Off' : 'Turn On'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDeleteReminder(r.id)}
                    aria-label={`Delete reminder ${r.title}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Alert History Log */}
      {alertHistory.length > 0 && (
        <section className="card form-stack" style={{ gap: 10 }} aria-labelledby="alert-hist-heading">
          <div className="row-wrap">
            <Clock size={18} color="#185637" />
            <h2 id="alert-hist-heading" style={{ margin: 0, fontSize: '1.2rem' }}>
              Alert History ({alertHistory.length})
            </h2>
          </div>
          <div className="form-stack" style={{ gap: 8 }}>
            {alertHistory.slice(0, 15).map((h) => (
              <div key={h.id} className="card-subtle row-between" style={{ padding: '10px 14px' }}>
                <div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <strong>{h.title}</strong>
                    {h.pileName && <span className="pill pill-neutral">{h.pileName}</span>}
                    <span
                      className={`pill ${
                        h.urgency === 'High'
                          ? 'pill-caution'
                          : h.urgency === 'Medium'
                            ? 'pill-attention'
                            : 'pill-neutral'
                      }`}
                    >
                      {h.urgency}
                    </span>
                  </div>
                  <div className="field-hint" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                    {h.whatHappened}
                  </div>
                </div>
                <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                  {formatDateTime(h.recordedAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
