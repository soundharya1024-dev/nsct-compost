import React, { useState } from 'react';
import { Info, X } from 'lucide-react';
import { api, type PileDetailResponse } from '../api';
import { ACTION_LABELS, toLocalDateTimeInputValue } from '../utils/format';
import { validateActionInput } from '@shared/validation';
import type { ActionRecord, ActionType, Pile } from '@shared/types';

const ACTION_TYPES: ActionType[] = [
  'added_water',
  'added_dry_material',
  'turned_or_mixed',
  'added_new_material',
  'covered_or_uncovered',
  'removed_unwanted_material',
  'other',
];

export function ActionLogModal({
  pile,
  initialAction,
  onClose,
  onSaved,
}: {
  pile: Pile;
  initialAction?: ActionRecord;
  onClose: () => void;
  onSaved: (detail: PileDetailResponse) => void;
}) {
  const [actionType, setActionType] = useState<ActionType>(
    initialAction?.actionType || 'turned_or_mixed'
  );
  const [performedAt, setPerformedAt] = useState(
    toLocalDateTimeInputValue(initialAction?.performedAt)
  );
  const [amount, setAmount] = useState(initialAction?.amount || '');
  const [notes, setNotes] = useState(initialAction?.notes || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isoTime = new Date(performedAt).toISOString();
    const check = validateActionInput({ actionType, performedAt: isoTime });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const payload = { actionType, performedAt: isoTime, amount, notes };
      const res = initialAction
        ? await api.updateAction(initialAction.id, payload)
        : await api.createAction(pile.id, payload);
      onSaved(res.detail);
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-modal-title"
    >
      <form className="modal-panel" style={{ maxWidth: 640 }} onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <h2 id="action-modal-title" style={{ margin: 0 }}>
              {initialAction ? 'Edit Action' : 'Log an Action'}
            </h2>
            <div className="field-hint">
              Actions are stored separately from observations and appear on{' '}
              <strong>{pile.name}</strong>&apos;s timeline so you can see what changed before your
              next reading.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close action dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {initialAction && (
            <div className="callout callout-info">
              <Info size={18} style={{ flexShrink: 0 }} />
              <span>Saving edits keeps an &ldquo;Edited&rdquo; badge on this timeline record.</span>
            </div>
          )}

          {errors.form && (
            <div className="callout callout-caution" role="alert">
              {errors.form}
            </div>
          )}

          <div className="field">
            <div className="field-label">What did you do?</div>
            <div className="choice-grid">
              {ACTION_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`choice-pill ${actionType === t ? 'selected' : ''}`}
                  onClick={() => setActionType(t)}
                >
                  {ACTION_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="action-dt">Date &amp; time</label>
              <input
                id="action-dt"
                type="datetime-local"
                className="input"
                value={performedAt}
                onChange={(e) => setPerformedAt(e.target.value)}
              />
              {errors.performedAt && <div className="field-error">{errors.performedAt}</div>}
            </div>
            <div className="field">
              <label htmlFor="action-amount">Amount (optional)</label>
              <input
                id="action-amount"
                className="input"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g., 1 watering can, 2 buckets dry leaves, full turn"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="action-notes">Notes (optional)</label>
            <textarea
              id="action-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What you noticed while doing this..."
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : initialAction ? 'Save Edited Action' : 'Log Action'}
          </button>
        </div>
      </form>
    </div>
  );
}
