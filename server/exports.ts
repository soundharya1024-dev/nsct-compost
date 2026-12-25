import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import { DISCLAIMER_TEXT, PATHOGEN_SAFETY_NOTE, SOURCES_SYSTEM_CAVEAT } from '../shared/glossary.js';
import { formatRuleRange, formatTempExact, toCelsius } from '../shared/stageEngine.js';
import type {
  ActionRecord,
  CheckRecord,
  GuidanceRule,
  Pile,
  SensorReading,
  Site,
  StageAssessment,
} from '../shared/types.js';

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatInTimeZone(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export interface ExportBundle {
  site: Site;
  pile: Pile;
  checks: CheckRecord[];
  actions: ActionRecord[];
  sensorReadings: SensorReading[];
  assessment: StageAssessment;
  estimatedDaysRemaining?: string;
  readinessPercentage?: number | null;
  activeDaysRange?: string | null;
  curingDaysRange?: string | null;
  speedUpTip?: string | null;
  daysBreakdown?: Array<{ factor: string; impact: string; note: string }>;
  applicableRules: GuidanceRule[];
}

export function buildCsvExport(bundles: ExportBundle[]): string {
  const lines: string[] = [];
  lines.push(
    [
      'Record Type',
      'Site Name',
      'Time Zone',
      'Pile Name',
      'Compost Method',
      'Timestamp (ISO)',
      'Local Time',
      'Entry Source',
      'Device / Model',
      'Edited',
      'Temperature Readings (Exact Value & Unit)',
      'Temperature Feel',
      'Moisture (Squeeze Test)',
      'Moisture Meter (%)',
      'Moisture Meter Device / Method',
      'pH Value',
      'pH Test Method / Kit',
      'pH Kit Color / Label',
      'Smell',
      'Appearance',
      'Last Turned / Structure / Drainage',
      'Materials (Greens / Browns)',
      'Browns:Greens Ratio & Piece Size',
      'Pile Size / Weather / Cover',
      'Living Biology Signs',
      'Lab Metrics (C:N / O2 / EC)',
      'Pests',
      'Estimated Days to Get Ready',
      'Action Type & Amount',
      'Notes',
    ]
      .map(csvEscape)
      .join(',')
  );

  for (const b of bundles) {
    for (const c of b.checks) {
      const temps = c.temperatureReadings.map(formatTempExact).join('; ');
      const materials = [
        c.greensAdded.length ? `Greens: ${c.greensAdded.join(', ')}` : '',
        c.brownsAdded.length ? `Browns: ${c.brownsAdded.join(', ')}` : '',
        c.materialsVolumeNote ? `Vol: ${c.materialsVolumeNote}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      const ratioPart = [
        c.brownsToGreensRatio && c.brownsToGreensRatio !== 'unknown'
          ? `Ratio: ${c.brownsToGreensRatio.replace(/_/g, ' ')}`
          : '',
        c.largePiecesChopped !== 'unknown' ? `Chopped: ${c.largePiecesChopped}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      const envPart = [
        c.pileSize && c.pileSize !== 'unknown' ? `Size: ${c.pileSize}` : '',
        c.ambientWeather && c.ambientWeather !== 'unknown' ? `Weather: ${c.ambientWeather}` : '',
        c.coverStatus && c.coverStatus !== 'unknown' ? `Cover: ${c.coverStatus.replace(/_/g, ' ')}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      const bioPart = (c.biologicalSigns || []).map((s) => s.replace(/_/g, ' ')).join('; ');
      const labPart = [
        c.cnRatio != null ? `C:N ${c.cnRatio}:1` : '',
        c.oxygenPercent != null ? `O2 ${c.oxygenPercent}%` : '',
        c.ecMsCm != null ? `EC ${c.ecMsCm} mS/cm` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      lines.push(
        [
          'Check',
          b.site.name,
          b.site.timeZone,
          b.pile.name,
          b.pile.method,
          c.observedAt,
          formatInTimeZone(c.observedAt, b.site.timeZone),
          c.source === 'sensor' ? 'Sensor (Device)' : 'Manual (Person)',
          c.sensorDeviceName
            ? `${c.sensorDeviceName}${c.sensorDeviceModel ? ` (${c.sensorDeviceModel})` : ''}`
            : '',
          c.isEdited ? `Yes (edited ${c.editCount}x)` : 'No',
          temps,
          c.temperatureDescriptive,
          c.moistureLevel,
          c.moistureMeterPercent ?? '',
          [c.moistureMeterDevice, c.moistureMeterMethod].filter(Boolean).join(' / '),
          c.phValue ?? '',
          [c.phTestMethod, c.phKitName].filter(Boolean).join(' / '),
          c.phKitColorLabel || '',
          c.smell === 'other' && c.smellNotes ? `other (${c.smellNotes})` : c.smell,
          c.appearance || '',
          `${c.lastTurned} / ${c.structure} / ${c.drainage}`,
          materials,
          ratioPart,
          envPart,
          bioPart,
          labPart,
          c.pests.join('; '),
          b.estimatedDaysRemaining || '',
          '',
          c.notes || '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    for (const a of b.actions) {
      lines.push(
        [
          'Action',
          b.site.name,
          b.site.timeZone,
          b.pile.name,
          b.pile.method,
          a.performedAt,
          formatInTimeZone(a.performedAt, b.site.timeZone),
          'Manual (Person)',
          '',
          a.isEdited ? `Yes (edited ${a.editCount}x)` : 'No',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          `${a.actionType}${a.amount ? ` (${a.amount})` : ''}`,
          a.notes || '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    for (const sr of b.sensorReadings) {
      lines.push(
        [
          'Sensor Reading',
          b.site.name,
          b.site.timeZone,
          b.pile.name,
          b.pile.method,
          sr.recordedAt,
          formatInTimeZone(sr.recordedAt, b.site.timeZone),
          'Sensor (Device)',
          `${sr.deviceName} (${sr.deviceModel})`,
          'No',
          sr.metric.includes('temperature')
            ? `${sr.value}${sr.unit} (${sr.probeLocation}${sr.probeDepth ? `, ${sr.probeDepth}` : ''})`
            : '',
          '',
          '',
          sr.metric === 'moisture_percent' ? `${sr.value}%` : '',
          sr.metric === 'moisture_percent' ? sr.deviceModel : '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          `Status: ${sr.connectionStatus}; Quality: ${sr.dataQuality}; Stale: ${sr.isStale ? 'Yes' : 'No'}${sr.calibrationDate ? `; Calibrated: ${sr.calibrationDate}` : ''}`,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  // Append guidance source notes and disclaimers so exported CSV is self-contained
  lines.push('');
  lines.push(['GUIDANCE SOURCES & IMPORTANT NOTES', '', '', '', ''].map(csvEscape).join(','));
  lines.push(['Disclaimer', DISCLAIMER_TEXT].map(csvEscape).join(','));
  lines.push(['Safety Note', PATHOGEN_SAFETY_NOTE].map(csvEscape).join(','));
  lines.push(['System Scope', SOURCES_SYSTEM_CAVEAT].map(csvEscape).join(','));
  lines.push(
    ['Rule Title', 'Applicable Methods', 'Approximate Range', 'Source Title', 'Source URL', 'Source Date', 'Caveat']
      .map(csvEscape)
      .join(',')
  );

  const seenRuleIds = new Set<string>();
  for (const b of bundles) {
    for (const rule of b.applicableRules) {
      if (seenRuleIds.has(rule.id)) continue;
      seenRuleIds.add(rule.id);
      lines.push(
        [
          rule.title,
          rule.applicableMethods.join('; '),
          formatRuleRange(rule) || 'Qualitative guidance',
          rule.sourceTitle,
          rule.sourceUrl,
          rule.sourcePublishedOrReviewedDate,
          rule.plainLanguageCaveat,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  return lines.join('\r\n');
}

function pdfText(input: string): string {
  return String(input || '')
    .replace(/\u2212/g, '-') // Unicode minus sign -> ASCII hyphen
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2192/g, '->')
    .replace(/\u2082/g, '2') // O₂ -> O2
    .replace(/\u00b3/g, '3') // m³ -> m3
    .replace(/\u00d7/g, 'x') // × -> x
    .replace(/\u2013/g, '-') // en-dash -> hyphen
    .replace(/\u2014/g, '--'); // em-dash -> double hyphen
}

function ensurePdfSpace(doc: PDFKit.PDFDocument, neededHeight: number): void {
  if (doc.y + neededHeight > 730) {
    doc.addPage();
    doc.x = 48;
  }
}

function shortPdfDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
      new Date(iso)
    );
  } catch {
    return iso.slice(5, 10);
  }
}

function computePdfHealthScore(c: CheckRecord, method: Pile['method']): number {
  let score = 75;
  if (c.smell === 'sour' || c.smell === 'rotten') score -= 25;
  if (c.smell === 'ammonia_like') score -= 12;
  if (c.smell === 'earthy' || c.smell === 'no_strong_smell') score += 10;
  if (c.moistureLevel === 'very_dry' || c.moistureLevel === 'very_wet') score -= 18;
  else if (c.moistureLevel === 'damp') score += 15;
  if (c.temperatureReadings.length > 0) {
    const tC = toCelsius(c.temperatureReadings[0].value, c.temperatureReadings[0].unit);
    if (method === 'hot_pile' && tC > 71) score -= 20;
    if (method === 'worm_bin' && tC > 25) score -= 25;
  }
  return Math.max(15, Math.min(100, score));
}

function drawPdfGraphs(doc: PDFKit.PDFDocument, b: ExportBundle): void {
  const left = 48;
  const fullW = 516;
  const checksChrono = [...b.checks].sort(
    (a, z) => Date.parse(a.observedAt) - Date.parse(z.observedAt)
  );
  const latest = checksChrono[checksChrono.length - 1];

  // 1. VISUAL READINESS & TIMELINE FORECAST BAR GRAPH
  const readyPct =
    b.readinessPercentage != null ? Math.max(0, Math.min(100, b.readinessPercentage)) : null;
  const forecastCardH = b.speedUpTip ? 94 : 74;
  ensurePdfSpace(doc, forecastCardH + 12);
  const fTop = doc.y;

  doc
    .roundedRect(left, fTop, fullW, forecastCardH, 8)
    .fillAndStroke('#f4f8f4', '#cde0d2');

  doc
    .fontSize(10.5)
    .fillColor('#1b4332')
    .text('Visual Readiness & Timeline Forecast', left + 12, fTop + 9, { width: 290 });
  doc
    .fontSize(9.5)
    .fillColor('#8a4309')
    .text(
      pdfText(b.estimatedDaysRemaining ? b.estimatedDaysRemaining : 'Estimate pending more signs'),
      left + 260,
      fTop + 9,
      { width: fullW - 272, align: 'right' }
    );

  const barX = left + 12;
  const barY = fTop + 28;
  const barW = fullW - 24;
  const barH = 14;
  const pct = readyPct !== null ? Math.max(6, Math.min(96, readyPct)) : 20;
  const remPct = 100 - pct;
  const activeDone =
    !b.activeDaysRange ||
    b.activeDaysRange.toLowerCase().includes('done') ||
    b.activeDaysRange.startsWith('0 ');
  const activeShare = activeDone ? 0 : 0.56;
  const readyW = Math.round((pct / 100) * barW);
  const activeW = Math.round(((remPct * activeShare) / 100) * barW);
  const curingW = Math.max(0, barW - readyW - activeW);

  doc.roundedRect(barX, barY, barW, barH, 7).fill('#dfe8e1');
  if (readyW > 0) doc.roundedRect(barX, barY, readyW, barH, 7).fill('#155334');
  if (activeW > 0) doc.rect(barX + readyW, barY, activeW, barH).fill('#d97724');
  if (curingW > 0) doc.roundedRect(barX + readyW + activeW, barY, curingW, barH, 4).fill('#2b82a8');

  // Legend row
  const legY = barY + 21;
  doc.circle(barX + 5, legY + 4, 3.5).fill('#155334');
  doc
    .fontSize(8.5)
    .fillColor('#1d2420')
    .text(pdfText(`Completed (${readyPct !== null ? `${readyPct}%` : 'Est.'})`), barX + 13, legY);

  doc.circle(barX + 145, legY + 4, 3.5).fill('#d97724');
  doc.text(pdfText(b.activeDaysRange || 'Active phase'), barX + 153, legY);

  doc.circle(barX + 305, legY + 4, 3.5).fill('#2b82a8');
  doc.text(pdfText(b.curingDaysRange || 'Curing phase'), barX + 313, legY);

  if (b.speedUpTip) {
    doc
      .fontSize(8.5)
      .fillColor('#144d2f')
      .text(pdfText(b.speedUpTip), barX, legY + 17, { width: barW });
  }

  doc.x = left;
  doc.y = fTop + forecastCardH + 10;

  // 2. LATEST READING VISUAL GAUGE BARS (TEMPERATURE, MOISTURE, pH)
  if (latest) {
    const hasTemp = latest.temperatureReadings.length > 0;
    const hasMoist =
      latest.moistureMeterPercent != null || latest.moistureLevel !== 'not_checked';
    const hasPh = latest.phValue != null;
    const rowsCount = (hasTemp ? 1 : 0) + (hasMoist ? 1 : 0) + (hasPh ? 1 : 0);

    if (rowsCount > 0) {
      const meterCardH = 26 + rowsCount * 28;
      ensurePdfSpace(doc, meterCardH + 10);
      const mTop = doc.y;
      doc.roundedRect(left, mTop, fullW, meterCardH, 8).fillAndStroke('#fbfcf9', '#dce5dc');
      doc
        .fontSize(10)
        .fillColor('#1b4332')
        .text('Latest Readings vs. Method Guidance Bands', left + 12, mTop + 8);

      let rowY = mTop + 26;
      const trackX = left + 148;
      const trackW = 260;

      if (hasTemp) {
        const firstT = latest.temperatureReadings[0];
        const tC = toCelsius(firstT.value, firstT.unit);
        const isWorm = b.pile.method === 'worm_bin';
        const isHot = ['hot_pile', 'in_vessel', 'windrow', 'bin', 'tumbler'].includes(b.pile.method);
        const bandMin = isWorm ? 15 : isHot ? 45 : 15;
        const bandMax = isWorm ? 25 : isHot ? 71 : 50;
        const maxScale = isWorm ? 45 : 80;
        const bandColor = isWorm ? '#bbf7d0' : '#fde68a';
        const markerColor =
          tC >= bandMin && tC <= bandMax ? '#155334' : tC > bandMax ? '#b91c1c' : '#c15d2e';

        doc
          .fontSize(8.8)
          .fillColor('#1d2420')
          .text(`Temperature (${firstT.value}°${firstT.unit})`, left + 12, rowY);
        doc.roundedRect(trackX, rowY + 2, trackW, 9, 4).fill('#e5ece7');
        const bx = trackX + (bandMin / maxScale) * trackW;
        const bw = ((bandMax - bandMin) / maxScale) * trackW;
        doc.rect(bx, rowY + 2, bw, 9).fill(bandColor);
        const px = trackX + (Math.max(0, Math.min(maxScale, tC)) / maxScale) * trackW;
        doc.circle(px, rowY + 6.5, 5).fillAndStroke(markerColor, '#ffffff');
        doc
          .fontSize(8)
          .fillColor('#435349')
          .text(
            isWorm ? 'EPA worm zone: 15–25°C' : isHot ? 'Active band: 45–71°C' : 'Ambient range',
            trackX + trackW + 10,
            rowY + 1,
            { width: 92 }
          );
        rowY += 28;
      }

      if (hasMoist) {
        const pctMap: Record<string, number> = {
          very_dry: 22,
          a_little_dry: 38,
          damp: 55,
          a_little_wet: 68,
          very_wet: 85,
        };
        const mVal =
          latest.moistureMeterPercent != null
            ? latest.moistureMeterPercent
            : (pctMap[latest.moistureLevel] ?? 50);
        const mLabel =
          latest.moistureMeterPercent != null
            ? `Moisture (${latest.moistureMeterPercent}%)`
            : `Moisture (${latest.moistureLevel.replace(/_/g, ' ')})`;
        const mColor = mVal >= 45 && mVal <= 62 ? '#155334' : '#c15d2e';

        doc.fontSize(8.8).fillColor('#1d2420').text(mLabel, left + 12, rowY);
        doc.roundedRect(trackX, rowY + 2, trackW, 9, 4).fill('#e5ece7');
        doc.rect(trackX + 0.5 * trackW, rowY + 2, 0.1 * trackW, 9).fill('#bae6fd');
        const mx = trackX + (Math.max(0, Math.min(100, mVal)) / 100) * trackW;
        doc.circle(mx, rowY + 6.5, 5).fillAndStroke(mColor, '#ffffff');
        doc
          .fontSize(8)
          .fillColor('#435349')
          .text(
            latest.moistureMeterPercent != null ? 'Target: 50–60%' : 'Goal: Damp sponge',
            trackX + trackW + 10,
            rowY + 1,
            { width: 92 }
          );
        rowY += 28;
      }

      if (hasPh && latest.phValue != null) {
        const ph = latest.phValue;
        const phColor = ph >= 6 && ph <= 8 ? '#155334' : '#c15d2e';
        doc.fontSize(8.8).fillColor('#1d2420').text(`pH Level (${ph})`, left + 12, rowY);
        doc.roundedRect(trackX, rowY + 2, trackW, 9, 4).fill('#e5ece7');
        doc
          .rect(trackX + (6 / 14) * trackW, rowY + 2, (2 / 14) * trackW, 9)
          .fill('#bbf7d0');
        const phx = trackX + (Math.max(0, Math.min(14, ph)) / 14) * trackW;
        doc.circle(phx, rowY + 6.5, 5).fillAndStroke(phColor, '#ffffff');
        doc
          .fontSize(8)
          .fillColor('#435349')
          .text('Cornell ref: pH 6–8', trackX + trackW + 10, rowY + 1, { width: 92 });
      }

      doc.x = left;
      doc.y = mTop + meterCardH + 10;
    }
  }

  // 3. SIDE-BY-SIDE TREND GRAPHS (TEMPERATURE TREND & COMPOST HEALTH TREND)
  const tempPts = checksChrono
    .filter((c) => c.temperatureReadings.length > 0)
    .slice(-10)
    .map((c) => {
      const t0 = c.temperatureReadings[0];
      return {
        date: shortPdfDate(c.observedAt),
        val: Number(toCelsius(t0.value, t0.unit).toFixed(1)),
        label: `${t0.value}°${t0.unit}`,
      };
    });

  const healthPts = checksChrono.slice(-10).map((c) => ({
    date: shortPdfDate(c.observedAt),
    val: computePdfHealthScore(c, b.pile.method),
    label: String(computePdfHealthScore(c, b.pile.method)),
  }));

  if (checksChrono.length >= 1) {
    const chartH = 152;
    ensurePdfSpace(doc, chartH + 12);
    const cTop = doc.y;
    const cardW = 250;

    // LEFT CHART: TEMPERATURE TREND (°C)
    doc.roundedRect(left, cTop, cardW, chartH, 8).fillAndStroke('#ffffff', '#d7e2da');
    doc
      .fontSize(9.5)
      .fillColor('#1b4332')
      .text('Temperature Trend (°C)', left + 10, cTop + 8);

    const pLeft = left + 30;
    const pTop = cTop + 30;
    const pW = cardW - 44;
    const pH = chartH - 54;
    const isWorm = b.pile.method === 'worm_bin';
    const maxT = Math.max(isWorm ? 40 : 75, ...tempPts.map((p) => p.val + 8));
    const yT = (v: number) => pTop + pH - (Math.max(0, v) / maxT) * pH;

    // Target shaded band
    const bLo = isWorm ? 15 : 45;
    const bHi = isWorm ? 25 : 71;
    doc
      .rect(pLeft, yT(bHi), pW, Math.max(2, yT(bLo) - yT(bHi)))
      .fill(isWorm ? '#dcfce7' : '#fef3c7');
    doc
      .fontSize(7.2)
      .fillColor(isWorm ? '#166534' : '#92400e')
      .text(
        isWorm ? 'EPA worm zone (15–25°C)' : 'Active hot zone (45–71°C)',
        pLeft,
        cTop + 20
      );

    // Y gridlines
    const ticksT = isWorm ? [0, 15, 25, 40] : [0, 25, 50, 75];
    for (const tv of ticksT) {
      const yy = yT(tv);
      doc.moveTo(pLeft, yy).lineTo(pLeft + pW, yy).lineWidth(0.5).strokeColor('#dce5dc').stroke();
      doc.fontSize(7).fillColor('#526058').text(`${tv}°`, left + 4, yy - 3.5, { width: 22, align: 'right' });
    }

    if (tempPts.length === 0) {
      doc
        .fontSize(8.2)
        .fillColor('#526058')
        .text('No numeric temperature readings recorded yet.', pLeft + 6, pTop + pH / 2 - 6, {
          width: pW - 12,
        });
    } else {
      const xT = (i: number) =>
        tempPts.length <= 1 ? pLeft + pW / 2 : pLeft + 10 + (i / (tempPts.length - 1)) * (pW - 20);
      if (tempPts.length > 1) {
        doc.lineWidth(1.8).strokeColor('#c15d2e');
        tempPts.forEach((pt, i) => {
          if (i === 0) doc.moveTo(xT(i), yT(pt.val));
          else doc.lineTo(xT(i), yT(pt.val));
        });
        doc.stroke();
      }
      tempPts.forEach((pt, i) => {
        const cx = xT(i);
        const cy = yT(pt.val);
        doc.circle(cx, cy, 3.5).fillAndStroke('#c15d2e', '#ffffff');
        doc
          .fontSize(7)
          .fillColor('#1d2420')
          .text(pt.label, cx - 16, Math.max(pTop - 8, cy - 12), { width: 32, align: 'center' });
        if (i === 0 || i === tempPts.length - 1 || tempPts.length <= 5) {
          doc
            .fontSize(6.8)
            .fillColor('#526058')
            .text(pt.date, cx - 18, pTop + pH + 5, { width: 36, align: 'center' });
        }
      });
    }

    // RIGHT CHART: COMPOST HEALTH SCORE TREND (0–100)
    const rLeft = left + cardW + 16;
    doc.roundedRect(rLeft, cTop, cardW, chartH, 8).fillAndStroke('#ffffff', '#d7e2da');
    doc
      .fontSize(9.5)
      .fillColor('#1b4332')
      .text('Compost Health Trend (0–100)', rLeft + 10, cTop + 8);

    const rpLeft = rLeft + 30;
    const yH = (v: number) => pTop + pH - (Math.max(0, Math.min(100, v)) / 100) * pH;

    doc.rect(rpLeft, yH(100), pW, Math.max(2, yH(75) - yH(100))).fill('#dcfce7');
    doc.fontSize(7.2).fillColor('#166534').text('Healthy balance zone (75–100)', rpLeft, cTop + 20);

    for (const hv of [0, 25, 50, 75, 100]) {
      const yy = yH(hv);
      doc.moveTo(rpLeft, yy).lineTo(rpLeft + pW, yy).lineWidth(0.5).strokeColor('#dce5dc').stroke();
      doc.fontSize(7).fillColor('#526058').text(`${hv}`, rLeft + 4, yy - 3.5, { width: 22, align: 'right' });
    }

    const xH = (i: number) =>
      healthPts.length <= 1
        ? rpLeft + pW / 2
        : rpLeft + 10 + (i / (healthPts.length - 1)) * (pW - 20);
    if (healthPts.length > 1) {
      doc.lineWidth(1.8).strokeColor('#155334');
      healthPts.forEach((pt, i) => {
        if (i === 0) doc.moveTo(xH(i), yH(pt.val));
        else doc.lineTo(xH(i), yH(pt.val));
      });
      doc.stroke();
    }
    healthPts.forEach((pt, i) => {
      const cx = xH(i);
      const cy = yH(pt.val);
      const dotColor = pt.val >= 75 ? '#155334' : pt.val >= 50 ? '#c15d2e' : '#9e1535';
      doc.circle(cx, cy, 3.5).fillAndStroke(dotColor, '#ffffff');
      const lblY = pt.val >= 92 ? cy + 6 : cy - 11;
      doc
        .fontSize(7)
        .fillColor('#1d2420')
        .text(pt.label, cx - 14, lblY, { width: 28, align: 'center' });
      if (i === 0 || i === healthPts.length - 1 || healthPts.length <= 5) {
        doc
          .fontSize(6.8)
          .fillColor('#526058')
          .text(pt.date, cx - 18, pTop + pH + 5, { width: 36, align: 'center' });
      }
    });

    doc.x = left;
    doc.y = cTop + chartH + 10;
  }

  // 4. OPTIONAL pH TREND CHART (WHEN >= 2 NUMERIC pH READINGS)
  const phPts = checksChrono
    .filter((c) => c.phValue != null)
    .slice(-10)
    .map((c) => ({
      date: shortPdfDate(c.observedAt),
      val: Number(c.phValue),
      label: `pH ${c.phValue}`,
    }));

  if (phPts.length >= 2) {
    const phH = 122;
    ensurePdfSpace(doc, phH + 10);
    const phTop = doc.y;
    doc.roundedRect(left, phTop, fullW, phH, 8).fillAndStroke('#ffffff', '#d7e2da');
    doc
      .fontSize(9.5)
      .fillColor('#1b4332')
      .text('pH Trend (Cornell Mature Compost Reference Band: pH 6–8)', left + 12, phTop + 8);

    const pl = left + 36;
    const ptTop = phTop + 26;
    const pw = fullW - 56;
    const phPlotH = phH - 48;
    const yP = (v: number) => ptTop + phPlotH - ((Math.max(3, Math.min(11, v)) - 3) / 8) * phPlotH;

    doc.rect(pl, yP(8), pw, Math.max(2, yP(6) - yP(8))).fill('#dcfce7');
    for (const pv of [4, 6, 8, 10]) {
      const yy = yP(pv);
      doc.moveTo(pl, yy).lineTo(pl + pw, yy).lineWidth(0.5).strokeColor('#dce5dc').stroke();
      doc.fontSize(7).fillColor('#526058').text(`pH ${pv}`, left + 4, yy - 3.5, { width: 28, align: 'right' });
    }
    const xP = (i: number) => pl + 16 + (i / (phPts.length - 1)) * (pw - 32);
    doc.lineWidth(1.8).strokeColor('#2f5d8a');
    phPts.forEach((pt, i) => {
      if (i === 0) doc.moveTo(xP(i), yP(pt.val));
      else doc.lineTo(xP(i), yP(pt.val));
    });
    doc.stroke();
    phPts.forEach((pt, i) => {
      const cx = xP(i);
      const cy = yP(pt.val);
      doc.circle(cx, cy, 3.5).fillAndStroke('#2f5d8a', '#ffffff');
      doc
        .fontSize(7)
        .fillColor('#1d2420')
        .text(pt.label, cx - 18, cy - 11, { width: 36, align: 'center' });
      doc
        .fontSize(6.8)
        .fillColor('#526058')
        .text(pt.date, cx - 18, ptTop + phPlotH + 5, { width: 36, align: 'center' });
    });

    doc.x = left;
    doc.y = phTop + phH + 10;
  }
}

export async function buildPdfExport(bundles: ExportBundle[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'LETTER' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Branded NSCT Organic Header with Circular Logo
    const logoCandidates = [
      path.resolve(process.cwd(), 'public', 'nsct-logo.jpg'),
      path.resolve(process.cwd(), 'dist', 'client', 'nsct-logo.jpg'),
    ];
    const logoPath = logoCandidates.find((p) => fs.existsSync(p));

    const headerTop = doc.y;
    if (logoPath) {
      try {
        doc.save();
        doc.circle(72, headerTop + 24, 24).clip();
        doc.image(logoPath, 46, headerTop - 2, { width: 52, height: 52 });
        doc.restore();
        doc
          .circle(72, headerTop + 24, 24)
          .lineWidth(1.5)
          .strokeColor('#c8963e')
          .stroke();
      } catch {
        // Fallback gracefully if logo cannot be decoded
      }
    }

    const textStartX = logoPath ? 108 : 48;
    doc
      .fontSize(20)
      .fillColor('#1b4332')
      .text('NSCT — Organic Compost Monitoring Report', textStartX, headerTop + 2);
    doc
      .fontSize(9.5)
      .fillColor('#526058')
      .text(`Generated: ${new Date().toISOString()}`, textStartX, headerTop + 28)
      .text(DISCLAIMER_TEXT, textStartX, headerTop + 41);

    doc
      .moveTo(48, headerTop + 60)
      .lineTo(564, headerTop + 60)
      .lineWidth(1.5)
      .strokeColor('#1e5437')
      .stroke();

    doc.x = 48;
    doc.y = headerTop + 72;

    if (bundles.length === 0) {
      doc
        .fontSize(12)
        .fillColor('#1b4332')
        .text('No saved compost checks yet.')
        .moveDown(0.3)
        .fontSize(10)
        .fillColor('#526058')
        .text(
          'Open the Calculator tab in NSCT, enter your compost observations, and click "Save to Reports" (or download directly from the Calculator result) to generate charts and history here.'
        );
      doc.end();
      return;
    }

    bundles.forEach((b, idx) => {
      if (idx > 0) doc.addPage();

      doc
        .fontSize(15)
        .fillColor('#1b4332')
        .text(pdfText(`${b.pile.name}  (${b.site.name})`))
        .moveDown(0.2);

      doc
        .fontSize(10)
        .fillColor('#2c3531')
        .text(
          pdfText(
            `Method: ${b.pile.method.replace(/_/g, ' ')}   |   Start date: ${b.pile.startDate}   |   Intended use: ${b.pile.intendedUse}   |   Time zone: ${b.site.timeZone}`
          )
        );
      if (b.pile.dimensionsOrVolume) {
        doc.text(pdfText(`Approximate size/volume: ${b.pile.dimensionsOrVolume}`));
      }
      if (b.pile.materialsUsed.length > 0) {
        doc.text(pdfText(`Materials: ${b.pile.materialsUsed.join(', ')}`));
      }
      doc.moveDown(0.6);

      // Estimated Stage (separated clearly from observed readings)
      doc
        .fontSize(12)
        .fillColor('#2d6a4f')
        .text('Estimated Compost Stage (App Estimate -- Separate from Observed Readings)');
      doc
        .fontSize(10)
        .fillColor('#1d2420')
        .text(pdfText(`Stage: ${b.assessment.stageLabel}  |  Confidence: ${b.assessment.confidence.toUpperCase()}`))
        .text(pdfText(`Estimated days to get ready: ${b.estimatedDaysRemaining || 'Not enough information'}`));
      if (b.daysBreakdown && b.daysBreakdown.length > 0) {
        doc
          .fontSize(9)
          .fillColor('#3f5448')
          .text(
            pdfText(
              `Factors used: ${b.daysBreakdown.map((d) => `${d.factor} (${d.impact})`).join(' | ')}`
            )
          );
      }
      doc
        .fontSize(10)
        .fillColor('#1d2420')
        .text(pdfText(b.assessment.summary))
        .text(pdfText(`Main next step: ${b.assessment.mainNextStep}`))
        .fontSize(9)
        .fillColor('#6b4f2d')
        .text(pdfText(`Note: ${b.assessment.disclaimer}`))
        .text(pdfText(`Safety note: ${b.assessment.safetyNote}`))
        .moveDown(0.5);

      // Visual Vector Graphs (Readiness Forecast, Range Meters & Trend Charts)
      drawPdfGraphs(doc, b);

      // Observed Checks
      doc
        .fontSize(12)
        .fillColor('#1b4332')
        .text(`Observed Checks (${b.checks.length})`);
      if (b.checks.length === 0) {
        doc.fontSize(9.5).fillColor('#526058').text('No checks recorded yet.');
      } else {
        for (const c of b.checks.slice(0, 40)) {
          const temps =
            c.temperatureReadings.length > 0
              ? c.temperatureReadings.map(formatTempExact).join(', ')
              : c.temperatureDescriptive !== 'unknown'
                ? `Feel: ${c.temperatureDescriptive}`
                : 'Not recorded';
          const phPart =
            c.phValue != null
              ? `pH ${c.phValue} (${c.phKitName || c.phTestMethod})`
              : c.phKitColorLabel
                ? `pH label: ${c.phKitColorLabel} (no numeric value)`
                : 'Not tested';
          const moisturePart =
            c.moistureLevel !== 'not_checked'
              ? c.moistureLevel.replace(/_/g, ' ')
              : 'Not checked';
          const meterPart =
            c.moistureMeterPercent != null
              ? `, meter ${c.moistureMeterPercent}% (${c.moistureMeterDevice || 'unspecified meter'})`
              : '';
          const sourceLabel = c.source === 'sensor' ? 'Sensor' : 'Manual';
          const editedLabel = c.isEdited ? ` [Edited ${c.editCount}x]` : '';

          doc
            .fontSize(9.5)
            .fillColor('#1d2420')
            .text(
              `• ${formatInTimeZone(c.observedAt, b.site.timeZone)}  [${sourceLabel}]${editedLabel}`,
              { continued: false }
            )
            .fontSize(9)
            .fillColor('#3c4a42')
            .text(
              `   Temp: ${temps} | Moisture: ${moisturePart}${meterPart} | pH: ${phPart}`
            )
            .text(
              `   Smell: ${c.smell.replace(/_/g, ' ')} | Appearance: ${(c.appearance || 'not recorded').replace(/_/g, ' ')} | Turned: ${c.lastTurned.replace(/_/g, ' ')}`
            );
          if (c.notes) {
            doc.text(`   Notes: ${c.notes}`);
          }
        }
      }
      doc.moveDown(0.6);

      // Action Log
      doc
        .fontSize(12)
        .fillColor('#1b4332')
        .text(`Action Log (${b.actions.length})`);
      if (b.actions.length === 0) {
        doc.fontSize(9.5).fillColor('#526058').text('No actions recorded yet.');
      } else {
        for (const a of b.actions.slice(0, 30)) {
          doc
            .fontSize(9)
            .fillColor('#2c3531')
            .text(
              `• ${formatInTimeZone(a.performedAt, b.site.timeZone)} — ${a.actionType.replace(/_/g, ' ')}${a.amount ? ` (${a.amount})` : ''}${a.isEdited ? ' [Edited]' : ''}${a.notes ? `: ${a.notes}` : ''}`
            );
        }
      }
      doc.moveDown(0.6);

      // Sensor Readings
      if (b.sensorReadings.length > 0) {
        doc
          .fontSize(12)
          .fillColor('#1b4332')
          .text(`Sensor Readings (${b.sensorReadings.length})`);
        for (const sr of b.sensorReadings.slice(0, 20)) {
          doc
            .fontSize(9)
            .fillColor('#2c3531')
            .text(
              `• ${formatInTimeZone(sr.recordedAt, b.site.timeZone)} — ${sr.deviceName} (${sr.deviceModel}): ${sr.value}${sr.unit} [${sr.probeLocation}] (${sr.connectionStatus}, quality: ${sr.dataQuality}${sr.isStale ? ', STALE' : ''})`
            );
        }
        doc.moveDown(0.6);
      }

      // Guidance Sources
      doc
        .fontSize(12)
        .fillColor('#1b4332')
        .text('Cited Guidance Sources (Method-Specific Approximate Ranges)');
      doc
        .fontSize(8.5)
        .fillColor('#526058')
        .text(SOURCES_SYSTEM_CAVEAT)
        .moveDown(0.25);

      for (const rule of b.applicableRules) {
        const range = formatRuleRange(rule);
        doc
          .fontSize(9)
          .fillColor('#1d2420')
          .text(`• ${rule.title}${range ? ` (${range})` : ''}`)
          .fontSize(8.5)
          .fillColor('#3c4a42')
          .text(`  Source: ${rule.sourceTitle} (${rule.sourcePublishedOrReviewedDate}) — ${rule.sourceUrl}`)
          .text(`  Caveat: ${rule.plainLanguageCaveat}`);
      }
    });

    doc.end();
  });
}
