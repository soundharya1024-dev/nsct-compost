import { DISCLAIMER_TEXT } from './glossary.js';
import {
  assessPileStage,
  formatTempExact,
  getPublishedRulesForMethod,
  isActiveHotMethod,
  toCelsius,
} from './stageEngine.js';
import type {
  BatchAnalysis,
  CheckRecord,
  CompostingJourney,
  CompostMethod,
  ConfidenceLevel,
  DailyTaskItem,
  GuidanceRule,
  JourneyStageStep,
  ParameterAnalysis,
  ParameterTrend,
  Pile,
  ReadinessFactor,
  ReadinessScore,
  Reminder,
  SensorDevice,
  SensorReading,
  SimpleViewSummary,
  SmartAlertItem,
  StageAssessment,
  TaskCompletionRecord,
} from './types.js';

function getMethodDisplay(method: CompostMethod): string {
  const map: Record<CompostMethod, string> = {
    hot_pile: 'Hot pile',
    passive_pile: 'Passive pile',
    bin: 'Bin',
    tumbler: 'Tumbler',
    worm_bin: 'Worm bin',
    in_vessel: 'In-vessel',
    windrow: 'Windrow',
    other: 'Other system',
    not_sure: 'Method not sure yet',
  };
  return map[method] || method;
}

function getIntendedUseGuidance(use: Pile['intendedUse']): string {
  switch (use) {
    case 'potting_mix':
      return 'Potting mix use: requires fully cured, stable compost (high maturity) — run a quick seed-germination test and sift fine before mixing with soil or coir.';
    case 'commercial_use':
      return 'Commercial / regulated use: manual observations cannot certify pathogen reduction or product grade — verify against local regulations and laboratory testing.';
    case 'farm':
      return 'Farm / agricultural use: check local organic or food-safety rules (such as waiting intervals or documented time-temperature records) before field application.';
    case 'landscaping':
      return 'Landscaping / mulch use: coarse, cured compost works well around trees and shrubs, though immature compost can still tie up nitrogen near tender roots.';
    case 'garden':
      return 'Home garden use: wait until compost stays cool, smells earthy, and looks dark and crumbly across repeated checks before applying close to young seedlings.';
    default:
      return 'Check suitability for your intended use — manual observations estimate stage, not certified safety or maturity.';
  }
}

function getLatestNumericTempC(check?: CheckRecord): number | null {
  if (!check || check.temperatureReadings.length === 0) return null;
  let maxC: number | null = null;
  for (const r of check.temperatureReadings) {
    const c = toCelsius(r.value, r.unit);
    if (maxC === null || c > maxC) maxC = c;
  }
  return maxC;
}

function moistureRank(level: CheckRecord['moistureLevel']): number | null {
  const map: Record<string, number> = {
    very_dry: 1,
    a_little_dry: 2,
    damp: 3,
    a_little_wet: 4,
    very_wet: 5,
  };
  return map[level] ?? null;
}

function computeTemperatureTrend(
  checksNewestFirst: CheckRecord[],
  method: CompostMethod,
  stage: StageAssessment['stage']
): { trend: ParameterTrend; note: string } {
  const temps = checksNewestFirst
    .map((c) => getLatestNumericTempC(c))
    .filter((v): v is number => v !== null);
  if (temps.length < 2) {
    return {
      trend: 'insufficient_data',
      note: 'Need at least 2 thermometer checks to see a temperature trend.',
    };
  }
  const latest = temps[0];
  const prev = temps[1];
  const delta = Number((latest - prev).toFixed(1));
  if (Math.abs(delta) < 2) {
    return { trend: 'stable', note: `Holding steady (${delta >= 0 ? '+' : ''}${delta}°C vs prior check).` };
  }
  if (method === 'worm_bin') {
    const prevDist = prev < 15 ? 15 - prev : prev > 25 ? prev - 25 : 0;
    const currDist = latest < 15 ? 15 - latest : latest > 25 ? latest - 25 : 0;
    if (currDist < prevDist) {
      return { trend: 'improving', note: `Moved closer to the 15–25°C worm comfort range (${delta >= 0 ? '+' : ''}${delta}°C).` };
    }
    if (currDist > prevDist) {
      return { trend: 'declining', note: `Moved away from the 15–25°C worm comfort range (${delta >= 0 ? '+' : ''}${delta}°C).` };
    }
    return { trend: 'stable', note: `Inside worm comfort range (${delta >= 0 ? '+' : ''}${delta}°C).` };
  }
  if (isActiveHotMethod(method)) {
    if (latest > 71 && delta > 0) {
      return { trend: 'declining', note: `Rose by +${delta}°C into overheating zone (>71°C).` };
    }
    if (prev > 71 && latest <= 71) {
      return { trend: 'improving', note: `Cooled by ${delta}°C back under 71°C.` };
    }
    if (stage === 'cooling_or_curing' || stage === 'possibly_ready') {
      return delta < 0
        ? { trend: 'improving', note: `Cooling naturally by ${delta}°C toward curing temperatures.` }
        : { trend: 'declining', note: `Re-heated by +${delta}°C — still actively decomposing.` };
    }
    if (delta > 0 && latest <= 71) {
      return { trend: 'improving', note: `Heating up (+${delta}°C vs prior check).` };
    }
    return { trend: 'declining', note: `Cooled by ${delta}°C since prior check.` };
  }
  return {
    trend: 'stable',
    note: `Changed by ${delta >= 0 ? '+' : ''}${delta}°C vs prior check (normal for ${getMethodDisplay(method).toLowerCase()}).`,
  };
}

function buildParameterAnalyses(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  assessment: StageAssessment;
  rules: GuidanceRule[];
  freshSensors: SensorReading[];
}): ParameterAnalysis[] {
  const { pile, checksNewestFirst, assessment, rules, freshSensors } = params;
  const latest = checksNewestFirst[0];
  const prev = checksNewestFirst[1];
  const methodRules = getPublishedRulesForMethod(rules, pile.method);
  const findRule = (slug: string) => methodRules.find((r) => r.slug === slug);

  const list: ParameterAnalysis[] = [];

  // 1. TEMPERATURE
  const tempReading = latest?.temperatureReadings?.[0] || null;
  const freshTempSensor = freshSensors.find((s) => s.metric === 'temperature');
  const tempC =
    tempReading != null
      ? toCelsius(tempReading.value, tempReading.unit)
      : freshTempSensor
        ? toCelsius(freshTempSensor.value, freshTempSensor.unit.includes('F') ? 'F' : 'C')
        : null;
  const tempTrend = computeTemperatureTrend(checksNewestFirst, pile.method, assessment.stage);

  let tempRefRange = 'Depends on pile size, insulation & season (no fixed hot-pile target)';
  let tempInRange: boolean | null = null;
  let tempStatus: ParameterAnalysis['status'] = 'not_measured';
  let tempAction = 'Take a center thermometer reading on your next check if you have a probe.';
  let tempExplanation = 'No temperature reading was recorded in your latest check.';
  let tempSource: string | undefined;

  if (pile.method === 'hot_pile') {
    const r = findRule('hot-pile-active-temp');
    tempRefRange = 'Approx. 45–71°C (113–160°F) during active heating; ambient during curing';
    tempSource = r ? `${r.sourceTitle} (${r.sourcePublishedOrReviewedDate})` : undefined;
  } else if (pile.method === 'worm_bin') {
    const r = findRule('worm-bin-preferred-temp');
    tempRefRange = 'Approx. 15–25°C (59–77°F) worm comfort range';
    tempSource = r ? `${r.sourceTitle} (${r.sourcePublishedOrReviewedDate})` : undefined;
  } else if (pile.method === 'passive_pile') {
    const r = findRule('passive-pile-temp-guidance');
    tempRefRange = 'Near outdoor air temperature (hot-pile thresholds do not apply)';
    tempSource = r ? `${r.sourceTitle} (${r.sourcePublishedOrReviewedDate})` : undefined;
  }

  const tempValid = tempC === null ? true : tempC >= -40 && tempC <= 110;
  if (tempC !== null) {
    if (!tempValid) {
      tempStatus = 'invalid';
      tempInRange = false;
      tempExplanation = 'Temperature reading falls outside physically realistic compost bounds.';
      tempAction = 'Check thermometer placement, units (°C vs °F), and repeat measurement.';
    } else if (pile.method === 'hot_pile') {
      if (tempC > 71) {
        tempStatus = 'action_needed';
        tempInRange = false;
        tempExplanation = `Core temperature is above 71°C (160°F), which can stress beneficial microbes and dry the pile.`;
        tempAction = 'Check moisture and turn or aerate the pile to release excess heat.';
      } else if (tempC >= 45) {
        tempStatus = 'good';
        tempInRange = true;
        tempExplanation = 'Temperature is right in the approximate active hot-composting range.';
        tempAction = 'Keep monitoring every few days; turn once temperatures start dropping.';
      } else if (tempC < 20 && (pile.expectActiveHeating ?? true) && assessment.stage !== 'cooling_or_curing' && assessment.stage !== 'possibly_ready') {
        tempStatus = 'watch';
        tempInRange = false;
        tempExplanation = 'Cool temperature while expecting active heating — check volume, moisture, greens/browns, and outdoor weather.';
        tempAction = 'Check moisture (squeeze test) and ensure enough volume (~1 m³) and balanced greens/browns.';
      } else {
        tempStatus = 'good';
        tempInRange = true;
        tempExplanation =
          assessment.stage === 'cooling_or_curing' || assessment.stage === 'possibly_ready'
            ? 'Cooler temperature matches a cooling or curing phase.'
            : 'Moderate warmth shows decomposition is occurring gradually.';
        tempAction = 'Continue checking temperature alongside texture and smell.';
      }
    } else if (pile.method === 'worm_bin') {
      if (tempC > 25) {
        tempStatus = 'action_needed';
        tempInRange = false;
        tempExplanation = 'Warmer than the preferred 15–25°C (59–77°F) worm comfort range.';
        tempAction = 'Move worm bin to cooler shade, pause heavy feeding, and fluff bedding gently.';
      } else if (tempC < 15) {
        tempStatus = 'watch';
        tempInRange = false;
        tempExplanation = 'Cooler than the preferred worm comfort range; worms will feed more slowly.';
        tempAction = 'Move to a sheltered spot or insulate the bin sides.';
      } else {
        tempStatus = 'good';
        tempInRange = true;
        tempExplanation = 'Comfortable temperature for composting worms.';
        tempAction = 'Keep the bin out of direct sun and freezing drafts.';
      }
    } else {
      if (tempC > 71) {
        tempStatus = 'action_needed';
        tempInRange = false;
        tempExplanation = 'Unusually high heat (>71°C) can dry out materials.';
        tempAction = 'Check moisture and aerate or turn if appropriate for your bin.';
      } else {
        tempStatus = 'good';
        tempInRange = true;
        tempExplanation = `Temperature is normal for a ${getMethodDisplay(pile.method).toLowerCase()}.`;
        tempAction = 'Track moisture, smell, and texture over time.';
      }
    }
  } else if (latest && latest.temperatureDescriptive !== 'unknown') {
    tempStatus =
      pile.method === 'worm_bin' && latest.temperatureDescriptive === 'hot'
        ? 'action_needed'
        : 'good';
    tempInRange = tempStatus === 'good';
    tempExplanation =
      pile.method === 'worm_bin' && latest.temperatureDescriptive === 'hot'
        ? 'Worm bin feels hot — excessive heat can harm worms.'
        : `Pile feels ${latest.temperatureDescriptive} by hand estimate.`;
    tempAction =
      pile.method === 'worm_bin' && latest.temperatureDescriptive === 'hot'
        ? 'Pause feeding right away, add damp shredded cardboard, and move to a cooler spot.'
        : 'Optional: use a long compost thermometer for exact tracking.';
  }

  list.push({
    key: 'temperature',
    name: 'Temperature',
    valueDisplay: tempReading
      ? `${tempReading.value}°${tempReading.unit} (${tempReading.location})`
      : freshTempSensor
        ? `${freshTempSensor.value}${freshTempSensor.unit} (Live sensor)`
        : latest && latest.temperatureDescriptive !== 'unknown'
          ? `Feels ${latest.temperatureDescriptive}`
          : 'Not measured',
    rawValue: tempReading ? tempReading.value : freshTempSensor ? freshTempSensor.value : null,
    unit: tempReading ? `°${tempReading.unit}` : freshTempSensor ? freshTempSensor.unit : 'descriptive',
    provenance:
      tempReading || freshTempSensor
        ? 'measured'
        : latest && latest.temperatureDescriptive !== 'unknown'
          ? 'estimated'
          : 'missing',
    referenceRange: tempRefRange,
    isValid: tempValid,
    inRange: tempInRange,
    suitableForStage:
      tempC !== null && assessment.stage === 'possibly_ready' && tempC >= 40 ? false : tempInRange,
    status: tempStatus,
    trend: tempTrend.trend,
    trendNote: tempTrend.note,
    requiresImmediateAction: tempStatus === 'action_needed' || tempStatus === 'invalid',
    explanation: tempExplanation,
    whyItMatters:
      pile.method === 'worm_bin'
        ? 'Composting worms thrive only in moderate temperatures; overheating harms worms while cold slows them down.'
        : 'Temperature reflects how fast microbes are working — rising during active breakdown and cooling during curing.',
    recommendedAction: tempAction,
    sourceCitation: tempSource,
  });

  // 2. MOISTURE
  const mLevel = latest?.moistureLevel || 'not_checked';
  const mPct = latest?.moistureMeterPercent ?? null;
  const mRank = moistureRank(mLevel);
  const prevMRank = prev ? moistureRank(prev.moistureLevel) : null;
  let mTrend: ParameterTrend = 'insufficient_data';
  let mTrendNote = 'Log another moisture check to track trend.';
  if (mRank !== null && prevMRank !== null) {
    const prevDist = Math.abs(prevMRank - 3);
    const currDist = Math.abs(mRank - 3);
    if (currDist < prevDist) {
      mTrend = 'improving';
      mTrendNote = 'Moved closer to ideal wrung-out sponge dampness.';
    } else if (currDist > prevDist) {
      mTrend = 'declining';
      mTrendNote = 'Moved further away from ideal dampness.';
    } else {
      mTrend = 'stable';
      mTrendNote = 'Moisture stayed steady since the previous check.';
    }
  }

  let mStatus: ParameterAnalysis['status'] = 'not_measured';
  let mInRange: boolean | null = null;
  let mExpl = 'Moisture was not checked in the latest entry.';
  let mAct = 'Use the gloved squeeze test: compost should feel like a wrung-out sponge.';

  if (mLevel !== 'not_checked') {
    if (mLevel === 'damp') {
      mStatus = 'good';
      mInRange = true;
      mExpl = 'Feels damp like a wrung-out sponge — ideal balance of water and air.';
      mAct = 'No moisture adjustment needed right now.';
    } else if (mLevel === 'a_little_dry' || mLevel === 'very_dry') {
      mStatus = mLevel === 'very_dry' ? 'action_needed' : 'watch';
      mInRange = false;
      mExpl = 'Dry compost slows microbial breakdown.';
      mAct = 'Add water slowly while mixing, then re-test with a gloved squeeze (do not soak).';
    } else {
      mStatus = mLevel === 'very_wet' ? 'action_needed' : 'watch';
      mInRange = false;
      mExpl = 'Excess water pushes air out of the pile and can trigger sour or rotten odors.';
      mAct = 'Mix in dry browns (dry leaves or shredded plain cardboard) and check drainage.';
    }
  } else if (mPct !== null) {
    if (mPct >= 40 && mPct <= 65) {
      mStatus = 'good';
      mInRange = true;
      mExpl = `Meter reads ${mPct}%, within the broader approximate 40–65% activity range.`;
      mAct = 'Maintain current moisture and confirm periodically with the squeeze test.';
    } else {
      mStatus = 'action_needed';
      mInRange = false;
      mExpl =
        mPct < 40
          ? `Meter reads ${mPct}%, below the approximate 40–65% range.`
          : `Meter reads ${mPct}%, above the approximate 40–65% range.`;
      mAct =
        mPct < 40
          ? 'Add water slowly while mixing and verify with the gloved squeeze test.'
          : 'Mix in dry brown material and verify drainage.';
    }
  }

  const moistRule = findRule('managed-moisture-target');
  list.push({
    key: 'moisture',
    name: 'Moisture',
    valueDisplay:
      mLevel !== 'not_checked'
        ? `${mLevel.replace(/_/g, ' ')}${mPct != null ? ` (${mPct}% meter)` : ''}`
        : mPct != null
          ? `${mPct}% (meter)`
          : 'Not checked',
    rawValue: mPct ?? (mLevel !== 'not_checked' ? mLevel : null),
    unit: mPct != null ? '%' : 'squeeze test',
    provenance: mPct != null ? 'measured' : mLevel !== 'not_checked' ? 'estimated' : 'missing',
    referenceRange:
      mPct != null
        ? 'Approx. 50–60% target (40–65% broader range); squeeze test: wrung-out sponge'
        : 'Damp like a wrung-out sponge (holds shape without freely dripping)',
    isValid: mPct === null || (mPct >= 0 && mPct <= 100),
    inRange: mInRange,
    suitableForStage: mInRange,
    status: mStatus,
    trend: mTrend,
    trendNote: mTrendNote,
    requiresImmediateAction: mStatus === 'action_needed',
    explanation: mExpl,
    whyItMatters:
      'Microbes live in thin films of moisture. Too dry puts them to sleep; too wet drowns oxygen supply and creates foul odors.',
    recommendedAction: mAct,
    sourceCitation: moistRule
      ? `${moistRule.sourceTitle} (${moistRule.sourcePublishedOrReviewedDate})`
      : undefined,
  });

  // 3. AERATION & SMELL
  const smell = latest?.smell || 'not_checked';
  const structure = latest?.structure || 'unknown';
  let aerStatus: ParameterAnalysis['status'] = 'not_measured';
  let aerInRange: boolean | null = null;
  let aerExpl = 'Smell and structure were not recorded in the latest check.';
  let aerAct = 'Smell the pile and check whether layers feel loose or compacted.';

  if (smell !== 'not_checked' || structure !== 'unknown') {
    if (smell === 'sour' || smell === 'rotten') {
      aerStatus = 'action_needed';
      aerInRange = false;
      aerExpl = `${smell === 'sour' ? 'Sour' : 'Rotten'} smell often signals low airflow or excess moisture (not proof of a specific chemical by itself).`;
      aerAct =
        pile.method === 'worm_bin'
          ? 'Gently fluff bedding, add dry shredded plain cardboard, and pause heavy food scraps.'
          : 'Mix in dry brown material (leaves or shredded cardboard) and turn/loosen the pile.';
    } else if (smell === 'ammonia_like') {
      aerStatus = 'watch';
      aerInRange = false;
      aerExpl = 'Ammonia-like odor often points to extra nitrogen-rich greens relative to browns.';
      aerAct = 'Mix in dry carbon-rich brown material (dry leaves, straw, or shredded plain cardboard).';
    } else if (structure === 'compact') {
      aerStatus = 'watch';
      aerInRange = false;
      aerExpl = 'Compacted layers restrict air pockets needed by aerobic microbes.';
      aerAct =
        pile.method === 'worm_bin'
          ? 'Gently loosen top bedding and add airy shredded cardboard.'
          : 'Loosen or turn the pile and add coarse dry browns.';
    } else {
      aerStatus = 'good';
      aerInRange = true;
      aerExpl = 'Pleasant earthy or mild smell with healthy airflow.';
      aerAct = 'Keep maintaining a loose structure and balanced moisture.';
    }
  }

  const smellScore = (c?: CheckRecord) => {
    if (!c || c.smell === 'not_checked') return null;
    if (c.smell === 'earthy' || c.smell === 'no_strong_smell') return 2;
    if (c.smell === 'ammonia_like') return 1;
    return 0;
  };
  const currSm = smellScore(latest);
  const prevSm = smellScore(prev);
  const aerTrend: ParameterTrend =
    currSm !== null && prevSm !== null
      ? currSm > prevSm
        ? 'improving'
        : currSm < prevSm
          ? 'declining'
          : 'stable'
      : 'insufficient_data';

  list.push({
    key: 'aeration',
    name: 'Aeration & Smell',
    valueDisplay:
      smell !== 'not_checked'
        ? `${smell.replace(/_/g, ' ')}${structure !== 'unknown' ? ` · ${structure}` : ''}`
        : structure !== 'unknown'
          ? `Structure: ${structure}`
          : 'Not checked',
    rawValue: smell !== 'not_checked' ? smell : null,
    unit: 'observation',
    provenance: smell !== 'not_checked' || structure !== 'unknown' ? 'estimated' : 'missing',
    referenceRange: 'Earthy or mild smell · loose, breathable structure',
    isValid: true,
    inRange: aerInRange,
    suitableForStage: aerInRange,
    status: aerStatus,
    trend: aerTrend,
    trendNote:
      aerTrend === 'improving'
        ? 'Odor improved since previous check.'
        : aerTrend === 'declining'
          ? 'Odor worsened since previous check.'
          : aerTrend === 'stable'
            ? 'Consistent with previous check.'
            : 'Need 2 smell checks to detect trend.',
    requiresImmediateAction: aerStatus === 'action_needed',
    explanation: aerExpl,
    whyItMatters:
      'Aerobic composting microbes require oxygen. Low oxygen slows composting and causes sour or rotten odors.',
    recommendedAction: aerAct,
  });

  // 4. TEXTURE & DECOMPOSITION PROGRESS
  const app = latest?.appearance || '';
  const appValid = true;
  let appStatus: ParameterAnalysis['status'] = 'not_measured';
  let appExpl = 'Appearance and texture were not recorded.';
  let appAct = 'Inspect whether original food/leaf pieces are still visible or dark and crumbly.';

  if (app && app !== 'not_sure') {
    if (app === 'compact_or_clumpy') {
      appStatus = 'watch';
      appExpl = 'Material looks clumpy or matted, which limits airflow and even breakdown.';
      appAct = 'Break up clumps gently while mixing in coarse dry browns.';
    } else if (app === 'dark_and_crumbly') {
      appStatus = 'good';
      appExpl = 'Dark and crumbly texture is a positive maturity sign (though not proof alone).';
      appAct = 'Confirm this texture stays consistent across repeated checks with mild smell.';
    } else {
      appStatus = 'good';
      appExpl = `Visible original pieces (${app.replace(/_/g, ' ')}) show decomposition is still underway.`;
      appAct = 'Continue keeping moisture balanced and give microbes time to break pieces down.';
    }
  }

  list.push({
    key: 'texture',
    name: 'Texture & Decomposition',
    valueDisplay: app && app !== 'not_sure' ? app.replace(/_/g, ' ') : 'Not checked',
    rawValue: app || null,
    unit: 'visual check',
    provenance: app && app !== 'not_sure' ? 'estimated' : 'missing',
    referenceRange: 'Progresses from fresh pieces → dark, crumbly, uniform texture',
    isValid: appValid,
    inRange: app ? app !== 'compact_or_clumpy' : null,
    suitableForStage: app ? app !== 'compact_or_clumpy' : null,
    status: appStatus,
    trend: 'insufficient_data',
    trendNote: 'Compare appearance photos and texture notes across weeks.',
    requiresImmediateAction: false,
    explanation: appExpl,
    whyItMatters:
      'Physical breakdown shows how far organic materials have transformed toward humus-like compost.',
    recommendedAction: appAct,
  });

  // 5. pH
  const phVal = latest?.phValue ?? null;
  const phColor = latest?.phKitColorLabel?.trim();
  const phRule = findRule('mature-compost-ph-general');
  const phValid = phVal === null || (phVal >= 0 && phVal <= 14);
  let phStatus: ParameterAnalysis['status'] = 'not_measured';
  let phInRange: boolean | null = null;
  let phExpl = 'pH was not tested in the latest check (optional for most home piles).';
  let phAct = 'Optional: test pH occasionally with strips or a meter; pH alone never proves readiness.';

  if (phVal !== null) {
    if (!phValid) {
      phStatus = 'invalid';
      phInRange = false;
      phExpl = 'pH must fall between 0 and 14.';
      phAct = 'Repeat the test following kit instructions.';
    } else if (phVal >= 6.0 && phVal <= 8.0) {
      phStatus = 'good';
      phInRange = true;
      phExpl = `pH ${phVal} (${phVal < 7 ? 'slightly acidic' : phVal === 7 ? 'neutral' : 'slightly alkaline'}) sits in the common general 6–8 range.`;
      phAct = 'No adjustment needed. Remember pH is not a standalone readiness test.';
    } else if (phVal >= 5.5 && phVal <= 8.5) {
      phStatus = 'watch';
      phInRange = true;
      phExpl = `pH ${phVal} is within the broader composting process range (5.5–8.5) as organic acids shift.`;
      phAct = 'Re-test later during curing — do not add lime or sulfur from one reading.';
    } else {
      phStatus = 'watch';
      phInRange = false;
      phExpl = `pH ${phVal} is unusual outside 5.5–8.5; home kits can vary.`;
      phAct = 'Repeat the test carefully using kit instructions or a lab test. Do not add lime or sulfur from one reading.';
    }
  } else if (phColor) {
    phStatus = 'watch';
    phExpl = `Kit color/label "${phColor}" recorded without a numeric value. NSCT never guesses numbers from color.`;
    phAct = 'Match the strip to your kit’s printed chart if you want to record a numeric pH.';
  }

  list.push({
    key: 'ph',
    name: 'pH (Acidity / Alkalinity)',
    valueDisplay:
      phVal !== null
        ? `pH ${phVal}`
        : phColor
          ? `Label: ${phColor} (no number)`
          : 'Not tested',
    rawValue: phVal,
    unit: 'pH (0–14)',
    provenance: phVal !== null ? 'measured' : phColor ? 'estimated' : 'missing',
    referenceRange: 'General mature range: pH 6–8 (broader process range 5.5–8.5)',
    isValid: phValid,
    inRange: phInRange,
    suitableForStage: phInRange,
    status: phStatus,
    trend:
      phVal !== null && prev?.phValue != null
        ? Math.abs(phVal - prev.phValue) < 0.3
          ? 'stable'
          : Math.abs(phVal - 7) < Math.abs(prev.phValue - 7)
            ? 'improving'
            : 'declining'
        : 'insufficient_data',
    trendNote:
      phVal !== null && prev?.phValue != null
        ? `Shifted from pH ${prev.phValue} to pH ${phVal}.`
        : 'Need 2 compatible numeric pH readings for trend.',
    requiresImmediateAction: false,
    explanation: phExpl,
    whyItMatters:
      'Most beneficial compost microbes thrive near neutral pH (6–8). Extreme acidity or alkalinity can slow decomposition.',
    recommendedAction: phAct,
    sourceCitation: phRule
      ? `${phRule.sourceTitle} (${phRule.sourcePublishedOrReviewedDate})`
      : undefined,
  });

  // 6. CARBON-TO-NITROGEN (C:N) RATIO (Optional measured or estimated)
  const cnVal = latest?.cnRatio ?? null;
  const cnValid = cnVal === null || (cnVal >= 1 && cnVal <= 200);
  const cnInRange =
    cnVal === null
      ? null
      : assessment.stage === 'possibly_ready' || assessment.stage === 'cooling_or_curing'
        ? cnVal >= 10 && cnVal <= 22
        : cnVal >= 20 && cnVal <= 40;
  list.push({
    key: 'cn_ratio',
    name: 'Carbon-to-Nitrogen (C:N) Ratio',
    valueDisplay:
      cnVal !== null
        ? `${cnVal}:1 (${latest?.cnRatioSource || 'estimated'})`
        : 'Not recorded',
    rawValue: cnVal,
    unit: 'C:N ratio',
    provenance:
      cnVal !== null
        ? latest?.cnRatioSource === 'measured'
          ? 'measured'
          : 'estimated'
        : 'missing',
    referenceRange: 'Starting mix approx. 25–35:1; mature compost often narrows toward ~12–20:1',
    isValid: cnValid,
    inRange: cnInRange,
    suitableForStage: cnInRange,
    status:
      cnVal === null ? 'not_measured' : !cnValid ? 'invalid' : cnInRange ? 'good' : 'watch',
    trend:
      cnVal !== null && prev?.cnRatio != null
        ? cnVal < prev.cnRatio
          ? 'improving'
          : cnVal > prev.cnRatio
            ? 'declining'
            : 'stable'
        : 'insufficient_data',
    trendNote:
      cnVal !== null && prev?.cnRatio != null
        ? `Changed from ${prev.cnRatio}:1 to ${cnVal}:1 (C:N naturally narrows during composting).`
        : 'Home users can use the EPA 2–3× browns-to-greens volume starting guide instead of lab C:N.',
    requiresImmediateAction: false,
    explanation:
      cnVal === null
        ? 'Optional scientific metric. Home composters can follow ~2–3 parts browns to 1 part greens by volume.'
        : cnVal < 20 && (assessment.stage === 'starting' || assessment.stage === 'active')
          ? `Low starting C:N (${cnVal}:1) means heavy nitrogen; ammonia smell may occur.`
          : cnVal > 40
            ? `High C:N (${cnVal}:1) means lots of woody carbon; breakdown will be slower.`
            : `C:N of ${cnVal}:1 is well-suited for microbial balance.`,
    whyItMatters:
      'Carbon provides energy and nitrogen builds microbial proteins. Balanced C:N prevents both ammonia odors and stalled decomposition.',
    recommendedAction:
      cnVal !== null && cnVal < 20 && assessment.stage !== 'possibly_ready'
        ? 'Add carbon-rich dry browns (leaves, straw, plain cardboard).'
        : cnVal !== null && cnVal > 40
          ? 'Mix in nitrogen-rich greens (kitchen scraps, coffee grounds, fresh grass).'
          : 'Maintain roughly 2–3× browns to greens by volume when adding new material.',
  });

  // 7. OXYGEN (O2 %) — Optional measured
  const o2 = latest?.oxygenPercent ?? null;
  const o2Valid = o2 === null || (o2 >= 0 && o2 <= 25);
  list.push({
    key: 'oxygen',
    name: 'Oxygen (O₂)',
    valueDisplay: o2 !== null ? `${o2}%` : 'Not measured',
    rawValue: o2,
    unit: '% O₂',
    provenance: o2 !== null ? 'measured' : 'missing',
    referenceRange: 'Aerobic target ≥10% O₂ (below 5% indicates anaerobic risk)',
    isValid: o2Valid,
    inRange: o2 === null ? null : o2 >= 10,
    suitableForStage: o2 === null ? null : o2 >= 10,
    status:
      o2 === null
        ? 'not_measured'
        : !o2Valid
          ? 'invalid'
          : o2 < 5
            ? 'action_needed'
            : o2 < 10
              ? 'watch'
              : 'good',
    trend:
      o2 !== null && prev?.oxygenPercent != null
        ? o2 > prev.oxygenPercent
          ? 'improving'
          : o2 < prev.oxygenPercent
            ? 'declining'
            : 'stable'
        : 'insufficient_data',
    trendNote:
      o2 !== null && prev?.oxygenPercent != null
        ? `Changed from ${prev.oxygenPercent}% to ${o2}%.`
        : 'Optional — only applicable when using an O₂ probe.',
    requiresImmediateAction: o2 !== null && o2 < 5,
    explanation:
      o2 === null
        ? 'Optional probe measurement; smell and looseness serve as everyday proxies.'
        : o2 < 5
          ? `Measured O₂ (${o2}%) is very low, indicating anaerobic conditions.`
          : o2 < 10
            ? `Measured O₂ (${o2}%) is slightly low; aeration will help.`
            : `Measured O₂ (${o2}%) supports healthy aerobic microbes.`,
    whyItMatters:
      'Adequate oxygen prevents foul anaerobic odors and speeds clean decomposition.',
    recommendedAction:
      o2 !== null && o2 < 10
        ? 'Aerate or turn the pile and add bulky browns for pore space.'
        : 'No O₂ action required.',
  });

  // 8. ELECTRICAL CONDUCTIVITY (EC, mS/cm) — Optional measured
  const ec = latest?.ecMsCm ?? null;
  const ecValid = ec === null || (ec >= 0 && ec <= 30);
  list.push({
    key: 'ec',
    name: 'Electrical Conductivity (EC / Salinity)',
    valueDisplay: ec !== null ? `${ec} mS/cm` : 'Not measured',
    rawValue: ec,
    unit: 'mS/cm (dS/m)',
    provenance: ec !== null ? 'measured' : 'missing',
    referenceRange: 'General garden compost often <4.0 mS/cm (lower for delicate seedlings)',
    isValid: ecValid,
    inRange: ec === null ? null : ec <= 4.0,
    suitableForStage: ec === null ? null : ec <= 4.0,
    status: ec === null ? 'not_measured' : !ecValid ? 'invalid' : ec > 4.0 ? 'watch' : 'good',
    trend: 'insufficient_data',
    trendNote: 'Most useful when testing finished compost for seedling or potting mixes.',
    requiresImmediateAction: false,
    explanation:
      ec === null
        ? 'Optional lab/meter salinity indicator — useful before using compost on seedlings.'
        : ec > 4.0
          ? `EC of ${ec} mS/cm indicates elevated soluble salts; blend with soil before using on seedlings.`
          : `EC of ${ec} mS/cm indicates modest soluble salt levels.`,
    whyItMatters:
      'High soluble salts can burn young roots if finished compost is used undiluted.',
    recommendedAction:
      ec !== null && ec > 4.0
        ? 'Dilute finished compost into native soil/potting mix (e.g., 20–30%) rather than planting seedlings in 100% compost.'
        : 'Optional check before using finished compost in seed-starting mixes.',
  });

  // 9. ORGANIC MATTER INDICATOR (%) — Optional measured
  const om = latest?.organicMatterPercent ?? null;
  const omValid = om === null || (om >= 0 && om <= 100);
  list.push({
    key: 'organic_matter',
    name: 'Organic Matter Indicator',
    valueDisplay: om !== null ? `${om}%` : 'Not measured',
    rawValue: om,
    unit: '% dry weight',
    provenance: om !== null ? 'measured' : 'missing',
    referenceRange: 'Typical finished compost often 30–60% organic matter (varies by feedstock)',
    isValid: omValid,
    inRange: om === null ? null : om >= 25 && om <= 75,
    suitableForStage: om === null ? null : om >= 25 && om <= 75,
    status: om === null ? 'not_measured' : !omValid ? 'invalid' : om >= 25 ? 'good' : 'watch',
    trend: 'insufficient_data',
    trendNote: 'Laboratory indicator useful for farm or commercial compost verification.',
    requiresImmediateAction: false,
    explanation:
      om === null
        ? 'Optional laboratory measurement.'
        : `Recorded organic matter is ${om}%.`,
    whyItMatters:
      'Organic matter improves soil structure, water retention, and microbial life.',
    recommendedAction:
      om === null ? 'Only needed for formal lab reports.' : 'Record alongside lab maturity tests.',
  });

  return list;
}

function calculateReadinessScore(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  assessment: StageAssessment;
}): ReadinessScore {
  const { pile, checksNewestFirst, assessment } = params;
  const latest = checksNewestFirst[0];
  const safetyNotice =
    'Readiness percentage is a transparent estimate from recorded observations — it never certifies pathogen removal or compost safety by itself.';

  if (!latest) {
    return {
      percentage: null,
      label: 'Not enough data yet',
      stabilityScore: 0,
      stabilityMax: 50,
      maturityScore: 0,
      maturityMax: 50,
      confidence: 'low',
      confidenceReason: 'No checks have been recorded yet.',
      measuredCoveragePercent: 0,
      factors: [],
      blockers: ['Log your first check (moisture, smell, appearance, and optional temperature).'],
      safetyNotice,
    };
  }

  const factors: ReadinessFactor[] = [];
  const blockers: string[] = [];

  // --- STABILITY FACTORS (MAX 50 PTS) ---
  // S1: Thermal stability (20 pts)
  const latestTempC = getLatestNumericTempC(latest);
  const hadEarlierHeat = checksNewestFirst.slice(1).some((c) => {
    const t = getLatestNumericTempC(c);
    return (t !== null && t >= 40) || c.temperatureDescriptive === 'hot';
  });

  let s1Pts = 0;
  let s1Status: ReadinessFactor['status'] = 'missing';
  let s1Summary = 'Temperature not recorded';
  if (latestTempC !== null || latest.temperatureDescriptive !== 'unknown') {
    if ((latestTempC !== null && latestTempC >= 40) || latest.temperatureDescriptive === 'hot') {
      s1Pts = 4;
      s1Status = 'unmet';
      s1Summary = latestTempC !== null ? `${latestTempC.toFixed(1)}°C (actively hot)` : 'Feels hot';
      blockers.push('Pile is still hot — active decomposition has not finished cooling.');
    } else if (pile.method === 'hot_pile') {
      if (hadEarlierHeat && (latestTempC === null || latestTempC < 32)) {
        s1Pts = 20;
        s1Status = 'met';
        s1Summary = latestTempC !== null ? `${latestTempC.toFixed(1)}°C (cooled after heating)` : 'Cooled after heating';
      } else {
        s1Pts = 10;
        s1Status = 'partial';
        s1Summary = latestTempC !== null ? `${latestTempC.toFixed(1)}°C (cool — no recorded prior heat cycle)` : `Feels ${latest.temperatureDescriptive}`;
      }
    } else if (pile.method === 'worm_bin') {
      if (latestTempC !== null && latestTempC >= 15 && latestTempC <= 25) {
        s1Pts = 20;
        s1Status = 'met';
        s1Summary = `${latestTempC.toFixed(1)}°C (worm comfort range)`;
      } else if (latestTempC !== null && latestTempC > 25) {
        s1Pts = 5;
        s1Status = 'unmet';
        s1Summary = `${latestTempC.toFixed(1)}°C (too warm for worm bin)`;
        blockers.push('Worm bin temperature is above the 15–25°C comfort range.');
      } else {
        s1Pts = 14;
        s1Status = 'partial';
        s1Summary = latestTempC !== null ? `${latestTempC.toFixed(1)}°C` : `Feels ${latest.temperatureDescriptive}`;
      }
    } else {
      s1Pts = 18;
      s1Status = 'met';
      s1Summary = latestTempC !== null ? `${latestTempC.toFixed(1)}°C (near ambient)` : `Feels ${latest.temperatureDescriptive}`;
    }
  }
  factors.push({
    key: 'thermal_stability',
    label: 'Thermal Stability',
    category: 'stability',
    status: s1Status,
    pointsEarned: s1Pts,
    maxPoints: 20,
    valueSummary: s1Summary,
    formulaNote: '20 pts if cooled to stable ambient/comfort range; capped at 4 pts while actively hot (≥40°C).',
  });

  // S2: Odor & aerobic stability (20 pts)
  let s2Pts = 0;
  let s2Status: ReadinessFactor['status'] = 'missing';
  let s2Summary = 'Smell not checked';
  if (latest.smell !== 'not_checked') {
    if (latest.smell === 'earthy' || latest.smell === 'no_strong_smell') {
      s2Pts = latest.oxygenPercent != null && latest.oxygenPercent < 5 ? 6 : 20;
      s2Status = s2Pts === 20 ? 'met' : 'partial';
      s2Summary = latest.smell === 'earthy' ? 'Earthy smell' : 'No strong smell';
      if (latest.oxygenPercent != null && latest.oxygenPercent < 5) {
        blockers.push(`Measured oxygen is low (${latest.oxygenPercent}% O₂).`);
      }
    } else {
      s2Pts = 0;
      s2Status = 'unmet';
      s2Summary = `${latest.smell.replace(/_/g, ' ')} smell`;
      blockers.push(`Unpleasant odor (${latest.smell.replace(/_/g, ' ')}) — finished compost smells earthy or mild.`);
    }
  } else {
    blockers.push('Smell has not been checked yet.');
  }
  factors.push({
    key: 'odor_aerobic_stability',
    label: 'Odor & Aerobic Stability',
    category: 'stability',
    status: s2Status,
    pointsEarned: s2Pts,
    maxPoints: 20,
    valueSummary: s2Summary,
    formulaNote: '20 pts for earthy/mild smell with aerobic conditions; 0 pts if sour, rotten, or ammonia-like.',
  });

  // S3: Moisture balance (10 pts)
  let s3Pts = 0;
  let s3Status: ReadinessFactor['status'] = 'missing';
  let s3Summary = 'Moisture not checked';
  if (latest.moistureLevel !== 'not_checked') {
    if (latest.moistureLevel === 'damp') {
      s3Pts = 10;
      s3Status = 'met';
      s3Summary = 'Damp (wrung-out sponge)';
    } else if (latest.moistureLevel === 'a_little_dry' || latest.moistureLevel === 'a_little_wet') {
      s3Pts = 6;
      s3Status = 'partial';
      s3Summary = latest.moistureLevel.replace(/_/g, ' ');
    } else {
      s3Pts = 2;
      s3Status = 'unmet';
      s3Summary = latest.moistureLevel.replace(/_/g, ' ');
      blockers.push(`Moisture is ${latest.moistureLevel.replace(/_/g, ' ')}.`);
    }
  }
  factors.push({
    key: 'moisture_stability',
    label: 'Moisture Balance',
    category: 'stability',
    status: s3Status,
    pointsEarned: s3Pts,
    maxPoints: 10,
    valueSummary: s3Summary,
    formulaNote: '10 pts for damp wrung-out sponge; 6 pts if slightly off; 2 pts if very dry/very wet.',
  });

  // --- MATURITY FACTORS (MAX 50 PTS) ---
  // M1: Physical breakdown / texture (25 pts)
  let m1Pts = 0;
  let m1Status: ReadinessFactor['status'] = 'missing';
  let m1Summary = 'Appearance not checked';
  if (latest.appearance && latest.appearance !== 'not_sure') {
    if (latest.appearance === 'dark_and_crumbly') {
      m1Pts = 25;
      m1Status = 'met';
      m1Summary = 'Dark and crumbly';
    } else if (latest.appearance === 'some_pieces_remain') {
      m1Pts = 14;
      m1Status = 'partial';
      m1Summary = 'Some original pieces remain';
      blockers.push('Some original material pieces are still visible.');
    } else if (latest.appearance === 'many_original_pieces') {
      m1Pts = 6;
      m1Status = 'unmet';
      m1Summary = 'Many original pieces remain';
      blockers.push('Many original pieces still need to break down.');
    } else {
      m1Pts = 0;
      m1Status = 'unmet';
      m1Summary = latest.appearance.replace(/_/g, ' ');
      blockers.push(
        latest.appearance === 'mostly_fresh_scraps'
          ? 'Material is still mostly fresh scraps.'
          : 'Material is compact or clumpy and needs aeration.'
      );
    }
  } else {
    blockers.push('Appearance and texture have not been checked yet.');
  }
  factors.push({
    key: 'visual_maturity',
    label: 'Visual Breakdown & Texture',
    category: 'maturity',
    status: m1Status,
    pointsEarned: m1Pts,
    maxPoints: 25,
    valueSummary: m1Summary,
    formulaNote: '25 pts for dark & crumbly; 14 pts if some pieces remain; 6 pts for many pieces; 0 pts for fresh/clumpy.',
  });

  // M2: Repeated check persistence across time (15 pts)
  const matureChecks = checksNewestFirst.filter(
    (c) =>
      c.appearance === 'dark_and_crumbly' &&
      (c.smell === 'earthy' || c.smell === 'no_strong_smell') &&
      c.temperatureDescriptive !== 'hot' &&
      !c.temperatureReadings.some((r) => toCelsius(r.value, r.unit) >= 40)
  );
  let repeated = false;
  if (matureChecks.length >= 2) {
    const diffHours =
      Math.abs(
        Date.parse(matureChecks[0].observedAt) -
          Date.parse(matureChecks[matureChecks.length - 1].observedAt)
      ) / 3600000;
    const distinctDays = new Set(matureChecks.map((c) => c.observedAt.slice(0, 10)));
    repeated = diffHours >= 12 || distinctDays.size >= 2;
  }
  const m2Pts = repeated ? 15 : matureChecks.length === 1 ? 5 : 0;
  const m2Status: ReadinessFactor['status'] = repeated
    ? 'met'
    : matureChecks.length === 1
      ? 'partial'
      : 'unmet';
  if (!repeated) {
    blockers.push(
      matureChecks.length === 1
        ? 'Maturity signs were only observed once — repeat check in a few days to confirm stability.'
        : 'Consistent maturity signs have not yet persisted across repeated checks.'
    );
  }
  factors.push({
    key: 'persistence',
    label: 'Repeated Check Confirmation',
    category: 'maturity',
    status: m2Status,
    pointsEarned: m2Pts,
    maxPoints: 15,
    valueSummary: repeated
      ? `Confirmed across ${matureChecks.length} checks over time`
      : matureChecks.length === 1
        ? 'Seen on 1 check so far'
        : 'Not yet confirmed',
    formulaNote: '15 pts when dark/crumbly + earthy/mild smell persists across ≥2 checks ≥12h apart (never 100% from 1 check).',
  });

  // M3: Supporting chemical / curing indicators (10 pts — pH 6–8, optional C:N / EC)
  let m3Pts = 0;
  let m3Max = 10;
  let m3Status: ReadinessFactor['status'] = 'missing';
  let m3Summary = 'Optional pH/EC not tested';
  if (latest.phValue != null || latest.ecMsCm != null || latest.cnRatio != null) {
    let earned = 0;
    let possible = 0;
    const parts: string[] = [];
    if (latest.phValue != null) {
      possible += 6;
      if (latest.phValue >= 6 && latest.phValue <= 8) {
        earned += 6;
        parts.push(`pH ${latest.phValue} (in 6–8)`);
      } else {
        parts.push(`pH ${latest.phValue} (outside 6–8)`);
      }
    }
    if (latest.ecMsCm != null) {
      possible += 4;
      if (latest.ecMsCm <= 4) {
        earned += 4;
        parts.push(`EC ${latest.ecMsCm} mS/cm`);
      } else {
        parts.push(`EC ${latest.ecMsCm} mS/cm (high salinity)`);
        blockers.push(`Elevated salinity (EC ${latest.ecMsCm} mS/cm) — blend with soil before seedling use.`);
      }
    }
    if (latest.cnRatio != null) {
      possible += 4;
      if (latest.cnRatio <= 22) {
        earned += 4;
        parts.push(`C:N ${latest.cnRatio}:1`);
      } else {
        parts.push(`C:N ${latest.cnRatio}:1 (still wide)`);
      }
    }
    m3Pts = possible > 0 ? Math.round((earned / possible) * m3Max) : 0;
    m3Status = m3Pts >= 8 ? 'met' : m3Pts >= 4 ? 'partial' : 'unmet';
    m3Summary = parts.join(' · ');
  }
  factors.push({
    key: 'chemical_support',
    label: 'Supporting Chemical Indicators (pH / EC / C:N)',
    category: 'maturity',
    status: m3Status,
    pointsEarned: m3Pts,
    maxPoints: m3Max,
    valueSummary: m3Summary,
    formulaNote: 'Supporting indicator only (up to 10 pts); never grants readiness by itself and omitted from denominator when unmeasured.',
  });

  const stabilityScore = s1Pts + s2Pts + s3Pts;
  const maturityScore = m1Pts + m2Pts + m3Pts;

  // Calculate honest coverage & percentage excluding optional unmeasured chemical factor from penalty
  const measuredFactors = factors.filter((f) => f.status !== 'missing');
  const coreMeasuredCount = factors
    .filter((f) => f.key !== 'chemical_support' && f.key !== 'persistence' && f.status !== 'missing')
    .length;
  const measuredCoveragePercent = Math.round(
    (measuredFactors.reduce((sum, f) => sum + f.maxPoints, 0) / 100) * 100
  );

  // If fewer than 2 core signs recorded, do NOT invent a misleading percentage!
  if (coreMeasuredCount < 2) {
    return {
      percentage: null,
      label: 'More observations needed',
      stabilityScore,
      stabilityMax: 50,
      maturityScore,
      maturityMax: 50,
      confidence: 'low',
      confidenceReason: `Only ${coreMeasuredCount} core observation(s) recorded — need at least 2 (e.g., texture, smell, moisture, or temperature).`,
      measuredCoveragePercent,
      factors,
      blockers: Array.from(new Set(blockers)),
      safetyNotice,
    };
  }

  // Denominator includes all core factors (90 pts) + optional chemical factor ONLY if measured (100 pts)
  const denominator = m3Status === 'missing' ? 90 : 100;
  let pct = Math.round(((stabilityScore + maturityScore) / denominator) * 100);

  // Hard scientific caps so conflicting or unconfirmed batches NEVER show falsely high readiness!
  if (assessment.conflicts.length > 0) {
    pct = Math.min(pct, 50);
    for (const c of assessment.conflicts) blockers.unshift(c);
  }
  if (!repeated) {
    pct = Math.min(pct, 78);
  }
  if (latest.appearance !== 'dark_and_crumbly') {
    pct = Math.min(pct, 74);
  }
  if (latest.smell === 'sour' || latest.smell === 'rotten' || latest.smell === 'ammonia_like') {
    pct = Math.min(pct, 45);
  }
  pct = Math.max(0, Math.min(96, pct)); // Never claim 100% lab-certified perfection from field checks alone

  const label =
    assessment.conflicts.length > 0
      ? 'Mixed signs — re-check before judging maturity'
      : pct >= 82
        ? 'Likely mature — confirm for your intended use'
        : pct >= 60
          ? 'Progressing toward maturity'
          : pct >= 35
            ? 'Actively breaking down'
            : 'Early stage';

  const confidence: ConfidenceLevel =
    assessment.conflicts.length > 0
      ? 'low'
      : coreMeasuredCount >= 4 && checksNewestFirst.length >= 2
        ? 'high'
        : coreMeasuredCount >= 3
          ? 'medium'
          : 'low';

  const confidenceReason =
    assessment.conflicts.length > 0
      ? 'Lower confidence because recent observations disagree.'
      : `${coreMeasuredCount} of 4 core indicators checked across ${checksNewestFirst.length} check(s) (${measuredCoveragePercent}% factor coverage).`;

  return {
    percentage: pct,
    label,
    stabilityScore,
    stabilityMax: 50,
    maturityScore,
    maturityMax: 50,
    confidence,
    confidenceReason,
    measuredCoveragePercent,
    factors,
    blockers: Array.from(new Set(blockers)),
    safetyNotice,
  };
}

function buildCompostingJourney(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  assessment: StageAssessment;
}): CompostingJourney {
  const { pile, checksNewestFirst, assessment } = params;
  const latest = checksNewestFirst[0];
  const latestTempC = getLatestNumericTempC(latest);
  const usesHeatingPhase =
    isActiveHotMethod(pile.method) ||
    ((pile.method === 'bin' || pile.method === 'tumbler' || pile.method === 'other') &&
      checksNewestFirst.some((c) => {
        const t = getLatestNumericTempC(c);
        return (t !== null && t >= 45) || c.temperatureDescriptive === 'hot';
      }));

  const templates: Omit<JourneyStageStep, 'status'>[] = usesHeatingPhase
    ? [
        {
          key: 'preparation',
          title: 'Preparation',
          whatIsHappening: 'Fresh greens and browns are layered and moistened to awaken microbes.',
          whatToDo: 'Balance roughly 2–3× dry browns to greens and dampen like a wrung-out sponge.',
          conditionsToProgress: 'Moisture feels damp and materials start warming or softening.',
        },
        {
          key: 'active_decomposition',
          title: 'Active decomposition',
          whatIsHappening: 'Bacteria and fungi begin breaking soft scraps apart as warmth builds.',
          whatToDo: 'Keep moisture balanced and ensure loose airflow.',
          conditionsToProgress: 'Core temperature rises toward ~45°C+ or steady warmth persists.',
        },
        {
          key: 'heating',
          title: 'Heating',
          whatIsHappening: 'Heat-loving microbes rapidly break down materials (~45–71°C approximate hot range).',
          whatToDo: 'Monitor core temperature; turn if core exceeds 71°C or starts dropping sharply.',
          conditionsToProgress: 'Original pieces shrink and temperatures gradually drop below ~35°C after turning.',
        },
        {
          key: 'cooling',
          title: 'Cooling',
          whatIsHappening: 'Rapid heating slows down and temperature returns toward outdoor air.',
          whatToDo: 'Keep lightly damp and avoid adding fresh raw kitchen scraps to this finishing batch.',
          conditionsToProgress: 'Temperature stays near ambient and material looks mostly uniform.',
        },
        {
          key: 'curing',
          title: 'Curing',
          whatIsHappening: 'Slower fungi and soil microbes stabilize organic matter into rich humus.',
          whatToDo: 'Let the batch rest and log repeated checks several days apart.',
          conditionsToProgress: 'Dark, crumbly texture + earthy/mild smell persist across ≥2 checks.',
        },
        {
          key: 'mature',
          title: 'Mature compost',
          whatIsHappening: 'Repeated observations show stable, dark, crumbly, earthy-smelling compost.',
          whatToDo: 'Sift coarse twigs if desired; test with sensitive seeds or lab test if required.',
          conditionsToProgress: 'Ready for general garden use depending on intended use and local rules.',
        },
      ]
    : [
        {
          key: 'preparation',
          title: 'Preparation',
          whatIsHappening:
            pile.method === 'worm_bin'
              ? 'Moist bedding (shredded cardboard) and light starter scraps are set up at 15–25°C.'
              : 'Materials are gathered and moistened for steady cool-pile decomposition.',
          whatToDo:
            pile.method === 'worm_bin'
              ? 'Keep bedding damp like a wrung-out sponge and keep bin shaded (15–25°C).'
              : 'Cover food scraps with dry browns and keep lightly damp.',
          conditionsToProgress: 'Scraps begin softening with no foul odor.',
        },
        {
          key: 'active_decomposition',
          title: 'Active decomposition',
          whatIsHappening:
            pile.method === 'worm_bin'
              ? 'Composting worms and microbes steadily convert scraps into dark castings (no hot phase needed).'
              : 'Microbes and soil organisms break materials down gradually near outdoor temperature.',
          whatToDo:
            pile.method === 'worm_bin'
              ? 'Feed small chopped amounts, keep 15–25°C, and add dry shredded cardboard if damp.'
              : 'Maintain sponge-like moisture and loosen only if compacted or smelly.',
          conditionsToProgress: 'Most original scraps disappear and texture turns uniform.',
        },
        {
          key: 'curing',
          title: 'Curing',
          whatIsHappening: 'Remaining fine pieces stabilize into uniform, earthy humus.',
          whatToDo: 'Pause adding fresh scraps to the finishing zone and confirm texture across checks.',
          conditionsToProgress: 'Dark, crumbly texture + earthy/mild smell persist across ≥2 checks.',
        },
        {
          key: 'mature',
          title: 'Mature compost',
          whatIsHappening: 'Repeated checks show stable, dark, crumbly, earthy material.',
          whatToDo: 'Harvest finished castings/compost and apply according to your garden needs.',
          conditionsToProgress: 'Ready for general garden use depending on intended use.',
        },
      ];

  let currentIdx = 0;
  if (usesHeatingPhase) {
    if (assessment.stage === 'possibly_ready') currentIdx = 5;
    else if (assessment.stage === 'cooling_or_curing') {
      currentIdx = latest?.appearance === 'dark_and_crumbly' ? 4 : 3;
    } else if (assessment.stage === 'active') {
      currentIdx =
        (latestTempC !== null && latestTempC >= 45) || latest?.temperatureDescriptive === 'hot'
          ? 2
          : 1;
    } else if (assessment.stage === 'starting') {
      currentIdx = 0;
    } else {
      // Mixed or insufficient: map conservatively to latest non-ready evidence
      currentIdx =
        latestTempC !== null && latestTempC >= 45
          ? 2
          : checksNewestFirst.length > 0
            ? 1
            : 0;
    }
  } else {
    if (assessment.stage === 'possibly_ready') currentIdx = 3;
    else if (assessment.stage === 'cooling_or_curing') currentIdx = 2;
    else if (assessment.stage === 'active') currentIdx = 1;
    else if (assessment.stage === 'starting') currentIdx = 0;
    else currentIdx = checksNewestFirst.length > 0 ? 1 : 0;
  }

  const steps: JourneyStageStep[] = templates.map((t, idx) => ({
    ...t,
    status: idx < currentIdx ? 'completed' : idx === currentIdx ? 'current' : 'upcoming',
  }));

  return {
    methodLabel: getMethodDisplay(pile.method),
    steps,
    currentStepIndex: currentIdx,
    progressPercent: Math.round(((currentIdx + 1) / steps.length) * 100),
    timelineNote:
      'Stage placement follows your actual recorded readings — never a fixed calendar schedule.',
  };
}

function buildSmartAlerts(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  reminders: Reminder[];
  sensors: SensorDevice[];
  sensorReadings: SensorReading[];
  assessment: StageAssessment;
  parameters: ParameterAnalysis[];
  acknowledgedFingerprints: Set<string>;
  allowRepeatAlerts: boolean;
  nowMs: number;
}): SmartAlertItem[] {
  const {
    pile,
    checksNewestFirst,
    reminders,
    sensors,
    sensorReadings,
    assessment,
    acknowledgedFingerprints,
    allowRepeatAlerts,
    nowMs,
  } = params;

  const alerts: SmartAlertItem[] = [];
  const latestTime = checksNewestFirst[0]?.observedAt || new Date(nowMs).toISOString();

  const pushAlert = (item: Omit<SmartAlertItem, 'id' | 'acknowledgedAt'>) => {
    const isAck = acknowledgedFingerprints.has(item.fingerprint);
    if (isAck && !allowRepeatAlerts) return;
    if (alerts.some((a) => a.fingerprint === item.fingerprint)) return;
    alerts.push({
      ...item,
      id: `salert_${item.fingerprint}`,
      acknowledgedAt: isAck ? 'acknowledged' : null,
    });
  };

  // Convert existing attention flags (which already strictly exclude stale sensors!) into 4-part Smart Alerts
  for (const flag of assessment.attentionFlags) {
    let category: SmartAlertItem['category'] = 'temperature';
    let urgency: SmartAlertItem['urgency'] = 'Medium';
    let whyImportant = flag.reason;

    if (flag.code.includes('temp') || flag.code.includes('worm_bin') || flag.code.includes('hot')) {
      category = 'temperature';
      urgency = flag.code === 'hot_pile_overheating' || flag.code === 'worm_bin_too_warm' ? 'High' : 'Low';
      whyImportant =
        flag.code === 'worm_bin_too_warm'
          ? 'Heat above 25°C can stress or harm composting worms.'
          : flag.code === 'hot_pile_overheating'
            ? 'Temperatures above 71°C can kill beneficial microbes and dry out the core.'
            : 'Temperature helps confirm whether microbes are working actively in this method.';
    } else if (flag.code.includes('moisture')) {
      category = 'moisture';
      urgency = 'Medium';
      whyImportant =
        flag.code === 'moisture_very_wet'
          ? 'Waterlogged compost blocks oxygen and quickly causes unpleasant smells.'
          : 'Dry compost stalls microbial breakdown.';
    } else if (flag.code.includes('odor')) {
      category = 'aeration';
      urgency = 'High';
      whyImportant = 'Sour, rotten, or ammonia smells usually mean airflow or carbon/nitrogen balance needs correction.';
    } else if (flag.code.includes('ph')) {
      category = 'ph';
      urgency = 'Low';
      whyImportant = 'Extreme pH values are rare and often caused by test-kit error; verifying first prevents over-correcting.';
    }

    pushAlert({
      fingerprint: `${pile.id}:${flag.code}`,
      pileId: pile.id,
      pileName: pile.name,
      severity: flag.severity,
      category,
      urgency,
      title: flag.title,
      reason: flag.reason,
      suggestedAction: flag.suggestion,
      whatHappened: flag.title,
      whyImportant,
      whatToDo: flag.suggestion,
      sourceNote: flag.sourceCitation,
      createdAt: latestTime,
    });
  }

  // Operational Sensor Alerts: Disconnected sensor or Invalid reading (NEVER a compost condition alert from stale data!)
  for (const dev of sensors) {
    if (dev.connectionStatus === 'disconnected') {
      pushAlert({
        fingerprint: `${pile.id}:sensor_disconnected:${dev.id}`,
        pileId: pile.id,
        pileName: pile.name,
        severity: 'attention',
        category: 'sensor',
        urgency: 'Medium',
        title: `Sensor disconnected: ${dev.name}`,
        reason: `${dev.name} (${dev.model}) is marked disconnected. Its old data is excluded from current status.`,
        suggestedAction: 'Check sensor battery, power, or network connection, or continue using manual checks.',
        whatHappened: `Sensor "${dev.name}" is disconnected.`,
        whyImportant: 'Disconnected sensors stop sending live readings; NSCT hides old readings so you are never misled.',
        whatToDo: 'Check the probe battery and connection, or log a manual check anytime.',
        createdAt: dev.updatedAt,
      });
    }
  }

  const recentInvalid = sensorReadings.find(
    (sr) => sr.dataQuality === 'invalid' && Date.now() - Date.parse(sr.recordedAt) < 48 * 3600 * 1000
  );
  if (recentInvalid) {
    pushAlert({
      fingerprint: `${pile.id}:sensor_invalid:${recentInvalid.sensorDeviceId}`,
      pileId: pile.id,
      pileName: pile.name,
      severity: 'caution',
      category: 'sensor',
      urgency: 'Medium',
      title: `Invalid sensor reading from ${recentInvalid.deviceName}`,
      reason: `Device sent ${recentInvalid.value}${recentInvalid.unit} marked as invalid data quality.`,
      suggestedAction: 'Inspect probe placement and calibration before trusting automated readings.',
      whatHappened: `Sensor "${recentInvalid.deviceName}" reported an invalid reading (${recentInvalid.value}${recentInvalid.unit}).`,
      whyImportant: 'Faulty probe values are excluded automatically so they cannot distort your compost stage.',
      whatToDo: 'Check probe wiring, clean the probe tip, and verify calibration.',
      createdAt: recentInvalid.recordedAt,
    });
  }

  // Poor aeration from low measured O2 or compacted structure
  const latest = checksNewestFirst[0];
  if (latest?.oxygenPercent != null && latest.oxygenPercent < 5) {
    pushAlert({
      fingerprint: `${pile.id}:low_oxygen`,
      pileId: pile.id,
      pileName: pile.name,
      severity: 'caution',
      category: 'aeration',
      urgency: 'High',
      title: `Low oxygen reading (${latest.oxygenPercent}% O₂)`,
      reason: 'Measured oxygen fell below 5%, indicating anaerobic conditions.',
      suggestedAction: 'Turn or aerate the pile and mix in bulky dry browns to restore air pockets.',
      whatHappened: `Measured oxygen dropped to ${latest.oxygenPercent}%.`,
      whyImportant: 'Aerobic compost microbes need oxygen (typically ≥10%) to decompose cleanly without foul odors.',
      whatToDo: 'Turn or aerate the batch and add coarse dry brown material.',
      createdAt: latest.observedAt,
    });
  }

  // Compost not progressing across 14+ days of checks stuck in Starting
  if (checksNewestFirst.length >= 2 && assessment.stage === 'starting') {
    const newestMs = Date.parse(checksNewestFirst[0].observedAt);
    const oldestMs = Date.parse(checksNewestFirst[checksNewestFirst.length - 1].observedAt);
    const spanDays = (newestMs - oldestMs) / (24 * 3600 * 1000);
    if (spanDays >= 14) {
      pushAlert({
        fingerprint: `${pile.id}:slow_progress`,
        pileId: pile.id,
        pileName: pile.name,
        severity: 'info',
        category: 'progress',
        urgency: 'Low',
        title: 'Decomposition appears slow',
        reason: `Checks spanning ${Math.round(spanDays)} days still show mostly fresh material.`,
        suggestedAction: 'Check moisture (sponge test), chop large scraps smaller, and verify green/brown balance.',
        whatHappened: `Material still looks fresh after ${Math.round(spanDays)} days of checks.`,
        whyImportant: 'Dryness, oversized chunks, cold weather, or too little nitrogen can pause composting.',
        whatToDo: 'Chop large pieces, adjust moisture to wrung-out sponge dampness, and check greens/browns mix.',
        createdAt: latestTime,
      });
    }
  }

  // Overdue reminders
  for (const rem of reminders) {
    if (!rem.enabled) continue;
    const dueMs = Date.parse(rem.nextDueAt);
    if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
      pushAlert({
        fingerprint: `${pile.id}:reminder:${rem.id}:${rem.nextDueAt.slice(0, 10)}`,
        pileId: pile.id,
        pileName: pile.name,
        severity: 'info',
        category: 'reminder',
        urgency: 'Low',
        title: `Reminder due: ${rem.title}`,
        reason: `Scheduled check reminder was due on ${new Date(rem.nextDueAt).toLocaleDateString()}.`,
        suggestedAction: rem.notes || 'Log a quick manual check.',
        whatHappened: `Your scheduled "${rem.title}" reminder is due.`,
        whyImportant: 'Regular checks catch moisture or odor shifts early before they slow down your batch.',
        whatToDo: rem.notes || 'Log a quick check on this batch.',
        createdAt: rem.nextDueAt,
      });
    }
  }

  return alerts;
}

function buildDailyTasks(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  assessment: StageAssessment;
  completions: TaskCompletionRecord[];
  nowMs: number;
}): DailyTaskItem[] {
  const { pile, checksNewestFirst, assessment, completions, nowMs } = params;
  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const completedMap = new Map<string, string>();
  for (const c of completions) {
    if (c.completedAt.slice(0, 10) === todayIso) {
      completedMap.set(c.taskKey, c.completedAt);
    }
  }

  const tasks: DailyTaskItem[] = [];
  const addTask = (taskKey: string, title: string, reason: string, priority: 'high' | 'normal') => {
    if (tasks.some((t) => t.taskKey === taskKey)) return;
    const completedAt = completedMap.get(taskKey) || null;
    tasks.push({
      id: `${pile.id}_${taskKey}`,
      taskKey,
      pileId: pile.id,
      pileName: pile.name,
      title,
      reason,
      priority,
      completedToday: Boolean(completedAt),
      completedAt,
    });
  };

  const latest = checksNewestFirst[0];
  const daysSinceCheck = latest
    ? (nowMs - Date.parse(latest.observedAt)) / (24 * 3600 * 1000)
    : 999;

  if (!latest) {
    addTask(
      'first_check',
      'Log your first quick check (moisture, smell & texture)',
      'Gives NSCT real observations to estimate stage and tailor tasks.',
      'high'
    );
    return tasks;
  }

  if (assessment.conflicts.length > 0) {
    addTask(
      'recheck_mixed',
      'Re-check two spots in the pile (smell, texture & temperature)',
      'Your last check had conflicting observations.',
      'high'
    );
  }

  if (latest.moistureLevel === 'very_dry' || latest.moistureLevel === 'a_little_dry') {
    addTask(
      'add_water',
      'Add water slowly while mixing (aim for wrung-out sponge)',
      `Last moisture check was "${latest.moistureLevel.replace(/_/g, ' ')}".`,
      latest.moistureLevel === 'very_dry' ? 'high' : 'normal'
    );
  } else if (
    latest.moistureLevel === 'very_wet' ||
    latest.moistureLevel === 'a_little_wet' ||
    latest.smell === 'sour' ||
    latest.smell === 'rotten'
  ) {
    addTask(
      'add_browns_aerate',
      pile.method === 'worm_bin'
        ? 'Add dry shredded plain cardboard and gently fluff bedding'
        : 'Mix in dry browns (leaves/cardboard) and loosen for airflow',
      latest.smell === 'sour' || latest.smell === 'rotten'
        ? `Addresses the ${latest.smell} smell reported on your last check.`
        : `Last moisture check was "${latest.moistureLevel.replace(/_/g, ' ')}".`,
      'high'
    );
  } else if (latest.smell === 'ammonia_like') {
    addTask(
      'balance_ammonia',
      'Mix in extra dry brown material to balance nitrogen',
      'Ammonia-like smell was reported on your last check.',
      'high'
    );
  }

  const maxTempC = getLatestNumericTempC(latest);
  if (pile.method === 'hot_pile' && maxTempC !== null && maxTempC > 71) {
    addTask(
      'turn_hot_core',
      'Turn or aerate pile to moderate heat above 71°C (160°F)',
      'Prevents overheating and core drying.',
      'high'
    );
  }
  if (pile.method === 'worm_bin' && maxTempC !== null && maxTempC > 25) {
    addTask(
      'cool_worm_bin',
      'Move worm bin to cooler shade and pause feeding',
      'Last reading was above the 15–25°C worm comfort range.',
      'high'
    );
  }

  if (latest.structure === 'compact' && pile.method !== 'worm_bin') {
    addTask(
      'loosen_compacted',
      'Turn or loosen compacted layers',
      'Last check noted compact structure limiting airflow.',
      'normal'
    );
  }

  // Routine check task only if check is getting old (method-specific cadence!)
  const routineThresholdDays = pile.method === 'passive_pile' ? 7 : 3;
  if (daysSinceCheck >= routineThresholdDays) {
    addTask(
      'routine_check',
      pile.method === 'hot_pile'
        ? 'Inspect core temperature, moisture & smell'
        : 'Check moisture (squeeze test) and unusual odor',
      `Last check was ${Math.floor(daysSinceCheck)} day(s) ago.`,
      'normal'
    );
  }

  if (assessment.stage === 'cooling_or_curing' && latest.appearance === 'dark_and_crumbly') {
    addTask(
      'confirm_curing',
      'Log a follow-up check to confirm maturity signs stay steady',
      'Repeating checks over time confirms stability before use.',
      'normal'
    );
  }

  return tasks.slice(0, 5);
}

function formatCalendarWindow(minDays: number, maxDays: number, nowMs: number): string {
  const fmt = (days: number) => {
    const d = new Date(nowMs + days * 24 * 3600 * 1000);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  if (maxDays <= 7) {
    return `Ready to test / sift (${fmt(minDays)} – ${fmt(maxDays)})`;
  }
  return `${fmt(minDays)} – ${fmt(maxDays)}`;
}

function calculateDaysRemainingEstimate(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  assessment: StageAssessment;
  nowMs: number;
}): {
  estimatedCompletion: string | null;
  estimatedDaysRemainingRange: string | null;
  estimatedDaysMin: number | null;
  estimatedDaysMax: number | null;
  activeDaysRange: string | null;
  curingDaysRange: string | null;
  speedUpTip: string | null;
  estimatedReadyDateRange: string | null;
  estimatedDaysRemainingLabel: string;
  estimatedCompletionNote: string;
  daysCalculationBreakdown: SimpleViewSummary['daysCalculationBreakdown'];
} {
  const { pile, checksNewestFirst, assessment, nowMs } = params;
  const latest = checksNewestFirst[0];
  const breakdown: SimpleViewSummary['daysCalculationBreakdown'] = [];

  const emptyResult = (note: string) => ({
    estimatedCompletion: null,
    estimatedDaysRemainingRange: null,
    estimatedDaysMin: null,
    estimatedDaysMax: null,
    activeDaysRange: null,
    curingDaysRange: null,
    speedUpTip: null,
    estimatedReadyDateRange: null,
    estimatedDaysRemainingLabel: 'Not enough information',
    estimatedCompletionNote: note,
    daysCalculationBreakdown: [],
  });

  if (pile.method === 'not_sure') {
    return emptyResult('Select your compost method first so NSCT can predict days to ready.');
  }
  if (!latest) {
    return emptyResult('Enter at least moisture, smell, and look/texture to estimate days.');
  }
  if (assessment.conflicts.length > 0) {
    return emptyResult(
      'Observations disagree — re-check your compost before relying on a days-to-ready prediction.'
    );
  }
  const hasMeaningfulSigns = Boolean(
    latest.appearance ||
      (latest.smell !== 'not_checked' && latest.moistureLevel !== 'not_checked')
  );
  if (assessment.stage === 'mixed_or_insufficient' || !hasMeaningfulSigns) {
    return emptyResult(
      'Tap appearance/texture, moisture, and smell so NSCT can compute a tighter days estimate.'
    );
  }

  // Possibly ready (verified across repeated checks)
  if (assessment.stage === 'possibly_ready') {
    const pottingExtra = pile.intendedUse === 'potting_mix' ? 4 : 0;
    const maxReady = 4 + pottingExtra;
    breakdown.push({
      factor: 'Maturity signs verified',
      impact: `0–${maxReady} days`,
      effect: 'faster',
      note: 'Consistent dark, crumbly, earthy checks across repeated observations.',
    });
    if (pottingExtra > 0) {
      breakdown.push({
        factor: 'Potting mix seed test',
        impact: '+4d check',
        effect: 'neutral',
        note: 'Allow a few days for sifting & a quick germination test for seedlings.',
      });
    }
    return {
      estimatedCompletion: `0–${maxReady} days (ready to sift / test)`,
      estimatedDaysRemainingRange: `0–${maxReady} days`,
      estimatedDaysMin: 0,
      estimatedDaysMax: maxReady,
      activeDaysRange: '0 days (done)',
      curingDaysRange: `0–${maxReady} days`,
      speedUpTip: null,
      estimatedReadyDateRange: formatCalendarWindow(0, maxReady, nowMs),
      estimatedDaysRemainingLabel: `0–${maxReady} days (ready to test / sift)`,
      estimatedCompletionNote:
        'Consistent maturity signs recorded across repeated checks — sift or run a quick germination test for sensitive seedlings.',
      daysCalculationBreakdown: breakdown,
    };
  }

  // 1. TWO-PHASE BIOLOGICAL BASELINE: Active Decomposition Days + Curing/Maturation Days
  const isHot = isActiveHotMethod(pile.method);
  const isPassive = pile.method === 'passive_pile' || pile.method === 'other';
  const isWorm = pile.method === 'worm_bin';
  const app = latest.appearance || '';

  let activeBaseDays = 0;
  let curingBaseDays = isHot ? 14 : isWorm ? 10 : isPassive ? 24 : 16;

  if (assessment.stage === 'cooling_or_curing' || app === 'dark_and_crumbly') {
    activeBaseDays = 0;
    curingBaseDays = isHot ? 14 : isWorm ? 11 : isPassive ? 26 : 16;
  } else if (app === 'mostly_fresh_scraps' || assessment.stage === 'starting') {
    activeBaseDays = isHot ? 38 : isWorm ? 50 : isPassive ? 98 : 52;
  } else if (app === 'many_original_pieces') {
    activeBaseDays = isHot ? 26 : isWorm ? 34 : isPassive ? 68 : 36;
  } else if (app === 'some_pieces_remain') {
    activeBaseDays = isHot ? 14 : isWorm ? 18 : isPassive ? 38 : 20;
  } else if (app === 'compact_or_clumpy') {
    activeBaseDays = isHot ? 22 : isWorm ? 28 : isPassive ? 52 : 28;
  } else {
    activeBaseDays = isHot ? 18 : isWorm ? 24 : isPassive ? 48 : 24;
  }

  // Intended-use curing adjustment (seedlings need full phytotoxin stabilization; coarse mulch needs less)
  if (pile.intendedUse === 'potting_mix') {
    curingBaseDays += 10;
    breakdown.push({
      factor: 'Potting mix curing',
      impact: '+10d curing',
      effect: 'slower',
      note: 'Seedlings need extra curing time so organic acids and salts fully stabilize.',
    });
  } else if (pile.intendedUse === 'landscaping') {
    curingBaseDays = Math.max(7, curingBaseDays - 5);
    breakdown.push({
      factor: 'Landscaping / mulch',
      impact: '−5d curing',
      effect: 'faster',
      note: 'Coarse mulch around trees/shrubs needs slightly less fine curing than seed beds.',
    });
  }

  breakdown.unshift({
    factor: `${getMethodDisplay(pile.method)} baseline`,
    impact: `${activeBaseDays}d active + ${curingBaseDays}d curing`,
    effect: 'neutral',
    note: `Biological baseline for ${assessment.stageLabel.toLowerCase()} phase.`,
  });

  let rateMultiplier = 1.0;
  let fixableSlowdownFactor = 1.0;
  const fixableCauses: string[] = [];
  let precisionSignals = 0;
  if (app) precisionSignals += 1;

  // 2. CONTINUOUS MICROBIAL THERMAL KINETICS (Thermophilic / Mesophilic / Eisenia fetida)
  const tempC = getLatestNumericTempC(latest);
  if (tempC !== null) {
    precisionSignals += 2;
    const tempDisp = `${latest.temperatureReadings[0].value}°${latest.temperatureReadings[0].unit}`;
    if (isHot) {
      if (assessment.stage === 'cooling_or_curing') {
        if (tempC <= 30) {
          rateMultiplier *= 0.9;
          breakdown.push({
            factor: `Temperature (${tempDisp})`,
            impact: '−10% days',
            effect: 'faster',
            note: 'Cooled steadily into fungal curing temperatures.',
          });
        } else {
          rateMultiplier *= 1.15;
          breakdown.push({
            factor: `Temperature (${tempDisp})`,
            impact: '+15% days',
            effect: 'slower',
            note: 'Still warm; requires extra cooling before stabilization completes.',
          });
        }
      } else if (tempC > 71) {
        rateMultiplier *= 1.25;
        fixableSlowdownFactor *= 1.25;
        fixableCauses.push('aerating to cool below 71°C');
        breakdown.push({
          factor: `Overheating (${tempDisp})`,
          impact: '+25% days',
          effect: 'slower',
          note: 'Above 71°C stresses beneficial microbes and dries the core.',
        });
      } else if (tempC >= 52 && tempC <= 64) {
        rateMultiplier *= 0.8;
        breakdown.push({
          factor: `Peak thermophilic (${tempDisp})`,
          impact: '−20% days',
          effect: 'faster',
          note: 'Optimal 52–64°C zone gives fastest bacterial breakdown.',
        });
      } else if (tempC >= 45) {
        rateMultiplier *= 0.9;
        breakdown.push({
          factor: `Active heat (${tempDisp})`,
          impact: '−10% days',
          effect: 'faster',
          note: 'Inside active thermophilic range (45–71°C).',
        });
      } else if (tempC >= 28) {
        rateMultiplier *= 1.08;
        breakdown.push({
          factor: `Mesophilic (${tempDisp})`,
          impact: '+8% days',
          effect: 'slower',
          note: 'Warm mesophilic microbes work steadily, slower than thermophilic peak.',
        });
      } else if (tempC >= 15) {
        rateMultiplier *= 1.32;
        fixableSlowdownFactor *= 1.2;
        fixableCauses.push('boosting core heat/insulation');
        breakdown.push({
          factor: `Cool active core (${tempDisp})`,
          impact: '+32% days',
          effect: 'slower',
          note: 'Low heat slows hot-pile breakdown; check moisture, size, and greens.',
        });
      } else {
        rateMultiplier *= 1.48;
        breakdown.push({
          factor: `Cold core (${tempDisp})`,
          impact: '+48% days',
          effect: 'slower',
          note: 'Below 15°C microbes slow significantly (psychrophilic pace).',
        });
      }
    } else if (isWorm) {
      if (tempC >= 18 && tempC <= 23) {
        rateMultiplier *= 0.85;
        breakdown.push({
          factor: `Ideal worm temp (${tempDisp})`,
          impact: '−15% days',
          effect: 'faster',
          note: 'Peak Eisenia fetida feeding activity (18–23°C).',
        });
      } else if (tempC >= 15 && tempC <= 25) {
        breakdown.push({
          factor: `Worm comfort (${tempDisp})`,
          impact: 'On pace',
          effect: 'neutral',
          note: 'Within 15–25°C EPA worm-bin comfort range.',
        });
      } else if (tempC > 25) {
        const penalty = tempC > 30 ? 1.55 : 1.32;
        rateMultiplier *= penalty;
        fixableSlowdownFactor *= penalty;
        fixableCauses.push('cooling the worm bin to 15–25°C');
        breakdown.push({
          factor: `Too warm for worms (${tempDisp})`,
          impact: `+${Math.round((penalty - 1) * 100)}% days`,
          effect: 'slower',
          note: 'Excess heat stresses composting worms and slows casting output.',
        });
      } else {
        const penalty = tempC < 10 ? 1.55 : 1.28;
        rateMultiplier *= penalty;
        breakdown.push({
          factor: `Cool worm bin (${tempDisp})`,
          impact: `+${Math.round((penalty - 1) * 100)}% days`,
          effect: 'slower',
          note: 'Cool temperatures slow worm feeding and reproduction.',
        });
      }
    } else if (tempC >= 35 && tempC <= 65) {
      rateMultiplier *= 0.88;
      breakdown.push({
        factor: `Warm activity (${tempDisp})`,
        impact: '−12% days',
        effect: 'faster',
        note: 'Strong internal warmth accelerates breakdown.',
      });
    } else if (tempC < 12) {
      rateMultiplier *= 1.28;
      breakdown.push({
        factor: `Cold weather (${tempDisp})`,
        impact: '+28% days',
        effect: 'slower',
        note: 'Cold temperatures naturally slow microbial digestion.',
      });
    }
  } else if (latest.temperatureDescriptive !== 'unknown') {
    precisionSignals += 1;
    if (isHot && latest.temperatureDescriptive === 'hot') {
      rateMultiplier *= 0.88;
      breakdown.push({
        factor: 'Temperature (hot)',
        impact: '−12% days',
        effect: 'faster',
        note: 'Active heat accelerates breakdown.',
      });
    } else if (isHot && latest.temperatureDescriptive === 'cool' && assessment.stage !== 'cooling_or_curing') {
      rateMultiplier *= 1.25;
      breakdown.push({
        factor: 'Temperature (cool)',
        impact: '+25% days',
        effect: 'slower',
        note: 'Cool active pile decomposes more slowly.',
      });
    } else if (isWorm && latest.temperatureDescriptive === 'hot') {
      rateMultiplier *= 1.35;
      fixableSlowdownFactor *= 1.35;
      fixableCauses.push('cooling the worm bin');
      breakdown.push({
        factor: 'Too hot for worms',
        impact: '+35% days',
        effect: 'slower',
        note: 'Excess heat stresses worms until shaded/cooled.',
      });
    }
  }

  // 3. MOISTURE FILM & WATER ACTIVITY (Microbes live in water films around particles)
  const mPct = latest.moistureMeterPercent;
  if (mPct != null) {
    precisionSignals += 2;
    if (mPct >= 50 && mPct <= 60) {
      rateMultiplier *= 0.88;
      breakdown.push({
        factor: `Moisture (${mPct}%)`,
        impact: '−12% days',
        effect: 'faster',
        note: 'Optimal 50–60% moisture film maximizes microbial transport.',
      });
    } else if (mPct < 40) {
      rateMultiplier *= 1.4;
      fixableSlowdownFactor *= 1.4;
      fixableCauses.push('watering to damp-sponge moisture');
      breakdown.push({
        factor: `Moisture (${mPct}%)`,
        impact: '+40% days',
        effect: 'slower',
        note: 'Below 40%, microbes go dormant until water is added.',
      });
    } else if (mPct > 65) {
      rateMultiplier *= 1.34;
      fixableSlowdownFactor *= 1.34;
      fixableCauses.push('adding dry browns to absorb excess water');
      breakdown.push({
        factor: `Moisture (${mPct}%)`,
        impact: '+34% days',
        effect: 'slower',
        note: 'Above 65%, water fills air pores and slows aerobic microbes.',
      });
    } else {
      rateMultiplier *= 1.08;
      breakdown.push({
        factor: `Moisture (${mPct}%)`,
        impact: '+8% days',
        effect: 'slower',
        note: 'Slightly outside ideal 50–60% window.',
      });
    }
  } else if (latest.moistureLevel !== 'not_checked') {
    precisionSignals += 1;
    if (latest.moistureLevel === 'damp') {
      rateMultiplier *= 0.9;
      breakdown.push({
        factor: 'Moisture (damp sponge)',
        impact: '−10% days',
        effect: 'faster',
        note: 'Ideal wrung-out sponge moisture for microbes.',
      });
    } else if (latest.moistureLevel === 'a_little_dry' || latest.moistureLevel === 'a_little_wet') {
      rateMultiplier *= 1.12;
      fixableSlowdownFactor *= 1.12;
      fixableCauses.push('balancing moisture');
      breakdown.push({
        factor: `Moisture (${latest.moistureLevel.replace(/_/g, ' ')})`,
        impact: '+12% days',
        effect: 'slower',
        note: 'Slightly off-balance moisture slows pace moderately.',
      });
    } else if (latest.moistureLevel === 'very_dry') {
      rateMultiplier *= 1.4;
      fixableSlowdownFactor *= 1.4;
      fixableCauses.push('adding water while mixing');
      breakdown.push({
        factor: 'Moisture (very dry)',
        impact: '+40% days',
        effect: 'slower',
        note: 'Very dry material nearly stalls microbes until moistened.',
      });
    } else if (latest.moistureLevel === 'very_wet') {
      rateMultiplier *= 1.34;
      fixableSlowdownFactor *= 1.34;
      fixableCauses.push('mixing in dry browns');
      breakdown.push({
        factor: 'Moisture (very wet)',
        impact: '+34% days',
        effect: 'slower',
        note: 'Soggy layers block oxygen and slow breakdown.',
      });
    }
  }

  // 4. OXYGEN, AERATION, DRAINAGE & TURNING PHYSICS
  if (latest.smell !== 'not_checked') {
    precisionSignals += 1;
    if (latest.smell === 'sour' || latest.smell === 'rotten') {
      rateMultiplier *= 1.28;
      fixableSlowdownFactor *= 1.28;
      fixableCauses.push('improving airflow');
      breakdown.push({
        factor: `Anaerobic odor (${latest.smell})`,
        impact: '+28% days',
        effect: 'slower',
        note: 'Low oxygen shifts microbes to slower anaerobic fermentation.',
      });
    } else if (latest.smell === 'ammonia_like') {
      rateMultiplier *= 1.14;
      fixableSlowdownFactor *= 1.14;
      fixableCauses.push('adding carbon-rich browns');
      breakdown.push({
        factor: 'Ammonia smell (high N)',
        impact: '+14% days',
        effect: 'slower',
        note: 'Nitrogen excess volatilizes until balanced with dry browns.',
      });
    } else if (latest.smell === 'earthy' || latest.smell === 'no_strong_smell') {
      rateMultiplier *= 0.96;
      breakdown.push({
        factor: `Smell (${latest.smell === 'earthy' ? 'earthy' : 'mild'})`,
        impact: '−4% days',
        effect: 'faster',
        note: 'Healthy aerobic microbial respiration.',
      });
    }
  }

  if (latest.structure === 'compact' || app === 'compact_or_clumpy') {
    rateMultiplier *= 1.18;
    fixableSlowdownFactor *= 1.18;
    fixableCauses.push('loosening compacted pockets');
    breakdown.push({
      factor: 'Compact structure',
      impact: '+18% days',
      effect: 'slower',
      note: 'Low free-air-space restricts oxygen penetration.',
    });
  } else if (latest.structure === 'loose') {
    precisionSignals += 1;
    rateMultiplier *= 0.95;
  }

  if (latest.drainage === 'lots_of_liquid') {
    rateMultiplier *= 1.22;
    fixableSlowdownFactor *= 1.22;
    fixableCauses.push('draining standing liquid');
    breakdown.push({
      factor: 'Standing leachate',
      impact: '+22% days',
      effect: 'slower',
      note: 'Excess free liquid creates anaerobic bottom zones.',
    });
  } else if (latest.drainage === 'some_liquid') {
    rateMultiplier *= 1.08;
  }

  if (latest.lastTurned === 'today' || latest.lastTurned === 'within_week') {
    precisionSignals += 1;
    if (!isWorm && !isPassive) {
      rateMultiplier *= 0.92;
      breakdown.push({
        factor: 'Recent aeration/turn',
        impact: '−8% days',
        effect: 'faster',
        note: 'Re-oxygenates core and mixes outer material inward.',
      });
    }
  } else if (latest.lastTurned === 'never' && isHot) {
    rateMultiplier *= 1.18;
    fixableSlowdownFactor *= 1.18;
    fixableCauses.push('turning outer layers inward');
    breakdown.push({
      factor: 'Unturned hot pile',
      impact: '+18% days',
      effect: 'slower',
      note: 'Outer edges decompose slower without periodic mixing.',
    });
  }

  // 5. PARTICLE SIZE / SURFACE-AREA PHYSICS (Chopped vs. Whole)
  if (latest.largePiecesChopped === 'yes') {
    precisionSignals += 1;
    rateMultiplier *= 0.85;
    breakdown.push({
      factor: 'Chopped small pieces',
      impact: '−15% days',
      effect: 'faster',
      note: 'Higher surface area lets microbes colonize rapidly.',
    });
  } else if (latest.largePiecesChopped === 'partially') {
    precisionSignals += 1;
    rateMultiplier *= 0.94;
    breakdown.push({
      factor: 'Partially chopped',
      impact: '−6% days',
      effect: 'faster',
      note: 'Moderate surface area improves microbial access.',
    });
  } else if (latest.largePiecesChopped === 'no') {
    precisionSignals += 1;
    rateMultiplier *= 1.22;
    fixableSlowdownFactor *= 1.15;
    fixableCauses.push('chopping large scraps smaller');
    breakdown.push({
      factor: 'Large unchopped pieces',
      impact: '+22% days',
      effect: 'slower',
      note: 'Thick stems/rinds take much longer to break down from the outside in.',
    });
  }

  // 6. FEEDSTOCK LIGNIN / RECALCITRANCE, C:N RATIO & GREENS-BROWNS STOICHIOMETRY
  const allBrowns = [...(latest.brownsAdded || []), ...(pile.materialsUsed || [])].map((s) =>
    s.toLowerCase()
  );
  const allGreens = [...(latest.greensAdded || [])].map((s) => s.toLowerCase());
  const hasWoodChips = allBrowns.some((b) => b.includes('wood chip'));
  const hasSawdust = allBrowns.some((b) => b.includes('sawdust') || b.includes('shaving'));
  const hasStraw = allBrowns.some((b) => b.includes('straw') || b.includes('hay'));
  const hasManure = allGreens.some((g) => g.includes('manure'));
  const hasGreens = allGreens.length > 0;
  const hasBrowns = (latest.brownsAdded || []).length > 0;

  if (hasWoodChips) {
    precisionSignals += 1;
    rateMultiplier *= 1.26;
    breakdown.push({
      factor: 'Woody lignin (wood chips)',
      impact: '+26% days',
      effect: 'slower',
      note: 'High-lignin wood decomposes slower via fungi than soft leaves/cardboard.',
    });
  } else if (hasSawdust) {
    precisionSignals += 1;
    rateMultiplier *= 1.15;
    breakdown.push({
      factor: 'Sawdust (high C:N ~400:1)',
      impact: '+15% days',
      effect: 'slower',
      note: 'Fine wood carbon digests slower unless well-balanced with nitrogen greens.',
    });
  } else if (hasStraw) {
    rateMultiplier *= 1.08;
    breakdown.push({
      factor: 'Straw feedstock',
      impact: '+8% days',
      effect: 'slower',
      note: 'Silica-coated straw breaks down slightly slower than shredded leaves.',
    });
  }

  if (hasManure && !isWorm) {
    precisionSignals += 1;
    rateMultiplier *= 0.9;
    breakdown.push({
      factor: 'Herbivore manure activator',
      impact: '−10% days',
      effect: 'faster',
      note: 'Microbe- and nitrogen-rich manure ignites rapid heating (always cure fully before food crops).',
    });
  }

  // Visual Brown-to-Green mix ratio (used when numeric C:N is not provided)
  const bgRatio = latest.brownsToGreensRatio || 'unknown';
  if (latest.cnRatio == null && bgRatio !== 'unknown') {
    precisionSignals += 2;
    if (bgRatio === 'balanced_2_to_3') {
      rateMultiplier *= 0.9;
      breakdown.push({
        factor: '2–3:1 Browns:Greens mix',
        impact: '−10% days',
        effect: 'faster',
        note: 'EPA/Cornell starting balance (~28–32:1 C:N) fuels optimal microbial growth.',
      });
    } else if (bgRatio === 'equal_1_to_1') {
      rateMultiplier *= 1.08;
      fixableSlowdownFactor *= 1.08;
      fixableCauses.push('adding an extra layer of dry browns');
      breakdown.push({
        factor: '1:1 Greens:Browns (N-rich)',
        impact: '+8% days',
        effect: 'slower',
        note: 'Slightly heavy on greens; extra dry browns improve pore airflow.',
      });
    } else if (bgRatio === 'too_many_greens') {
      rateMultiplier *= 1.2;
      fixableSlowdownFactor *= 1.2;
      fixableCauses.push('mixing in 2× dry brown material');
      breakdown.push({
        factor: 'Too many greens (low C:N)',
        impact: '+20% days',
        effect: 'slower',
        note: 'Excess nitrogen compacts pockets and causes odors until balanced with carbon.',
      });
    } else if (bgRatio === 'too_many_browns') {
      rateMultiplier *= 1.28;
      fixableSlowdownFactor *= 1.24;
      fixableCauses.push('adding nitrogen-rich greens (scraps/coffee/grass)');
      breakdown.push({
        factor: 'Too many browns (high C:N)',
        impact: '+28% days',
        effect: 'slower',
        note: 'Carbon-heavy piles starve bacteria of nitrogen and break down slowly via fungi.',
      });
    }
  } else if (hasGreens && hasBrowns && !hasWoodChips) {
    precisionSignals += 1;
    rateMultiplier *= 0.92;
    breakdown.push({
      factor: 'Balanced greens + browns',
      impact: '−8% days',
      effect: 'faster',
      note: 'Combining nitrogen greens with carbon browns supports steady microbial growth.',
    });
  } else if (hasGreens && !hasBrowns) {
    rateMultiplier *= 1.14;
    fixableSlowdownFactor *= 1.14;
    fixableCauses.push('mixing in dry browns');
    breakdown.push({
      factor: 'Greens without browns',
      impact: '+14% days',
      effect: 'slower',
      note: 'Nitrogen-heavy scraps tend to mat and slow aerobic digestion without dry browns.',
    });
  }

  // 6B. PILE THERMAL MASS, AMBIENT CLIMATE & COVER PHYSICS
  const pileSize = latest.pileSize || 'unknown';
  if (pileSize !== 'unknown') {
    precisionSignals += 1;
    if (isWorm) {
      breakdown.push({
        factor: `Worm bin size (${pileSize})`,
        impact: 'On pace',
        effect: 'neutral',
        note: 'Composting worms thrive in shallow, wide bins — large thermal mass is not needed.',
      });
    } else if (pileSize === 'large') {
      rateMultiplier *= 0.88;
      breakdown.push({
        factor: 'Large thermal mass (≥1 m³)',
        impact: '−12% days',
        effect: 'faster',
        note: 'Self-insulating 1 m³ (3×3×3 ft) core holds heat overnight for faster digestion.',
      });
    } else if (pileSize === 'small') {
      const smallPen = isHot ? 1.24 : 1.12;
      rateMultiplier *= smallPen;
      if (isHot) {
        fixableSlowdownFactor *= 1.18;
        fixableCauses.push('building volume closer to 1 m³ or insulating sides');
      }
      breakdown.push({
        factor: 'Small pile volume (<0.5 m³)',
        impact: `+${Math.round((smallPen - 1) * 100)}% days`,
        effect: 'slower',
        note: 'Small piles lose heat rapidly to outside air and cool sooner.',
      });
    } else {
      breakdown.push({
        factor: 'Medium bin volume',
        impact: 'On pace',
        effect: 'neutral',
        note: 'Standard backyard compost volume.',
      });
    }
  }

  const weather = latest.ambientWeather || 'unknown';
  if (weather !== 'unknown') {
    precisionSignals += 1;
    if (weather === 'warm') {
      if (!isWorm) {
        rateMultiplier *= 0.92;
        breakdown.push({
          factor: 'Warm climate (>24°C)',
          impact: '−8% days',
          effect: 'faster',
          note: 'Warm ambient air minimizes heat loss and speeds mesophilic curing.',
        });
      } else {
        breakdown.push({
          factor: 'Warm weather (keep shaded)',
          impact: 'On pace',
          effect: 'neutral',
          note: 'Keep worm bin out of direct sun so bedding stays below 25°C.',
        });
      }
    } else if (weather === 'cold') {
      const coldPen = pile.method === 'in_vessel' ? 1.12 : isWorm ? 1.28 : 1.22;
      rateMultiplier *= coldPen;
      breakdown.push({
        factor: 'Cold weather (<10°C)',
        impact: `+${Math.round((coldPen - 1) * 100)}% days`,
        effect: 'slower',
        note: 'Cold outside air increases heat loss and slows microbial/worm metabolism.',
      });
    } else {
      breakdown.push({
        factor: 'Mild weather (12–24°C)',
        impact: 'On pace',
        effect: 'neutral',
        note: 'Moderate outside air supports steady composting activity.',
      });
    }
  }

  const coverStatus = latest.coverStatus || 'unknown';
  if (coverStatus !== 'unknown') {
    precisionSignals += 1;
    if (coverStatus === 'covered') {
      rateMultiplier *= 0.95;
      breakdown.push({
        factor: 'Covered / rain-protected',
        impact: '−5% days',
        effect: 'faster',
        note: 'Cover keeps moisture stable and prevents rain leaching or wind drying.',
      });
    } else if (
      coverStatus === 'open_exposed' &&
      (latest.moistureLevel === 'very_wet' ||
        latest.moistureLevel === 'very_dry' ||
        weather === 'cold')
    ) {
      rateMultiplier *= 1.1;
      fixableSlowdownFactor *= 1.1;
      fixableCauses.push('covering with a breathable tarp or lid');
      breakdown.push({
        factor: 'Open & weather-exposed',
        impact: '+10% days',
        effect: 'slower',
        note: 'Uncovered piles dry out in wind or waterlog in rain.',
      });
    }
  }

  // 6C. VISIBLE SOIL ECOLOGY / BIOLOGICAL INDICATORS
  const bioSigns = latest.biologicalSigns || [];
  if (bioSigns.length > 0 && !bioSigns.includes('none_noticed')) {
    precisionSignals += 1;
    if (bioSigns.includes('steam_rising') && !isWorm) {
      rateMultiplier *= 0.92;
      breakdown.push({
        factor: 'Visible steam rising',
        impact: '−8% days',
        effect: 'faster',
        note: 'Confirms strong thermophilic microbial heat production.',
      });
    }
    if (bioSigns.includes('white_fungi')) {
      rateMultiplier *= 0.94;
      breakdown.push({
        factor: 'Beneficial white fungi (Actinomycetes)',
        impact: '−6% days',
        effect: 'faster',
        note: 'Healthy white filaments break down tough cellulose & woody fibers.',
      });
    }
    if (bioSigns.includes('earthworms_present')) {
      rateMultiplier *= isWorm ? 0.92 : 0.95;
      breakdown.push({
        factor: 'Active earthworms present',
        impact: isWorm ? '−8% days' : '−5% days',
        effect: 'faster',
        note: isWorm
          ? 'Thriving worm colony steadily converting bedding into nutrient-rich castings.'
          : 'Natural worms indicate cooled, stable conditions moving cleanly through curing.',
      });
    }
    if (bioSigns.includes('bsf_larvae') && !isWorm) {
      rateMultiplier *= 0.92;
      breakdown.push({
        factor: 'Black Soldier Fly larvae',
        impact: '−8% days',
        effect: 'faster',
        note: 'Harmless voracious decomposers that rapidly break down soft food scraps.',
      });
    }
    if (bioSigns.includes('mold_pockets')) {
      rateMultiplier *= 1.1;
      fixableSlowdownFactor *= 1.1;
      fixableCauses.push('breaking up dry matted pockets and mixing');
      breakdown.push({
        factor: 'Dry/matted mold pockets',
        impact: '+10% days',
        effect: 'slower',
        note: 'Uneven pockets slow decomposition until broken up and moistened evenly.',
      });
    }
  }

  // 6D. PILE AGE CONTEXT (Diagnostic only — NEVER declares readiness from age alone!)
  if (pile.startDate) {
    const startMs = Date.parse(pile.startDate);
    if (!Number.isNaN(startMs)) {
      const ageDays = Math.max(0, Math.floor((nowMs - startMs) / (24 * 60 * 60 * 1000)));
      if (
        ageDays >= 45 &&
        isHot &&
        (app === 'mostly_fresh_scraps' || app === 'many_original_pieces')
      ) {
        breakdown.push({
          factor: `Slow pace for age (${ageDays}d old)`,
          impact: 'Check mix',
          effect: 'slower',
          note: 'Age never proves readiness, and still seeing many pieces at 45+ days points to low moisture, nitrogen, or pile volume.',
        });
      }
    }
  }

  // 7. OPTIONAL CHEMICAL / LAB METRICS (pH, C:N, O₂)
  if (latest.phValue != null) {
    precisionSignals += 1;
    if (latest.phValue < 5.5 || latest.phValue > 8.5) {
      rateMultiplier *= 1.12;
      breakdown.push({
        factor: `pH (${latest.phValue})`,
        impact: '+12% days',
        effect: 'slower',
        note: 'Outside typical 5.5–8.5 composting range.',
      });
    }
  }
  if (latest.cnRatio != null) {
    precisionSignals += 2;
    if (latest.cnRatio >= 25 && latest.cnRatio <= 35) {
      rateMultiplier *= 0.88;
      breakdown.push({
        factor: `Ideal C:N (${latest.cnRatio}:1)`,
        impact: '−12% days',
        effect: 'faster',
        note: 'Optimal 25–35:1 carbon-to-nitrogen ratio maximizes microbial rate.',
      });
    } else if (latest.cnRatio < 20 || latest.cnRatio > 45) {
      rateMultiplier *= 1.26;
      fixableSlowdownFactor *= 1.22;
      fixableCauses.push('rebalancing carbon-to-nitrogen mix');
      breakdown.push({
        factor: `C:N imbalance (${latest.cnRatio}:1)`,
        impact: '+26% days',
        effect: 'slower',
        note: 'Too much carbon starves microbes of N; too much N causes ammonia loss.',
      });
    }
  }
  if (latest.oxygenPercent != null) {
    precisionSignals += 2;
    if (latest.oxygenPercent < 5) {
      rateMultiplier *= 1.34;
      fixableSlowdownFactor *= 1.34;
      fixableCauses.push('aerating to raise O₂ above 10%');
      breakdown.push({
        factor: `Low O₂ (${latest.oxygenPercent}%)`,
        impact: '+34% days',
        effect: 'slower',
        note: 'Below 5% oxygen, aerobic bacteria stall.',
      });
    } else if (latest.oxygenPercent >= 10) {
      rateMultiplier *= 0.94;
      breakdown.push({
        factor: `Strong O₂ (${latest.oxygenPercent}%)`,
        impact: '−6% days',
        effect: 'faster',
        note: 'Healthy aerobic oxygen concentration.',
      });
    }
  }

  // 8. HISTORICAL COOLING CURVE PRECISION BONUS (Never calls ready from age alone!)
  const hasObservedCoolingCurve =
    checksNewestFirst.length >= 2 &&
    checksNewestFirst.slice(1).some((c) => {
      const t = getLatestNumericTempC(c);
      return t !== null && t >= 45;
    }) &&
    tempC !== null &&
    tempC <= 35;

  const multiCheckBonus = checksNewestFirst.length >= 2 ? 1 : 0;
  const totalSignals = precisionSignals + multiCheckBonus + (hasObservedCoolingCurve ? 2 : 0);
  const margin =
    totalSignals >= 12
      ? 0.1
      : totalSignals >= 9
        ? 0.13
        : totalSignals >= 6
          ? 0.17
          : totalSignals >= 4
            ? 0.21
            : 0.26;

  // Clamp combined kinetic multiplier to realistic biological bounds (0.52x – 2.45x)
  const boundedRate = Math.max(0.52, Math.min(2.45, rateMultiplier));

  // Apply full rate multiplier to Active phase, and gentler dampened multiplier to Curing phase
  const curingMult = 1 + (boundedRate - 1) * 0.45;
  const activeMid = activeBaseDays > 0 ? Math.max(3, Math.round(activeBaseDays * boundedRate)) : 0;
  const curingMid = Math.max(5, Math.round(curingBaseDays * curingMult));
  const totalMid = activeMid + curingMid;

  const minDays = Math.max(4, Math.round(totalMid * (1 - margin)));
  const maxDays = Math.max(minDays + 3, Math.round(totalMid * (1 + margin)));
  const rangeStr = `${minDays}–${maxDays} days`;
  const dateRange = formatCalendarWindow(minDays, maxDays, nowMs);

  const activeDaysRange =
    activeMid > 0
      ? `${Math.max(2, Math.round(activeMid * (1 - margin)))}–${Math.max(3, Math.round(activeMid * (1 + margin)))}d active`
      : 'Active phase done';
  const curingDaysRange = `${Math.max(4, Math.round(curingMid * (1 - margin)))}–${Math.max(5, Math.round(curingMid * (1 + margin)))}d curing`;

  // Actionable Speed-Up Savings Estimate when fixable bottlenecks exist
  let speedUpTip: string | null = null;
  if (fixableSlowdownFactor > 1.15 && fixableCauses.length > 0) {
    const fixedRateMult = Math.max(0.52, boundedRate / fixableSlowdownFactor);
    const fixedActive = activeBaseDays > 0 ? Math.max(3, Math.round(activeBaseDays * fixedRateMult)) : 0;
    const fixedCuring = Math.max(5, Math.round(curingBaseDays * (1 + (fixedRateMult - 1) * 0.45)));
    const savedMid = Math.max(0, totalMid - (fixedActive + fixedCuring));
    if (savedMid >= 3) {
      const saveMin = Math.max(2, Math.round(savedMid * 0.75));
      const saveMax = Math.max(saveMin + 2, Math.round(savedMid * 1.25));
      speedUpTip = `Speed-up tip: ${fixableCauses[0][0].toUpperCase() + fixableCauses[0].slice(1)}${fixableCauses[1] ? ` and ${fixableCauses[1]}` : ''} could save ~${saveMin}–${saveMax} days!`;
    }
  }

  const precisionTier =
    totalSignals >= 12
      ? 'Expert precision'
      : totalSignals >= 9
        ? 'High precision'
        : totalSignals >= 6
          ? 'Good precision'
          : 'Basic estimate';

  const precisionNote =
    totalSignals >= 6
      ? `${precisionTier} (±${Math.round(margin * 100)}%) computed from ${totalSignals} real composting signals — approximate guide, not a fixed promise.`
      : `${precisionTier} (±${Math.round(margin * 100)}%). Answer more questions (thermometer, brown:green mix, pile size, weather, turning, biology) to tighten accuracy.`;

  return {
    estimatedCompletion: `Approx. ${rangeStr} (${dateRange})`,
    estimatedDaysRemainingRange: rangeStr,
    estimatedDaysMin: minDays,
    estimatedDaysMax: maxDays,
    activeDaysRange,
    curingDaysRange,
    speedUpTip,
    estimatedReadyDateRange: dateRange,
    estimatedDaysRemainingLabel: `Approx. ${rangeStr}`,
    estimatedCompletionNote: precisionNote,
    daysCalculationBreakdown: breakdown,
  };
}

function buildSimpleView(params: {
  pile: Pile;
  checksNewestFirst: CheckRecord[];
  assessment: StageAssessment;
  parameters: ParameterAnalysis[];
  readiness: ReadinessScore;
  smartAlerts: SmartAlertItem[];
  nowMs: number;
}): SimpleViewSummary {
  const { pile, checksNewestFirst, assessment, parameters, readiness, smartAlerts, nowMs } = params;

  const findParam = (key: string) => parameters.find((p) => p.key === key);
  const tempP = findParam('temperature');
  const moistP = findParam('moisture');
  const aerP = findParam('aeration');

  const toSimpleStatus = (p?: ParameterAnalysis) => {
    if (!p || p.status === 'not_measured') {
      return { status: 'Not checked' as const, tone: 'neutral' as const };
    }
    if (p.status === 'good') {
      return { status: 'Good' as const, tone: 'good' as const };
    }
    return { status: 'Needs attention' as const, tone: 'warn' as const };
  };

  const hasHighAlert = smartAlerts.some((a) => a.urgency === 'High' && a.category !== 'sensor');
  const hasAnyWarning =
    tempP?.status === 'action_needed' ||
    moistP?.status === 'action_needed' ||
    aerP?.status === 'action_needed';

  let healthStatus: SimpleViewSummary['healthStatus'] = 'healthy';
  let healthLabel = 'Healthy';
  let headline = 'Your compost is progressing well.';

  if (checksNewestFirst.length === 0) {
    healthStatus = 'starting';
    healthLabel = 'Ready to Start';
    headline = 'Log your first quick check to see how your compost is doing.';
  } else if (assessment.conflicts.length > 0) {
    healthStatus = 'needs_recheck';
    healthLabel = 'Needs Quick Re-Check';
    headline = 'Two of your observations disagree — check once more so we can guide you accurately.';
  } else if (hasHighAlert || hasAnyWarning) {
    healthStatus = 'needs_attention';
    healthLabel = 'Needs Attention';
    headline = 'One easy fix today will get your compost back on track.';
  } else if (assessment.stage === 'starting') {
    healthStatus = 'starting';
    healthLabel = 'Getting Started';
    headline = 'Your batch is in its early stage — keep moisture like a damp sponge.';
  } else if (assessment.stage === 'possibly_ready') {
    healthStatus = 'healthy';
    healthLabel = 'Healthy · Nearly Ready';
    headline = 'Repeated checks look dark, crumbly, and earthy.';
  }

  const daysEstimate = calculateDaysRemainingEstimate({
    pile,
    checksNewestFirst,
    assessment,
    nowMs,
  });

  const qualityKeys = ['temperature', 'moisture', 'aeration', 'texture', 'ph'];
  const qualitySigns: SimpleViewSummary['qualitySigns'] = qualityKeys
    .map((k) => parameters.find((p) => p.key === k))
    .filter((p): p is ParameterAnalysis => Boolean(p))
    .map((p) => ({
      label: p.name,
      reading: p.valueDisplay,
      verdict:
        p.status === 'good'
          ? 'Good'
          : p.status === 'watch'
            ? 'Watch'
            : p.status === 'action_needed' || p.status === 'invalid'
              ? 'Needs action'
              : 'Not checked',
      tone:
        p.status === 'good'
          ? 'good'
          : p.status === 'watch'
            ? 'warn'
            : p.status === 'action_needed' || p.status === 'invalid'
              ? 'caution'
              : 'neutral',
      reason: p.explanation,
    }));

  const stageSimpleMap: Record<StageAssessment['stage'], string> = {
    starting: 'Starting',
    active: 'Active Composting',
    cooling_or_curing: 'Cooling & Curing',
    possibly_ready: 'Possibly Ready',
    mixed_or_insufficient: 'Needs Quick Re-Check',
  };

  return {
    healthStatus,
    healthLabel,
    headline,
    actionRequired: healthStatus === 'needs_attention' || healthStatus === 'needs_recheck' || checksNewestFirst.length === 0,
    readinessLabel:
      readiness.percentage !== null
        ? `${readiness.percentage}% — ${readiness.label}`
        : readiness.label,
    currentStageSimple: stageSimpleMap[assessment.stage],
    keyIndicators: [
      {
        label: 'Temperature',
        ...toSimpleStatus(tempP),
        detail: tempP?.valueDisplay || 'Not checked',
      },
      {
        label: 'Moisture',
        ...toSimpleStatus(moistP),
        detail: moistP?.valueDisplay || 'Not checked',
      },
      {
        label: 'Aeration & Smell',
        ...toSimpleStatus(aerP),
        detail: aerP?.valueDisplay || 'Not checked',
      },
    ],
    qualitySigns,
    nextAction: assessment.mainNextStep,
    ...daysEstimate,
    intendedUseGuidance: getIntendedUseGuidance(pile.intendedUse),
  };
}

export function analyzeCompostBatch(params: {
  pile: Pile;
  checks: CheckRecord[];
  rules: GuidanceRule[];
  sensors: SensorDevice[];
  sensorReadings: SensorReading[];
  reminders: Reminder[];
  taskCompletions: TaskCompletionRecord[];
  acknowledgedFingerprints: Set<string>;
  allowRepeatAlerts: boolean;
  nowMs?: number;
}): { assessment: StageAssessment; analysis: BatchAnalysis } {
  const nowMs = params.nowMs ?? Date.now();
  const checksNewestFirst = [...params.checks]
    .filter((c) => !(c.source === 'sensor' && c.sensorIsStale))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));

  const freshSensors = params.sensorReadings.filter(
    (s) => !s.isStale && s.connectionStatus !== 'disconnected' && s.dataQuality !== 'invalid'
  );

  // Preserve 100% of existing stageEngine logic untouched!
  const assessment = assessPileStage({
    pile: params.pile,
    checks: params.checks,
    rules: params.rules,
    freshSensorReadings: freshSensors,
  });

  const parameters = buildParameterAnalyses({
    pile: params.pile,
    checksNewestFirst,
    assessment,
    rules: params.rules,
    freshSensors,
  });

  const readiness = calculateReadinessScore({
    pile: params.pile,
    checksNewestFirst,
    assessment,
  });

  const journey = buildCompostingJourney({
    pile: params.pile,
    checksNewestFirst,
    assessment,
  });

  const smartAlerts = buildSmartAlerts({
    pile: params.pile,
    checksNewestFirst,
    reminders: params.reminders,
    sensors: params.sensors,
    sensorReadings: params.sensorReadings,
    assessment,
    parameters,
    acknowledgedFingerprints: params.acknowledgedFingerprints,
    allowRepeatAlerts: params.allowRepeatAlerts,
    nowMs,
  });

  const dailyTasks = buildDailyTasks({
    pile: params.pile,
    checksNewestFirst,
    assessment,
    completions: params.taskCompletions,
    nowMs,
  });

  const simple = buildSimpleView({
    pile: params.pile,
    checksNewestFirst,
    assessment,
    parameters,
    readiness,
    smartAlerts,
    nowMs,
  });

  // Historical health score timeline computed honestly from each recorded check
  const oldestFirst = [...checksNewestFirst].reverse();
  const healthHistory = oldestFirst.map((c, idx) => {
    const subChecks = oldestFirst.slice(0, idx + 1);
    const subAssess = assessPileStage({
      pile: params.pile,
      checks: subChecks,
      rules: params.rules,
    });
    let score = 75;
    if (subAssess.conflicts.length > 0) score -= 25;
    if (c.smell === 'sour' || c.smell === 'rotten') score -= 25;
    if (c.smell === 'ammonia_like') score -= 12;
    if (c.moistureLevel === 'very_dry' || c.moistureLevel === 'very_wet') score -= 18;
    else if (c.moistureLevel === 'damp') score += 15;
    if (c.smell === 'earthy' || c.smell === 'no_strong_smell') score += 10;
    const tC = getLatestNumericTempC(c);
    if (params.pile.method === 'hot_pile' && tC !== null && tC > 71) score -= 20;
    if (params.pile.method === 'worm_bin' && tC !== null && tC > 25) score -= 25;
    score = Math.max(15, Math.min(100, score));
    return {
      date: c.observedAt,
      healthScore: score,
      healthLabel: score >= 75 ? 'Healthy' : score >= 50 ? 'Watch' : 'Needs Care',
      tempC: tC !== null ? Number(tC.toFixed(1)) : null,
      stageLabel: subAssess.stageLabel,
    };
  });

  const formulasUsed = [
    {
      name: 'Temperature Normalization (Internal Comparison Only)',
      formula: '°C = (°F - 32) × 5 / 9',
      note: 'Exact entered values and units are always stored and displayed verbatim.',
    },
    {
      name: 'Estimated Days to Ready (Multi-Factor Range Model)',
      formula: 'Days = Base(method, appearance) × f(Temp) × f(Moisture) × f(Smell/Aeration/Turning) × f(pH/C:N/O₂) ± Margin(14%–28%)',
      note: 'Each measured reading adjusts the pace transparently; uncertainty margin tightens from ±28% to ±14% as more measurements are entered. Returns "Not enough information" if method is unsure or signs disagree.',
    },
    {
      name: 'Compost Readiness Score (%)',
      formula: 'min(Caps, round((Stability [0–50] + Maturity [0–50]) / MeasuredDenominator × 100))',
      note: 'Separates thermal/odor/moisture stability (50 pts) from visual breakdown, multi-check persistence & optional chemical maturity (50 pts). Capped at ≤50% if conflicts exist, ≤78% if seen on only 1 check, and ≤96% maximum without lab verification.',
    },
    {
      name: 'Sensor Freshness Check',
      formula: 'isCurrent = (status ≠ disconnected) ∧ (quality ≠ invalid) ∧ ((now - recordedAt) ≤ staleAfterHours)',
      note: 'Stale or disconnected sensors are strictly excluded from current status and compost-condition alerts.',
    },
    {
      name: 'Health Index Snapshot (Historical Chart)',
      formula: 'Base 75 + Moisture(+15/-18) + Smell(+10/-12/-25) + MethodTempPenalty(-20/-25) - Conflict(-25), clamped [15, 100]',
      note: 'Visual trend indicator computed strictly from recorded checks — never a pass/fail certification.',
    },
  ];

  return {
    assessment,
    analysis: {
      simple,
      parameters,
      readiness,
      journey,
      smartAlerts,
      dailyTasks,
      healthHistory,
      formulasUsed,
    },
  };
}

export const READINESS_SAFETY_NOTE = DISCLAIMER_TEXT;
