import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Filter,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  api,
  type AnalyticsSummaryResponse,
  type EnrichedSite,
  type HistoryEntry,
} from '../api';
import {
  clearDeviceBackup,
  readHistoryCacheFromDevice,
  saveHistoryCacheToDevice,
} from '../lib/deviceBackup';
import {
  ACTION_LABELS,
  APPEARANCE_LABELS,
  formatDateTime,
  formatShortDate,
  methodLabel,
  MOISTURE_LABELS,
  SMELL_LABELS,
} from '../utils/format';
import { formatTempExact, toCelsius } from '@shared/stageEngine';
import {
  COMPOST_METHODS,
  type ActionRecord,
  type CheckRecord,
  type SensorReading,
} from '@shared/types';

export function HistoryView({
  sites,
  onLoadSample,
  loadingSample = false,
  onDataChanged,
  onNotify,
}: {
  sites: EnrichedSite[];
  onOpenPile: (pileId: string) => void;
  onLoadSample?: () => void;
  loadingSample?: boolean;
  onDataChanged?: () => Promise<void> | void;
  onNotify?: (msg: string, isError?: boolean) => void;
}) {
  const [siteId, setSiteId] = useState('');
  const [pileId, setPileId] = useState('');
  const [method, setMethod] = useState('');
  const [q, setQ] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [usingOfflineCache, setUsingOfflineCache] = useState(false);

  const availablePiles = sites
    .filter((s) => !siteId || s.id === siteId)
    .flatMap((s) => s.piles.map((p) => ({ ...p, siteName: s.name })));

  useEffect(() => {
    let active = true;
    api
      .getAnalyticsSummary()
      .then((res) => {
        if (active) setAnalytics(res);
      })
      .catch(() => {
        const cached = readHistoryCacheFromDevice();
        if (active && cached?.analytics) setAnalytics(cached.analytics);
      });
    return () => {
      active = false;
    };
  }, [sites]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setUsingOfflineCache(false);
    api
      .getHistory({
        siteId,
        pileId,
        method,
        q,
      })
      .then((res) => {
        if (active) {
          setEntries(res.entries);
          if (!siteId && !pileId && !method && !q && res.entries.length > 0) {
            saveHistoryCacheToDevice(res.entries, analytics);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        const cached = readHistoryCacheFromDevice();
        if (cached && cached.entries.length > 0) {
          setEntries(cached.entries);
          if (cached.analytics) setAnalytics(cached.analytics);
          setUsingOfflineCache(true);
        } else {
          setError((err as Error).message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [siteId, pileId, method, q, sites]);

  const checksChrono = useMemo(
    () =>
      entries
        .filter((e) => e.kind === 'check')
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)),
    [entries]
  );

  // Graph 1: Temperature Trend (°C)
  const tempPoints = useMemo(() => {
    const pts: Array<{ id: string; date: string; tempC: number; label: string; pileName: string }> = [];
    for (const entry of checksChrono) {
      const c = entry.data as CheckRecord;
      if (c.temperatureReadings.length > 0) {
        const first = c.temperatureReadings[0];
        pts.push({
          id: entry.id,
          date: entry.timestamp,
          tempC: Number(toCelsius(first.value, first.unit).toFixed(1)),
          label: `${first.value}°${first.unit}`,
          pileName: entry.pileName,
        });
      }
    }
    return pts;
  }, [checksChrono]);

  // Graph 2: Compost Health Score Trend (0-100)
  const healthPoints = useMemo(() => {
    return checksChrono.map((entry) => {
      const c = entry.data as CheckRecord;
      let score = 75;
      if (c.smell === 'sour' || c.smell === 'rotten') score -= 25;
      if (c.smell === 'ammonia_like') score -= 12;
      if (c.smell === 'earthy' || c.smell === 'no_strong_smell') score += 10;
      if (c.moistureLevel === 'very_dry' || c.moistureLevel === 'very_wet') score -= 18;
      else if (c.moistureLevel === 'damp') score += 15;
      if (c.temperatureReadings.length > 0) {
        const tC = toCelsius(c.temperatureReadings[0].value, c.temperatureReadings[0].unit);
        if (entry.method === 'hot_pile' && tC > 71) score -= 20;
        if (entry.method === 'worm_bin' && tC > 25) score -= 25;
      }
      score = Math.max(15, Math.min(100, score));
      return {
        id: entry.id,
        date: entry.timestamp,
        score,
        pileName: entry.pileName,
      };
    });
  }, [checksChrono]);

  // Graph 3: Moisture & pH Overview
  const phPoints = useMemo(() => {
    const pts: Array<{ id: string; date: string; ph: number; pileName: string }> = [];
    for (const entry of checksChrono) {
      const c = entry.data as CheckRecord;
      if (c.phValue != null) {
        pts.push({ id: entry.id, date: entry.timestamp, ph: c.phValue, pileName: entry.pileName });
      }
    }
    return pts;
  }, [checksChrono]);

  const exportQuery = new URLSearchParams();
  if (siteId) exportQuery.set('siteId', siteId);
  if (pileId) exportQuery.set('pileId', pileId);
  const qs = exportQuery.toString() ? `?${exportQuery.toString()}` : '';

  async function handleDeleteCheck(checkId: string) {
    if (!window.confirm('Delete this saved check from Reports?')) return;
    setDeletingId(checkId);
    try {
      await api.deleteCheck(checkId);
      const remaining = entries.filter((e) => e.id !== checkId);
      setEntries(remaining);
      if (remaining.length === 0) clearDeviceBackup();
      if (onDataChanged) await onDataChanged();
      if (onNotify) onNotify('Deleted saved check.');
    } catch (err) {
      if (onNotify) onNotify((err as Error).message, true);
    } finally {
      setDeletingId(null);
    }
  }

  // Method-aware Temperature Band (NEVER apply hot-pile band to worm bins!)
  const plottedMethods = Array.from(new Set(checksChrono.map((c) => c.method)));
  const isWormOnly = plottedMethods.length === 1 && plottedMethods[0] === 'worm_bin';
  const hasWorm = plottedMethods.includes('worm_bin');
  const hasNonWorm = plottedMethods.some((m) => m !== 'worm_bin');
  const isMixedMethods = hasWorm && hasNonWorm;
  const isPassiveOnly =
    plottedMethods.length === 1 &&
    (plottedMethods[0] === 'passive_pile' || plottedMethods[0] === 'not_sure');

  const W = 720;
  const H = 210;
  const pad = { top: 34, right: 24, bottom: 36, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const maxTemp = Math.max(isWormOnly ? 45 : 75, ...tempPoints.map((p) => p.tempC + 8));
  const yTemp = (v: number) => pad.top + plotH - (Math.max(0, v) / maxTemp) * plotH;
  const yHealth = (v: number) => pad.top + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
  const yPh = (v: number) => pad.top + plotH - ((Math.max(3, Math.min(11, v)) - 3) / 8) * plotH;
  const xPos = (idx: number, total: number) =>
    total <= 1
      ? pad.left + plotW / 2
      : pad.left + 24 + (idx / (total - 1)) * Math.max(1, plotW - 48);

  return (
    <div className="form-stack" style={{ gap: 20 }}>
      {/* TOP DOWNLOAD & SUMMARY CARD */}
      <section className="card form-stack" style={{ gap: 16 }} aria-labelledby="reports-heading">
        <div className="row-between">
          <div>
            <span className="section-eyebrow">
              <BarChart3 size={13} /> NSCT Graphs, Reports &amp; Downloads
            </span>
            <h1 id="reports-heading" style={{ margin: '2px 0 4px', fontSize: '1.55rem' }}>
              Compost Graphs &amp; Reports
            </h1>
            <p className="field-hint" style={{ margin: 0 }}>
              View your temperature, health, and pH graphs over time, or download a formatted PDF
              (with graphs) / CSV report.
              {usingOfflineCache
                ? ' Showing your offline device backup.'
                : entries.length > 0
                  ? ' Backed up automatically on this device.'
                  : ''}
            </p>
          </div>
          <div className="row-wrap" style={{ gap: 10 }}>
            {entries.length > 0 ? (
              <>
                <a className="btn btn-primary" href={`/api/export/pdf${qs}`} download>
                  <FileText size={17} /> Download PDF Report
                </a>
                <a className="btn btn-secondary" href={`/api/export/csv${qs}`} download>
                  <Download size={17} /> Download CSV
                </a>
              </>
            ) : (
              <span className="pill pill-neutral" style={{ fontSize: '0.82rem' }}>
                Save a check to unlock PDF &amp; CSV exports
              </span>
            )}
          </div>
        </div>

        {/* QUICK 1-TAP PILE FILTER PILLS (Keeps Hot Piles & Worm Bins separated on graphs!) */}
        {availablePiles.length >= 2 && (
          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className={`choice-pill ${pileId === '' ? 'selected' : ''}`}
              style={{ width: 'auto', minHeight: 36, padding: '5px 13px', fontSize: '0.82rem' }}
              onClick={() => setPileId('')}
            >
              All Logs ({availablePiles.length})
            </button>
            {availablePiles.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`choice-pill ${pileId === p.id ? 'selected' : ''}`}
                style={{ width: 'auto', minHeight: 36, padding: '5px 13px', fontSize: '0.82rem' }}
                onClick={() => setPileId(p.id)}
              >
                {p.name} ({methodLabel(p.method)})
              </button>
            ))}
          </div>
        )}

        {analytics && (
          <div className="stat-strip">
            <div className="metric-box">
              <div className="metric-label">Checks Today</div>
              <div className="metric-value mono">{analytics.dailyWeekly.checksToday}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Checks (7 Days)</div>
              <div className="metric-value mono">{analytics.dailyWeekly.checksThisWeek}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Saved Records</div>
              <div className="metric-value mono">{entries.length}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Temp Readings</div>
              <div className="metric-value mono">{tempPoints.length}</div>
            </div>
          </div>
        )}
      </section>

      {/* IF EMPTY: INSTANT 1-CLICK DEMO DATA SO USER CAN SEE ALL GRAPHS RIGHT AWAY */}
      {!loading && checksChrono.length === 0 && (
        <section className="card empty-state" style={{ padding: '36px 24px' }}>
          <BarChart3 size={40} color="#155334" />
          <h2 style={{ margin: 0, fontSize: '1.3rem' }}>No saved graph data yet</h2>
          <p className="field-hint" style={{ margin: 0, maxWidth: 460 }}>
            Save a check from the <strong>Calculator</strong> tab — or click below to load realistic
            multi-day sample compost records so you can see all your graphs and PDF reports live!
          </p>
          {onLoadSample && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onLoadSample}
              disabled={loadingSample}
            >
              <Sparkles size={17} />
              {loadingSample ? 'Loading Sample Graphs...' : 'Load Sample Compost Data (See Graphs Now)'}
            </button>
          )}
        </section>
      )}

      {/* GRAPHS GRID: TEMPERATURE TREND + COMPOST HEALTH TREND */}
      {checksChrono.length > 0 && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* GRAPH 1: TEMPERATURE TREND */}
          <section className="card form-stack" style={{ gap: 10 }} aria-label="Temperature trend graph">
            <div>
              <h2 style={{ margin: 0, fontSize: '1.16rem' }}>Temperature Trend (°C)</h2>
              <div className="field-hint">
                {isWormOnly
                  ? 'EPA worm bin preferred comfort zone shaded (15–25°C).'
                  : isMixedMethods
                    ? 'Mixed compost methods shown — tap a pile pill above to view its specific target zone.'
                    : isPassiveOnly
                      ? 'Passive piles follow outdoor temperatures (no hot-pile target applied).'
                      : 'Active hot compost zone shaded (45–71°C).'}
              </div>
            </div>
            {tempPoints.length === 0 ? (
              <div className="card-subtle field-hint">
                No numeric temperature readings saved yet. Enter °C / °F in the Calculator and click
                Save to plot temperatures here.
              </div>
            ) : (
              <>
                <div className="chart-wrap">
                  <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="Temperature trend">
                    {isWormOnly ? (
                      <>
                        <rect
                          x={pad.left}
                          y={yTemp(25)}
                          width={plotW}
                          height={Math.max(0, yTemp(15) - yTemp(25))}
                          fill="#dcfce7"
                          opacity={0.85}
                        />
                        <text x={pad.left} y={16} fontSize="11" fontWeight="700" fill="#166534">
                          Shaded band: EPA worm bin comfort zone (15–25°C)
                        </text>
                      </>
                    ) : !isMixedMethods && !isPassiveOnly ? (
                      <>
                        <rect
                          x={pad.left}
                          y={yTemp(71)}
                          width={plotW}
                          height={Math.max(0, yTemp(45) - yTemp(71))}
                          fill="#fef3c7"
                          opacity={0.75}
                        />
                        <text x={pad.left} y={16} fontSize="11" fontWeight="700" fill="#92400e">
                          Shaded band: Active hot-pile zone (45–71°C)
                        </text>
                      </>
                    ) : (
                      <text x={pad.left} y={16} fontSize="11" fontWeight="600" fill="#526058">
                        {isMixedMethods
                          ? 'Select a single compost pile above to overlay its target zone'
                          : 'Passive / ambient temperature readings'}
                      </text>
                    )}
                    {(isWormOnly ? [0, 15, 25, 40] : [0, 25, 50, 75]).map((v) => (
                      <g key={v}>
                        <line
                          x1={pad.left}
                          x2={W - pad.right}
                          y1={yTemp(v)}
                          y2={yTemp(v)}
                          stroke="#dce5dc"
                          strokeDasharray="3 3"
                        />
                        <text x={pad.left - 8} y={yTemp(v) + 4} textAnchor="end" fontSize="11" fill="#435349">
                          {v}°C
                        </text>
                      </g>
                    ))}
                    {tempPoints.map((pt, idx) => {
                      if (idx === tempPoints.length - 1) return null;
                      const next = tempPoints[idx + 1];
                      return (
                        <line
                          key={`l_${pt.id}`}
                          x1={xPos(idx, tempPoints.length)}
                          y1={yTemp(pt.tempC)}
                          x2={xPos(idx + 1, tempPoints.length)}
                          y2={yTemp(next.tempC)}
                          stroke="#c15d2e"
                          strokeWidth={2.5}
                        />
                      );
                    })}
                    {tempPoints.map((pt, idx) => {
                      const x = xPos(idx, tempPoints.length);
                      const y = yTemp(pt.tempC);
                      return (
                        <g key={`p_${pt.id}`}>
                          <circle cx={x} cy={y} r={6} fill="#c15d2e" stroke="#ffffff" strokeWidth={2} />
                          <text x={x} y={y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f2418">
                            {pt.label}
                          </text>
                          <text x={x} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#435349">
                            {formatShortDate(pt.date)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
                <div className="chart-plain-summary">
                  Latest temperature: <strong>{tempPoints[tempPoints.length - 1].label}</strong> across{' '}
                  {tempPoints.length} reading{tempPoints.length === 1 ? '' : 's'}.
                </div>
              </>
            )}
          </section>

          {/* GRAPH 2: COMPOST HEALTH SCORE TREND */}
          <section className="card form-stack" style={{ gap: 10 }} aria-label="Compost health score graph">
            <div>
              <h2 style={{ margin: 0, fontSize: '1.16rem' }}>Compost Health Trend (0–100)</h2>
              <div className="field-hint">Overall moisture, smell, and temperature balance over time.</div>
            </div>
            <div className="chart-wrap">
              <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="Health trend">
                <rect
                  x={pad.left}
                  y={yHealth(100)}
                  width={plotW}
                  height={Math.max(0, yHealth(75) - yHealth(100))}
                  fill="#dcfce7"
                  opacity={0.75}
                />
                <text x={pad.left} y={16} fontSize="11" fontWeight="700" fill="#166534">
                  Shaded band: Healthy zone (75–100)
                </text>
                {[0, 25, 50, 75, 100].map((v) => (
                  <g key={v}>
                    <line
                      x1={pad.left}
                      x2={W - pad.right}
                      y1={yHealth(v)}
                      y2={yHealth(v)}
                      stroke="#dce5dc"
                      strokeDasharray="3 3"
                    />
                    <text x={pad.left - 8} y={yHealth(v) + 4} textAnchor="end" fontSize="11" fill="#435349">
                      {v}
                    </text>
                  </g>
                ))}
                {healthPoints.map((pt, idx) => {
                  if (idx === healthPoints.length - 1) return null;
                  const next = healthPoints[idx + 1];
                  return (
                    <line
                      key={`hl_${pt.id}`}
                      x1={xPos(idx, healthPoints.length)}
                      y1={yHealth(pt.score)}
                      x2={xPos(idx + 1, healthPoints.length)}
                      y2={yHealth(next.score)}
                      stroke="#155334"
                      strokeWidth={2.5}
                    />
                  );
                })}
                {healthPoints.map((pt, idx) => {
                  const x = xPos(idx, healthPoints.length);
                  const y = yHealth(pt.score);
                  return (
                    <g key={`hp_${pt.id}`}>
                      <circle
                        cx={x}
                        cy={y}
                        r={6}
                        fill={pt.score >= 75 ? '#155334' : pt.score >= 50 ? '#c15d2e' : '#9e1535'}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      <text
                        x={x}
                        y={pt.score >= 92 ? y + 18 : y - 10}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill="#0f2418"
                      >
                        {pt.score}
                      </text>
                      <text x={x} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#435349">
                        {formatShortDate(pt.date)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="chart-plain-summary">
              Latest health score:{' '}
              <strong>{healthPoints[healthPoints.length - 1].score}/100</strong> across{' '}
              {healthPoints.length} saved check{healthPoints.length === 1 ? '' : 's'}.
            </div>
          </section>
        </div>
      )}

      {/* GRAPH 3: pH TREND (SHOWN WHEN ANY pH READINGS ARE SAVED) */}
      {phPoints.length > 0 && (
        <section className="card form-stack" style={{ gap: 10 }} aria-label="pH history graph">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.16rem' }}>pH Trend</h2>
            <div className="field-hint">
              General mature compost reference band pH 6–8 (Cornell Composting — not a readiness test).
            </div>
          </div>
          <div className="chart-wrap">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="chart-svg"
              style={{ maxWidth: 640 }}
              role="img"
              aria-label="pH trend"
            >
              <rect
                x={pad.left}
                y={yPh(8)}
                width={plotW}
                height={Math.max(0, yPh(6) - yPh(8))}
                fill="#dcfce7"
                opacity={0.7}
              />
              <text x={pad.left} y={16} fontSize="11" fontWeight="700" fill="#166534">
                Shaded band: General mature reference pH 6–8
              </text>
              {[4, 6, 7, 8, 10].map((v) => (
                <g key={v}>
                  <line
                    x1={pad.left}
                    x2={W - pad.right}
                    y1={yPh(v)}
                    y2={yPh(v)}
                    stroke="#dce5dc"
                    strokeDasharray="3 3"
                  />
                  <text x={pad.left - 8} y={yPh(v) + 4} textAnchor="end" fontSize="11" fill="#435349">
                    pH {v}
                  </text>
                </g>
              ))}
              {phPoints.map((pt, idx) => {
                const x = xPos(idx, phPoints.length);
                const y = yPh(pt.ph);
                return (
                  <g key={pt.id}>
                    <circle cx={x} cy={y} r={6} fill="#155334" stroke="#ffffff" strokeWidth={2} />
                    <text x={x} y={y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f2418">
                      {pt.ph}
                    </text>
                    <text x={x} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#435349">
                      {formatShortDate(pt.date)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      )}

      {/* SIMPLE SAVED RECORDS LIST WITH OPTIONAL SEARCH/FILTER */}
      <section className="card form-stack" style={{ gap: 14 }}>
        <div className="row-between">
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Saved History ({entries.length})</h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
          >
            <Filter size={14} /> {showFilters ? 'Hide Filters' : 'Search / Filter'}
            {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {showFilters && (
          <div className="card-subtle form-stack" style={{ gap: 10 }}>
            <div className="field">
              <label htmlFor="hist-search">
                <Search size={14} /> Search notes
              </label>
              <input
                id="hist-search"
                className="input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search notes..."
              />
            </div>
            <div className="grid-3">
              <select
                className="select"
                value={siteId}
                onChange={(e) => {
                  setSiteId(e.target.value);
                  setPileId('');
                }}
                aria-label="Filter by site"
              >
                <option value="">All sites</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={pileId}
                onChange={(e) => setPileId(e.target.value)}
                aria-label="Filter by pile"
              >
                <option value="">All piles</option>
                {availablePiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                aria-label="Filter by method"
              >
                <option value="">All methods</option>
                {COMPOST_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {error && <div className="callout callout-caution">{error}</div>}

        {loading ? (
          <div className="field-hint">Loading saved checks...</div>
        ) : entries.length === 0 ? (
          <div className="field-hint">
            No saved records yet. Save a check from <strong>Calculator</strong> or click{' '}
            <strong>Load Sample Compost Data</strong> above.
          </div>
        ) : (
          <div className="timeline">
            {entries.map((entry) => {
              if (entry.kind === 'check') {
                const c = entry.data as CheckRecord;
                return (
                  <article key={`chk_${entry.id}`} className="timeline-item">
                    <div className="row-between">
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="pill pill-manual">
                          <UserCheck size={12} /> Check
                        </span>
                        <strong>{entry.pileName}</strong>
                        <span className="pill pill-neutral">{methodLabel(entry.method)}</span>
                      </div>
                      <div className="row" style={{ gap: 8 }}>
                        <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                          {formatDateTime(entry.timestamp, entry.timeZone)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 30, padding: '3px 8px', color: '#9e1535' }}
                          onClick={() => handleDeleteCheck(entry.id)}
                          disabled={deletingId === entry.id}
                          aria-label="Delete saved check"
                          title="Delete saved check"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="row-wrap" style={{ fontSize: '0.9rem', gap: 10 }}>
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
                      {c.phValue != null && <span className="mono">· pH {c.phValue}</span>}
                    </div>
                    {c.notes && (
                      <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                        {c.notes}
                      </p>
                    )}
                  </article>
                );
              }

              if (entry.kind === 'action') {
                const a = entry.data as ActionRecord;
                return (
                  <article key={`act_${entry.id}`} className="timeline-item kind-action">
                    <div className="row-between">
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="pill pill-attention">
                          <Wrench size={12} /> {ACTION_LABELS[a.actionType]}
                        </span>
                        <strong>{entry.pileName}</strong>
                      </div>
                      <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                        {formatDateTime(entry.timestamp, entry.timeZone)}
                      </span>
                    </div>
                    {(a.amount || a.notes) && (
                      <p style={{ margin: 0, fontSize: '0.88rem' }}>
                        {a.amount ? <strong>{a.amount} — </strong> : null}
                        {a.notes}
                      </p>
                    )}
                  </article>
                );
              }

              const sr = entry.data as SensorReading;
              return (
                <article key={`sen_${entry.id}`} className="timeline-item kind-sensor">
                  <div className="row-between">
                    <strong>
                      {entry.pileName} · Sensor: {sr.value}
                      {sr.unit}
                    </strong>
                    <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                      {formatDateTime(entry.timestamp, entry.timeZone)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
