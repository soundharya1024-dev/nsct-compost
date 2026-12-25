import React, { useState } from 'react';
import {
  Activity,
  Battery,
  Check,
  Copy,
  Cpu,
  KeyRound,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { api, type PileDetailResponse } from '../api';
import { formatDateTime } from '../utils/format';
import { GlossaryChip } from './GlossaryDrawer';
import type {
  Pile,
  SensorConnectionStatus,
  SensorDataQuality,
  SensorDevice,
  SensorReading,
  SensorType,
  TemperatureLocation,
} from '@shared/types';

export function SensorsPanel({
  pile,
  timeZone,
  canEdit,
  sensors,
  sensorReadings,
  onChanged,
  onOpenGlossary,
}: {
  pile: Pile;
  timeZone: string;
  canEdit: boolean;
  sensors: SensorDevice[];
  sensorReadings: SensorReading[];
  onChanged: (detail?: PileDetailResponse) => void;
  onOpenGlossary: (term?: string) => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [simSensor, setSimSensor] = useState<SensorDevice | null>(null);
  const [revealedKey, setRevealedKey] = useState<{ sensorId: string; sensorName: string; apiKey: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string>('');
  const [snippetTab, setSnippetTab] = useState<'curl' | 'esp32' | 'python'>('curl');
  const [error, setError] = useState('');

  // Add sensor form state
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [sensorType, setSensorType] = useState<SensorType>('temperature_probe');
  const [probeLocation, setProbeLocation] = useState<TemperatureLocation>('center');
  const [probeDepth, setProbeDepth] = useState('45 cm');
  const [calibrationDate, setCalibrationDate] = useState('');
  const [batteryPercent, setBatteryPercent] = useState('95');
  const [staleAfterHours, setStaleAfterHours] = useState('6');
  const [accuracyReviewed, setAccuracyReviewed] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Simulate reading state
  const [simMetric, setSimMetric] = useState<SensorReading['metric']>('temperature');
  const [simValue, setSimValue] = useState('52');
  const [simUnit, setSimUnit] = useState('°C');
  const [simAgeHours, setSimAgeHours] = useState('0');
  const [simQuality, setSimQuality] = useState<SensorDataQuality>('good');
  const [simConn, setSimConn] = useState<SensorConnectionStatus>('connected');

  const currentReadings = sensorReadings.filter(
    (r) => !r.isStale && r.connectionStatus !== 'disconnected'
  );
  const staleReadings = sensorReadings.filter(
    (r) => r.isStale || r.connectionStatus === 'disconnected'
  );

  async function handleAddSensor(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const created = await api.createSensor(pile.id, {
        name,
        model,
        sensorType,
        probeLocation,
        probeDepth,
        calibrationDate: calibrationDate || null,
        batteryPercent: batteryPercent ? Number(batteryPercent) : null,
        connectionStatus: 'connected',
        staleAfterHours: Number(staleAfterHours || 6),
        accuracyReviewed: sensorType === 'other_reviewed' ? accuracyReviewed : true,
        reviewNotes,
      });
      setShowAdd(false);
      setName('');
      setModel('');
      if (created.apiKey) {
        setRevealedKey({
          sensorId: created.sensor.id,
          sensorName: created.sensor.name,
          apiKey: created.apiKey,
        });
      }
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRotateKey(s: SensorDevice) {
    setError('');
    try {
      const res = await api.rotateSensorKey(s.id);
      setRevealedKey({
        sensorId: s.id,
        sensorName: s.name,
        apiKey: res.apiKey,
      });
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      // ignore
    }
  }

  async function handleSendReading(e: React.FormEvent) {
    e.preventDefault();
    if (!simSensor) return;
    setSaving(true);
    setError('');
    try {
      const recordedAt = new Date(
        Date.now() - Number(simAgeHours || 0) * 3600 * 1000
      ).toISOString();
      const res = await api.postSensorReading(simSensor.id, {
        metric: simMetric,
        value: Number(simValue),
        unit: simUnit,
        recordedAt,
        connectionStatus: simConn,
        dataQuality: simQuality,
      });
      setSimSensor(null);
      onChanged(res.detail);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleConnection(s: SensorDevice) {
    const nextStatus: SensorConnectionStatus =
      s.connectionStatus === 'disconnected' ? 'connected' : 'disconnected';
    await api.updateSensor(s.id, { connectionStatus: nextStatus });
    onChanged();
  }

  async function deleteSensor(id: string) {
    await api.deleteSensor(id);
    onChanged();
  }

  return (
    <div className="form-stack" style={{ gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 style={{ margin: 0 }}>Connected Sensors (Optional, Sensor-Ready)</h3>
            <p className="field-hint" style={{ margin: '4px 0 0' }}>
              Manual entry always works fully without sensors. When you are ready to connect
              supported probes (temperature, moisture, or ambient temp/humidity), register them here.{' '}
              <GlossaryChip term="Stale Sensor Data" onOpen={onOpenGlossary} />
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowAdd(true)}
            >
              <Plus size={18} /> Register Sensor
            </button>
          )}
        </div>

        <div className="callout callout-info" style={{ marginBottom: 14 }}>
          <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Sensor readings are always labeled separately from manual observations. Old,
            disconnected, or invalid sensor data is never shown as current and never triggers
            condition alerts.
          </div>
        </div>

        {revealedKey && (
          <div className="callout callout-attention" role="status" style={{ marginBottom: 14 }}>
            <KeyRound size={20} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1 }}>
              <div className="row-between">
                <strong>New Device API Key for {revealedKey.sensorName} (copy now — shown once)</strong>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setRevealedKey(null)}
                >
                  Dismiss
                </button>
              </div>
              <div className="row-wrap" style={{ marginTop: 8 }}>
                <code
                  className="mono"
                  style={{
                    background: '#fffdf8',
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-strong)',
                    wordBreak: 'break-all',
                  }}
                >
                  {revealedKey.apiKey}
                </code>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => copyText('revealed_key', revealedKey.apiKey)}
                >
                  {copiedId === 'revealed_key' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedId === 'revealed_key' ? 'Copied' : 'Copy Key'}
                </button>
              </div>
            </div>
          </div>
        )}

        {sensors.length === 0 ? (
          <div className="card-subtle">
            No sensors connected to <strong>{pile.name}</strong> yet. You can continue using manual
            checks or register a supported probe above.
          </div>
        ) : (
          <div className="grid-2">
            {sensors.map((s) => (
              <div
                key={s.id}
                className="card-subtle form-stack"
                style={{ gap: 10, minWidth: 0, overflow: 'hidden' }}
              >
                <div className="row-between">
                  <div>
                    <div className="row-wrap">
                      <Cpu size={17} color="#0f5257" />
                      <strong>{s.name}</strong>
                    </div>
                    <div className="field-hint mono" style={{ fontSize: '0.82rem' }}>
                      {s.model} · {s.sensorType.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <span
                    className={`pill ${
                      s.connectionStatus === 'connected' ? 'pill-sensor' : 'pill-stale'
                    }`}
                  >
                    {s.connectionStatus === 'disconnected' ? (
                      <WifiOff size={13} />
                    ) : (
                      <Activity size={13} />
                    )}
                    {s.connectionStatus.replace(/_/g, ' ')}
                  </span>
                </div>

                <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  <div>
                    Location: <strong>{s.customLocation || s.probeLocation}</strong>
                    {s.probeDepth ? ` (Depth: ${s.probeDepth})` : ''}
                  </div>
                  <div>
                    Stale after: <span className="mono">{s.staleAfterHours}h</span>
                    {s.calibrationDate ? ` · Calibrated: ${s.calibrationDate}` : ' · No calibration date'}
                  </div>
                  <div className="row-wrap" style={{ marginTop: 2 }}>
                    {s.batteryPercent != null && (
                      <span className="row-wrap" style={{ gap: 4 }}>
                        <Battery size={14} /> {s.batteryPercent}%
                      </span>
                    )}
                    {s.lastReadingAt && (
                      <span>· Last reading: {formatDateTime(s.lastReadingAt, timeZone)}</span>
                    )}
                  </div>
                </div>

                <details style={{ fontSize: '0.82rem' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
                    Hardware Integration Snippets (curl / ESP32 / Raspberry Pi)
                  </summary>
                  {(() => {
                    const origin =
                      typeof window !== 'undefined'
                        ? window.location.origin
                        : 'http://localhost:3001';
                    const tokenPlaceholder =
                      revealedKey?.sensorId === s.id
                        ? revealedKey.apiKey
                        : s.apiKeyPrefix
                          ? `<YOUR_KEY_${s.apiKeyPrefix}>`
                          : '<CLICK_GENERATE_API_KEY>';
                    const metric =
                      s.sensorType === 'moisture_sensor' ? 'moisture_percent' : 'temperature';
                    const unit = s.sensorType === 'moisture_sensor' ? '%' : '°C';
                    const sampleVal = s.sensorType === 'moisture_sensor' ? '55' : '54.2';

                    const snippets = {
                      curl: `curl -X POST "${origin}/api/sensors/${s.id}/readings" \\
  -H "Authorization: Bearer ${tokenPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"metric":"${metric}","value":${sampleVal},"unit":"${unit}","batteryPercent":88,"dataQuality":"good"}'`,
                      esp32: `// ESP32 (Arduino HTTPClient)
HTTPClient http;
http.begin("${origin}/api/sensors/${s.id}/readings");
http.addHeader("Authorization", "Bearer ${tokenPlaceholder}");
http.addHeader("Content-Type", "application/json");
String body = "{\\"metric\\":\\"${metric}\\",\\"value\\":" + String(reading) + ",\\"unit\\":\\"${unit}\\",\\"dataQuality\\":\\"good\\"}";
int code = http.POST(body);
http.end();`,
                      python: `# Raspberry Pi (Python requests)
import requests
requests.post(
    "${origin}/api/sensors/${s.id}/readings",
    headers={"Authorization": "Bearer ${tokenPlaceholder}"},
    json={"metric": "${metric}", "value": ${sampleVal}, "unit": "${unit}", "dataQuality": "good"},
    timeout=10,
)`,
                    };
                    const activeCode = snippets[snippetTab];

                    return (
                      <div style={{ marginTop: 8 }}>
                        <div className="row-between" style={{ marginBottom: 6 }}>
                          <div className="row-wrap" style={{ gap: 4 }}>
                            {(['curl', 'esp32', 'python'] as const).map((t) => (
                              <button
                                key={t}
                                type="button"
                                className={`btn btn-sm ${
                                  snippetTab === t ? 'btn-primary' : 'btn-secondary'
                                }`}
                                style={{ minHeight: 30, padding: '2px 10px', fontSize: '0.78rem' }}
                                onClick={() => setSnippetTab(t)}
                              >
                                {t === 'curl' ? 'cURL' : t === 'esp32' ? 'ESP32 (C++)' : 'Raspberry Pi (Python)'}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ minHeight: 30, padding: '2px 10px', fontSize: '0.78rem' }}
                            onClick={() => copyText(`snip_${s.id}`, activeCode)}
                          >
                            {copiedId === `snip_${s.id}` ? <Check size={13} /> : <Copy size={13} />}
                            {copiedId === `snip_${s.id}` ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre
                          className="mono"
                          style={{
                            background: '#19241d',
                            color: '#e6f4ea',
                            padding: 10,
                            borderRadius: 8,
                            overflowX: 'auto',
                            maxWidth: '100%',
                            margin: 0,
                          }}
                        >
                          {activeCode}
                        </pre>
                      </div>
                    );
                  })()}
                </details>

                {canEdit && (
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => {
                        setSimSensor(s);
                        setSimMetric(
                          s.sensorType === 'moisture_sensor' ? 'moisture_percent' : 'temperature'
                        );
                        setSimUnit(s.sensorType === 'moisture_sensor' ? '%' : '°C');
                        setSimValue(
                          s.sensorType === 'moisture_sensor'
                            ? '55'
                            : pile.method === 'worm_bin'
                              ? '21'
                              : '54'
                        );
                        setSimAgeHours('0');
                        setSimConn(s.connectionStatus);
                      }}
                    >
                      <Send size={14} /> Send / Test Reading
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleRotateKey(s)}
                    >
                      <KeyRound size={14} /> {s.apiKeyPrefix ? 'Rotate API Key' : 'Generate API Key'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleConnection(s)}
                    >
                      {s.connectionStatus === 'disconnected' ? 'Reconnect' : 'Mark Disconnected'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => deleteSensor(s.id)}
                      aria-label={`Delete sensor ${s.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Current vs Stale Sensor Readings */}
      <div className="grid-2">
        <div className="card">
          <h4 style={{ marginBottom: 10 }}>Current Connected Readings ({currentReadings.length})</h4>
          {currentReadings.length === 0 ? (
            <p className="field-hint">No current fresh sensor readings right now.</p>
          ) : (
            <div className="form-stack" style={{ gap: 8 }}>
              {currentReadings.slice(0, 10).map((r) => (
                <div key={r.id} className="card-subtle" style={{ padding: 12 }}>
                  <div className="row-between">
                    <strong className="mono">
                      {r.value}
                      {r.unit}
                    </strong>
                    <span className="pill pill-sensor">Sensor · {r.dataQuality}</span>
                  </div>
                  <div className="field-hint">
                    {r.deviceName} ({r.deviceModel}) · {r.probeLocation}
                    {r.probeDepth ? `, ${r.probeDepth}` : ''} ·{' '}
                    {formatDateTime(r.recordedAt, timeZone)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h4 style={{ marginBottom: 10 }}>
            Stale or Disconnected Readings ({staleReadings.length})
          </h4>
          <p className="field-hint" style={{ marginTop: 0 }}>
            Shown for historical audit only — never displayed as current conditions and never used
            to generate alerts.
          </p>
          {staleReadings.length === 0 ? (
            <p className="field-hint">No stale or disconnected readings.</p>
          ) : (
            <div className="form-stack" style={{ gap: 8 }}>
              {staleReadings.slice(0, 10).map((r) => (
                <div key={r.id} className="card-subtle" style={{ padding: 12, opacity: 0.85 }}>
                  <div className="row-between">
                    <strong className="mono">
                      {r.value}
                      {r.unit}
                    </strong>
                    <span className="pill pill-stale">Stale / Not Current</span>
                  </div>
                  <div className="field-hint">
                    {r.deviceName} · {formatDateTime(r.recordedAt, timeZone)}
                    {r.staleReason ? ` · Reason: ${r.staleReason}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Add Sensor Modal */}
      {showAdd && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-sensor-title">
          <form className="modal-panel" style={{ maxWidth: 620 }} onSubmit={handleAddSensor}>
            <div className="modal-header">
              <h3 id="add-sensor-title" style={{ margin: 0 }}>
                Register a Supported Sensor
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAdd(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {error && <div className="callout callout-caution">{error}</div>}
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="sen-name">Device name *</label>
                  <input
                    id="sen-name"
                    className="input"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Core Probe B2"
                  />
                </div>
                <div className="field">
                  <label htmlFor="sen-model">Device model *</label>
                  <input
                    id="sen-model"
                    className="input"
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="e.g., CompostSense PT100-LoRa"
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label htmlFor="sen-type">Sensor category</label>
                  <select
                    id="sen-type"
                    className="select"
                    value={sensorType}
                    onChange={(e) => setSensorType(e.target.value as SensorType)}
                  >
                    <option value="temperature_probe">Temperature probe</option>
                    <option value="moisture_sensor">Moisture sensor</option>
                    <option value="ambient_temp_humidity">Ambient temperature &amp; humidity</option>
                    <option value="other_reviewed">
                      Other sensor (requires accuracy &amp; compatibility review)
                    </option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sen-loc">Probe location</label>
                  <select
                    id="sen-loc"
                    className="select"
                    value={probeLocation}
                    onChange={(e) => setProbeLocation(e.target.value as TemperatureLocation)}
                  >
                    <option value="center">Center</option>
                    <option value="edge">Edge</option>
                    <option value="top">Top</option>
                    <option value="bottom">Bottom</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>

              {sensorType === 'other_reviewed' && (
                <div className="callout callout-attention">
                  <label className="row-wrap" style={{ cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={accuracyReviewed}
                      onChange={(e) => setAccuracyReviewed(e.target.checked)}
                      style={{ width: 20, height: 20 }}
                    />
                    <span>
                      I confirm this device&apos;s accuracy and compost compatibility have been
                      reviewed.
                    </span>
                  </label>
                </div>
              )}

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="sen-depth">Probe depth (optional)</label>
                  <input
                    id="sen-depth"
                    className="input"
                    value={probeDepth}
                    onChange={(e) => setProbeDepth(e.target.value)}
                    placeholder="e.g., 45 cm"
                  />
                </div>
                <div className="field">
                  <label htmlFor="sen-cal">Calibration date (optional)</label>
                  <input
                    id="sen-cal"
                    type="date"
                    className="input"
                    value={calibrationDate}
                    onChange={(e) => setCalibrationDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sen-stale">Stale after (hours)</label>
                  <input
                    id="sen-stale"
                    type="number"
                    min="1"
                    max="168"
                    className="input mono"
                    value={staleAfterHours}
                    onChange={(e) => setStaleAfterHours(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label htmlFor="sen-bat">Battery % (optional)</label>
                  <input
                    id="sen-bat"
                    type="number"
                    min="0"
                    max="100"
                    className="input mono"
                    value={batteryPercent}
                    onChange={(e) => setBatteryPercent(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sen-notes">Review / calibration notes</label>
                  <input
                    id="sen-notes"
                    className="input"
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="e.g., Checked in ice water bath"
                  />
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Registering...' : 'Register Sensor'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Simulate / Ingest Sensor Reading Modal */}
      {simSensor && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sim-title">
          <form className="modal-panel" style={{ maxWidth: 560 }} onSubmit={handleSendReading}>
            <div className="modal-header">
              <h3 id="sim-title" style={{ margin: 0 }}>
                Send Test Reading — {simSensor.name}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSimSensor(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {error && <div className="callout callout-caution">{error}</div>}
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="sim-metric">Metric</label>
                  <select
                    id="sim-metric"
                    className="select"
                    value={simMetric}
                    onChange={(e) => {
                      const m = e.target.value as SensorReading['metric'];
                      setSimMetric(m);
                      setSimUnit(m.includes('temperature') ? '°C' : '%');
                    }}
                  >
                    <option value="temperature">Temperature</option>
                    <option value="moisture_percent">Moisture %</option>
                    <option value="ambient_temperature">Ambient Temp</option>
                    <option value="ambient_humidity">Ambient Humidity</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sim-val">Value</label>
                  <input
                    id="sim-val"
                    type="number"
                    step="0.1"
                    required
                    className="input mono"
                    value={simValue}
                    onChange={(e) => setSimValue(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sim-unit">Unit</label>
                  <input
                    id="sim-unit"
                    className="input mono"
                    value={simUnit}
                    onChange={(e) => setSimUnit(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="sim-age">Hours ago (0 = now)</label>
                  <input
                    id="sim-age"
                    type="number"
                    min="0"
                    className="input mono"
                    value={simAgeHours}
                    onChange={(e) => setSimAgeHours(e.target.value)}
                  />
                  <span className="field-hint">
                    Set &gt;{simSensor.staleAfterHours}h to test stale handling
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="sim-conn">Connection</label>
                  <select
                    id="sim-conn"
                    className="select"
                    value={simConn}
                    onChange={(e) => setSimConn(e.target.value as SensorConnectionStatus)}
                  >
                    <option value="connected">Connected</option>
                    <option value="disconnected">Disconnected</option>
                    <option value="low_battery">Low battery</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sim-qual">Data quality</label>
                  <select
                    id="sim-qual"
                    className="select"
                    value={simQuality}
                    onChange={(e) => setSimQuality(e.target.value as SensorDataQuality)}
                  >
                    <option value="good">Good</option>
                    <option value="suspect">Suspect</option>
                    <option value="invalid">Invalid</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setSimSensor(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Sending...' : 'Ingest Sensor Reading'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
