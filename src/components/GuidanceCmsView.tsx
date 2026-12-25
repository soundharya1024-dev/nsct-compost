import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  ExternalLink,
  History,
  Info,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { MethodSelector } from './MethodSelector';
import { formatRuleRange } from '@shared/stageEngine';
import { SOURCES_SYSTEM_CAVEAT } from '@shared/glossary';
import {
  COMPOST_METHODS,
  type CompostMethod,
  type GuidanceRevision,
  type GuidanceRule,
  type User,
} from '@shared/types';
import { formatDateTime, methodLabel } from '../utils/format';

export function GuidanceCmsView({ user }: { user: User }) {
  const [selectedMethod, setSelectedMethod] = useState<CompostMethod | ''>('');
  const [adminMode, setAdminMode] = useState(false);
  const [rules, setRules] = useState<GuidanceRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingRule, setEditingRule] = useState<GuidanceRule | null>(null);
  const [revisionsRule, setRevisionsRule] = useState<GuidanceRule | null>(null);
  const [revisions, setRevisions] = useState<GuidanceRevision[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Draft proposal fields
  const [draftTitle, setDraftTitle] = useState('');
  const [draftMin, setDraftMin] = useState('');
  const [draftMax, setDraftMax] = useState('');
  const [draftUnit, setDraftUnit] = useState('');
  const [draftSecMin, setDraftSecMin] = useState('');
  const [draftSecMax, setDraftSecMax] = useState('');
  const [draftSecUnit, setDraftSecUnit] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftCaveat, setDraftCaveat] = useState('');
  const [draftSourceTitle, setDraftSourceTitle] = useState('');
  const [draftSourceUrl, setDraftSourceUrl] = useState('');
  const [draftSourceDate, setDraftSourceDate] = useState('');
  const [draftMethods, setDraftMethods] = useState<CompostMethod[]>([]);
  const [draftChangeSummary, setDraftChangeSummary] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadRules() {
    setLoading(true);
    try {
      const res = await api.getGuidance();
      setRules(res.rules);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRules();
  }, []);

  function openEditModal(rule: GuidanceRule) {
    setEditingRule(rule);
    setDraftTitle(rule.title);
    setDraftMin(rule.minValue != null ? String(rule.minValue) : '');
    setDraftMax(rule.maxValue != null ? String(rule.maxValue) : '');
    setDraftUnit(rule.unit || '');
    setDraftSecMin(rule.secondaryMin != null ? String(rule.secondaryMin) : '');
    setDraftSecMax(rule.secondaryMax != null ? String(rule.secondaryMax) : '');
    setDraftSecUnit(rule.secondaryUnit || '');
    setDraftSummary(rule.summary);
    setDraftCaveat(rule.plainLanguageCaveat);
    setDraftSourceTitle(rule.sourceTitle);
    setDraftSourceUrl(rule.sourceUrl);
    setDraftSourceDate(rule.sourcePublishedOrReviewedDate);
    setDraftMethods([...rule.applicableMethods]);
    setDraftChangeSummary('');
    setError('');
  }

  async function openRevisions(rule: GuidanceRule) {
    setRevisionsRule(rule);
    const res = await api.getGuidanceRevisions(rule.id);
    setRevisions(res.revisions);
  }

  async function handleProposeDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRule) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.proposeGuidanceDraft(editingRule.id, {
        proposedData: {
          title: draftTitle,
          category: editingRule.category,
          applicableMethods: draftMethods,
          minValue: draftMin.trim() === '' ? null : Number(draftMin),
          maxValue: draftMax.trim() === '' ? null : Number(draftMax),
          unit: draftUnit.trim() || null,
          secondaryMin: draftSecMin.trim() === '' ? null : Number(draftSecMin),
          secondaryMax: draftSecMax.trim() === '' ? null : Number(draftSecMax),
          secondaryUnit: draftSecUnit.trim() || null,
          summary: draftSummary,
          plainLanguageCaveat: draftCaveat,
          sourceTitle: draftSourceTitle,
          sourceUrl: draftSourceUrl,
          sourcePublishedOrReviewedDate: draftSourceDate,
        },
        changeSummary: draftChangeSummary,
      });
      setRules(res.rules);
      setEditingRule(null);
      setMessage('Draft submitted to the admin review queue. Published advice remains unchanged until approved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleReview(draftId: string, decision: 'approve' | 'reject') {
    setError('');
    try {
      const res = await api.reviewGuidanceDraft(draftId, {
        decision,
        reviewerNotes: reviewNotes[draftId] || '',
      });
      setRules(res.rules);
      setMessage(
        decision === 'approve'
          ? 'Draft approved and published with a new version and revision record.'
          : 'Draft rejected with reviewer notes.'
      );
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const pendingDrafts = rules.filter((r) => r.pendingDraft?.status === 'pending_review');

  // Product rule: require selecting a compost method BEFORE displaying numeric targets!
  const visibleRules = adminMode
    ? rules
    : selectedMethod
      ? rules.filter(
          (r) =>
            r.status === 'published' &&
            r.applicableMethods.includes(selectedMethod) &&
            !(
              (selectedMethod === 'worm_bin' || selectedMethod === 'passive_pile') &&
              r.slug.startsWith('hot-pile-')
            )
        )
      : [];

  return (
    <div className="form-stack" style={{ gap: 20 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h1 style={{ margin: 0, fontSize: '1.55rem' }}>
              Guidance Sources &amp; Versioned Rules
            </h1>
            <p className="field-hint" style={{ margin: '4px 0 0' }}>
              All numeric ranges in NSCT are stored as versioned, source-cited content with an
              admin review workflow — never hard-coded pass/fail limits or implied professional
              certification.
            </p>
          </div>
          {user.isAdmin && (
            <button
              type="button"
              className={`btn ${adminMode ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setAdminMode((v) => !v)}
            >
              <ShieldCheck size={17} />
              {adminMode
                ? 'Back to Method Guidance View'
                : `Admin Review & Edit (${pendingDrafts.length} pending)`}
            </button>
          )}
        </div>

        <div className="callout callout-info" style={{ marginBottom: 16 }}>
          <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Important scope notice:</strong> {SOURCES_SYSTEM_CAVEAT}
          </div>
        </div>

        {/* Core 4 Reference Sources */}
        <div className="card-subtle" style={{ marginBottom: 16 }}>
          <strong style={{ display: 'block', marginBottom: 8 }}>
            Core Cited Reference Sources
          </strong>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.92rem' }}>
            <li>
              <a
                href="https://www.epa.gov/sustainable-management-food/approaches-composting"
                target="_blank"
                rel="noreferrer"
              >
                U.S. EPA — Approaches to Composting{' '}
                <ExternalLink size={12} style={{ display: 'inline' }} />
              </a>{' '}
              (active hot composting ranges &amp; system overviews)
            </li>
            <li>
              <a
                href="https://www.epa.gov/recycle/composting-home"
                target="_blank"
                rel="noreferrer"
              >
                U.S. EPA — Composting At Home{' '}
                <ExternalLink size={12} style={{ display: 'inline' }} />
              </a>{' '}
              (home brown-to-green starting guide, worm-bin preferred temperature range, restricted
              materials)
            </li>
            <li>
              <a
                href="https://blog-crop-news.extension.umn.edu/2022/02/aged-manure-is-not-composted-manure.html"
                target="_blank"
                rel="noreferrer"
              >
                University of Minnesota Extension — Moisture Guidance (Aged Manure Is Not Composted
                Manure) <ExternalLink size={12} style={{ display: 'inline' }} />
              </a>{' '}
              (managed compost moisture targets &amp; activity ranges)
            </li>
            <li>
              <a
                href="https://www.compost.css.cornell.edu/monitor/monitorph.html"
                target="_blank"
                rel="noreferrer"
              >
                Cornell Composting — Monitoring Compost pH{' '}
                <ExternalLink size={12} style={{ display: 'inline' }} />
              </a>{' '}
              (general mature compost pH range &amp; process pH variation)
            </li>
          </ul>
        </div>

        {message && (
          <div className="callout callout-info" role="status" style={{ marginBottom: 12 }}>
            {message}
          </div>
        )}
        {error && (
          <div className="callout callout-caution" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        {!adminMode && (
          <MethodSelector
            value={selectedMethod}
            onChange={(m) => setSelectedMethod(m)}
          />
        )}
      </div>

      {/* Admin Pending Review Queue */}
      {adminMode && pendingDrafts.length > 0 && (
        <section className="card" aria-labelledby="review-queue-title">
          <h2 id="review-queue-title" style={{ marginBottom: 12 }}>
            Pending Editorial Review Queue ({pendingDrafts.length})
          </h2>
          <div className="form-stack" style={{ gap: 14 }}>
            {pendingDrafts.map((rule) => {
              const draft = rule.pendingDraft!;
              return (
                <div key={draft.id} className="card-subtle form-stack" style={{ gap: 10 }}>
                  <div className="row-between">
                    <strong>{rule.title} (Published v{rule.version})</strong>
                    <span className="pill pill-attention">Pending review</span>
                  </div>
                  <div style={{ fontSize: '0.9rem' }}>
                    <strong>Proposed by:</strong> {draft.submittedBy} ·{' '}
                    <strong>Reason:</strong> {draft.changeSummary}
                  </div>
                  <div className="grid-2" style={{ fontSize: '0.88rem' }}>
                    <div className="citation-box">
                      <strong>Currently Published (v{rule.version})</strong>
                      <div>Range: {formatRuleRange(rule) || 'Qualitative'}</div>
                      <div>Summary: {rule.summary}</div>
                      <div>Caveat: {rule.plainLanguageCaveat}</div>
                    </div>
                    <div className="citation-box" style={{ background: '#edf6f0', borderColor: '#8dc0a0' }}>
                      <strong>Proposed Update (v{rule.version + 1})</strong>
                      <div>
                        Range:{' '}
                        {draft.proposedData.minValue != null || draft.proposedData.maxValue != null
                          ? `${draft.proposedData.minValue ?? ''}–${draft.proposedData.maxValue ?? ''} ${draft.proposedData.unit || ''}`
                          : 'Qualitative'}
                      </div>
                      <div>Summary: {draft.proposedData.summary}</div>
                      <div>Caveat: {draft.proposedData.plainLanguageCaveat}</div>
                      <div>
                        Source: {draft.proposedData.sourceTitle} ({draft.proposedData.sourcePublishedOrReviewedDate})
                      </div>
                    </div>
                  </div>
                  <div className="row-wrap">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      placeholder="Reviewer notes (optional)..."
                      value={reviewNotes[draft.id] || ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [draft.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleReview(draft.id, 'approve')}
                    >
                      <CheckCircle2 size={15} /> Approve &amp; Publish
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleReview(draft.id, 'reject')}
                    >
                      <XCircle size={15} /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Rules List */}
      {loading ? (
        <div className="card">Loading versioned guidance...</div>
      ) : !adminMode && !selectedMethod ? (
        <div className="empty-state">
          <h3 style={{ margin: 0 }}>Select a compost method above first</h3>
          <p className="field-hint" style={{ maxWidth: 500 }}>
            NSCT does not display numeric ranges until you choose which compost method you use —
            preventing hot-pile temperature targets from appearing for worm bins or passive piles.
          </p>
        </div>
      ) : (
        <div className="form-stack" style={{ gap: 14 }}>
          {visibleRules.map((rule) => (
            <article key={rule.id} className="card form-stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div>
                  <div className="row-wrap" style={{ marginBottom: 4 }}>
                    <span className="pill pill-neutral">{rule.category}</span>
                    <span className="pill pill-manual mono">v{rule.version} · {rule.status}</span>
                    {rule.pendingDraft?.status === 'pending_review' && (
                      <span className="pill pill-attention">Draft awaiting review</span>
                    )}
                  </div>
                  <h3 style={{ margin: 0 }}>{rule.title}</h3>
                </div>
                {formatRuleRange(rule) && (
                  <div className="metric-box" style={{ minWidth: 165 }}>
                    <div className="metric-label">Approx. Guidance</div>
                    <div className="metric-value mono" style={{ fontSize: '1.05rem' }}>
                      {formatRuleRange(rule)}
                    </div>
                  </div>
                )}
              </div>

              <p style={{ margin: 0 }}>{rule.summary}</p>
              <div className="callout callout-disclaimer" style={{ padding: '10px 14px' }}>
                <div>
                  <strong>Caveat:</strong> {rule.plainLanguageCaveat}
                </div>
              </div>

              <div className="row-between" style={{ fontSize: '0.88rem' }}>
                <div>
                  <strong>Applicable methods:</strong>{' '}
                  {rule.applicableMethods.map(methodLabel).join(', ')}
                  <br />
                  <strong>Source:</strong>{' '}
                  <a href={rule.sourceUrl} target="_blank" rel="noreferrer">
                    {rule.sourceTitle} <ExternalLink size={12} style={{ display: 'inline' }} />
                  </a>{' '}
                  · Published/Reviewed:{' '}
                  <span className="mono">{rule.sourcePublishedOrReviewedDate}</span>
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openRevisions(rule)}
                  >
                    <History size={15} /> Change History
                  </button>
                  {adminMode && user.isAdmin && (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => openEditModal(rule)}
                    >
                      <Edit3 size={15} /> Propose Edit
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Propose Edit Modal */}
      {editingRule && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-rule-title">
          <form className="modal-panel" onSubmit={handleProposeDraft}>
            <div className="modal-header">
              <h3 id="edit-rule-title" style={{ margin: 0 }}>
                Propose Guidance Revision — {editingRule.title}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setEditingRule(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {error && <div className="callout callout-caution">{error}</div>}
              <div className="field">
                <label htmlFor="ed-title">Rule title *</label>
                <input
                  id="ed-title"
                  className="input"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                />
              </div>

              <div className="field">
                <div className="field-label">Applicable methods *</div>
                <div className="row-wrap">
                  {COMPOST_METHODS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      className={`choice-pill ${draftMethods.includes(m.value) ? 'selected' : ''}`}
                      style={{ minHeight: 38, padding: '6px 12px', width: 'auto' }}
                      onClick={() =>
                        setDraftMethods((prev) =>
                          prev.includes(m.value)
                            ? prev.filter((x) => x !== m.value)
                            : [...prev, m.value]
                        )
                      }
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ed-min">Min value</label>
                  <input
                    id="ed-min"
                    type="number"
                    step="0.1"
                    className="input mono"
                    value={draftMin}
                    onChange={(e) => setDraftMin(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-max">Max value</label>
                  <input
                    id="ed-max"
                    type="number"
                    step="0.1"
                    className="input mono"
                    value={draftMax}
                    onChange={(e) => setDraftMax(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-unit">Primary unit</label>
                  <input
                    id="ed-unit"
                    className="input"
                    value={draftUnit}
                    onChange={(e) => setDraftUnit(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ed-smin">Secondary min</label>
                  <input
                    id="ed-smin"
                    type="number"
                    step="0.1"
                    className="input mono"
                    value={draftSecMin}
                    onChange={(e) => setDraftSecMin(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-smax">Secondary max</label>
                  <input
                    id="ed-smax"
                    type="number"
                    step="0.1"
                    className="input mono"
                    value={draftSecMax}
                    onChange={(e) => setDraftSecMax(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-sunit">Secondary unit</label>
                  <input
                    id="ed-sunit"
                    className="input"
                    value={draftSecUnit}
                    onChange={(e) => setDraftSecUnit(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="ed-sum">Plain-language summary *</label>
                <textarea
                  id="ed-sum"
                  className="textarea"
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="ed-cav">Plain-language caveat *</label>
                <textarea
                  id="ed-cav"
                  className="textarea"
                  value={draftCaveat}
                  onChange={(e) => setDraftCaveat(e.target.value)}
                />
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ed-st">Source title *</label>
                  <input
                    id="ed-st"
                    className="input"
                    value={draftSourceTitle}
                    onChange={(e) => setDraftSourceTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-su">Source URL *</label>
                  <input
                    id="ed-su"
                    className="input"
                    value={draftSourceUrl}
                    onChange={(e) => setDraftSourceUrl(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-sd">Review/pub date *</label>
                  <input
                    id="ed-sd"
                    type="date"
                    className="input"
                    value={draftSourceDate}
                    onChange={(e) => setDraftSourceDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="ed-reason">Change summary (for audit history) *</label>
                <input
                  id="ed-reason"
                  className="input"
                  required
                  value={draftChangeSummary}
                  onChange={(e) => setDraftChangeSummary(e.target.value)}
                  placeholder="e.g., Updated review date after checking EPA 2026 guidance"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditingRule(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Submitting...' : 'Submit Draft for Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Change History Modal */}
      {revisionsRule && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rev-title">
          <div className="modal-panel" style={{ maxWidth: 640 }}>
            <div className="modal-header">
              <h3 id="rev-title" style={{ margin: 0 }}>
                Change History — {revisionsRule.title}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setRevisionsRule(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {revisions.map((rev) => (
                <div key={rev.id} className="card-subtle">
                  <div className="row-between">
                    <span className="pill pill-manual mono">Version {rev.version}</span>
                    <span className="field-hint">{formatDateTime(rev.createdAt)}</span>
                  </div>
                  <p style={{ margin: '8px 0 4px', fontWeight: 600 }}>{rev.changeSummary}</p>
                  <div className="field-hint">
                    Changed by: {rev.changedBy}
                    {rev.approvedBy ? ` · Approved by: ${rev.approvedBy}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
