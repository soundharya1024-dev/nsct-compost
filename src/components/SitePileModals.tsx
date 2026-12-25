import React, { useState } from 'react';
import { Camera, X } from 'lucide-react';
import { api, fileToDataUrl } from '../api';
import { MethodSelector } from './MethodSelector';
import { getBrowserTimeZone, TIME_ZONES } from '../utils/format';
import { validatePileInput, validateSiteInput } from '@shared/validation';
import type { CompostMethod, IntendedUse, Pile, Site } from '@shared/types';

export function SiteModal({
  initialSite,
  onClose,
  onSaved,
}: {
  initialSite?: Site;
  onClose: () => void;
  onSaved: (site: Site) => void;
}) {
  const [name, setName] = useState(initialSite?.name || '');
  const [location, setLocation] = useState(initialSite?.location || '');
  const [timeZone, setTimeZone] = useState(initialSite?.timeZone || getBrowserTimeZone());
  const [notes, setNotes] = useState(initialSite?.notes || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validateSiteInput({ name, timeZone });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const res = initialSite
        ? await api.updateSite(initialSite.id, { name, location, timeZone, notes })
        : await api.createSite({ name, location, timeZone, notes });
      onSaved(res.site);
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
      aria-labelledby="site-modal-title"
    >
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 id="site-modal-title" style={{ margin: 0 }}>
            {initialSite ? 'Edit Site' : 'Create a Composting Site'}
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close site dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {errors.form && (
            <div className="callout callout-caution" role="alert">
              {errors.form}
            </div>
          )}

          <div className="field">
            <label htmlFor="site-name">
              Site name <span style={{ color: 'var(--caution-ink)' }}>*</span>
            </label>
            <input
              id="site-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Backyard Garden, Community Plot B, North Farm"
              autoFocus
            />
            {errors.name && <div className="field-error">{errors.name}</div>}
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="site-location">Location (optional)</label>
              <input
                id="site-location"
                className="input"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Shaded side yard, Zone 6b"
              />
              <span className="field-hint">
                Optional — your site stays private by default unless you share it.
              </span>
            </div>

            <div className="field">
              <label htmlFor="site-tz">Time zone</label>
              <select
                id="site-tz"
                className="select"
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
              >
                {TIME_ZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
              {errors.timeZone && <div className="field-error">{errors.timeZone}</div>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="site-notes">Site notes (optional)</label>
            <textarea
              id="site-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Water access, sun exposure, local composting rules, or team notes..."
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : initialSite ? 'Save Changes' : 'Create Site'}
          </button>
        </div>
      </form>
    </div>
  );
}

const COMMON_MATERIALS = [
  'Food scraps',
  'Dry leaves',
  'Coffee grounds',
  'Fresh grass clippings',
  'Shredded plain cardboard',
  'Straw',
  'Untreated wood chips',
  'Garden trimmings',
];

export function PileModal({
  siteId,
  initialPile,
  onClose,
  onSaved,
}: {
  siteId: string;
  initialPile?: Pile;
  onClose: () => void;
  onSaved: (pile: Pile, methodChanged?: boolean) => void;
}) {
  const [name, setName] = useState(initialPile?.name || '');
  const [method, setMethod] = useState<CompostMethod | ''>(initialPile?.method || '');
  const [startDate, setStartDate] = useState(
    initialPile?.startDate || new Date().toISOString().slice(0, 10)
  );
  const [intendedUse, setIntendedUse] = useState<IntendedUse>(
    initialPile?.intendedUse || 'garden'
  );
  const [dimensionsOrVolume, setDimensionsOrVolume] = useState(
    initialPile?.dimensionsOrVolume || ''
  );
  const [materialsUsed, setMaterialsUsed] = useState<string[]>(
    initialPile?.materialsUsed || []
  );
  const [customMaterial, setCustomMaterial] = useState('');
  const [notes, setNotes] = useState(initialPile?.notes || '');
  const [coverPhotoUrl, setCoverPhotoUrl] = useState(initialPile?.coverPhotoUrl || '');
  const [expectActiveHeating, setExpectActiveHeating] = useState<boolean>(
    initialPile ? Boolean(initialPile.expectActiveHeating) : true
  );
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function toggleMaterial(mat: string) {
    setMaterialsUsed((prev) =>
      prev.includes(mat) ? prev.filter((x) => x !== mat) : [...prev, mat]
    );
  }

  function addCustomMaterial() {
    const trimmed = customMaterial.trim();
    if (!trimmed) return;
    if (!materialsUsed.includes(trimmed)) {
      setMaterialsUsed((prev) => [...prev, trimmed]);
    }
    setCustomMaterial('');
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadPhoto(dataUrl, file.name);
      setCoverPhotoUrl(uploaded.url);
    } catch (err) {
      setErrors((prev) => ({ ...prev, photo: (err as Error).message }));
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validatePileInput({ name, method, startDate, intendedUse });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const payload = {
        siteId,
        name,
        method,
        startDate,
        intendedUse,
        dimensionsOrVolume,
        materialsUsed,
        notes,
        coverPhotoUrl: coverPhotoUrl || null,
        expectActiveHeating:
          method === 'hot_pile' || method === 'in_vessel' || method === 'windrow'
            ? expectActiveHeating
            : false,
      };
      if (initialPile) {
        const res = await api.updatePile(initialPile.id, payload);
        onSaved(res.pile, res.methodChanged);
      } else {
        const res = await api.createPile(payload);
        onSaved(res.pile, false);
      }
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
      aria-labelledby="pile-modal-title"
    >
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 id="pile-modal-title" style={{ margin: 0 }}>
            {initialPile ? 'Edit Pile / Bin' : 'Add a Compost Pile or Bin'}
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close pile dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {errors.form && (
            <div className="callout callout-caution" role="alert">
              {errors.form}
            </div>
          )}

          {/* Ask method FIRST so guidance stays method-specific */}
          <MethodSelector
            value={method}
            originalMethod={initialPile?.method}
            onChange={(m) => {
              setMethod(m);
              if (m === 'hot_pile' || m === 'in_vessel' || m === 'windrow') {
                setExpectActiveHeating(true);
              }
              if (m === 'worm_bin' || m === 'passive_pile' || m === 'not_sure') {
                setExpectActiveHeating(false);
              }
            }}
            error={errors.method}
          />

          {(method === 'hot_pile' || method === 'in_vessel' || method === 'windrow') && (
            <label
              className="card-subtle row-wrap"
              style={{ cursor: 'pointer', fontWeight: 600 }}
            >
              <input
                type="checkbox"
                checked={expectActiveHeating}
                onChange={(e) => setExpectActiveHeating(e.target.checked)}
                style={{ width: 20, height: 20 }}
              />
              <span>
                Expect active heating right now (turn off once the pile enters cooling/curing so
                cool readings aren&apos;t flagged as low activity)
              </span>
            </label>
          )}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="pile-name">
                Pile or bin name <span style={{ color: 'var(--caution-ink)' }}>*</span>
              </label>
              <input
                id="pile-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Bay 1 Hot Pile, Kitchen Worm Tote"
              />
              {errors.name && <div className="field-error">{errors.name}</div>}
            </div>

            <div className="field">
              <label htmlFor="pile-start">Start date (if known)</label>
              <input
                id="pile-start"
                type="date"
                className="input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              {errors.startDate && <div className="field-error">{errors.startDate}</div>}
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="pile-use">Intended use</label>
              <select
                id="pile-use"
                className="select"
                value={intendedUse}
                onChange={(e) => setIntendedUse(e.target.value as IntendedUse)}
              >
                <option value="garden">Garden (vegetables, flowers, beds)</option>
                <option value="landscaping">Landscaping (trees, shrubs, mulch)</option>
                <option value="farm">Farm / agriculture</option>
                <option value="potting_mix">Potting mix (seedlings / containers)</option>
                <option value="commercial_use">Commercial / regulated use</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="pile-dim">Approximate dimensions or volume (optional)</label>
              <input
                id="pile-dim"
                className="input"
                value={dimensionsOrVolume}
                onChange={(e) => setDimensionsOrVolume(e.target.value)}
                placeholder="e.g., 1 m³ (3×3×3 ft), 200 L tumbler, 40 L worm bin"
              />
            </div>
          </div>

          <div className="field">
            <div className="field-label">Materials currently used (optional)</div>
            <div className="row-wrap">
              {COMMON_MATERIALS.map((mat) => {
                const selected = materialsUsed.includes(mat);
                return (
                  <button
                    key={mat}
                    type="button"
                    className={`choice-pill ${selected ? 'selected' : ''}`}
                    style={{ minHeight: 40, padding: '6px 12px', width: 'auto' }}
                    onClick={() => toggleMaterial(mat)}
                  >
                    {mat}
                  </button>
                );
              })}
            </div>
            <div className="row-wrap" style={{ marginTop: 8 }}>
              <input
                className="input"
                style={{ flex: 1 }}
                value={customMaterial}
                onChange={(e) => setCustomMaterial(e.target.value)}
                placeholder="Add another material (e.g., horse bedding, pine needles)"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomMaterial();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={addCustomMaterial}
              >
                Add
              </button>
            </div>
            {materialsUsed.filter((m) => !COMMON_MATERIALS.includes(m)).length > 0 && (
              <div className="row-wrap" style={{ marginTop: 6 }}>
                {materialsUsed
                  .filter((m) => !COMMON_MATERIALS.includes(m))
                  .map((m) => (
                    <span key={m} className="pill pill-manual">
                      {m}
                      <button
                        type="button"
                        onClick={() => toggleMaterial(m)}
                        aria-label={`Remove ${m}`}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'inline-flex',
                        }}
                      >
                        <X size={14} />
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="pile-photo">Cover photo (optional)</label>
            <div className="row-wrap">
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                <Camera size={18} aria-hidden="true" />
                {uploading ? 'Uploading...' : coverPhotoUrl ? 'Replace photo' : 'Upload photo'}
                <input
                  id="pile-photo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoUpload}
                  style={{ display: 'none' }}
                />
              </label>
              {coverPhotoUrl && (
                <>
                  <img src={coverPhotoUrl} alt="Pile cover preview" className="photo-thumb" />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setCoverPhotoUrl('')}
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
            {errors.photo && <div className="field-error">{errors.photo}</div>}
          </div>

          <div className="field">
            <label htmlFor="pile-notes">Notes (optional)</label>
            <textarea
              id="pile-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Location details, bin setup, or goals for this batch..."
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
            {saving ? 'Saving...' : initialPile ? 'Save Pile' : 'Create Pile'}
          </button>
        </div>
      </form>
    </div>
  );
}
