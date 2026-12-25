import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api, fileToDataUrl, type PileDetailResponse } from '../api';
import { GlossaryChip } from './GlossaryDrawer';
import { methodLabel, toLocalDateTimeInputValue } from '../utils/format';
import { formatRuleRange } from '@shared/stageEngine';
import { validateCheckInput } from '@shared/validation';
import type {
  AppearanceOption,
  CheckRecord,
  ChoppedOption,
  DrainageOption,
  GuidanceRule,
  LastTurnedOption,
  MoistureLevel,
  MoistureMeterMethod,
  PestOption,
  PhTestMethod,
  Pile,
  SmellOption,
  StructureOption,
  TemperatureLocation,
  TemperatureReading,
  TemperatureUnit,
} from '@shared/types';

const GREENS_OPTIONS = [
  'Food scraps',
  'Fresh grass',
  'Coffee grounds',
  'Garden trimmings',
  'Other nitrogen-rich material',
];

const BROWNS_OPTIONS = [
  'Dry leaves',
  'Straw',
  'Untreated wood chips',
  'Shredded plain cardboard',
  'Other dry brown material',
];

export function ManualCheckModal({
  pile,
  applicableRules,
  preferredUnit,
  initialCheck,
  onClose,
  onSaved,
  onOpenGlossary,
}: {
  pile: Pile;
  applicableRules: GuidanceRule[];
  preferredUnit: TemperatureUnit;
  initialCheck?: CheckRecord;
  onClose: () => void;
  onSaved: (detail: PileDetailResponse) => void;
  onOpenGlossary: (term?: string) => void;
}) {
  const [observedAt, setObservedAt] = useState(
    toLocalDateTimeInputValue(initialCheck?.observedAt)
  );
  const [tempReadings, setTempReadings] = useState<
    Array<{
      id: string;
      value: string;
      unit: TemperatureUnit;
      location: TemperatureLocation;
      customLocation: string;
      thermometerDevice: string;
    }>
  >(
    initialCheck?.temperatureReadings?.map((r) => ({
      id: r.id,
      value: String(r.value),
      unit: r.unit,
      location: r.location,
      customLocation: r.customLocation || '',
      thermometerDevice: r.thermometerDevice || '',
    })) || []
  );
  const [tempDescriptive, setTempDescriptive] = useState<
    CheckRecord['temperatureDescriptive']
  >(initialCheck?.temperatureDescriptive || 'unknown');

  const [moistureLevel, setMoistureLevel] = useState<MoistureLevel>(
    initialCheck?.moistureLevel || 'not_checked'
  );
  const [showMoistureMeter, setShowMoistureMeter] = useState(
    initialCheck?.moistureMeterPercent != null
  );
  const [moistureMeterPercent, setMoistureMeterPercent] = useState(
    initialCheck?.moistureMeterPercent != null
      ? String(initialCheck.moistureMeterPercent)
      : ''
  );
  const [moistureMeterDevice, setMoistureMeterDevice] = useState(
    initialCheck?.moistureMeterDevice || ''
  );
  const [moistureMeterMethod, setMoistureMeterMethod] = useState<
    MoistureMeterMethod | ''
  >(initialCheck?.moistureMeterMethod || '');

  const [phTestMethod, setPhTestMethod] = useState<PhTestMethod>(
    initialCheck?.phTestMethod || 'not_tested'
  );
  const [phValue, setPhValue] = useState(
    initialCheck?.phValue != null ? String(initialCheck.phValue) : ''
  );
  const [phKitName, setPhKitName] = useState(initialCheck?.phKitName || '');
  const [phKitColorLabel, setPhKitColorLabel] = useState(
    initialCheck?.phKitColorLabel || ''
  );
  const [phPhotoUrl, setPhPhotoUrl] = useState(initialCheck?.phPhotoUrl || '');

  const [smell, setSmell] = useState<SmellOption>(
    initialCheck?.smell || 'not_checked'
  );
  const [smellNotes, setSmellNotes] = useState(initialCheck?.smellNotes || '');

  const [appearance, setAppearance] = useState<AppearanceOption | ''>(
    initialCheck?.appearance || ''
  );
  const [appearancePhotoUrls, setAppearancePhotoUrls] = useState<string[]>(
    initialCheck?.appearancePhotoUrls || []
  );

  const [lastTurned, setLastTurned] = useState<LastTurnedOption>(
    initialCheck?.lastTurned || 'unknown'
  );
  const [structure, setStructure] = useState<StructureOption>(
    initialCheck?.structure || 'unknown'
  );
  const [drainage, setDrainage] = useState<DrainageOption>(
    initialCheck?.drainage || 'unknown'
  );

  const [greensAdded, setGreensAdded] = useState<string[]>(
    initialCheck?.greensAdded || []
  );
  const [brownsAdded, setBrownsAdded] = useState<string[]>(
    initialCheck?.brownsAdded || []
  );
  const [materialsVolumeNote, setMaterialsVolumeNote] = useState(
    initialCheck?.materialsVolumeNote || ''
  );
  const [largePiecesChopped, setLargePiecesChopped] = useState<ChoppedOption>(
    initialCheck?.largePiecesChopped || 'unknown'
  );

  const [pests, setPests] = useState<PestOption[]>(initialCheck?.pests || []);
  const [pestNotes, setPestNotes] = useState(initialCheck?.pestNotes || '');
  const [cnRatio, setCnRatio] = useState(
    initialCheck?.cnRatio != null ? String(initialCheck.cnRatio) : ''
  );
  const [cnRatioSource, setCnRatioSource] = useState<'measured' | 'estimated' | ''>(
    initialCheck?.cnRatioSource || ''
  );
  const [oxygenPercent, setOxygenPercent] = useState(
    initialCheck?.oxygenPercent != null ? String(initialCheck.oxygenPercent) : ''
  );
  const [ecMsCm, setEcMsCm] = useState(
    initialCheck?.ecMsCm != null ? String(initialCheck.ecMsCm) : ''
  );
  const [organicMatterPercent, setOrganicMatterPercent] = useState(
    initialCheck?.organicMatterPercent != null ? String(initialCheck.organicMatterPercent) : ''
  );
  const [notes, setNotes] = useState(initialCheck?.notes || '');

  // Clean collapsible optional sections (auto-open if editing existing values!)
  const [openPhSection, setOpenPhSection] = useState(
    Boolean(initialCheck && initialCheck.phTestMethod !== 'not_tested')
  );
  const [openExtraSection, setOpenExtraSection] = useState(
    Boolean(
      initialCheck &&
        (initialCheck.lastTurned !== 'unknown' ||
          initialCheck.structure !== 'unknown' ||
          initialCheck.drainage !== 'unknown' ||
          initialCheck.greensAdded.length > 0 ||
          initialCheck.brownsAdded.length > 0 ||
          initialCheck.pests.length > 0)
    )
  );
  const [openPhotosNotes, setOpenPhotosNotes] = useState(
    Boolean(
      initialCheck &&
        (initialCheck.notes ||
          initialCheck.appearancePhotoUrls.length > 0 ||
          initialCheck.moistureMeterPercent != null)
    )
  );
  const [openLabSection, setOpenLabSection] = useState(
    Boolean(
      initialCheck &&
        (initialCheck.cnRatio != null ||
          initialCheck.oxygenPercent != null ||
          initialCheck.ecMsCm != null ||
          initialCheck.organicMatterPercent != null)
    )
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const tempRules = applicableRules.filter((r) => r.category === 'temperature');
  const moistureRules = applicableRules.filter((r) => r.category === 'moisture');
  const phRules = applicableRules.filter((r) => r.category === 'ph');
  const materialRules = applicableRules.filter(
    (r) => r.category === 'materials' || r.category === 'safety'
  );

  function addTempRow() {
    setTempReadings((prev) => [
      ...prev,
      {
        id: `tr_${Date.now()}_${prev.length}`,
        value: '',
        unit: preferredUnit,
        location: prev.length === 0 ? 'center' : 'edge',
        customLocation: '',
        thermometerDevice: '',
      },
    ]);
  }

  function updateTempRow(
    idx: number,
    patch: Partial<{
      value: string;
      unit: TemperatureUnit;
      location: TemperatureLocation;
      customLocation: string;
      thermometerDevice: string;
    }>
  ) {
    setTempReadings((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  }

  function removeTempRow(idx: number) {
    setTempReadings((prev) => prev.filter((_, i) => i !== idx));
  }

  function toggleList(list: string[], setList: (v: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  function togglePest(item: PestOption) {
    if (item === 'no_pests') {
      setPests(pests.includes('no_pests') ? [] : ['no_pests']);
      return;
    }
    const withoutNone = pests.filter((p) => p !== 'no_pests');
    setPests(
      withoutNone.includes(item)
        ? withoutNone.filter((x) => x !== item)
        : [...withoutNone, item]
    );
  }

  async function handleUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'ph' | 'appearance'
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await api.uploadPhoto(dataUrl, file.name);
      if (target === 'ph') {
        setPhPhotoUrl(res.url);
      } else {
        setAppearancePhotoUrls((prev) => [...prev, res.url]);
      }
    } catch (err) {
      setErrors((prev) => ({ ...prev, upload: (err as Error).message }));
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isoTime = new Date(observedAt).toISOString();
    const parsedTemps: TemperatureReading[] = tempReadings
      .filter((r) => r.value.trim() !== '')
      .map((r) => ({
        id: r.id,
        value: Number(r.value),
        unit: r.unit,
        location: r.location,
        customLocation: r.location === 'custom' ? r.customLocation.trim() : undefined,
        thermometerDevice: r.thermometerDevice.trim() || undefined,
      }));

    const check = validateCheckInput({
      observedAt: isoTime,
      temperatureReadings: parsedTemps,
      moistureMeterPercent: showMoistureMeter ? moistureMeterPercent : null,
      phValue: phTestMethod !== 'not_tested' ? phValue : null,
      phTestMethod,
      phKitColorLabel,
      cnRatio: cnRatio.trim() !== '' ? cnRatio : null,
      oxygenPercent: oxygenPercent.trim() !== '' ? oxygenPercent : null,
      ecMsCm: ecMsCm.trim() !== '' ? ecMsCm : null,
      organicMatterPercent: organicMatterPercent.trim() !== '' ? organicMatterPercent : null,
    });

    if (!check.valid) {
      setErrors(check.errors);
      if (check.errors.phValue) setOpenPhSection(true);
      if (check.errors.moistureMeterPercent) setOpenPhotosNotes(true);
      if (
        check.errors.cnRatio ||
        check.errors.oxygenPercent ||
        check.errors.ecMsCm ||
        check.errors.organicMatterPercent
      ) {
        setOpenLabSection(true);
      }
      return;
    }

    setSaving(true);
    setErrors({});
    try {
      const payload = {
        observedAt: isoTime,
        source: 'manual',
        temperatureReadings: parsedTemps,
        temperatureDescriptive: tempDescriptive,
        moistureLevel,
        moistureMeterPercent:
          showMoistureMeter && moistureMeterPercent.trim() !== ''
            ? Number(moistureMeterPercent)
            : null,
        moistureMeterDevice: showMoistureMeter ? moistureMeterDevice : '',
        moistureMeterMethod: showMoistureMeter ? moistureMeterMethod : '',
        phTestMethod,
        phValue:
          phTestMethod !== 'not_tested' && phValue.trim() !== ''
            ? Number(phValue)
            : null,
        phKitName: phTestMethod !== 'not_tested' ? phKitName : '',
        phKitColorLabel: phTestMethod !== 'not_tested' ? phKitColorLabel : '',
        phPhotoUrl: phTestMethod !== 'not_tested' ? phPhotoUrl : '',
        smell,
        smellNotes: smell === 'other' ? smellNotes : '',
        appearance,
        appearancePhotoUrls,
        lastTurned,
        structure,
        drainage,
        greensAdded,
        brownsAdded,
        materialsVolumeNote,
        largePiecesChopped,
        pests,
        pestNotes,
        cnRatio: cnRatio.trim() !== '' ? Number(cnRatio) : null,
        cnRatioSource: cnRatio.trim() !== '' ? cnRatioSource || 'estimated' : '',
        oxygenPercent: oxygenPercent.trim() !== '' ? Number(oxygenPercent) : null,
        ecMsCm: ecMsCm.trim() !== '' ? Number(ecMsCm) : null,
        organicMatterPercent:
          organicMatterPercent.trim() !== '' ? Number(organicMatterPercent) : null,
        notes,
      };

      const res = initialCheck
        ? await api.updateCheck(initialCheck.id, payload)
        : await api.createCheck(pile.id, payload);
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
      aria-labelledby="check-modal-title"
    >
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <h2 id="check-modal-title" style={{ margin: 0, fontSize: '1.3rem' }}>
              {initialCheck ? 'Edit Check' : 'Quick Compost Check'}
            </h2>
            <div className="field-hint">
              <strong>{pile.name}</strong> ({methodLabel(pile.method)}) · Tap only what you checked
              today — everything is optional.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close check form"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {initialCheck && (
            <div className="callout callout-info" role="status" style={{ padding: '10px 14px' }}>
              <Info size={16} style={{ flexShrink: 0 }} />
              <span>Saving changes keeps an &ldquo;Edited&rdquo; badge on this entry.</span>
            </div>
          )}

          {errors.form && (
            <div className="callout callout-caution" role="alert">
              {errors.form}
            </div>
          )}

          {/* 1. TEMPERATURE (Simple Feel + Optional Thermometer) */}
          <div className="field">
            <div className="row-between">
              <div className="field-label">1. Temperature</div>
              <button type="button" className="btn btn-soft btn-sm" onClick={addTempRow}>
                <Plus size={15} /> Add thermometer reading
              </button>
            </div>

            {/* Method-specific approximate guidance */}
            {tempRules.length > 0 ? (
              <div className="field-hint">
                Approx. range for <strong>{methodLabel(pile.method)}</strong>:{' '}
                {tempRules
                  .filter((r) => formatRuleRange(r))
                  .slice(0, 1)
                  .map((r) => (
                    <span key={r.id}>
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {formatRuleRange(r)}
                      </span>{' '}
                      (not a pass/fail limit —{' '}
                      <a href={r.sourceUrl} target="_blank" rel="noreferrer">
                        {r.sourceTitle}, {r.sourcePublishedOrReviewedDate}
                      </a>
                      )
                    </span>
                  ))}
                {!tempRules.some((r) => formatRuleRange(r)) && tempRules[0]?.summary}
              </div>
            ) : (
              <div className="field-hint">
                {methodLabel(pile.method)} temperatures vary with size and insulation — no hot-pile
                limits are forced here.
              </div>
            )}

            <div className="choice-grid">
              {(
                [
                  ['cool', 'Cool'],
                  ['warm', 'Warm'],
                  ['hot', 'Hot'],
                  ['unknown', 'Not sure'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${tempDescriptive === val ? 'selected' : ''}`}
                  onClick={() => setTempDescriptive(val)}
                >
                  {label}
                </button>
              ))}
            </div>

            {tempReadings.length > 0 && (
              <div className="card-subtle form-stack" style={{ gap: 10, marginTop: 8 }}>
                <div className="field-hint">
                  Tip: Use a long compost thermometer and check the same spots each time.
                </div>
                {tempReadings.map((row, idx) => (
                  <div
                    key={row.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 84px 1fr auto',
                      gap: 8,
                      alignItems: 'end',
                    }}
                  >
                    <div className="field">
                      <label htmlFor={`temp-val-${idx}`}>Reading #{idx + 1}</label>
                      <input
                        id={`temp-val-${idx}`}
                        type="number"
                        step="0.1"
                        className="input mono"
                        value={row.value}
                        onChange={(e) => updateTempRow(idx, { value: e.target.value })}
                        placeholder={row.unit === 'C' ? 'e.g., 54' : 'e.g., 130'}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`temp-unit-${idx}`}>Unit</label>
                      <select
                        id={`temp-unit-${idx}`}
                        className="select"
                        value={row.unit}
                        onChange={(e) =>
                          updateTempRow(idx, { unit: e.target.value as TemperatureUnit })
                        }
                      >
                        <option value="C">°C</option>
                        <option value="F">°F</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`temp-loc-${idx}`}>Spot</label>
                      <select
                        id={`temp-loc-${idx}`}
                        className="select"
                        value={row.location}
                        onChange={(e) =>
                          updateTempRow(idx, {
                            location: e.target.value as TemperatureLocation,
                          })
                        }
                      >
                        <option value="center">Center</option>
                        <option value="edge">Edge</option>
                        <option value="top">Top</option>
                        <option value="bottom">Bottom</option>
                        <option value="multiple_places">More than one place</option>
                        <option value="not_sure">Not sure</option>
                        <option value="custom">Custom...</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ height: 46 }}
                      onClick={() => removeTempRow(idx)}
                      aria-label={`Remove reading ${idx + 1}`}
                    >
                      <Trash2 size={16} />
                    </button>
                    <div className="field" style={{ gridColumn: '1 / -1' }}>
                      <input
                        className="input"
                        value={row.thermometerDevice}
                        onChange={(e) =>
                          updateTempRow(idx, { thermometerDevice: e.target.value })
                        }
                        placeholder="Optional thermometer / device name (e.g., Reotemp 24-in)"
                        aria-label={`Thermometer device for reading ${idx + 1}`}
                      />
                    </div>
                    {row.location === 'custom' && (
                      <div className="field" style={{ gridColumn: '1 / -1' }}>
                        <input
                          className="input"
                          value={row.customLocation}
                          onChange={(e) =>
                            updateTempRow(idx, { customLocation: e.target.value })
                          }
                          placeholder="Custom location (e.g., North corner)"
                        />
                      </div>
                    )}
                    {errors[`temperature_${idx}`] && (
                      <div className="field-error" style={{ gridColumn: '1 / -1' }}>
                        {errors[`temperature_${idx}`]}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. MOISTURE (Squeeze Test) */}
          <div className="field">
            <div className="field-label">
              2. Moisture — Gloved Squeeze Test{' '}
              <GlossaryChip term="Moisture (Squeeze Test)" onOpen={onOpenGlossary} />
            </div>
            <div className="field-hint">
              Squeeze a gloved handful: damp holds together without dripping; crumbles = dry;
              drips = wet.
            </div>
            <div className="choice-grid">
              {(
                [
                  ['very_dry', 'Very dry'],
                  ['a_little_dry', 'A little dry'],
                  ['damp', 'Damp (sponge)'],
                  ['a_little_wet', 'A little wet'],
                  ['very_wet', 'Very wet'],
                  ['not_checked', 'Not checked'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${moistureLevel === val ? 'selected' : ''}`}
                  onClick={() => setMoistureLevel(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. SMELL */}
          <div className="field">
            <div className="field-label">3. Smell</div>
            <div className="choice-grid">
              {(
                [
                  ['earthy', 'Earthy'],
                  ['no_strong_smell', 'No strong smell'],
                  ['sour', 'Sour'],
                  ['rotten', 'Rotten'],
                  ['ammonia_like', 'Ammonia-like'],
                  ['other', 'Other'],
                  ['not_checked', 'Not checked'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${smell === val ? 'selected' : ''}`}
                  onClick={() => setSmell(val)}
                >
                  {label}
                </button>
              ))}
            </div>
            {smell === 'other' && (
              <input
                className="input"
                value={smellNotes}
                onChange={(e) => setSmellNotes(e.target.value)}
                placeholder="Describe the smell..."
              />
            )}
          </div>

          {/* 4. APPEARANCE & TEXTURE */}
          <div className="field">
            <div className="field-label">4. Look &amp; Texture</div>
            <div className="choice-grid">
              {(
                [
                  ['mostly_fresh_scraps', 'Mostly fresh scraps'],
                  ['many_original_pieces', 'Many original pieces'],
                  ['some_pieces_remain', 'Some pieces remain'],
                  ['dark_and_crumbly', 'Dark and crumbly'],
                  ['compact_or_clumpy', 'Compact or clumpy'],
                  ['not_sure', 'Not sure'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${appearance === val ? 'selected' : ''}`}
                  onClick={() => setAppearance(appearance === val ? '' : val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* OPTIONAL ACCORDION 1: pH TEST */}
          <div className="clean-accordion">
            <button
              type="button"
              className="clean-accordion-trigger"
              onClick={() => setOpenPhSection((v) => !v)}
              aria-expanded={openPhSection}
            >
              <span>
                Optional: pH Test{' '}
                {phTestMethod !== 'not_tested' && (
                  <span className="pill pill-manual" style={{ marginLeft: 8 }}>
                    Added
                  </span>
                )}
              </span>
              {openPhSection ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>

            {openPhSection && (
              <div className="clean-accordion-body">
                <div className="citation-box" style={{ fontSize: '0.84rem' }}>
                  Below 7 = acidic, 7 = neutral, above 7 = alkaline.{' '}
                  {phRules[0] && (
                    <>
                      General mature compost range: <strong>{formatRuleRange(phRules[0])}</strong>{' '}
                      (not a readiness test —{' '}
                      <a href={phRules[0].sourceUrl} target="_blank" rel="noreferrer">
                        {phRules[0].sourceTitle} <ExternalLink size={11} style={{ display: 'inline' }} />
                      </a>
                      ).
                    </>
                  )}
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="ph-method">Test kit or method</label>
                    <select
                      id="ph-method"
                      className="select"
                      value={phTestMethod}
                      onChange={(e) => setPhTestMethod(e.target.value as PhTestMethod)}
                    >
                      <option value="not_tested">Not tested</option>
                      <option value="test_strips">pH test strips</option>
                      <option value="digital_meter">Digital pH meter</option>
                      <option value="liquid_drop_kit">Liquid drop test kit</option>
                      <option value="slurry_meter">Slurry meter</option>
                      <option value="lab_test">Laboratory test</option>
                      <option value="other">Other kit</option>
                    </select>
                  </div>
                  {phTestMethod !== 'not_tested' && (
                    <div className="field">
                      <label htmlFor="ph-kit-name">Kit brand / model</label>
                      <input
                        id="ph-kit-name"
                        className="input"
                        value={phKitName}
                        onChange={(e) => setPhKitName(e.target.value)}
                        placeholder="e.g., GardenLab Strips 4–9"
                      />
                    </div>
                  )}
                </div>

                {phTestMethod !== 'not_tested' && (
                  <>
                    <div className="grid-2">
                      <div className="field">
                        <label htmlFor="ph-value">Numeric pH (0–14, from kit chart or meter)</label>
                        <input
                          id="ph-value"
                          type="number"
                          step="0.1"
                          min="0"
                          max="14"
                          className="input mono"
                          value={phValue}
                          onChange={(e) => setPhValue(e.target.value)}
                          placeholder="Optional if only color"
                        />
                        {errors.phValue && <div className="field-error">{errors.phValue}</div>}
                        {phValue.trim() !== '' &&
                          !Number.isNaN(Number(phValue)) &&
                          (Number(phValue) < 5.5 || Number(phValue) > 8.5) && (
                            <div className="callout callout-attention" style={{ padding: '8px 10px', fontSize: '0.83rem' }}>
                              Unusual pH — repeat the test or use a lab test. Do not add lime or
                              sulfur from one reading.
                            </div>
                          )}
                      </div>
                      <div className="field">
                        <label htmlFor="ph-color">Strip color or printed label</label>
                        <input
                          id="ph-color"
                          className="input"
                          value={phKitColorLabel}
                          onChange={(e) => setPhKitColorLabel(e.target.value)}
                          placeholder="e.g., Olive green"
                        />
                        <span className="field-hint">
                          NSCT saves color separately and never guesses a number from color.
                        </span>
                      </div>
                    </div>

                    <div className="row-wrap">
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                        <Camera size={15} /> {phPhotoUrl ? 'Replace pH photo' : 'Attach pH photo'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleUpload(e, 'ph')}
                          style={{ display: 'none' }}
                        />
                      </label>
                      {phPhotoUrl && (
                        <img src={phPhotoUrl} alt="pH kit photo" className="photo-thumb" />
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* OPTIONAL ACCORDION 2: TURNING, MATERIALS & PESTS */}
          <div className="clean-accordion">
            <button
              type="button"
              className="clean-accordion-trigger"
              onClick={() => setOpenExtraSection((v) => !v)}
              aria-expanded={openExtraSection}
            >
              <span>Optional: Turning, Materials &amp; Pests</span>
              {openExtraSection ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>

            {openExtraSection && (
              <div className="clean-accordion-body">
                <div className="grid-3">
                  <div className="field">
                    <label htmlFor="last-turned">Last turned</label>
                    <select
                      id="last-turned"
                      className="select"
                      value={lastTurned}
                      onChange={(e) => setLastTurned(e.target.value as LastTurnedOption)}
                    >
                      <option value="unknown">Not sure</option>
                      <option value="today">Today</option>
                      <option value="within_week">Within 7 days</option>
                      <option value="over_week_ago">More than 7 days ago</option>
                      <option value="never">Never</option>
                      <option value="not_normally_turned">This method is not normally turned</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="structure">Structure</label>
                    <select
                      id="structure"
                      className="select"
                      value={structure}
                      onChange={(e) => setStructure(e.target.value as StructureOption)}
                    >
                      <option value="unknown">Unknown</option>
                      <option value="loose">Loose</option>
                      <option value="compact">Compact</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="drainage">Extra liquid</label>
                    <select
                      id="drainage"
                      className="select"
                      value={drainage}
                      onChange={(e) => setDrainage(e.target.value as DrainageOption)}
                    >
                      <option value="unknown">Unknown</option>
                      <option value="none">No extra liquid</option>
                      <option value="some_liquid">Some liquid</option>
                      <option value="lots_of_liquid">Lots of liquid</option>
                    </select>
                  </div>
                </div>

                {materialRules.length > 0 && (
                  <div className="citation-box" style={{ fontSize: '0.84rem' }}>
                    {materialRules[0].summary}{' '}
                    <a href={materialRules[0].sourceUrl} target="_blank" rel="noreferrer">
                      {materialRules[0].sourceTitle} ({materialRules[0].sourcePublishedOrReviewedDate})
                    </a>
                  </div>
                )}

                <div className="grid-2">
                  <div className="field">
                    <div className="field-label">Greens added</div>
                    <div className="row-wrap">
                      {GREENS_OPTIONS.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={`choice-pill ${greensAdded.includes(item) ? 'selected' : ''}`}
                          style={{ minHeight: 38, padding: '6px 11px', width: 'auto' }}
                          onClick={() => toggleList(greensAdded, setGreensAdded, item)}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <div className="field-label">Browns added</div>
                    <div className="row-wrap">
                      {BROWNS_OPTIONS.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={`choice-pill ${brownsAdded.includes(item) ? 'selected' : ''}`}
                          style={{ minHeight: 38, padding: '6px 11px', width: 'auto' }}
                          onClick={() => toggleList(brownsAdded, setBrownsAdded, item)}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="mat-vol">Approx. amount / volume</label>
                    <input
                      id="mat-vol"
                      className="input"
                      value={materialsVolumeNote}
                      onChange={(e) => setMaterialsVolumeNote(e.target.value)}
                      placeholder="e.g., 1 bucket scraps + 3 buckets leaves"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chopped">Large pieces chopped?</label>
                    <select
                      id="chopped"
                      className="select"
                      value={largePiecesChopped}
                      onChange={(e) => setLargePiecesChopped(e.target.value as ChoppedOption)}
                    >
                      <option value="unknown">Unknown</option>
                      <option value="yes">Yes</option>
                      <option value="partially">Partially</option>
                      <option value="no">No</option>
                    </select>
                  </div>
                </div>

                <div className="field">
                  <div className="field-label">Pests observed</div>
                  <div className="choice-grid">
                    {(
                      [
                        ['no_pests', 'No pests'],
                        ['flies', 'Flies'],
                        ['rodents', 'Rodents'],
                        ['other', 'Other'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`choice-pill ${pests.includes(val) ? 'selected' : ''}`}
                        onClick={() => togglePest(val)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {pests.includes('other') && (
                    <input
                      className="input"
                      value={pestNotes}
                      onChange={(e) => setPestNotes(e.target.value)}
                      placeholder="Pest notes..."
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* OPTIONAL ACCORDION 3: MOISTURE METER, DATE, PHOTOS & NOTES */}
          <div className="clean-accordion">
            <button
              type="button"
              className="clean-accordion-trigger"
              onClick={() => setOpenPhotosNotes((v) => !v)}
              aria-expanded={openPhotosNotes}
            >
              <span>Optional: Moisture Meter %, Photos, Date &amp; Notes</span>
              {openPhotosNotes ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>

            {openPhotosNotes && (
              <div className="clean-accordion-body">
                <div className="field">
                  <label htmlFor="check-datetime">Date &amp; time of check</label>
                  <input
                    id="check-datetime"
                    type="datetime-local"
                    className="input"
                    value={observedAt}
                    onChange={(e) => setObservedAt(e.target.value)}
                  />
                </div>

                <label className="row-wrap" style={{ cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={showMoistureMeter}
                    onChange={(e) => setShowMoistureMeter(e.target.checked)}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Record managed-compost moisture meter %</span>
                </label>

                {showMoistureMeter && (
                  <div className="form-stack" style={{ gap: 10 }}>
                    {moistureRules[0] && (
                      <div className="citation-box" style={{ fontSize: '0.83rem' }}>
                        Approx. target: <strong>{formatRuleRange(moistureRules[0])}</strong> (broad
                        range 40–65%). {moistureRules[0].plainLanguageCaveat}{' '}
                        <a href={moistureRules[0].sourceUrl} target="_blank" rel="noreferrer">
                          {moistureRules[0].sourceTitle} ({moistureRules[0].sourcePublishedOrReviewedDate})
                        </a>
                      </div>
                    )}
                    <div className="grid-3">
                      <div className="field">
                        <label htmlFor="moisture-pct">Moisture %</label>
                        <input
                          id="moisture-pct"
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          className="input mono"
                          value={moistureMeterPercent}
                          onChange={(e) => setMoistureMeterPercent(e.target.value)}
                          placeholder="e.g., 55"
                        />
                        {errors.moistureMeterPercent && (
                          <div className="field-error">{errors.moistureMeterPercent}</div>
                        )}
                      </div>
                      <div className="field">
                        <label htmlFor="moisture-dev">Meter model</label>
                        <input
                          id="moisture-dev"
                          className="input"
                          value={moistureMeterDevice}
                          onChange={(e) => setMoistureMeterDevice(e.target.value)}
                          placeholder="e.g., SoilCheck Pro"
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="moisture-method">Method</label>
                        <select
                          id="moisture-method"
                          className="select"
                          value={moistureMeterMethod}
                          onChange={(e) =>
                            setMoistureMeterMethod(e.target.value as MoistureMeterMethod | '')
                          }
                        >
                          <option value="">Select...</option>
                          <option value="handheld_probe">Handheld probe</option>
                          <option value="capacitive_sensor">Capacitive sensor</option>
                          <option value="oven_dry">Oven dry test</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                <div className="row-wrap">
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <Camera size={15} /> {uploading ? 'Uploading...' : 'Add photo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleUpload(e, 'appearance')}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {appearancePhotoUrls.map((url, idx) => (
                    <img
                      key={url}
                      src={url}
                      alt={`Check photo ${idx + 1}`}
                      className="photo-thumb"
                    />
                  ))}
                </div>

                <div className="field">
                  <label htmlFor="check-notes">Notes</label>
                  <textarea
                    id="check-notes"
                    className="textarea"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Anything worth remembering next time..."
                  />
                </div>
              </div>
            )}
          </div>

          {/* OPTIONAL ACCORDION 4: ADVANCED SCIENTIFIC / LAB READINGS */}
          <div className="clean-accordion">
            <button
              type="button"
              className="clean-accordion-trigger"
              onClick={() => setOpenLabSection((v) => !v)}
              aria-expanded={openLabSection}
            >
              <span>Optional: Lab / Scientific Readings (C:N, O₂, EC, Organic Matter)</span>
              {openLabSection ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>

            {openLabSection && (
              <div className="clean-accordion-body">
                <div className="field-hint">
                  For community gardens, farms, or lab tests. Leave blank if you do not have a
                  meter or lab report — NSCT never fabricates missing scientific readings.
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="cn-ratio">C:N Ratio (e.g., 28 for 28:1)</label>
                    <input
                      id="cn-ratio"
                      type="number"
                      step="0.5"
                      min="1"
                      max="200"
                      className="input mono"
                      value={cnRatio}
                      onChange={(e) => setCnRatio(e.target.value)}
                      placeholder="Optional (1–200)"
                    />
                    {errors.cnRatio && <div className="field-error">{errors.cnRatio}</div>}
                  </div>
                  <div className="field">
                    <label htmlFor="cn-source">C:N Source</label>
                    <select
                      id="cn-source"
                      className="select"
                      value={cnRatioSource}
                      onChange={(e) =>
                        setCnRatioSource(e.target.value as 'measured' | 'estimated' | '')
                      }
                    >
                      <option value="">Select if entered...</option>
                      <option value="measured">Lab measured</option>
                      <option value="estimated">Estimated from recipe</option>
                    </select>
                  </div>
                </div>

                <div className="grid-3">
                  <div className="field">
                    <label htmlFor="oxygen-pct">Oxygen O₂ (%)</label>
                    <input
                      id="oxygen-pct"
                      type="number"
                      step="0.1"
                      min="0"
                      max="25"
                      className="input mono"
                      value={oxygenPercent}
                      onChange={(e) => setOxygenPercent(e.target.value)}
                      placeholder="e.g., 12"
                    />
                    {errors.oxygenPercent && (
                      <div className="field-error">{errors.oxygenPercent}</div>
                    )}
                  </div>
                  <div className="field">
                    <label htmlFor="ec-mscm">EC / Salinity (mS/cm)</label>
                    <input
                      id="ec-mscm"
                      type="number"
                      step="0.1"
                      min="0"
                      max="30"
                      className="input mono"
                      value={ecMsCm}
                      onChange={(e) => setEcMsCm(e.target.value)}
                      placeholder="e.g., 2.4"
                    />
                    {errors.ecMsCm && <div className="field-error">{errors.ecMsCm}</div>}
                  </div>
                  <div className="field">
                    <label htmlFor="om-pct">Organic Matter (%)</label>
                    <input
                      id="om-pct"
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      className="input mono"
                      value={organicMatterPercent}
                      onChange={(e) => setOrganicMatterPercent(e.target.value)}
                      placeholder="e.g., 48"
                    />
                    {errors.organicMatterPercent && (
                      <div className="field-error">{errors.organicMatterPercent}</div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
            {saving ? 'Saving...' : initialCheck ? 'Save Changes' : 'Save Check'}
          </button>
        </div>
      </form>
    </div>
  );
}
