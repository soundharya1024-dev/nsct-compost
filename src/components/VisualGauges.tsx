import React from 'react';
import { toCelsius } from '@shared/stageEngine';
import type { CompostMethod, MoistureLevel, TemperatureReading } from '@shared/types';

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startAngleDeg));
  const y1 = cy + r * Math.sin(rad(startAngleDeg));
  const x2 = cx + r * Math.cos(rad(endAngleDeg));
  const y2 = cy + r * Math.sin(rad(endAngleDeg));
  const largeArc = endAngleDeg - startAngleDeg <= 180 ? '0' : '1';
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function TemperatureArcGauge({
  reading,
  descriptive,
  method,
}: {
  reading?: TemperatureReading | null;
  descriptive: string;
  method: CompostMethod;
}) {
  // Arc spans from -120deg to +120deg (240deg total sweep)
  const startDeg = -120;
  const sweepDeg = 240;

  let minScale = 0;
  let maxScale = 85;
  let bandMin: number | null = null;
  let bandMax: number | null = null;
  let bandLabel = '';

  const isHotMethod = method === 'hot_pile' || method === 'in_vessel' || method === 'windrow';
  if (isHotMethod) {
    minScale = 0;
    maxScale = 85;
    bandMin = 45;
    bandMax = 71;
    bandLabel = reading?.unit === 'F' ? 'Approx 113–160°F' : 'Approx 45–71°C';
  } else if (method === 'worm_bin') {
    minScale = 0;
    maxScale = 40;
    bandMin = 15;
    bandMax = 25;
    bandLabel = reading?.unit === 'F' ? 'Approx 59–77°F' : 'Approx 15–25°C';
  }

  const valC = reading ? toCelsius(reading.value, reading.unit) : null;
  const pct =
    valC !== null
      ? Math.max(0.02, Math.min(0.98, (valC - minScale) / (maxScale - minScale)))
      : null;

  let activeColor = '#1e6b45';
  let statusText = 'Not recorded';
  if (valC !== null) {
    if (isHotMethod) {
      if (valC > 71) {
        activeColor = '#c53030';
        statusText = 'Very hot — check';
      } else if (valC >= 45) {
        activeColor = '#1e6b45';
        statusText = 'In active range';
      } else if (valC < 20) {
        activeColor = '#1d6f96';
        statusText = 'Cool';
      } else {
        activeColor = '#c2692b';
        statusText = 'Warming / cooling';
      }
    } else if (method === 'worm_bin') {
      if (valC > 25) {
        activeColor = '#c53030';
        statusText = 'Too warm for worms';
      } else if (valC < 15) {
        activeColor = '#1d6f96';
        statusText = 'Cool for worms';
      } else {
        activeColor = '#1e6b45';
        statusText = 'Worm comfort zone';
      }
    } else {
      activeColor = '#2a6f4d';
      statusText = reading?.location ? `At ${reading.location}` : 'Recorded';
    }
  } else if (descriptive && descriptive !== 'unknown') {
    statusText = `Feels ${descriptive}`;
    activeColor =
      descriptive === 'hot' ? '#c2692b' : descriptive === 'warm' ? '#d48b2a' : '#1d6f96';
  }

  const cx = 80;
  const cy = 76;
  const r = 56;

  const bandStart =
    bandMin !== null ? startDeg + ((bandMin - minScale) / (maxScale - minScale)) * sweepDeg : null;
  const bandEnd =
    bandMax !== null ? startDeg + ((bandMax - minScale) / (maxScale - minScale)) * sweepDeg : null;

  const valDeg = pct !== null ? startDeg + pct * sweepDeg : null;
  const needleRad = valDeg !== null ? ((valDeg - 90) * Math.PI) / 180 : null;
  const dotX = needleRad !== null ? cx + r * Math.cos(needleRad) : null;
  const dotY = needleRad !== null ? cy + r * Math.sin(needleRad) : null;

  return (
    <div className="gauge-card">
      <div className="gauge-title">Temperature</div>
      <svg
        viewBox="0 0 160 122"
        className="gauge-svg"
        role="img"
        aria-label={
          reading
            ? `Temperature ${reading.value} degrees ${reading.unit}, ${statusText}`
            : `Temperature ${statusText}`
        }
      >
        {/* Base Track */}
        <path
          d={describeArc(cx, cy, r, startDeg, startDeg + sweepDeg)}
          fill="none"
          stroke="#e5ece7"
          strokeWidth="12"
          strokeLinecap="round"
        />
        {/* Method Approximate Guidance Band */}
        {bandStart !== null && bandEnd !== null && (
          <path
            d={describeArc(cx, cy, r, bandStart, bandEnd)}
            fill="none"
            stroke="#9cd3ae"
            strokeWidth="12"
            strokeLinecap="round"
          />
        )}
        {/* Value Fill */}
        {valDeg !== null && (
          <path
            d={describeArc(cx, cy, r, startDeg, valDeg)}
            fill="none"
            stroke={activeColor}
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.88"
          />
        )}
        {/* Pointer Dot with Soft Botanical Halo */}
        {dotX !== null && dotY !== null && (
          <>
            <circle cx={dotX} cy={dotY} r="12" fill={activeColor} opacity="0.16" />
            <circle
              cx={dotX}
              cy={dotY}
              r="7.5"
              fill={activeColor}
              stroke="#ffffff"
              strokeWidth="3"
            />
          </>
        )}

        {/* Center Readout */}
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fontSize={reading ? '24' : '16'}
          fontWeight="700"
          fill="#12271b"
          fontFamily="var(--font-mono)"
        >
          {reading
            ? `${reading.value}°${reading.unit}`
            : descriptive !== 'unknown'
              ? descriptive.toUpperCase()
              : '—'}
        </text>
        <text
          x={cx}
          y={cy + 16}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="600"
          fill="#516659"
        >
          {reading ? reading.location : 'no thermometer'}
        </text>
      </svg>

      <div className="gauge-status" style={{ color: activeColor }}>
        {statusText}
      </div>
      {bandLabel ? (
        <div className="gauge-sub">{bandLabel}</div>
      ) : (
        <div className="gauge-sub">No fixed heat target</div>
      )}
    </div>
  );
}

export function MoistureArcGauge({
  level,
  meterPercent,
}: {
  level: MoistureLevel;
  meterPercent?: number | null;
}) {
  const levels: { key: MoistureLevel; label: string; pct: number; color: string }[] = [
    { key: 'very_dry', label: 'Very dry', pct: 0.1, color: '#c46234' },
    { key: 'a_little_dry', label: 'A little dry', pct: 0.3, color: '#d48b2a' },
    { key: 'damp', label: 'Damp (sponge)', pct: 0.52, color: '#1e6b45' },
    { key: 'a_little_wet', label: 'A little wet', pct: 0.74, color: '#1d6f96' },
    { key: 'very_wet', label: 'Very wet', pct: 0.92, color: '#1a4c78' },
  ];

  const found = levels.find((l) => l.key === level);
  const pct =
    meterPercent != null
      ? Math.max(0.02, Math.min(0.98, meterPercent / 100))
      : found
        ? found.pct
        : null;

  const activeColor =
    meterPercent != null
      ? meterPercent >= 50 && meterPercent <= 60
        ? '#1e6b45'
        : meterPercent < 40
          ? '#c46234'
          : meterPercent > 65
            ? '#1a4c78'
            : '#2d7a4f'
      : found?.color || '#6a7c70';

  const startDeg = -120;
  const sweepDeg = 240;
  const cx = 80;
  const cy = 76;
  const r = 56;

  // Ideal zone around 40%-65% (sponge middle)
  const bandStart = startDeg + 0.4 * sweepDeg;
  const bandEnd = startDeg + 0.65 * sweepDeg;
  const valDeg = pct !== null ? startDeg + pct * sweepDeg : null;
  const needleRad = valDeg !== null ? ((valDeg - 90) * Math.PI) / 180 : null;
  const dotX = needleRad !== null ? cx + r * Math.cos(needleRad) : null;
  const dotY = needleRad !== null ? cy + r * Math.sin(needleRad) : null;

  return (
    <div className="gauge-card">
      <div className="gauge-title">Moisture</div>
      <svg
        viewBox="0 0 160 122"
        className="gauge-svg"
        role="img"
        aria-label={`Moisture ${meterPercent != null ? `${meterPercent}%` : found?.label || 'not checked'}`}
      >
        <path
          d={describeArc(cx, cy, r, startDeg, startDeg + sweepDeg)}
          fill="none"
          stroke="#e5ece7"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d={describeArc(cx, cy, r, bandStart, bandEnd)}
          fill="none"
          stroke="#9cd3ae"
          strokeWidth="12"
          strokeLinecap="round"
        />
        {valDeg !== null && (
          <path
            d={describeArc(cx, cy, r, startDeg, valDeg)}
            fill="none"
            stroke={activeColor}
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.88"
          />
        )}
        {dotX !== null && dotY !== null && (
          <>
            <circle cx={dotX} cy={dotY} r="12" fill={activeColor} opacity="0.16" />
            <circle
              cx={dotX}
              cy={dotY}
              r="7.5"
              fill={activeColor}
              stroke="#ffffff"
              strokeWidth="3"
            />
          </>
        )}

        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fontSize={meterPercent != null ? '24' : '15'}
          fontWeight="700"
          fill="#12271b"
          fontFamily={meterPercent != null ? 'var(--font-mono)' : 'var(--font-sans)'}
        >
          {meterPercent != null ? `${meterPercent}%` : found ? found.label.split(' ')[0] : '—'}
        </text>
        <text
          x={cx}
          y={cy + 16}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="600"
          fill="#516659"
        >
          {meterPercent != null ? 'meter' : found ? 'squeeze test' : 'not checked'}
        </text>
      </svg>

      <div className="gauge-status" style={{ color: activeColor }}>
        {found ? found.label : meterPercent != null ? `${meterPercent}% metered` : 'Not checked'}
      </div>
      <div className="gauge-sub">
        {meterPercent != null ? 'Approx 50–60% target' : 'Goal: wrung-out sponge'}
      </div>
    </div>
  );
}
