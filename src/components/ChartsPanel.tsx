import React, { useMemo, useState } from 'react';
import { ExternalLink, Info } from 'lucide-react';
import { formatRuleRange, toCelsius } from '@shared/stageEngine';
import {
  formatDateTime,
  formatShortDate,
  methodLabel,
  MOISTURE_LABELS,
  PH_METHOD_LABELS,
} from '../utils/format';
import type {
  BatchAnalysis,
  CheckRecord,
  GuidanceRule,
  Pile,
  SensorReading,
  TemperatureUnit,
} from '@shared/types';

function toDisplayTemp(val: number, unit: TemperatureUnit, target: TemperatureUnit): number {
  if (unit === target) return val;
  if (target === 'F') return Number(((val * 9) / 5 + 32).toFixed(1));
  return Number((((val - 32) * 5) / 9).toFixed(1));
}

function LocationMarker({
  location,
  cx,
  cy,
  fill,
}: {
  location: string;
  cx: number;
  cy: number;
  fill: string;
}) {
  switch (location) {
    case 'center':
      return <circle cx={cx} cy={cy} r={6} fill={fill} stroke="#fff" strokeWidth={1.8} />;
    case 'edge':
      return (
        <rect
          x={cx - 5.5}
          y={cy - 5.5}
          width={11}
          height={11}
          fill={fill}
          stroke="#fff"
          strokeWidth={1.8}
        />
      );
    case 'top':
      return (
        <polygon
          points={`${cx},${cy - 7} ${cx + 6.5},${cy + 5.5} ${cx - 6.5},${cy + 5.5}`}
          fill={fill}
          stroke="#fff"
          strokeWidth={1.6}
        />
      );
    case 'bottom':
      return (
        <polygon
          points={`${cx},${cy - 7} ${cx + 6.5},${cy} ${cx},${cy + 7} ${cx - 6.5},${cy}`}
          fill={fill}
          stroke="#fff"
          strokeWidth={1.6}
        />
      );
    default:
      return (
        <g>
          <circle cx={cx} cy={cy} r={6} fill={fill} stroke="#fff" strokeWidth={1.8} />
          <circle cx={cx} cy={cy} r={2} fill="#fff" />
        </g>
      );
  }
}

const LOCATION_COLORS: Record<string, string> = {
  center: '#1f4e36',
  edge: '#b45309',
  top: '#0369a1',
  bottom: '#6d28d9',
  custom: '#9f1239',
};

export function ChartsPanel({
  pile,
  timeZone,
  checks,
  sensorReadings,
  applicableRules,
  preferredUnit,
  healthHistory = [],
}: {
  pile: Pile;
  timeZone: string;
  checks: CheckRecord[];
  sensorReadings: SensorReading[];
  applicableRules: GuidanceRule[];
  preferredUnit: TemperatureUnit;
  healthHistory?: BatchAnalysis['healthHistory'];
}) {
  const [displayUnit, setDisplayUnit] = useState<TemperatureUnit>(preferredUnit);
  const [includeFreshSensors, setIncludeFreshSensors] = useState(true);
  const [selectedTempPoint, setSelectedTempPoint] = useState<string | null>(null);

  const sortedChecks = useMemo(
    () => [...checks].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt)),
    [checks]
  );

  // --- TEMPERATURE CHART DATA ---
  // Keep every check date slot on the X-axis so checks without temperature show as EXPLICIT GAPS!
  const tempSlots = useMemo(() => {
    const slots: Array<{
      id: string;
      timeMs: number;
      iso: string;
      source: 'manual' | 'sensor';
      isEdited?: boolean;
      readings: Array<{
        key: string;
        exactLabel: string;
        displayValue: number;
        location: string;
        locLabel: string;
        sourceLabel: string;
      }>;
    }> = [];

    for (const c of sortedChecks) {
      slots.push({
        id: c.id,
        timeMs: Date.parse(c.observedAt),
        iso: c.observedAt,
        source: c.source,
        isEdited: c.isEdited,
        readings: c.temperatureReadings.map((r) => ({
          key: `${c.id}_${r.id}`,
          exactLabel: `${r.value}°${r.unit}`,
          displayValue: toDisplayTemp(r.value, r.unit, displayUnit),
          location: r.location,
          locLabel: r.location === 'custom' ? r.customLocation || 'Custom' : r.location,
          sourceLabel: c.source === 'sensor' ? 'Sensor' : 'Manual',
        })),
      });
    }

    if (includeFreshSensors) {
      for (const sr of sensorReadings) {
        if (sr.metric !== 'temperature' || sr.isStale || sr.connectionStatus === 'disconnected') {
          continue;
        }
        const srUnit: TemperatureUnit = sr.unit.includes('F') ? 'F' : 'C';
        slots.push({
          id: sr.id,
          timeMs: Date.parse(sr.recordedAt),
          iso: sr.recordedAt,
          source: 'sensor',
          readings: [
            {
              key: sr.id,
              exactLabel: `${sr.value}°${srUnit}`,
              displayValue: toDisplayTemp(sr.value, srUnit, displayUnit),
              location: sr.probeLocation,
              locLabel: `${sr.probeLocation} (${sr.deviceName})`,
              sourceLabel: `Sensor: ${sr.deviceName}`,
            },
          ],
        });
      }
    }

    return slots.sort((a, b) => a.timeMs - b.timeMs);
  }, [sortedChecks, sensorReadings, displayUnit, includeFreshSensors]);

  const tempPointsFlat = tempSlots.flatMap((s) =>
    s.readings.map((r) => ({ ...r, iso: s.iso, timeMs: s.timeMs, isEdited: s.isEdited }))
  );

  // Method-specific approximate temperature guidance band (NEVER hot pile for worm/passive/not_sure!)
  const tempBand = useMemo(() => {
    if (pile.method === 'hot_pile' || pile.method === 'in_vessel' || pile.method === 'windrow') {
      const rule = applicableRules.find((r) => r.slug === 'hot-pile-active-temp');
      if (rule && rule.minValue != null && rule.maxValue != null) {
        const min = displayUnit === 'C' ? rule.minValue : toDisplayTemp(rule.minValue, 'C', 'F');
        const max = displayUnit === 'C' ? rule.maxValue : toDisplayTemp(rule.maxValue, 'C', 'F');
        return { min, max, rule };
      }
    }
    if (pile.method === 'worm_bin') {
      const rule = applicableRules.find((r) => r.slug === 'worm-bin-preferred-temp');
      if (rule && rule.minValue != null && rule.maxValue != null) {
        const min = displayUnit === 'C' ? rule.minValue : toDisplayTemp(rule.minValue, 'C', 'F');
        const max = displayUnit === 'C' ? rule.maxValue : toDisplayTemp(rule.maxValue, 'C', 'F');
        return { min, max, rule };
      }
    }
    return null;
  }, [pile.method, applicableRules, displayUnit]);

  // --- pH CHART DATA (strictly grouped by compatible kit/method) ---
  const phGroups = useMemo(() => {
    const map = new Map<
      string,
      { label: string; points: Array<{ id: string; iso: string; value: number; isEdited: boolean }> }
    >();
    let colorOnlyCount = 0;
    for (const c of sortedChecks) {
      if (c.phTestMethod === 'not_tested') continue;
      if (c.phValue == null) {
        if (c.phKitColorLabel) colorOnlyCount += 1;
        continue;
      }
      const key = `${c.phTestMethod}::${(c.phKitName || 'Unspecified kit').trim()}`;
      const label = `${PH_METHOD_LABELS[c.phTestMethod] || c.phTestMethod} — ${
        c.phKitName?.trim() || 'Unspecified kit'
      }`;
      const existing = map.get(key) || { label, points: [] };
      existing.points.push({
        id: c.id,
        iso: c.observedAt,
        value: c.phValue,
        isEdited: c.isEdited,
      });
      map.set(key, existing);
    }
    return { groups: Array.from(map.entries()), colorOnlyCount };
  }, [sortedChecks]);

  const [selectedPhGroupKey, setSelectedPhGroupKey] = useState<string>('');
  const activePhGroup =
    phGroups.groups.find(([k]) => k === selectedPhGroupKey) || phGroups.groups[0] || null;
  const maturePhRule = applicableRules.find((r) => r.slug === 'mature-compost-ph-general');

  // --- MOISTURE METER CHART DATA (strictly grouped by comparable device & method) ---
  const moistureGroups = useMemo(() => {
    const map = new Map<
      string,
      { label: string; points: Array<{ id: string; iso: string; value: number; isEdited: boolean }> }
    >();
    for (const c of sortedChecks) {
      if (c.moistureMeterPercent == null) continue;
      const dev = c.moistureMeterDevice?.trim() || 'Unspecified meter';
      const meth = c.moistureMeterMethod || 'unspecified_method';
      const key = `${dev}::${meth}`;
      const label = `${dev} (${meth.replace(/_/g, ' ')})`;
      const existing = map.get(key) || { label, points: [] };
      existing.points.push({
        id: c.id,
        iso: c.observedAt,
        value: c.moistureMeterPercent,
        isEdited: c.isEdited,
      });
      map.set(key, existing);
    }
    return Array.from(map.entries());
  }, [sortedChecks]);

  const [selectedMoistureGroupKey, setSelectedMoistureGroupKey] = useState<string>('');
  const activeMoistureGroup =
    moistureGroups.find(([k]) => k === selectedMoistureGroupKey) || moistureGroups[0] || null;
  const moistureTargetRule = applicableRules.find((r) => r.slug === 'managed-moisture-target');
  const moistureBroadRule = applicableRules.find((r) => r.slug === 'managed-moisture-broad-range');

  // SVG dimensions helper
  const W = 720;
  const H = 260;
  const pad = { top: 22, right: 24, bottom: 44, left: 54 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  // Temperature Y-axis bounds
  const tempMinY = useMemo(() => {
    const vals = tempPointsFlat.map((p) => p.displayValue);
    if (tempBand) vals.push(tempBand.min);
    const min = vals.length ? Math.min(...vals) : 0;
    return Math.floor(Math.min(min - 5, displayUnit === 'C' ? 0 : 32) / 5) * 5;
  }, [tempPointsFlat, tempBand, displayUnit]);

  const tempMaxY = useMemo(() => {
    const vals = tempPointsFlat.map((p) => p.displayValue);
    if (tempBand) vals.push(tempBand.max);
    const max = vals.length ? Math.max(...vals) : displayUnit === 'C' ? 75 : 170;
    return Math.ceil((max + 8) / 10) * 10;
  }, [tempPointsFlat, tempBand, displayUnit]);

  const yScaleTemp = (val: number) =>
    pad.top + plotH - ((val - tempMinY) / Math.max(1, tempMaxY - tempMinY)) * plotH;

  const xScaleIndex = (idx: number, total: number) =>
    total <= 1
      ? pad.left + plotW / 2
      : pad.left + 24 + (idx / (total - 1)) * Math.max(1, plotW - 48);

  const activeTempPointInfo = tempPointsFlat.find((p) => p.key === selectedTempPoint);

  const tempPlainSummary = useMemo(() => {
    if (tempPointsFlat.length === 0) return '';
    const latest = tempPointsFlat[tempPointsFlat.length - 1];
    const first = tempPointsFlat[0];
    if (tempPointsFlat.length === 1) {
      return `What this graph shows: One reading recorded so far (${latest.exactLabel}). Add another check in a few days to see whether your batch is warming up or cooling down.`;
    }
    const delta = Number((latest.displayValue - first.displayValue).toFixed(1));
    const trendWord =
      delta > 3
        ? `warmed up by +${delta}°${displayUnit}`
        : delta < -3
          ? `cooled down by ${Math.abs(delta)}°${displayUnit}`
          : 'stayed relatively steady';
    return `What this graph shows: Across ${tempPointsFlat.length} readings, temperature has ${trendWord} (latest: ${latest.exactLabel}). Gaps mark checks where temperature was skipped.`;
  }, [tempPointsFlat, displayUnit]);

  const healthPlainSummary = useMemo(() => {
    if (healthHistory.length === 0) return '';
    const latest = healthHistory[healthHistory.length - 1];
    if (healthHistory.length === 1) {
      return `What this graph shows: Current snapshot health score is ${latest.healthScore}/100 (${latest.healthLabel}). Log future checks to watch condition changes over time.`;
    }
    const first = healthHistory[0];
    const diff = latest.healthScore - first.healthScore;
    const trendWord =
      diff >= 10
        ? 'improving over time'
        : diff <= -10
          ? 'dipping and needs a quick check'
          : 'holding steady';
    return `What this graph shows: Overall compost condition is ${trendWord} — currently ${latest.healthScore}/100 (${latest.healthLabel}) across ${healthHistory.length} check snapshots.`;
  }, [healthHistory]);

  return (
    <div className="form-stack" style={{ gap: 20 }}>
      {/* 0. COMPOST HEALTH HISTORY TREND */}
      {healthHistory.length > 0 && (
        <section className="card" aria-labelledby="health-chart-title">
          <div className="card-header">
            <div>
              <h3 id="health-chart-title" style={{ margin: 0 }}>
                Compost Health History
              </h3>
              <div className="field-hint">
                Snapshot score (0–100) derived from each recorded check&apos;s moisture, smell,
                aeration, and method-appropriate temperature.
              </div>
            </div>
          </div>

          <div className="chart-wrap">
            <svg
              viewBox={`0 0 ${W} 225`}
              className="chart-svg"
              role="img"
              aria-label={`Compost health history for ${pile.name}`}
            >
              {(() => {
                const yH = (v: number) => 36 + 145 - (Math.max(0, Math.min(100, v)) / 100) * 145;
                const pts = healthHistory;
                return (
                  <>
                    <rect
                      x={pad.left}
                      y={yH(100)}
                      width={plotW}
                      height={yH(75) - yH(100)}
                      fill="#dcfce7"
                      opacity={0.7}
                    />
                    <text x={pad.left} y={13} fontSize="11" fontWeight="700" fill="#166534">
                      Shaded band: Healthy zone (75–100)
                    </text>
                    {[0, 25, 50, 75, 100].map((v) => (
                      <g key={v}>
                        <line
                          x1={pad.left}
                          x2={W - pad.right}
                          y1={yH(v)}
                          y2={yH(v)}
                          stroke="#d8d0c0"
                          strokeDasharray="3 3"
                        />
                        <text x={pad.left - 8} y={yH(v) + 4} textAnchor="end" fontSize="11" fill="#435349">
                          {v}
                        </text>
                      </g>
                    ))}
                    {pts.map((pt, idx) => {
                      if (idx === pts.length - 1) return null;
                      const next = pts[idx + 1];
                      return (
                        <line
                          key={`hl_${idx}`}
                          x1={xScaleIndex(idx, pts.length)}
                          y1={yH(pt.healthScore)}
                          x2={xScaleIndex(idx + 1, pts.length)}
                          y2={yH(next.healthScore)}
                          stroke="#185637"
                          strokeWidth={2.5}
                        />
                      );
                    })}
                    {pts.map((pt, idx) => {
                      const x = xScaleIndex(idx, pts.length);
                      const y = yH(pt.healthScore);
                      return (
                        <g key={`hp_${idx}`}>
                          <circle
                            cx={x}
                            cy={y}
                            r={6}
                            fill={pt.healthScore >= 75 ? '#185637' : pt.healthScore >= 50 ? '#c46234' : '#a11738'}
                            stroke="#fff"
                            strokeWidth={2}
                          />
                          <text x={x} y={y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#112419">
                            {pt.healthScore}
                          </text>
                          <text x={x} y={205} textAnchor="middle" fontSize="10.5" fill="#435349">
                            {formatShortDate(pt.date, timeZone)}
                          </text>
                          <title>{`${pt.healthScore}/100 (${pt.healthLabel}) on ${formatDateTime(pt.date, timeZone)}`}</title>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>
          {healthPlainSummary && <div className="chart-plain-summary">{healthPlainSummary}</div>}
        </section>
      )}
      {/* 1. TEMPERATURE CHART */}
      <section className="card" aria-labelledby="temp-chart-title">
        <div className="card-header">
          <div>
            <h3 id="temp-chart-title" style={{ margin: 0 }}>
              Temperature Over Time ({methodLabel(pile.method)})
            </h3>
            <div className="field-hint">
              Manual checks are plotted as point-in-time snapshots. Missing readings appear as
              explicit gaps — never continuous lines across unrecorded days.
            </div>
          </div>
          <div className="row-wrap">
            <div role="group" aria-label="Chart temperature unit" className="row-wrap" style={{ gap: 4 }}>
              <button
                type="button"
                className={`btn btn-sm ${displayUnit === 'C' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setDisplayUnit('C')}
              >
                °C
              </button>
              <button
                type="button"
                className={`btn btn-sm ${displayUnit === 'F' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setDisplayUnit('F')}
              >
                °F
              </button>
            </div>
            {sensorReadings.some((s) => s.metric === 'temperature' && !s.isStale) && (
              <label className="row-wrap" style={{ fontSize: '0.88rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeFreshSensors}
                  onChange={(e) => setIncludeFreshSensors(e.target.checked)}
                />
                Include current sensors
              </label>
            )}
          </div>
        </div>

        {tempPointsFlat.length === 0 ? (
          <div className="card-subtle">
            No numeric temperature readings recorded yet for this pile.
          </div>
        ) : (
          <>
            <div className="chart-wrap">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="chart-svg"
                role="img"
                aria-label={`Temperature readings over time for ${pile.name} in degrees ${displayUnit}`}
              >
                {/* Method-specific approximate guidance band */}
                {tempBand && (
                  <>
                    <rect
                      x={pad.left}
                      y={yScaleTemp(tempBand.max)}
                      width={plotW}
                      height={Math.max(0, yScaleTemp(tempBand.min) - yScaleTemp(tempBand.max))}
                      fill={pile.method === 'worm_bin' ? '#dcfce7' : '#fef3c7'}
                      opacity={0.75}
                    />
                    <text
                      x={pad.left + 8}
                      y={yScaleTemp(tempBand.max) + 15}
                      fontSize="11"
                      fontWeight="700"
                      fill={pile.method === 'worm_bin' ? '#166534' : '#92400e'}
                    >
                      Approx. guidance ({methodLabel(pile.method)}): {tempBand.min}–{tempBand.max}°
                      {displayUnit} — not a pass/fail limit
                    </text>
                  </>
                )}

                {/* Horizontal Y gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const val = Math.round(tempMinY + frac * (tempMaxY - tempMinY));
                  const y = yScaleTemp(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={pad.left}
                        x2={W - pad.right}
                        y1={y}
                        y2={y}
                        stroke="#d8d0c0"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        fontSize="11"
                        fill="#435349"
                      >
                        {val}°{displayUnit}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis slots and gap markers */}
                {tempSlots.map((slot, idx) => {
                  const x = xScaleIndex(idx, tempSlots.length);
                  const isMissing = slot.readings.length === 0;
                  return (
                    <g key={slot.id}>
                      {isMissing && (
                        <>
                          <line
                            x1={x}
                            x2={x}
                            y1={pad.top}
                            y2={H - pad.bottom}
                            stroke="#b9ae9a"
                            strokeDasharray="4 4"
                          />
                          <text
                            x={x}
                            y={pad.top + 12}
                            textAnchor="middle"
                            fontSize="10"
                            fill="#5d6c62"
                          >
                            No temp
                          </text>
                        </>
                      )}
                      <text
                        x={x}
                        y={H - pad.bottom + 18}
                        textAnchor="middle"
                        fontSize="10.5"
                        fill="#435349"
                      >
                        {formatShortDate(slot.iso, timeZone)}
                      </text>
                    </g>
                  );
                })}

                {/* Connect ONLY adjacent check slots for same location (breaks automatically when a slot has no reading!) */}
                {['center', 'edge', 'top', 'bottom', 'custom'].map((loc) => {
                  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
                  for (let i = 0; i < tempSlots.length - 1; i++) {
                    const curr = tempSlots[i].readings.find((r) => r.location === loc);
                    const next = tempSlots[i + 1].readings.find((r) => r.location === loc);
                    if (curr && next) {
                      segments.push({
                        x1: xScaleIndex(i, tempSlots.length),
                        y1: yScaleTemp(curr.displayValue),
                        x2: xScaleIndex(i + 1, tempSlots.length),
                        y2: yScaleTemp(next.displayValue),
                      });
                    }
                  }
                  return segments.map((seg, sIdx) => (
                    <line
                      key={`${loc}_${sIdx}`}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={LOCATION_COLORS[loc] || '#1f4e36'}
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      opacity={0.7}
                    />
                  ));
                })}

                {/* Data points with shape encoding per location */}
                {tempSlots.map((slot, idx) => {
                  const x = xScaleIndex(idx, tempSlots.length);
                  return slot.readings.map((r) => {
                    const y = yScaleTemp(r.displayValue);
                    const color = LOCATION_COLORS[r.location] || '#1f4e36';
                    return (
                      <g
                        key={r.key}
                        role="button"
                        tabIndex={0}
                        aria-label={`${r.exactLabel} at ${r.locLabel} on ${formatDateTime(slot.iso, timeZone)} (${r.sourceLabel})`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedTempPoint(r.key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTempPoint(r.key);
                          }
                        }}
                      >
                        <LocationMarker location={r.location} cx={x} cy={y} fill={color} />
                        <title>
                          {`${r.exactLabel} (${r.locLabel}) — ${formatDateTime(slot.iso, timeZone)} [${r.sourceLabel}]`}
                        </title>
                      </g>
                    );
                  });
                })}
              </svg>
            </div>

            {/* Shape + color legend (never color alone) */}
            <div className="row-wrap" style={{ fontSize: '0.84rem', marginTop: 8 }}>
              <strong>Locations (shape + color):</strong>
              <span>● Center</span>
              <span>■ Edge</span>
              <span>▲ Top</span>
              <span>◆ Bottom</span>
              <span>◉ Custom</span>
              <span style={{ color: 'var(--ink-muted)' }}>· Dashed lines break where readings are missing</span>
            </div>

            {activeTempPointInfo && (
              <div className="card-subtle" style={{ marginTop: 10, fontSize: '0.9rem' }}>
                <strong>Selected reading:</strong>{' '}
                <span className="mono">{activeTempPointInfo.exactLabel}</span> (exact entered) at{' '}
                <strong>{activeTempPointInfo.locLabel}</strong> ·{' '}
                {formatDateTime(activeTempPointInfo.iso, timeZone)} ·{' '}
                <span className="pill pill-neutral">{activeTempPointInfo.sourceLabel}</span>
                {activeTempPointInfo.isEdited && (
                  <span className="pill pill-edited" style={{ marginLeft: 6 }}>
                    Edited
                  </span>
                )}
              </div>
            )}

            {tempPlainSummary && <div className="chart-plain-summary">{tempPlainSummary}</div>}

            {tempBand && (
              <div className="citation-box" style={{ marginTop: 10 }}>
                <strong>Guidance band citation:</strong> {tempBand.rule.title} (
                <span className="mono">{formatRuleRange(tempBand.rule)}</span>) —{' '}
                {tempBand.rule.plainLanguageCaveat}{' '}
                <a href={tempBand.rule.sourceUrl} target="_blank" rel="noreferrer">
                  {tempBand.rule.sourceTitle} ({tempBand.rule.sourcePublishedOrReviewedDate}){' '}
                  <ExternalLink size={12} style={{ display: 'inline' }} />
                </a>
              </div>
            )}
          </>
        )}
      </section>

      {/* 2. pH CHART (ONLY COMPATIBLE TEST KITS/METHODS) */}
      <section className="card" aria-labelledby="ph-chart-title">
        <div className="card-header">
          <div>
            <h3 id="ph-chart-title" style={{ margin: 0 }}>
              pH History (Grouped by Compatible Test Kit)
            </h3>
            <div className="field-hint">
              pH values are charted only within the same test kit/method. Color-only strip labels
              are never converted into guessed numbers.
            </div>
          </div>
        </div>

        {phGroups.colorOnlyCount > 0 && (
          <div className="callout callout-info" style={{ marginBottom: 12 }}>
            <Info size={18} style={{ flexShrink: 0 }} />
            <span>
              {phGroups.colorOnlyCount} check(s) recorded a strip color or label without a numeric
              pH value. Those entries remain in your timeline and exports, and are not plotted as
              numbers.
            </span>
          </div>
        )}

        {phGroups.groups.length === 0 ? (
          <div className="card-subtle">
            No numeric pH readings recorded yet. Remember: pH alone is never a compost readiness
            test.
          </div>
        ) : (
          <>
            <div className="row-wrap" style={{ marginBottom: 12 }}>
              <strong style={{ fontSize: '0.88rem' }}>Test kit / method:</strong>
              {phGroups.groups.map(([key, grp]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm ${
                    activePhGroup?.[0] === key ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setSelectedPhGroupKey(key)}
                >
                  {grp.label} ({grp.points.length})
                </button>
              ))}
            </div>

            {activePhGroup && (
              <div className="chart-wrap">
                <svg
                  viewBox={`0 0 ${W} 220`}
                  className="chart-svg"
                  role="img"
                  aria-label={`pH chart using ${activePhGroup[1].label}`}
                >
                  {/* General mature compost pH 6-8 band */}
                  {(() => {
                    const yPh = (v: number) => 20 + 150 - ((v - 3) / 8) * 150;
                    const pts = activePhGroup[1].points;
                    return (
                      <>
                        <rect
                          x={pad.left}
                          y={yPh(8)}
                          width={plotW}
                          height={yPh(6) - yPh(8)}
                          fill="#dcfce7"
                          opacity={0.7}
                        />
                        <text x={pad.left} y={13} fontSize="11" fontWeight="700" fill="#166534">
                          Shaded band: Common general mature compost range pH 6–8 (Cornell — NOT a readiness test)
                        </text>
                        {[4, 5, 6, 7, 8, 9, 10].map((v) => (
                          <g key={v}>
                            <line
                              x1={pad.left}
                              x2={W - pad.right}
                              y1={yPh(v)}
                              y2={yPh(v)}
                              stroke={v === 7 ? '#5d6c62' : '#d8d0c0'}
                              strokeDasharray={v === 7 ? 'none' : '3 3'}
                            />
                            <text x={pad.left - 8} y={yPh(v) + 4} textAnchor="end" fontSize="11" fill="#435349">
                              {v.toFixed(0)}
                            </text>
                          </g>
                        ))}
                        {pts.map((pt, idx) => {
                          const x = xScaleIndex(idx, pts.length);
                          const y = yPh(Math.max(3, Math.min(11, pt.value)));
                          return (
                            <g key={pt.id}>
                              <circle cx={x} cy={y} r={6} fill="#1f4e36" stroke="#fff" strokeWidth={2} />
                              <text x={x} y={y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#19241d">
                                {pt.value}
                              </text>
                              <text x={x} y={196} textAnchor="middle" fontSize="10.5" fill="#435349">
                                {formatShortDate(pt.iso, timeZone)}
                              </text>
                              <title>{`pH ${pt.value} (${activePhGroup[1].label}) on ${formatDateTime(pt.iso, timeZone)}`}</title>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}

            {activePhGroup && (
              <div className="chart-plain-summary">
                What this graph shows: {activePhGroup[1].points.length} reading(s) using{' '}
                <strong>{activePhGroup[1].label}</strong> (latest pH{' '}
                {activePhGroup[1].points[activePhGroup[1].points.length - 1]?.value}). Remember that
                most healthy compost naturally shifts toward pH 6–8 as it finishes — pH alone is not
                a readiness test.
              </div>
            )}

            {maturePhRule && (
              <div className="citation-box" style={{ marginTop: 10 }}>
                <strong>Source:</strong>{' '}
                <a href={maturePhRule.sourceUrl} target="_blank" rel="noreferrer">
                  {maturePhRule.sourceTitle} ({maturePhRule.sourcePublishedOrReviewedDate})
                </a>{' '}
                — {maturePhRule.plainLanguageCaveat}
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. MOISTURE HISTORY (SQUEEZE TEST STRIP + COMPARABLE METER CHART) */}
      <section className="card" aria-labelledby="moisture-chart-title">
        <div className="card-header">
          <div>
            <h3 id="moisture-chart-title" style={{ margin: 0 }}>
              Moisture Observations &amp; Comparable Meter Readings
            </h3>
            <div className="field-hint">
              Qualitative squeeze-test checks and numeric moisture meter readings are shown
              separately so incompatible devices or methods are never mixed.
            </div>
          </div>
        </div>

        {/* Qualitative Squeeze Test Strip */}
        <div style={{ marginBottom: 16 }}>
          <strong style={{ fontSize: '0.9rem' }}>Squeeze-test observations over time:</strong>
          {sortedChecks.length === 0 ? (
            <div className="field-hint" style={{ marginTop: 6 }}>
              No checks recorded yet.
            </div>
          ) : (
            <div className="row-wrap" style={{ marginTop: 8 }}>
              {sortedChecks.map((c) => (
                <div
                  key={c.id}
                  className="card-subtle"
                  style={{
                    padding: '8px 12px',
                    minWidth: 130,
                    borderStyle: c.moistureLevel === 'not_checked' ? 'dashed' : 'solid',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    {formatShortDate(c.observedAt, timeZone)}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {MOISTURE_LABELS[c.moistureLevel] || c.moistureLevel}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Numeric Meter Chart (comparable device + method only) */}
        {moistureGroups.length === 0 ? (
          <div className="card-subtle">
            No numeric moisture meter readings recorded yet. Home composters can stick to the gloved
            squeeze test above; managed systems with a meter can record % readings with device and
            method details.
          </div>
        ) : (
          <>
            <div className="row-wrap" style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: '0.88rem' }}>Comparable meter &amp; method:</strong>
              {moistureGroups.map(([key, grp]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm ${
                    activeMoistureGroup?.[0] === key ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setSelectedMoistureGroupKey(key)}
                >
                  {grp.label} ({grp.points.length})
                </button>
              ))}
            </div>

            {activeMoistureGroup && (
              <div className="chart-wrap">
                <svg
                  viewBox={`0 0 ${W} 220`}
                  className="chart-svg"
                  role="img"
                  aria-label={`Moisture meter percentages using ${activeMoistureGroup[1].label}`}
                >
                  {(() => {
                    const yPct = (v: number) => 20 + 150 - (v / 100) * 150;
                    const pts = activeMoistureGroup[1].points;
                    return (
                      <>
                        {/* 40-65% broader activity band */}
                        <rect
                          x={pad.left}
                          y={yPct(65)}
                          width={plotW}
                          height={yPct(40) - yPct(65)}
                          fill="#e0f2fe"
                          opacity={0.75}
                        />
                        {/* 50-60% approximate target band */}
                        <rect
                          x={pad.left}
                          y={yPct(60)}
                          width={plotW}
                          height={yPct(50) - yPct(60)}
                          fill="#dcfce7"
                          opacity={0.85}
                        />
                        <text x={pad.left} y={13} fontSize="10.5" fontWeight="700" fill="#075985">
                          Shaded bands: Broader approx. 40–65% · Target approx. 50–60% (managed compost)
                        </text>
                        {[0, 20, 40, 60, 80, 100].map((v) => (
                          <g key={v}>
                            <line
                              x1={pad.left}
                              x2={W - pad.right}
                              y1={yPct(v)}
                              y2={yPct(v)}
                              stroke="#d8d0c0"
                              strokeDasharray="3 3"
                            />
                            <text x={pad.left - 8} y={yPct(v) + 4} textAnchor="end" fontSize="11" fill="#435349">
                              {v}%
                            </text>
                          </g>
                        ))}
                        {pts.map((pt, idx) => {
                          const x = xScaleIndex(idx, pts.length);
                          const y = yPct(pt.value);
                          return (
                            <g key={pt.id}>
                              <rect
                                x={x - 5.5}
                                y={y - 5.5}
                                width={11}
                                height={11}
                                fill="#0f5257"
                                stroke="#fff"
                                strokeWidth={1.8}
                              />
                              <text x={x} y={y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#19241d">
                                {pt.value}%
                              </text>
                              <text x={x} y={196} textAnchor="middle" fontSize="10.5" fill="#435349">
                                {formatShortDate(pt.iso, timeZone)}
                              </text>
                              <title>{`${pt.value}% (${activeMoistureGroup[1].label}) on ${formatDateTime(pt.iso, timeZone)}`}</title>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}

            {activeMoistureGroup && (
              <div className="chart-plain-summary">
                What this graph shows: {activeMoistureGroup[1].points.length} moisture reading(s)
                from <strong>{activeMoistureGroup[1].label}</strong> (latest:{' '}
                {activeMoistureGroup[1].points[activeMoistureGroup[1].points.length - 1]?.value}%).
                Green band shows the approximate 50–60% managed target.
              </div>
            )}

            {(moistureTargetRule || moistureBroadRule) && (
              <div className="citation-box" style={{ marginTop: 10 }}>
                <strong>Moisture meter caveat &amp; source:</strong>{' '}
                {(moistureTargetRule || moistureBroadRule)?.plainLanguageCaveat}{' '}
                <a
                  href={(moistureTargetRule || moistureBroadRule)?.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {(moistureTargetRule || moistureBroadRule)?.sourceTitle} (
                  {(moistureTargetRule || moistureBroadRule)?.sourcePublishedOrReviewedDate})
                </a>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
