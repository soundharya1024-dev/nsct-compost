import { DISCLAIMER_TEXT, PATHOGEN_SAFETY_NOTE } from './glossary.js';
import type {
  AlertItem,
  AppliedGuidanceCitation,
  CheckRecord,
  CompostMethod,
  CompostStage,
  ConfidenceLevel,
  GuidanceRule,
  Pile,
  Reminder,
  SensorReading,
  StageAssessment,
  TemperatureReading,
} from './types.js';

export function toCelsius(value: number, unit: 'C' | 'F'): number {
  return unit === 'F' ? ((value - 32) * 5) / 9 : value;
}

export function isActiveHotMethod(method: CompostMethod): boolean {
  return method === 'hot_pile' || method === 'in_vessel' || method === 'windrow';
}

export function formatTempExact(reading: TemperatureReading): string {
  const loc =
    reading.location === 'custom'
      ? reading.customLocation || 'custom spot'
      : reading.location === 'multiple_places'
        ? 'multiple spots'
        : reading.location === 'not_sure'
          ? 'location not sure'
          : reading.location;
  const dev = reading.thermometerDevice?.trim()
    ? `, ${reading.thermometerDevice.trim()}`
    : '';
  return `${reading.value}°${reading.unit} (${loc}${dev})`;
}

export function formatRuleRange(rule: GuidanceRule): string | undefined {
  if (rule.minValue == null && rule.maxValue == null) return undefined;
  const primary =
    rule.minValue != null && rule.maxValue != null
      ? `${rule.minValue}–${rule.maxValue}${rule.unit ? ` ${rule.unit}` : ''}`
      : rule.minValue != null
        ? `>${rule.minValue}${rule.unit ? ` ${rule.unit}` : ''}`
        : `<${rule.maxValue}${rule.unit ? ` ${rule.unit}` : ''}`;

  if (rule.secondaryMin != null || rule.secondaryMax != null) {
    const secondary =
      rule.secondaryMin != null && rule.secondaryMax != null
        ? `${rule.secondaryMin}–${rule.secondaryMax}${rule.secondaryUnit ? ` ${rule.secondaryUnit}` : ''}`
        : rule.secondaryMin != null
          ? `>${rule.secondaryMin}${rule.secondaryUnit ? ` ${rule.secondaryUnit}` : ''}`
          : `<${rule.secondaryMax}${rule.secondaryUnit ? ` ${rule.secondaryUnit}` : ''}`;
    return `${primary} (${secondary})`;
  }
  return primary;
}

export function toCitation(rule: GuidanceRule): AppliedGuidanceCitation {
  return {
    ruleId: rule.id,
    slug: rule.slug,
    title: rule.title,
    rangeLabel: formatRuleRange(rule),
    caveat: rule.plainLanguageCaveat,
    sourceTitle: rule.sourceTitle,
    sourceUrl: rule.sourceUrl,
    sourceDate: rule.sourcePublishedOrReviewedDate,
    version: rule.version,
  };
}

export function getPublishedRulesForMethod(
  rules: GuidanceRule[],
  method: CompostMethod
): GuidanceRule[] {
  return rules.filter(
    (r) =>
      r.status === 'published' &&
      r.applicableMethods.includes(method) &&
      // Hard safety guard: never return hot-pile temperature rules for worm bins, passive piles, or unknown methods
      !(
        (method === 'worm_bin' || method === 'passive_pile' || method === 'not_sure') &&
        r.slug.startsWith('hot-pile-')
      )
  );
}

export function isSensorReadingCurrent(
  reading: SensorReading,
  staleAfterHours: number,
  nowMs: number = Date.now()
): { isCurrent: boolean; reason?: string } {
  if (reading.connectionStatus === 'disconnected') {
    return { isCurrent: false, reason: 'Sensor is disconnected' };
  }
  if (reading.dataQuality === 'invalid') {
    return { isCurrent: false, reason: 'Sensor reading marked invalid' };
  }
  if (reading.isStale) {
    return { isCurrent: false, reason: reading.staleReason || 'Marked stale' };
  }
  const recordedMs = Date.parse(reading.recordedAt);
  if (Number.isNaN(recordedMs)) {
    return { isCurrent: false, reason: 'Invalid reading timestamp' };
  }
  const ageHours = (nowMs - recordedMs) / (1000 * 60 * 60);
  if (ageHours > staleAfterHours) {
    return {
      isCurrent: false,
      reason: `Last reading is ${Math.round(ageHours)} hours old (stale threshold: ${staleAfterHours}h)`,
    };
  }
  return { isCurrent: true };
}

export function stageToLabel(stage: CompostStage): string {
  switch (stage) {
    case 'starting':
      return 'Starting';
    case 'active':
      return 'Active';
    case 'cooling_or_curing':
      return 'Cooling or curing';
    case 'possibly_ready':
      return 'Possibly ready';
    case 'mixed_or_insufficient':
      return 'Signs are mixed / not enough information';
  }
}

export function assessPileStage(params: {
  pile: Pile;
  checks: CheckRecord[];
  rules: GuidanceRule[];
  freshSensorReadings?: SensorReading[];
}): StageAssessment {
  const { pile, rules } = params;
  // Sort checks newest first; exclude stale sensor checks from current evaluation
  const validChecks = [...params.checks]
    .filter((c) => !(c.source === 'sensor' && c.sensorIsStale))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));

  const methodRules = getPublishedRulesForMethod(rules, pile.method);
  const findRule = (slug: string) => methodRules.find((r) => r.slug === slug);

  const guidanceApplied: AppliedGuidanceCitation[] = [];
  const addRuleCitation = (rule?: GuidanceRule) => {
    if (!rule) return;
    if (!guidanceApplied.some((g) => g.ruleId === rule.id)) {
      guidanceApplied.push(toCitation(rule));
    }
  };

  // Always cite primary method temperature guidance if applicable
  if (isActiveHotMethod(pile.method)) {
    addRuleCitation(findRule('hot-pile-active-temp'));
  } else if (pile.method === 'worm_bin') {
    addRuleCitation(findRule('worm-bin-preferred-temp'));
  } else if (pile.method === 'passive_pile') {
    addRuleCitation(findRule('passive-pile-temp-guidance'));
  }

  const freshTempSensors = (params.freshSensorReadings || []).filter(
    (s) => s.metric === 'temperature' && !s.isStale && s.connectionStatus !== 'disconnected' && s.dataQuality !== 'invalid'
  );

  // Empty state: no checks yet
  if (validChecks.length === 0 && freshTempSensors.length === 0) {
    return {
      stage: 'mixed_or_insufficient',
      stageLabel: stageToLabel('mixed_or_insufficient'),
      confidence: 'low',
      confidenceReason: 'No checks have been recorded for this pile yet.',
      summary:
        'Add your first manual check to see an explainable stage estimate and tailored next step.',
      keyObservationsUsed: [],
      missingInformation: [
        'Appearance and texture (fresh scraps vs. crumbly)',
        'Moisture (gloved squeeze test)',
        'Smell',
        pile.method === 'worm_bin'
          ? 'Bin temperature (to check worm comfort range)'
          : 'Temperature (optional thermometer or cool/warm/hot estimate)',
      ],
      conflicts: [],
      mainNextStep:
        'Log your first quick check — even partial details like moisture, smell, and appearance are enough to get started.',
      additionalSuggestions: [
        'Check moisture with the gloved squeeze test: compost should feel like a wrung-out sponge.',
        'Record the same temperature spots each time if you use a compost thermometer.',
      ],
      disclaimer: DISCLAIMER_TEXT,
      safetyNote: PATHOGEN_SAFETY_NOTE,
      guidanceApplied,
      attentionFlags: [],
    };
  }

  const latest = validChecks[0];
  const keyObservationsUsed: string[] = [];
  const missingInformation: string[] = [];
  const conflicts: string[] = [];
  const additionalSuggestions: string[] = [];
  const attentionFlags: StageAssessment['attentionFlags'] = [];

  // Gather latest observed temperature (either from latest check or fresh sensor)
  const latestTempReadings: TemperatureReading[] = latest?.temperatureReadings || [];
  let maxTempC: number | null = null;
  let minTempC: number | null = null;
  let maxTempDisplay = '';
  let minTempDisplay = '';

  for (const r of latestTempReadings) {
    const c = toCelsius(r.value, r.unit);
    if (maxTempC === null || c > maxTempC) {
      maxTempC = c;
      maxTempDisplay = formatTempExact(r);
    }
    if (minTempC === null || c < minTempC) {
      minTempC = c;
      minTempDisplay = formatTempExact(r);
    }
  }

  // Also examine fresh connected sensor temperature if latest manual check has none
  if (maxTempC === null && freshTempSensors.length > 0) {
    const sensorTemp = freshTempSensors[0];
    const unit = sensorTemp.unit.includes('F') ? 'F' : 'C';
    maxTempC = toCelsius(sensorTemp.value, unit);
    minTempC = maxTempC;
    maxTempDisplay = `${sensorTemp.value}°${unit} (${sensorTemp.probeLocation}, sensor: ${sensorTemp.deviceName})`;
    minTempDisplay = maxTempDisplay;
  }

  if (latestTempReadings.length > 0) {
    keyObservationsUsed.push(
      `Temperature: ${latestTempReadings.map(formatTempExact).join(', ')}`
    );
  } else if (latest && latest.temperatureDescriptive !== 'unknown') {
    keyObservationsUsed.push(`Temperature feel: ${latest.temperatureDescriptive}`);
  } else if (freshTempSensors.length > 0) {
    keyObservationsUsed.push(`Current sensor temperature: ${maxTempDisplay}`);
  } else {
    missingInformation.push('Temperature reading or cool/warm/hot estimate');
  }

  // Examine historical heating across prior checks
  const hadEarlierActiveHeat = validChecks.slice(1).some((c) => {
    if (c.temperatureDescriptive === 'hot' || c.temperatureDescriptive === 'warm') {
      return true;
    }
    return c.temperatureReadings.some((r) => toCelsius(r.value, r.unit) >= 40);
  });

  // Evaluate method-specific temperature guidance
  if (isActiveHotMethod(pile.method)) {
    const activeRule = findRule('hot-pile-active-temp');
    const highRule = findRule('hot-pile-high-temp-attention');
    const lowRule = findRule('hot-pile-low-activity-temp');
    const highThresholdC = highRule?.minValue ?? 71;
    const activeMinC = activeRule?.minValue ?? 45;
    const lowThresholdC = lowRule?.maxValue ?? 20;

    if (maxTempC !== null) {
      if (maxTempC > highThresholdC) {
        addRuleCitation(highRule);
        attentionFlags.push({
          code: 'hot_pile_overheating',
          severity: 'attention',
          title: `High temperature reading (${maxTempDisplay})`,
          reason: `This reading is above ${highThresholdC}°C (160°F). Very high core temperatures can slow beneficial microbes or dry out the pile.`,
          suggestion:
            'Check moisture and consider aerating or turning the pile if appropriate for your system.',
          sourceCitation: highRule
            ? `${highRule.sourceTitle} (${highRule.sourcePublishedOrReviewedDate})`
            : undefined,
        });
        additionalSuggestions.push(
          'Your hot pile is above 71°C (160°F). Check moisture and consider turning or aerating to moderate the temperature.'
        );
      } else if (maxTempC >= activeMinC) {
        addRuleCitation(activeRule);
      } else if (maxTempC < lowThresholdC) {
        const expectsActive =
          (pile.expectActiveHeating ?? true) &&
          !hadEarlierActiveHeat &&
          latest?.appearance !== 'dark_and_crumbly';
        if (expectsActive) {
          addRuleCitation(lowRule);
          attentionFlags.push({
            code: 'hot_pile_low_activity',
            severity: 'info',
            title: `Cool temperature in an active hot pile (${minTempDisplay})`,
            reason: `Reading is below ${lowThresholdC}°C (68°F) while the pile is expected to be actively heating.`,
            suggestion:
              'Check pile size (hot piles usually need enough mass to insulate), moisture, green-to-brown balance, and outdoor season. A cool reading never proves compost is ready.',
            sourceCitation: lowRule
              ? `${lowRule.sourceTitle} (${lowRule.sourcePublishedOrReviewedDate})`
              : undefined,
          });
          additionalSuggestions.push(
            'If you want active heating, check pile size, moisture, green-to-brown balance, and seasonal cold weather.'
          );
        }
      }
    }
  } else if (pile.method === 'worm_bin') {
    const wormRule = findRule('worm-bin-preferred-temp');
    const wormMinC = wormRule?.minValue ?? 15;
    const wormMaxC = wormRule?.maxValue ?? 25;
    addRuleCitation(wormRule);

    if (maxTempC !== null && maxTempC > wormMaxC) {
      attentionFlags.push({
        code: 'worm_bin_too_warm',
        severity: 'attention',
        title: `Worm bin warmer than preferred (${maxTempDisplay})`,
        reason: `Reading is above the approximate worm-bin comfort range of ${wormMinC}–${wormMaxC}°C (59–77°F).`,
        suggestion:
          'Move the bin to a cooler shaded spot, pause heavy feeding (which can cause heating), and ensure gentle airflow.',
        sourceCitation: wormRule
          ? `${wormRule.sourceTitle} (${wormRule.sourcePublishedOrReviewedDate})`
          : undefined,
      });
      additionalSuggestions.push(
        'Cool the worm bin by moving it out of direct heat, checking airflow, and avoiding large piles of fresh food scraps that can heat up.'
      );
    } else if (minTempC !== null && minTempC < wormMinC) {
      attentionFlags.push({
        code: 'worm_bin_too_cool',
        severity: 'info',
        title: `Worm bin cooler than preferred (${minTempDisplay})`,
        reason: `Reading is below the approximate worm-bin comfort range of ${wormMinC}–${wormMaxC}°C (59–77°F).`,
        suggestion:
          'Worms slow down in cool temperatures. Consider moving the bin to a sheltered area or insulating the sides.',
        sourceCitation: wormRule
          ? `${wormRule.sourceTitle} (${wormRule.sourcePublishedOrReviewedDate})`
          : undefined,
      });
    } else if (latest?.temperatureDescriptive === 'hot') {
      attentionFlags.push({
        code: 'worm_bin_feels_hot',
        severity: 'attention',
        title: 'Worm bin feels hot',
        reason: 'Worm bins should stay moderate (roughly 15–25°C / 59–77°F) — hot-pile heat can harm worms.',
        suggestion:
          'Stop adding nitrogen-rich food scraps right away, gently fluff bedding, add moist shredded cardboard, and move to a cooler spot.',
      });
    }
  } else if (pile.method === 'passive_pile') {
    // Passive pile: never apply hot-compost thresholds
    addRuleCitation(findRule('passive-pile-temp-guidance'));
  } else {
    // Bin, tumbler, other: do not force hot-pile limits, only flag extreme heat >71C as general safety attention
    if (maxTempC !== null && maxTempC > 71) {
      attentionFlags.push({
        code: 'system_very_hot',
        severity: 'attention',
        title: `Very high temperature (${maxTempDisplay})`,
        reason: 'Temperatures above 71°C (160°F) can stress beneficial microbes and dry out materials.',
        suggestion: 'Check moisture and consider aerating or turning if appropriate for your setup.',
      });
    }
  }

  // Moisture observations
  const moisture = latest?.moistureLevel || 'not_checked';
  const meterPct = latest?.moistureMeterPercent;
  if (moisture !== 'not_checked') {
    const moistureLabels: Record<string, string> = {
      very_dry: 'Very dry',
      a_little_dry: 'A little dry',
      damp: 'Damp, like a wrung-out sponge',
      a_little_wet: 'A little wet',
      very_wet: 'Very wet',
    };
    keyObservationsUsed.push(`Moisture (squeeze test): ${moistureLabels[moisture] || moisture}`);
  }
  if (meterPct !== null && meterPct !== undefined) {
    const devNote = latest.moistureMeterDevice
      ? ` via ${latest.moistureMeterDevice}`
      : ' (meter model not recorded)';
    keyObservationsUsed.push(`Moisture meter: ${meterPct}%${devNote}`);
    addRuleCitation(findRule('managed-moisture-target'));
    addRuleCitation(findRule('managed-moisture-broad-range'));
  }
  if (moisture === 'not_checked' && (meterPct === null || meterPct === undefined)) {
    missingInformation.push('Moisture check (gloved squeeze test or meter reading)');
  }

  if (moisture === 'very_dry' || moisture === 'a_little_dry') {
    additionalSuggestions.push(
      'Too dry: add water slowly while mixing, then check again. Do not soak it.'
    );
    if (moisture === 'very_dry') {
      attentionFlags.push({
        code: 'moisture_very_dry',
        severity: 'attention',
        title: 'Compost is very dry',
        reason: 'Microbes need moisture (like a wrung-out sponge) to break materials down.',
        suggestion: 'Add water gradually while mixing, then re-test with the squeeze test. Do not soak it.',
      });
    }
  } else if (moisture === 'a_little_wet' || moisture === 'very_wet') {
    additionalSuggestions.push(
      'Too wet: add dry leaves or shredded plain cardboard, improve airflow, and check drainage.'
    );
    if (moisture === 'very_wet') {
      attentionFlags.push({
        code: 'moisture_very_wet',
        severity: 'attention',
        title: 'Compost is very wet',
        reason: 'Excess water squeezes out air pockets and can lead to odors.',
        suggestion: 'Mix in dry browns (dry leaves or shredded plain cardboard), improve airflow, and check drainage.',
      });
    }
  }

  // Moisture meter conflict vs squeeze test
  if (meterPct !== null && meterPct !== undefined && moisture !== 'not_checked') {
    if (meterPct >= 68 && (moisture === 'very_dry' || moisture === 'a_little_dry')) {
      conflicts.push(
        `Moisture meter reads ${meterPct}%, which disagrees with the "${moisture.replace(/_/g, ' ')}" squeeze test. Meters vary widely — double-check both and record your meter method.`
      );
    } else if (meterPct <= 35 && (moisture === 'a_little_wet' || moisture === 'very_wet')) {
      conflicts.push(
        `Moisture meter reads ${meterPct}%, which disagrees with the "${moisture.replace(/_/g, ' ')}" squeeze test. Re-check moisture in a couple of spots.`
      );
    }
  }

  // pH observations
  const phVal = latest?.phValue;
  const phColor = latest?.phKitColorLabel?.trim();
  if (latest && latest.phTestMethod !== 'not_tested') {
    addRuleCitation(findRule('mature-compost-ph-general'));
    if (phVal !== null && phVal !== undefined) {
      const acidityLabel = phVal < 7 ? 'acidic' : phVal === 7 ? 'neutral' : 'alkaline';
      const kitNote = latest.phKitName ? ` (${latest.phKitName})` : ` (${latest.phTestMethod.replace(/_/g, ' ')})`;
      keyObservationsUsed.push(`pH: ${phVal} (${acidityLabel})${kitNote}`);

      const processPhRule = findRule('process-ph-broad-range');
      const lowBound = processPhRule?.minValue ?? 5.5;
      const highBound = processPhRule?.maxValue ?? 8.5;
      if (phVal < lowBound || phVal > highBound) {
        addRuleCitation(processPhRule);
        attentionFlags.push({
          code: 'ph_unusual',
          severity: 'info',
          title: `Unusual pH reading (pH ${phVal})`,
          reason: `This reading falls outside the broader process range (${lowBound}–${highBound}). pH naturally shifts during composting and home kits can vary.`,
          suggestion:
            'Repeat the test following your kit instructions or use a suitable lab test. Do not add lime, sulfur, or other pH-changing material from a single reading.',
          sourceCitation: processPhRule
            ? `${processPhRule.sourceTitle} (${processPhRule.sourcePublishedOrReviewedDate})`
            : undefined,
        });
        additionalSuggestions.push(
          'Your pH reading is unusual. Repeat the test using your kit instructions or consider a lab test — do not add lime or sulfur from a single reading.'
        );
      }
    } else if (phColor) {
      keyObservationsUsed.push(
        `pH kit color/label recorded: "${phColor}" (no numeric value entered)`
      );
      additionalSuggestions.push(
        'You recorded a pH strip color without a number. Use your kit’s printed chart to enter the numeric value if you want to chart pH over time — NSCT will never guess a number from color.'
      );
    }
  }

  // Smell observations
  const smell = latest?.smell || 'not_checked';
  if (smell !== 'not_checked') {
    const smellLabels: Record<string, string> = {
      earthy: 'Earthy',
      no_strong_smell: 'No strong smell',
      sour: 'Sour',
      rotten: 'Rotten',
      ammonia_like: 'Ammonia-like',
      other: latest?.smellNotes ? `Other (${latest.smellNotes})` : 'Other',
    };
    keyObservationsUsed.push(`Smell: ${smellLabels[smell] || smell}`);
  } else {
    missingInformation.push('Smell observation');
  }

  if (smell === 'sour' || smell === 'rotten') {
    attentionFlags.push({
      code: 'odor_sour_rotten',
      severity: 'caution',
      title: `${smell === 'sour' ? 'Sour' : 'Rotten'} smell reported`,
      reason:
        'A sour or rotten smell often points to excess moisture or limited airflow, though smell alone does not prove a specific chemical condition.',
      suggestion:
        pile.method === 'worm_bin'
          ? 'Check for excess moisture or uneaten food, gently aerate bedding, and add dry shredded plain cardboard.'
          : 'Check excess moisture and airflow; mix in dry brown material (dry leaves or shredded plain cardboard) and turn if appropriate for your system.',
    });
    additionalSuggestions.push(
      pile.method === 'worm_bin'
        ? 'Sour or rotten smell: check for soggy bedding or overfeeding, add dry shredded plain cardboard, and gently fluff for airflow. (Smell alone does not prove a specific chemical condition.)'
        : 'Sour or rotten smell: check excess moisture and airflow, and add dry brown material while mixing when appropriate. (Smell alone does not prove a specific chemical condition.)'
    );
  } else if (smell === 'ammonia_like') {
    attentionFlags.push({
      code: 'odor_ammonia',
      severity: 'attention',
      title: 'Ammonia-like smell reported',
      reason:
        'An ammonia-like smell can occur when a mix is heavy in nitrogen-rich greens, though smell alone does not prove a specific chemical condition.',
      suggestion:
        'Check your material balance and consider adding dry brown material (dry leaves, straw, or shredded plain cardboard).',
    });
    additionalSuggestions.push(
      'Ammonia-like smell: check your mix of greens and browns and consider adding dry brown material. (Smell alone does not prove a specific chemical condition.)'
    );
  }

  // Appearance observations
  const appearance = latest?.appearance || '';
  if (appearance && appearance !== 'not_sure') {
    const appLabels: Record<string, string> = {
      mostly_fresh_scraps: 'Mostly fresh scraps',
      many_original_pieces: 'Many original pieces remain',
      some_pieces_remain: 'Some pieces remain',
      dark_and_crumbly: 'Dark and crumbly',
      compact_or_clumpy: 'Compact or clumpy',
    };
    keyObservationsUsed.push(`Appearance: ${appLabels[appearance] || appearance}`);
  } else {
    missingInformation.push('Appearance and texture (fresh scraps vs. crumbly)');
  }

  // Airflow, structure, drainage, pests
  if (latest?.structure === 'compact') {
    keyObservationsUsed.push('Structure: Compact');
    additionalSuggestions.push(
      pile.method === 'worm_bin'
        ? 'Bedding is compact: gently loosen the top layers with a hand fork or gloved fingers and add light bedding like shredded plain cardboard.'
        : 'Structure is compact: turning or loosening the pile and mixing in coarse browns can help restore airflow.'
    );
  }
  if (latest?.drainage === 'lots_of_liquid') {
    keyObservationsUsed.push('Drainage: Lots of extra liquid');
    additionalSuggestions.push(
      'Lots of extra liquid noticed: add absorbent dry browns, check cover/rain shelter, and make sure drainage openings are clear.'
    );
  }
  if (latest?.pests && latest.pests.length > 0 && !latest.pests.includes('no_pests')) {
    keyObservationsUsed.push(`Pests observed: ${latest.pests.join(', ')}`);
    if (latest.pests.includes('flies')) {
      additionalSuggestions.push(
        'Flies noticed: cover fresh kitchen scraps with a generous layer of dry browns (leaves or shredded plain cardboard) and keep moisture balanced.'
      );
    }
    if (latest.pests.includes('rodents')) {
      additionalSuggestions.push(
        'Rodents noticed: avoid meat, dairy, oils, or cooked grains in home piles, use an enclosed bin or hardware cloth if appropriate, and bury scraps well inside the pile.'
      );
    }
  }

  // Check for contradictions / mixed signs
  if (
    appearance === 'dark_and_crumbly' &&
    (smell === 'sour' || smell === 'rotten' || smell === 'ammonia_like')
  ) {
    conflicts.push(
      'Appearance is dark and crumbly, but the smell is unpleasant — finished compost normally smells earthy or mild. Check moisture and airflow before using.'
    );
  }
  if (
    appearance === 'dark_and_crumbly' &&
    ((maxTempC !== null && maxTempC >= 40) || latest?.temperatureDescriptive === 'hot')
  ) {
    conflicts.push(
      'Material looks dark and crumbly, yet temperatures are still high. Active decomposition may still be underway — let it cool and re-check.'
    );
  }
  if (
    latest?.temperatureDescriptive === 'hot' &&
    maxTempC !== null &&
    maxTempC < 25
  ) {
    conflicts.push(
      `Temperature was described as "hot", while the numeric thermometer reading was ${maxTempDisplay}. Verify thermometer placement and units (°C vs °F).`
    );
  }
  if (
    latest?.temperatureDescriptive === 'cool' &&
    maxTempC !== null &&
    maxTempC >= 45
  ) {
    conflicts.push(
      `Temperature was described as "cool", while the numeric thermometer reading was ${maxTempDisplay}. Double-check the reading and unit.`
    );
  }
  if (
    (moisture === 'very_dry' || moisture === 'a_little_dry') &&
    latest?.drainage === 'lots_of_liquid'
  ) {
    conflicts.push(
      'Moisture was marked dry, yet lots of extra liquid was reported. Check whether pockets of the pile are uneven (dry on top, soggy at the bottom).'
    );
  }
  if (latest?.structure === 'loose' && appearance === 'compact_or_clumpy') {
    conflicts.push(
      'Structure was recorded as loose while appearance was marked compact or clumpy. Check both outer and inner pockets.'
    );
  }

  // Check if maturity signs persist across repeated checks
  const isCheckShowingMaturitySigns = (c: CheckRecord): boolean => {
    const goodAppearance = c.appearance === 'dark_and_crumbly';
    const goodSmell = c.smell === 'earthy' || c.smell === 'no_strong_smell';
    const notHot =
      c.temperatureDescriptive !== 'hot' &&
      !c.temperatureReadings.some((r) => toCelsius(r.value, r.unit) >= 40);
    const notSoggyOrCompact =
      c.moistureLevel !== 'very_wet' && c.structure !== 'compact';
    return goodAppearance && goodSmell && notHot && notSoggyOrCompact;
  };

  // Count distinct checks (separated in time or distinct check entries on different timestamps)
  const matureChecks = validChecks.filter(isCheckShowingMaturitySigns);
  let hasRepeatedMatureChecks = false;
  if (matureChecks.length >= 2) {
    const newestMs = Date.parse(matureChecks[0].observedAt);
    const oldestMatureMs = Date.parse(matureChecks[matureChecks.length - 1].observedAt);
    // Require checks to actually be distinct points in time (at least 12 hours apart, or 2+ checks on different calendar days)
    const diffHours = Math.abs(newestMs - oldestMatureMs) / (1000 * 60 * 60);
    const distinctDates = new Set(matureChecks.map((c) => c.observedAt.slice(0, 10)));
    hasRepeatedMatureChecks = diffHours >= 12 || distinctDates.size >= 2;
  }

  // Determine Stage strictly following product rules
  let stage: CompostStage = 'mixed_or_insufficient';
  let confidence: ConfidenceLevel = 'low';
  let confidenceReason = '';
  let summary = '';
  let mainNextStep = '';

  const hasAppearance = Boolean(appearance && appearance !== 'not_sure');
  const hasSmell = smell !== 'not_checked';
  const hasMoisture = moisture !== 'not_checked' || (meterPct !== null && meterPct !== undefined);
  const hasTemp =
    maxTempC !== null || (latest && latest.temperatureDescriptive !== 'unknown');

  const coreSignalCount = [hasAppearance, hasSmell, hasMoisture, hasTemp].filter(Boolean).length;

  // Rule 1: Conflicting observations always produce mixed_or_insufficient
  if (conflicts.length > 0) {
    stage = 'mixed_or_insufficient';
    confidence = 'low';
    confidenceReason = 'Some observations disagree with each other.';
    summary =
      'Your latest check contains mixed signals. Before deciding what stage the pile is in, re-check the conflicting observations in a couple of spots.';
    mainNextStep =
      'Re-check appearance, smell, moisture, and thermometer placement across two spots in the pile, then log a fresh check.';
  }
  // Rule 2: Only a single cool reading or only a single pH reading -> NEVER infer readiness or strong stage
  else if (!hasAppearance && !hasSmell && !hasMoisture) {
    stage = 'mixed_or_insufficient';
    confidence = 'low';
    if (phVal !== null && phVal !== undefined && !hasTemp) {
      confidenceReason = 'Only a pH reading was logged; pH alone cannot determine compost stage or readiness.';
      summary =
        'You recorded a pH test, but a single pH reading never proves compost stage or readiness. Add appearance, smell, and moisture observations.';
      mainNextStep =
        'Check how the material looks, smells, and feels with the gloved squeeze test, and add those to your next check.';
    } else if (hasTemp && ((maxTempC !== null && maxTempC < 30) || latest?.temperatureDescriptive === 'cool')) {
      confidenceReason = 'Only a cool temperature reading was logged; a cool reading never means compost is ready.';
      summary =
        'Temperature is cool, which can happen when a pile is just starting, stalled, passive, or curing. A cool reading alone never means compost is ready.';
      mainNextStep =
        'Inspect texture, smell, and moisture (squeeze test) so NSCT can distinguish a starting or dry pile from curing compost.';
    } else if (hasTemp && ((maxTempC !== null && maxTempC >= 40) || latest?.temperatureDescriptive === 'hot')) {
      stage = 'active';
      confidence = 'low';
      confidenceReason = 'Warmth suggests active microbial activity, but appearance, moisture, and smell were not checked yet.';
      summary =
        'Warm or hot temperatures suggest active decomposition is underway, though checking moisture, smell, and appearance will give a fuller picture.';
      mainNextStep =
        'On your next visit, check moisture (squeeze test) and smell so you can catch drying or airflow issues early.';
    } else {
      confidenceReason = 'Not enough observations were recorded in the latest check.';
      summary =
        'There is not enough information in your recent check to estimate a compost stage reliably.';
      mainNextStep =
        'Record at least appearance, smell, and moisture (squeeze test) on your next check.';
    }
  }
  // Rule 3: Possibly ready — strictly requires dark & crumbly + earthy/mild smell + no conflicts + repeated checks!
  else if (
    latest &&
    isCheckShowingMaturitySigns(latest) &&
    hasRepeatedMatureChecks
  ) {
    stage = 'possibly_ready';
    confidence = coreSignalCount >= 3 ? 'high' : 'medium';
    confidenceReason =
      `Consistent maturity signs (dark and crumbly texture with ${smell === 'earthy' ? 'earthy' : 'mild'} smell) persisted across ${matureChecks.length} checks over time.`;
    summary =
      'Repeated checks show dark, crumbly material with an earthy or mild smell and no signs of active overheating or odor trouble. Your compost may be ready for general use, depending on your intended use.';
    mainNextStep =
      'Sift out any remaining coarse twigs if desired, and consider a simple seed-germination test (or lab test for regulated/farm uses) before using on delicate seedlings.';
  }
  // Rule 4: Single check shows dark & crumbly + earthy/mild smell -> Cooling or curing (NEVER possibly ready from 1 check!)
  else if (latest && isCheckShowingMaturitySigns(latest) && !hasRepeatedMatureChecks) {
    stage = 'cooling_or_curing';
    confidence = coreSignalCount >= 3 ? 'medium' : 'low';
    confidenceReason =
      'Maturity signs were observed in only one check so far. Repeating checks over time helps confirm stability.';
    summary =
      'Your latest check shows dark, crumbly material with a pleasant or mild smell, which fits cooling or curing. One check alone is not enough to call compost ready — let it rest and confirm these signs persist.';
    mainNextStep =
      'Let the pile cure for several more days (keep it lightly damp), then log another check to confirm temperature stays cool and texture remains uniform.';
  }
  // Rule 5: Starting — mostly fresh scraps, or early check with many original pieces & no warmth
  else if (
    appearance === 'mostly_fresh_scraps' ||
    (appearance === 'many_original_pieces' &&
      !hadEarlierActiveHeat &&
      (maxTempC === null || maxTempC < 32) &&
      latest?.temperatureDescriptive !== 'hot' &&
      latest?.temperatureDescriptive !== 'warm')
  ) {
    stage = 'starting';
    confidence = coreSignalCount >= 3 ? 'high' : coreSignalCount >= 2 ? 'medium' : 'low';
    confidenceReason =
      'Visible fresh or recognizable pieces indicate decomposition is in an early phase.';
    summary =
      pile.method === 'worm_bin'
        ? 'Your worm bin has fresh or mostly intact materials, which is normal when starting or right after feeding.'
        : 'Most material is still fresh or recognizable, meaning the pile is in its starting phase.';
    if (moisture === 'very_dry' || moisture === 'a_little_dry') {
      mainNextStep = 'Add water slowly while mixing so the pile feels like a wrung-out sponge, then re-check moisture.';
    } else if (moisture === 'very_wet' || moisture === 'a_little_wet' || smell === 'sour' || smell === 'rotten') {
      mainNextStep = 'Mix in dry brown material (dry leaves or shredded plain cardboard) to balance moisture and airflow.';
    } else if (pile.method === 'hot_pile') {
      mainNextStep =
        'Check that you have enough volume and roughly 2–3× browns to greens by volume, then check center temperature again in 2–4 days.';
    } else {
      mainNextStep =
        'Keep moisture like a wrung-out sponge, cover fresh scraps with dry browns, and check again in a few days.';
    }
  }
  // Rule 6: Cooling or curing — cooled after earlier heating, and material is becoming uniform
  else if (
    (hadEarlierActiveHeat &&
      (appearance === 'some_pieces_remain' || appearance === 'dark_and_crumbly') &&
      (maxTempC === null || maxTempC < 35) &&
      latest?.temperatureDescriptive !== 'hot') ||
    (appearance === 'some_pieces_remain' &&
      (smell === 'earthy' || smell === 'no_strong_smell') &&
      (pile.method === 'passive_pile' || hadEarlierActiveHeat) &&
      (maxTempC === null || maxTempC < 30))
  ) {
    stage = 'cooling_or_curing';
    confidence = coreSignalCount >= 3 ? 'medium' : 'low';
    confidenceReason = hadEarlierActiveHeat
      ? 'Temperatures have cooled after earlier warmth while material becomes more uniform.'
      : 'Material is partially broken down with mild/earthy smell and cool temperatures.';
    summary =
      'Decomposition appears to be slowing into a cooling or curing phase. Remaining pieces are gradually breaking down into a more uniform texture.';
    if (moisture === 'very_dry' || moisture === 'a_little_dry') {
      mainNextStep = 'Lightly dampen the pile while mixing — curing microbes still need gentle moisture.';
    } else {
      mainNextStep =
        'Allow the compost to rest and cure, checking weekly until texture is dark, crumbly, and uniform across repeated checks.';
    }
  }
  // Rule 7: Active — breaking down with warmth, or active hot range, or mid-breakdown signs
  else if (
    (maxTempC !== null && maxTempC >= 32 && pile.method !== 'worm_bin') ||
    latest?.temperatureDescriptive === 'warm' ||
    latest?.temperatureDescriptive === 'hot' ||
    appearance === 'many_original_pieces' ||
    appearance === 'some_pieces_remain' ||
    appearance === 'compact_or_clumpy'
  ) {
    stage = 'active';
    confidence = coreSignalCount >= 3 ? 'high' : coreSignalCount >= 2 ? 'medium' : 'low';
    confidenceReason =
      maxTempC !== null && maxTempC >= 45 && pile.method === 'hot_pile'
        ? 'Thermometer reading is in the approximate active hot-pile range alongside breakdown observations.'
        : 'Observations indicate ongoing breakdown and active composting.';
    summary =
      pile.method === 'worm_bin'
        ? 'Your worm bin shows active breakdown of food scraps and bedding.'
        : 'Your compost appears to be actively breaking down.';

    if (attentionFlags.some((f) => f.code === 'hot_pile_overheating')) {
      mainNextStep = 'Your hot pile is above 71°C (160°F). Check moisture and consider turning or aerating if appropriate for your system.';
    } else if (attentionFlags.some((f) => f.code === 'worm_bin_too_warm')) {
      mainNextStep = 'Move the worm bin to a cooler spot, pause adding fresh scraps, and gently fluff the bedding.';
    } else if (smell === 'sour' || smell === 'rotten') {
      mainNextStep =
        'Address the sour/rotten smell by checking moisture and mixing in dry brown material to restore airflow.';
    } else if (smell === 'ammonia_like') {
      mainNextStep = 'Balance the ammonia-like smell by mixing in extra dry brown material.';
    } else if (moisture === 'very_dry' || moisture === 'a_little_dry') {
      mainNextStep = 'Add water slowly while mixing until it feels like a wrung-out sponge, then re-check.';
    } else if (moisture === 'very_wet' || moisture === 'a_little_wet') {
      mainNextStep = 'Mix in dry leaves or shredded plain cardboard and check drainage and airflow.';
    } else if (appearance === 'compact_or_clumpy' || latest?.structure === 'compact') {
      mainNextStep =
        pile.method === 'worm_bin'
          ? 'Gently fluff compacted bedding and mix in light shredded plain cardboard.'
          : 'Loosen or turn the pile to open up air pockets and help microbes keep working evenly.';
    } else {
      mainNextStep =
        pile.method === 'hot_pile'
          ? 'Continue monitoring core temperature and moisture every few days; turn when core temperatures drop or if the pile compacts.'
          : 'Keep moisture like a wrung-out sponge and log another check in a few days to track progress.';
    }
  } else {
    stage = 'mixed_or_insufficient';
    confidence = 'low';
    confidenceReason = 'Only limited observations are available right now.';
    summary =
      'Not enough consistent signs have been recorded yet to identify the exact stage confidently.';
    mainNextStep =
      'Log appearance, smell, and moisture on your next check so NSCT can give a clearer stage estimate.';
  }

  // Deduplicate suggestions and omit duplicates of mainNextStep
  const uniqueSuggestions = Array.from(new Set(additionalSuggestions)).filter(
    (s) => s !== mainNextStep
  );

  return {
    stage,
    stageLabel: stageToLabel(stage),
    confidence,
    confidenceReason,
    summary,
    keyObservationsUsed,
    missingInformation,
    conflicts,
    mainNextStep,
    additionalSuggestions: uniqueSuggestions,
    disclaimer: DISCLAIMER_TEXT,
    safetyNote: PATHOGEN_SAFETY_NOTE,
    guidanceApplied,
    attentionFlags,
  };
}

export function generateAlertsForPile(params: {
  pile: Pile;
  checks: CheckRecord[];
  reminders: Reminder[];
  rules: GuidanceRule[];
  sensorReadings: SensorReading[];
  acknowledgedFingerprints: Set<string>;
  allowRepeatAlerts: boolean;
  nowMs?: number;
}): AlertItem[] {
  const {
    pile,
    checks,
    reminders,
    rules,
    sensorReadings,
    acknowledgedFingerprints,
    allowRepeatAlerts,
  } = params;
  const nowMs = params.nowMs ?? Date.now();

  // Strictly filter out stale or disconnected sensor readings BEFORE generating alerts!
  const freshSensorReadings = sensorReadings.filter(
    (r) =>
      !r.isStale &&
      r.connectionStatus !== 'disconnected' &&
      r.dataQuality !== 'invalid'
  );

  const assessment = assessPileStage({
    pile,
    checks,
    rules,
    freshSensorReadings,
  });

  const alerts: AlertItem[] = [];
  const latestCheckTime = checks[0]?.observedAt || new Date(nowMs).toISOString();

  for (const flag of assessment.attentionFlags) {
    const fingerprint = `${pile.id}:${flag.code}`;
    const isAcked = acknowledgedFingerprints.has(fingerprint);
    if (isAcked && !allowRepeatAlerts) {
      continue;
    }
    alerts.push({
      id: `alert_${fingerprint}`,
      fingerprint,
      pileId: pile.id,
      pileName: pile.name,
      severity: flag.severity,
      title: flag.title,
      reason: flag.reason,
      suggestedAction: flag.suggestion,
      sourceNote: flag.sourceCitation,
      createdAt: latestCheckTime,
      acknowledgedAt: isAcked ? 'acknowledged' : null,
    });
  }

  // Overdue reminders
  for (const rem of reminders) {
    if (!rem.enabled) continue;
    const dueMs = Date.parse(rem.nextDueAt);
    if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
      const fingerprint = `${pile.id}:reminder:${rem.id}:${rem.nextDueAt.slice(0, 10)}`;
      const isAcked = acknowledgedFingerprints.has(fingerprint);
      if (isAcked && !allowRepeatAlerts) continue;
      alerts.push({
        id: `alert_${fingerprint}`,
        fingerprint,
        pileId: pile.id,
        pileName: pile.name,
        severity: 'info',
        title: `Reminder due: ${rem.title}`,
        reason: `Scheduled ${rem.focus.replace(/_/g, ' ')} reminder was due on ${new Date(rem.nextDueAt).toLocaleDateString()}.`,
        suggestedAction: rem.notes || 'Log a quick check or adjust the reminder timing.',
        createdAt: rem.nextDueAt,
        acknowledgedAt: isAcked ? 'acknowledged' : null,
      });
    }
  }

  return alerts;
}
