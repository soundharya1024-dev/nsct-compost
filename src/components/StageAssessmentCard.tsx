import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowRightCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  FlaskConical,
  HelpCircle,
  Info,
  Layers,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { MoistureArcGauge, TemperatureArcGauge } from './VisualGauges';
import { formatDateTime, methodLabel, PH_METHOD_LABELS } from '../utils/format';
import { formatTempExact } from '@shared/stageEngine';
import type {
  BatchAnalysis,
  CheckRecord,
  ParameterAnalysis,
  Pile,
  SensorDevice,
  SensorReading,
  StageAssessment,
} from '@shared/types';

type ViewLevel = 'simple' | 'detailed' | 'expert';

function HealthStyle(status: BatchAnalysis['simple']['healthStatus']) {
  switch (status) {
    case 'healthy':
      return {
        bg: '#d7f3df',
        color: '#125d32',
        border: '#8dd6a4',
        icon: <CheckCircle2 size={22} aria-hidden="true" />,
      };
    case 'needs_attention':
      return {
        bg: '#fef0cd',
        color: '#8f3f0a',
        border: '#efce84',
        icon: <AlertTriangle size={22} aria-hidden="true" />,
      };
    case 'needs_recheck':
      return {
        bg: '#fbe7cb',
        color: '#8a350e',
        border: '#e4ba82',
        icon: <HelpCircle size={22} aria-hidden="true" />,
      };
    default:
      return {
        bg: '#ebeef9',
        color: '#2c3178',
        border: '#c5cbf0',
        icon: <Sparkles size={22} aria-hidden="true" />,
      };
  }
}

function ParamStatusPill({ status }: { status: ParameterAnalysis['status'] }) {
  switch (status) {
    case 'good':
      return <span className="pill pill-possibly_ready">Good</span>;
    case 'watch':
      return <span className="pill pill-attention">Watch</span>;
    case 'action_needed':
      return <span className="pill pill-caution">Needs action</span>;
    case 'invalid':
      return <span className="pill pill-stale">Invalid reading</span>;
    default:
      return <span className="pill pill-neutral">Not measured</span>;
  }
}

function TrendBadge({ trend }: { trend: ParameterAnalysis['trend'] }) {
  if (trend === 'improving') {
    return (
      <span className="pill pill-manual" style={{ fontSize: '0.72rem' }}>
        <ArrowUpRight size={12} /> Improving
      </span>
    );
  }
  if (trend === 'declining') {
    return (
      <span className="pill pill-attention" style={{ fontSize: '0.72rem' }}>
        <ArrowDownRight size={12} /> Declining
      </span>
    );
  }
  if (trend === 'stable') {
    return (
      <span className="pill pill-neutral" style={{ fontSize: '0.72rem' }}>
        <ArrowRight size={12} /> Stable
      </span>
    );
  }
  return null;
}

function ReadinessRing({
  percentage,
}: {
  percentage: number | null;
}) {
  const pct = percentage == null ? 0 : Math.max(0, Math.min(100, percentage));
  const r = 34;
  const circ = 2 * Math.PI * r;
  const dash = circ - (pct / 100) * circ;
  const strokeColor =
    percentage == null
      ? '#94a399'
      : pct >= 80
        ? '#185637'
        : pct >= 50
          ? '#2e7d52'
          : '#c46234';

  return (
    <div className="readiness-ring-wrap" aria-hidden="true">
      <svg width="84" height="84" viewBox="0 0 84 84">
        <circle cx="42" cy="42" r={r} fill="none" stroke="#e2ebe3" strokeWidth="8" />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dash}
          transform="rotate(-90 42 42)"
        />
        <text
          x="42"
          y="46"
          textAnchor="middle"
          fontSize={percentage == null ? '13' : '18'}
          fontWeight="800"
          fill="#112419"
          fontFamily="var(--font-mono)"
        >
          {percentage == null ? '—' : `${pct}%`}
        </text>
      </svg>
    </div>
  );
}

export function StageAssessmentCard({
  pile,
  timeZone,
  latestCheck,
  freshSensors,
  staleSensors,
  sensors = [],
  assessment,
  analysis,
}: {
  pile: Pile;
  timeZone: string;
  latestCheck?: CheckRecord;
  freshSensors: SensorReading[];
  staleSensors: SensorReading[];
  sensors?: SensorDevice[];
  assessment: StageAssessment;
  analysis: BatchAnalysis;
  onOpenGlossary: (term?: string) => void;
}) {
  const [viewLevel, setViewLevel] = useState<ViewLevel>('simple');
  const [expandedParams, setExpandedParams] = useState<Record<string, boolean>>({});

  const latestTemp = latestCheck?.temperatureReadings?.[0] || null;
  const healthMeta = HealthStyle(analysis.simple.healthStatus);

  function toggleParam(key: string) {
    setExpandedParams((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="form-stack" style={{ gap: 14 }}>
      {/* 3-LEVEL EXPERIENCE SWITCHER (Simple Default | Detailed | Expert) */}
      <div className="row-between">
        <div className="level-switcher" role="tablist" aria-label="Information detail level">
          <button
            type="button"
            role="tab"
            aria-selected={viewLevel === 'simple'}
            className={`level-btn ${viewLevel === 'simple' ? 'active' : ''}`}
            onClick={() => setViewLevel('simple')}
          >
            <Sparkles size={15} /> Simple
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewLevel === 'detailed'}
            className={`level-btn ${viewLevel === 'detailed' ? 'active' : ''}`}
            onClick={() => setViewLevel('detailed')}
          >
            <Layers size={15} /> Detailed
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewLevel === 'expert'}
            className={`level-btn ${viewLevel === 'expert' ? 'active' : ''}`}
            onClick={() => setViewLevel('expert')}
          >
            <FlaskConical size={15} /> Expert
          </button>
        </div>
        <span className="field-hint" style={{ fontSize: '0.82rem' }}>
          {viewLevel === 'simple'
            ? 'Beginner summary — clear status & next action'
            : viewLevel === 'detailed'
              ? 'Parameter-by-parameter ranges, trends & reasons'
              : 'Full formulas, readiness breakdown, sensors & cited sources'}
        </span>
      </div>

      {/* ===================================================================== */}
      {/* LEVEL 1: SIMPLE VIEW (DEFAULT)                                        */}
      {/* ===================================================================== */}
      {viewLevel === 'simple' && (
        <div className="monitor-grid" aria-label="Simple view of compost health and readings">
          {/* LEFT PANEL: OBSERVED READINGS & 3 KEY INDICATORS */}
          <section className="observed-panel" aria-labelledby="observed-heading">
            <div className="row-between">
              <div>
                <span className="section-eyebrow">Your Recorded Readings</span>
                <h2 id="observed-heading" style={{ margin: '2px 0 0', fontSize: '1.2rem' }}>
                  Current Conditions
                </h2>
              </div>
              {latestCheck && (
                <div className="row-wrap" style={{ gap: 6 }}>
                  <span className="pill pill-manual">
                    {latestCheck.source === 'sensor' ? 'Sensor' : 'Manual'}
                  </span>
                  {latestCheck.isEdited && (
                    <span className="pill pill-edited">Edited ({latestCheck.editCount}×)</span>
                  )}
                </div>
              )}
            </div>

            {!latestCheck && freshSensors.length === 0 ? (
              <div className="card-subtle" style={{ textAlign: 'center', padding: 24 }}>
                <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  No readings yet for <strong>{pile.name}</strong> ({methodLabel(pile.method)}).
                  Click <strong>+ Log Check</strong> above to see your compost health and next step.
                </p>
              </div>
            ) : (
              <>
                <div className="gauge-row">
                  <TemperatureArcGauge
                    reading={latestTemp}
                    descriptive={latestCheck?.temperatureDescriptive || 'unknown'}
                    method={pile.method}
                  />
                  <MoistureArcGauge
                    level={latestCheck?.moistureLevel || 'not_checked'}
                    meterPercent={latestCheck?.moistureMeterPercent}
                  />
                </div>

                {/* 3 Simple Beginner Observation Rows */}
                <div className="simple-indicators-list">
                  {analysis.simple.keyIndicators.map((ind) => (
                    <div key={ind.label} className="simple-indicator-row">
                      <div>
                        <strong style={{ fontSize: '0.92rem' }}>{ind.label}</strong>
                        <div className="field-hint" style={{ fontSize: '0.78rem' }}>
                          {ind.detail}
                        </div>
                      </div>
                      <span
                        className={`pill ${
                          ind.tone === 'good'
                            ? 'pill-possibly_ready'
                            : ind.tone === 'warn'
                              ? 'pill-attention'
                              : 'pill-neutral'
                        }`}
                      >
                        {ind.status}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="row-between" style={{ gap: 8 }}>
                  {freshSensors.length > 0 ? (
                    <span className="pill pill-sensor mono">
                      <Cpu size={13} /> Live Probe: {freshSensors[0].value}
                      {freshSensors[0].unit} ({freshSensors[0].deviceName})
                    </span>
                  ) : (
                    <span />
                  )}
                  {latestCheck && (
                    <span className="field-hint" style={{ fontSize: '0.79rem' }}>
                      Updated {formatDateTime(latestCheck.observedAt, timeZone)}
                    </span>
                  )}
                </div>

                {staleSensors.length > 0 && (
                  <div
                    className="callout callout-attention"
                    role="status"
                    style={{ padding: '8px 12px', fontSize: '0.82rem' }}
                  >
                    <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>
                      {staleSensors.length} old/offline sensor reading(s) excluded from current
                      status.
                    </span>
                  </div>
                )}
              </>
            )}
          </section>

          {/* RIGHT PANEL: COMPOST HEALTH, READINESS % & NEXT ACTION */}
          <section className="estimate-panel" aria-labelledby="health-heading">
            <div className="row-between">
              <span className="section-eyebrow">Compost Health (Estimated from Readings)</span>
              <span className="pill pill-neutral">
                Confidence: {analysis.readiness.confidence.toUpperCase()}
              </span>
            </div>

            {/* COMPOST HEALTH HEADER */}
            <div
              className="stage-hero-box"
              style={{ borderColor: healthMeta.border }}
            >
              <div
                className="stage-icon-circle"
                style={{ background: healthMeta.bg, color: healthMeta.color }}
              >
                {healthMeta.icon}
              </div>
              <div style={{ flex: 1 }}>
                <div className="mini-stat-label">Current condition</div>
                <h2 id="health-heading" style={{ margin: '1px 0 2px', fontSize: '1.28rem' }}>
                  {analysis.simple.healthLabel}
                </h2>
                <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  {analysis.simple.headline}
                </div>
              </div>
            </div>

            {/* COMPOST READINESS SCORE CARD */}
            <div className="readiness-simple-box">
              <ReadinessRing percentage={analysis.readiness.percentage} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="mini-stat-label">Compost Readiness</div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem', marginTop: 2 }}>
                  {analysis.simple.readinessLabel}
                </div>
                <div className="row-wrap" style={{ gap: 6, marginTop: 6 }}>
                  <span className={`pill pill-${assessment.stage}`}>
                    Stage: {analysis.simple.currentStageSimple}
                  </span>
                  <span
                    className={`pill ${
                      analysis.simple.actionRequired ? 'pill-attention' : 'pill-manual'
                    }`}
                  >
                    Action required: {analysis.simple.actionRequired ? 'Yes' : 'No'}
                  </span>
                </div>
                {analysis.readiness.blockers.length > 0 && (
                  <div className="field-hint" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                    <strong>What&apos;s still needed:</strong> {analysis.readiness.blockers[0]}
                  </div>
                )}
              </div>
            </div>

            {/* CAUTIOUS ESTIMATED TIME REMAINING RANGE */}
            <div className="card-subtle" style={{ padding: '10px 14px', fontSize: '0.85rem' }}>
              <div>
                <strong>Estimated time remaining:</strong>{' '}
                <strong style={{ color: 'var(--brand)' }}>
                  {analysis.simple.estimatedDaysRemainingLabel}
                </strong>
              </div>
              <div className="field-hint" style={{ fontSize: '0.79rem', marginTop: 3 }}>
                {analysis.simple.estimatedCompletionNote}
              </div>
              {analysis.simple.intendedUseGuidance && (
                <div className="field-hint" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                  {analysis.simple.intendedUseGuidance}
                </div>
              )}
            </div>

            {/* CONFLICT CALLOUT WHEN SIGNS DISAGREE */}
            {assessment.conflicts.length > 0 && (
              <div className="callout callout-caution" role="alert" style={{ padding: '11px 13px' }}>
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: '0.87rem' }}>
                  <strong>Signs are mixed:</strong> {assessment.conflicts[0]}
                </div>
              </div>
            )}

            {/* NEXT ACTION CARD */}
            <div className="next-step-card">
              <ArrowRightCircle
                size={22}
                color="#185637"
                style={{ flexShrink: 0, marginTop: 2 }}
                aria-hidden="true"
              />
              <div>
                <div className="section-eyebrow" style={{ color: '#14492e', marginBottom: 3 }}>
                  Next Action
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.97rem', color: '#112c1d' }}>
                  {analysis.simple.nextAction}
                </div>
              </div>
            </div>

            {/* MANDATORY DISCLAIMER */}
            <div
              className="callout callout-disclaimer"
              style={{ padding: '8px 12px', alignItems: 'center' }}
            >
              <ShieldAlert size={15} style={{ flexShrink: 0 }} />
              <span>
                <strong>{assessment.disclaimer}</strong>
              </span>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LEVEL 2: DETAILED VIEW (PARAMETER-BY-PARAMETER EXPLANATIONS)          */}
      {/* ===================================================================== */}
      {viewLevel === 'detailed' && (
        <div className="form-stack" style={{ gap: 16 }} aria-label="Detailed parameter analysis">
          {/* Stability vs Maturity Summary */}
          <section className="card form-stack" style={{ gap: 12 }}>
            <div className="row-between">
              <div>
                <span className="section-eyebrow">Readiness Breakdown</span>
                <h2 style={{ margin: '2px 0 0', fontSize: '1.22rem' }}>
                  {analysis.readiness.percentage != null
                    ? `${analysis.readiness.percentage}% — ${analysis.readiness.label}`
                    : analysis.readiness.label}
                </h2>
              </div>
              <span className="pill pill-neutral">
                Confidence: {analysis.readiness.confidence.toUpperCase()} ({analysis.readiness.measuredCoveragePercent}% data coverage)
              </span>
            </div>

            <div className="grid-2">
              <div className="card-subtle">
                <div className="row-between">
                  <strong>Stability Score</strong>
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {analysis.readiness.stabilityScore} / {analysis.readiness.stabilityMax} pts
                  </span>
                </div>
                <div className="progress-bar-bg" style={{ marginTop: 8 }}>
                  <div
                    className="progress-bar-fill"
                    style={{
                      width: `${Math.round(
                        (analysis.readiness.stabilityScore / analysis.readiness.stabilityMax) * 100
                      )}%`,
                    }}
                  />
                </div>
                <div className="field-hint" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                  Tracks cooling, mild odor, and balanced moisture (microbial activity slowing down).
                </div>
              </div>

              <div className="card-subtle">
                <div className="row-between">
                  <strong>Maturity Score</strong>
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {analysis.readiness.maturityScore} / {analysis.readiness.maturityMax} pts
                  </span>
                </div>
                <div className="progress-bar-bg" style={{ marginTop: 8 }}>
                  <div
                    className="progress-bar-fill"
                    style={{
                      width: `${Math.round(
                        (analysis.readiness.maturityScore / analysis.readiness.maturityMax) * 100
                      )}%`,
                    }}
                  />
                </div>
                <div className="field-hint" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                  Tracks dark crumbly texture, repeated checks over time, and compatible pH/C:N signs.
                </div>
              </div>
            </div>

            {analysis.readiness.blockers.length > 0 && (
              <div className="callout callout-attention" style={{ padding: '10px 14px' }}>
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: '0.88rem' }}>
                  <strong>What is preventing maturity right now:</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {analysis.readiness.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {/* Expandable Per-Parameter Cards */}
          <section className="form-stack" style={{ gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: '1.12rem' }}>
              All Parameters ({analysis.parameters.filter((p) => p.status !== 'not_measured').length}{' '}
              recorded of {analysis.parameters.length})
            </h3>
            {analysis.parameters.map((param) => {
              const autoOpen = param.status === 'action_needed' || param.status === 'watch' || param.status === 'invalid';
              const isOpen =
                expandedParams[param.key] !== undefined ? expandedParams[param.key] : autoOpen;

              return (
                <div key={param.key} className="clean-accordion">
                  <button
                    type="button"
                    className="clean-accordion-trigger"
                    onClick={() => toggleParam(param.key)}
                    aria-expanded={isOpen}
                  >
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span>{param.name}</span>
                      <span className="mono" style={{ color: 'var(--brand)', fontWeight: 700 }}>
                        {param.valueDisplay}
                      </span>
                      <ParamStatusPill status={param.status} />
                      <TrendBadge trend={param.trend} />
                    </div>
                    {isOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </button>

                  {isOpen && (
                    <div className="clean-accordion-body" style={{ gap: 10 }}>
                      <div className="grid-3" style={{ gap: 10 }}>
                        <div className="metric-box">
                          <div className="metric-label">Actual Reading ({param.provenance})</div>
                          <div className="metric-value mono" style={{ fontSize: '0.96rem' }}>
                            {param.valueDisplay}
                          </div>
                        </div>
                        <div className="metric-box">
                          <div className="metric-label">Suitable Reference Range</div>
                          <div className="metric-value" style={{ fontSize: '0.9rem' }}>
                            {param.referenceRange}
                          </div>
                        </div>
                        <div className="metric-box">
                          <div className="metric-label">Trend &amp; Stage Fit</div>
                          <div className="metric-value" style={{ fontSize: '0.88rem' }}>
                            {param.trendNote}
                          </div>
                        </div>
                      </div>

                      <div style={{ fontSize: '0.9rem' }}>
                        <strong>Explanation:</strong> {param.explanation}
                      </div>
                      <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                        <strong>Why it matters:</strong> {param.whyItMatters}
                      </div>
                      <div className="next-step-card" style={{ padding: '10px 14px' }}>
                        <ArrowRightCircle size={17} color="#185637" style={{ flexShrink: 0, marginTop: 2 }} />
                        <div style={{ fontSize: '0.88rem' }}>
                          <strong>Recommended action:</strong> {param.recommendedAction}
                        </div>
                      </div>
                      {param.sourceCitation && (
                        <div className="field-hint" style={{ fontSize: '0.78rem' }}>
                          Reference: {param.sourceCitation}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          <div className="callout callout-disclaimer" style={{ padding: '9px 12px' }}>
            <ShieldAlert size={15} style={{ flexShrink: 0 }} />
            <span>
              <strong>{assessment.disclaimer}</strong> {analysis.readiness.safetyNotice}
            </span>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LEVEL 3: EXPERT VIEW (RAW DATA, FORMULAS, FACTORS, SENSORS, SOURCES)  */}
      {/* ===================================================================== */}
      {viewLevel === 'expert' && (
        <div className="form-stack" style={{ gap: 16 }} aria-label="Expert scientific view">
          {/* 1. Transparent Readiness Factor Table */}
          <section className="card form-stack" style={{ gap: 12 }}>
            <div className="row-between">
              <div>
                <span className="section-eyebrow">Scientifically Transparent Scoring</span>
                <h2 style={{ margin: '2px 0 0', fontSize: '1.2rem' }}>
                  Readiness Factor Matrix ({analysis.readiness.percentage != null ? `${analysis.readiness.percentage}%` : 'Insufficient Data'})
                </h2>
              </div>
              <span className="pill pill-neutral mono">
                Stability {analysis.readiness.stabilityScore}/{analysis.readiness.stabilityMax} · Maturity{' '}
                {analysis.readiness.maturityScore}/{analysis.readiness.maturityMax}
              </span>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Indicator</th>
                    <th>Observed Value</th>
                    <th>Status</th>
                    <th>Points</th>
                    <th>Scoring Basis</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.readiness.factors.map((f) => (
                    <tr key={f.key}>
                      <td style={{ textTransform: 'capitalize', fontWeight: 700 }}>{f.category}</td>
                      <td>{f.label}</td>
                      <td className="mono">{f.valueSummary}</td>
                      <td>
                        <span
                          className={`pill ${
                            f.status === 'met'
                              ? 'pill-possibly_ready'
                              : f.status === 'partial'
                                ? 'pill-attention'
                                : f.status === 'unmet'
                                  ? 'pill-caution'
                                  : 'pill-neutral'
                          }`}
                        >
                          {f.status}
                        </span>
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {f.pointsEarned}/{f.maxPoints}
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                        {f.formulaNote}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="field-hint">
              <strong>Confidence explanation:</strong> {analysis.readiness.confidenceReason}
            </div>
            <div className="citation-box" style={{ fontSize: '0.83rem' }}>
              <strong>Safety &amp; Verification Notice:</strong> {analysis.readiness.safetyNotice}{' '}
              {assessment.safetyNote}
            </div>
          </section>

          {/* 2. Formulas & Raw Measurements */}
          <div className="grid-2">
            <section className="card form-stack" style={{ gap: 10 }}>
              <span className="section-eyebrow">Formulas &amp; Rules Applied</span>
              <h3 style={{ margin: 0, fontSize: '1.08rem' }}>Scientific Calculations</h3>
              {analysis.formulasUsed.map((f) => (
                <div key={f.name} className="card-subtle" style={{ padding: '10px 12px' }}>
                  <strong>{f.name}</strong>
                  <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--brand)', marginTop: 3 }}>
                    {f.formula}
                  </div>
                  <div className="field-hint" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                    {f.note}
                  </div>
                </div>
              ))}
            </section>

            <section className="card form-stack" style={{ gap: 10 }}>
              <span className="section-eyebrow">Raw Telemetry &amp; Latest Check</span>
              <h3 style={{ margin: 0, fontSize: '1.08rem' }}>Exact Stored Measurements</h3>
              {latestCheck ? (
                <div className="card-subtle form-stack" style={{ gap: 6, fontSize: '0.84rem' }}>
                  <div>
                    <strong>Observed at:</strong>{' '}
                    <span className="mono">{formatDateTime(latestCheck.observedAt, timeZone)}</span> ({latestCheck.source})
                  </div>
                  <div>
                    <strong>Temperatures:</strong>{' '}
                    <span className="mono">
                      {latestCheck.temperatureReadings.length > 0
                        ? latestCheck.temperatureReadings.map(formatTempExact).join(', ')
                        : latestCheck.temperatureDescriptive}
                    </span>
                  </div>
                  <div>
                    <strong>Moisture:</strong> {latestCheck.moistureLevel}
                    {latestCheck.moistureMeterPercent != null
                      ? ` (${latestCheck.moistureMeterPercent}% via ${latestCheck.moistureMeterDevice || 'meter'} / ${latestCheck.moistureMeterMethod || 'unspecified'})`
                      : ''}
                  </div>
                  <div>
                    <strong>pH:</strong>{' '}
                    {latestCheck.phTestMethod === 'not_tested'
                      ? 'Not tested'
                      : `${latestCheck.phValue != null ? latestCheck.phValue : 'no number'} · ${PH_METHOD_LABELS[latestCheck.phTestMethod] || latestCheck.phTestMethod}${latestCheck.phKitName ? ` (${latestCheck.phKitName})` : ''}${latestCheck.phKitColorLabel ? ` · color "${latestCheck.phKitColorLabel}"` : ''}`}
                  </div>
                  <div>
                    <strong>Optional lab metrics:</strong>{' '}
                    <span className="mono">
                      C:N={latestCheck.cnRatio != null ? `${latestCheck.cnRatio}:1` : '—'} · O₂=
                      {latestCheck.oxygenPercent != null ? `${latestCheck.oxygenPercent}%` : '—'} · EC=
                      {latestCheck.ecMsCm != null ? `${latestCheck.ecMsCm} mS/cm` : '—'} · OM=
                      {latestCheck.organicMatterPercent != null ? `${latestCheck.organicMatterPercent}%` : '—'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="card-subtle field-hint">No manual check logged yet.</div>
              )}

              <div>
                <strong style={{ fontSize: '0.88rem' }}>
                  Connected Sensors ({sensors.length}) &amp; Recent Readings ({freshSensors.length} fresh / {staleSensors.length} stale)
                </strong>
                {sensors.length === 0 ? (
                  <div className="field-hint" style={{ marginTop: 4 }}>
                    No sensors registered on this pile yet.
                  </div>
                ) : (
                  <div className="form-stack" style={{ gap: 6, marginTop: 6 }}>
                    {sensors.map((s) => (
                      <div key={s.id} className="card-subtle" style={{ padding: '8px 12px', fontSize: '0.82rem' }}>
                        <div className="row-between">
                          <strong>
                            {s.name} ({s.model})
                          </strong>
                          <span
                            className={`pill ${
                              s.connectionStatus === 'connected' ? 'pill-sensor' : 'pill-stale'
                            }`}
                          >
                            {s.connectionStatus}
                          </span>
                        </div>
                        <div className="field-hint mono" style={{ fontSize: '0.76rem', marginTop: 3 }}>
                          Loc: {s.probeLocation} · Calibrated: {s.calibrationDate || 'unset'} · Battery:{' '}
                          {s.batteryPercent != null ? `${s.batteryPercent}%` : '—'} · Stale after {s.staleAfterHours}h
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* 3. Versioned Cited Reference Sources */}
          <section className="card form-stack" style={{ gap: 10 }}>
            <span className="section-eyebrow">Versioned Evidence Base</span>
            <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
              Cited Method-Specific Reference Ranges ({assessment.guidanceApplied.length})
            </h3>
            <div className="grid-2" style={{ gap: 10 }}>
              {assessment.guidanceApplied.map((g) => (
                <div key={g.ruleId} className="citation-box">
                  <div className="row-between">
                    <strong>{g.title}</strong>
                    {g.rangeLabel && <span className="pill pill-neutral mono">{g.rangeLabel}</span>}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', marginTop: 4 }}>
                    {g.caveat}
                  </div>
                  <div style={{ fontSize: '0.79rem', marginTop: 4 }}>
                    <a href={g.sourceUrl} target="_blank" rel="noreferrer">
                      {g.sourceTitle} <ExternalLink size={11} style={{ display: 'inline' }} />
                    </a>{' '}
                    · Reviewed {g.sourceDate} · v{g.version}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
