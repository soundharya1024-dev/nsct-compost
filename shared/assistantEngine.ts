import { DISCLAIMER_TEXT } from './glossary.js';
import { formatTempExact, toCelsius } from './stageEngine.js';
import type {
  AssistantAnswer,
  BatchAnalysis,
  CheckRecord,
  Pile,
  StageAssessment,
} from './types.js';

export const QUICK_ASSISTANT_QUESTIONS: string[] = [
  'Is my compost healthy?',
  'Why is my compost smelling?',
  'Why is the temperature decreasing?',
  'Is my compost too wet?',
  'What should I do today?',
  'When can I use my compost?',
  'Why is decomposition slow?',
  'How do I improve my compost?',
  'What does this reading mean?',
];

export function answerCompostQuestion(params: {
  question: string;
  pile: Pile;
  checks: CheckRecord[];
  assessment: StageAssessment;
  analysis: BatchAnalysis;
}): AssistantAnswer {
  const { question, pile, checks, assessment, analysis } = params;
  const q = question.trim().toLowerCase();
  const sorted = [...checks].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const latest = sorted[0];
  const prev = sorted[1];

  const dataCited: string[] = [];
  if (latest) {
    if (latest.temperatureReadings.length > 0) {
      dataCited.push(`Latest temperature: ${latest.temperatureReadings.map(formatTempExact).join(', ')}`);
    } else if (latest.temperatureDescriptive !== 'unknown') {
      dataCited.push(`Temperature feel: ${latest.temperatureDescriptive}`);
    }
    if (latest.moistureLevel !== 'not_checked') {
      dataCited.push(`Moisture: ${latest.moistureLevel.replace(/_/g, ' ')}`);
    }
    if (latest.smell !== 'not_checked') {
      dataCited.push(`Smell: ${latest.smell.replace(/_/g, ' ')}`);
    }
    if (latest.appearance) {
      dataCited.push(`Texture: ${latest.appearance.replace(/_/g, ' ')}`);
    }
    if (latest.phValue != null) {
      dataCited.push(`pH: ${latest.phValue}`);
    } else if (latest.phKitColorLabel) {
      dataCited.push(`pH label: "${latest.phKitColorLabel}" (no numeric value)`);
    }
  }

  // No data guard — never fabricate!
  if (!latest) {
    return {
      question,
      pileName: pile.name,
      simpleExplanation: `I do not have any recorded checks for "${pile.name}" yet, so I cannot inspect its condition without guessing.`,
      identifiedIssue: 'No observations logged yet.',
      possibleReason: 'This batch has 0 recorded manual checks.',
      recommendedAction:
        'Log a quick check with moisture (gloved squeeze test), smell, and how the material looks.',
      expectedObservation:
        'Once saved, NSCT will calculate health, readiness %, stage, and tailored next actions immediately.',
      followUpMonitoring: 'Check again 2–3 days later so trends can be compared.',
      dataCited: ['0 checks recorded'],
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 1. Smelling question
  if (q.includes('smell') || q.includes('odor') || q.includes('stink') || q.includes('rotten') || q.includes('sour') || q.includes('ammonia')) {
    if (latest.smell === 'sour' || latest.smell === 'rotten') {
      return {
        question,
        pileName: pile.name,
        simpleExplanation: `Your latest check recorded a ${latest.smell} smell, which usually happens when compost is too wet or short on air.`,
        identifiedIssue: `${latest.smell === 'sour' ? 'Sour' : 'Rotten'} odor reported.`,
        possibleReason:
          latest.moistureLevel === 'very_wet' || latest.moistureLevel === 'a_little_wet'
            ? `Your check also recorded "${latest.moistureLevel.replace(/_/g, ' ')}" moisture — excess water crowds out air pockets.`
            : 'Compact layers, buried wet food scraps, or limited airflow can reduce oxygen (note: smell alone does not prove a specific chemical condition).',
        recommendedAction:
          pile.method === 'worm_bin'
            ? 'Add dry shredded plain cardboard, gently fluff bedding, and pause adding wet food scraps for a few days.'
            : 'Mix in dry brown material (dry leaves or shredded plain cardboard), loosen compacted pockets, and check drainage.',
        expectedObservation:
          'The sour/rotten smell should noticeably soften toward an earthy scent within 2–4 days once air returns.',
        followUpMonitoring:
          'Re-check smell and squeeze-test moisture in 2–3 days and log the change.',
        dataCited,
        disclaimer: DISCLAIMER_TEXT,
      };
    }
    if (latest.smell === 'ammonia_like') {
      return {
        question,
        pileName: pile.name,
        simpleExplanation: 'Your latest check recorded an ammonia-like smell, which commonly occurs when nitrogen-rich greens outweigh dry browns.',
        identifiedIssue: 'Ammonia-like odor reported.',
        possibleReason: 'High proportion of fresh grass, coffee grounds, or food scraps relative to carbon-rich dry browns.',
        recommendedAction: 'Mix in carbon-rich dry browns (dry leaves, straw, or shredded plain cardboard).',
        expectedObservation: 'Ammonia odor should fade over the next several days as carbon balances the mix.',
        followUpMonitoring: 'Re-check smell and moisture in 3 days.',
        dataCited,
        disclaimer: DISCLAIMER_TEXT,
      };
    }
    return {
      question,
      pileName: pile.name,
      simpleExplanation:
        latest.smell === 'not_checked'
          ? 'Smell was not recorded on your latest check, so I cannot confirm an odor issue from your data.'
          : `Your latest check recorded "${latest.smell.replace(/_/g, ' ')}" — no odor problem is recorded right now.`,
      identifiedIssue: latest.smell === 'not_checked' ? 'Smell not yet recorded.' : 'No foul odor recorded.',
      possibleReason:
        latest.smell === 'not_checked'
          ? 'Smell field was skipped.'
          : 'Aerobic microbes are keeping the batch smelling earthy or mild.',
      recommendedAction:
        latest.smell === 'not_checked'
          ? 'Smell the pile on your next check and log it so NSCT can track airflow clues.'
          : 'Keep covering fresh food scraps with dry browns and maintain sponge-like dampness.',
      expectedObservation: 'Healthy compost keeps a mild or forest-floor earthy smell.',
      followUpMonitoring: 'Continue noting smell during your regular checks.',
      dataCited,
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 2. Temperature decreasing / cool question
  if (q.includes('temp') || q.includes('cool') || q.includes('cold') || q.includes('decreas') || q.includes('drop') || q.includes('heat')) {
    const currT = latest.temperatureReadings[0]
      ? toCelsius(latest.temperatureReadings[0].value, latest.temperatureReadings[0].unit)
      : null;
    const prevT = prev?.temperatureReadings?.[0]
      ? toCelsius(prev.temperatureReadings[0].value, prev.temperatureReadings[0].unit)
      : null;

    if (pile.method === 'worm_bin') {
      return {
        question,
        pileName: pile.name,
        simpleExplanation:
          currT !== null
            ? `Your worm bin last measured ${latest.temperatureReadings[0].value}°${latest.temperatureReadings[0].unit}. Worm bins should stay cool and steady around 15–25°C (59–77°F) — never hot.`
            : 'No thermometer reading is recorded yet. Worm bins prefer mild 15–25°C (59–77°F) temperatures.',
        identifiedIssue:
          currT !== null && currT > 25
            ? 'Temperature above worm comfort range.'
            : currT !== null && currT < 15
              ? 'Temperature below worm comfort range.'
              : 'No overheating detected.',
        possibleReason: 'Worm bins rely on worms and mild microbes rather than hot-pile heating.',
        recommendedAction:
          currT !== null && currT > 25
            ? 'Move to a cooler shaded spot, pause feeding, and add damp shredded cardboard.'
            : currT !== null && currT < 15
              ? 'Move to a sheltered area or insulate the bin sides.'
              : 'Keep the bin in mild shade around 15–25°C.',
        expectedObservation: 'Worms remain active near the surface and castings form steadily.',
        followUpMonitoring: 'Check bin temperature if outdoor weather shifts sharply.',
        dataCited,
        disclaimer: DISCLAIMER_TEXT,
      };
    }

    const tempDropping = currT !== null && prevT !== null && currT < prevT - 2;
    return {
      question,
      pileName: pile.name,
      simpleExplanation:
        currT === null
          ? 'No thermometer reading was logged on your latest check, so I cannot confirm whether temperature dropped.'
          : tempDropping
            ? `Core temperature moved from ${prev!.temperatureReadings[0].value}°${prev!.temperatureReadings[0].unit} down to ${latest.temperatureReadings[0].value}°${latest.temperatureReadings[0].unit}.`
            : `Your latest reading is ${latest.temperatureReadings[0].value}°${latest.temperatureReadings[0].unit}. Cooling happens either when compost is entering curing, or when moisture/air/volume is running low.`,
      identifiedIssue:
        currT !== null && currT > 71
          ? 'Temperature is very high (>71°C).'
          : tempDropping
            ? 'Temperature decreased compared to the previous check.'
            : 'Cool or moderate temperature recorded.',
      possibleReason:
        latest.moistureLevel === 'very_dry' || latest.moistureLevel === 'a_little_dry'
          ? 'Your batch was marked dry — microbes slow down quickly without moisture.'
          : latest.appearance === 'dark_and_crumbly' || latest.appearance === 'some_pieces_remain'
            ? 'Much of the easy food has already broken down, so the pile may naturally be entering cooling/curing (note: cool temperature alone never proves readiness).'
            : 'Oxygen in the center may be used up, pile volume may be small, or outdoor weather may be cool.',
      recommendedAction:
        latest.moistureLevel === 'very_dry' || latest.moistureLevel === 'a_little_dry'
          ? 'Add water slowly while turning/mixing so it feels like a wrung-out sponge.'
          : pile.method === 'hot_pile' && latest.appearance !== 'dark_and_crumbly'
            ? 'Turn the outer edges into the center and check moisture; if it does not re-heat and looks uniform, let it cure.'
            : 'Track texture and smell alongside temperature over the next week.',
      expectedObservation:
        'If active breakdown remains, turning + moisture often warms a hot pile within 2–4 days; if finished materials are curing, it will stay near ambient temperature.',
      followUpMonitoring: 'Check center temperature again in 2–4 days at the same spot.',
      dataCited,
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 3. Too wet / moisture question
  if (q.includes('wet') || q.includes('dry') || q.includes('moist') || q.includes('water') || q.includes('soggy')) {
    const m = latest.moistureLevel;
    return {
      question,
      pileName: pile.name,
      simpleExplanation:
        m === 'not_checked'
          ? 'Moisture was not recorded on your latest check, so I cannot tell yet if it is too wet or dry.'
          : m === 'very_wet' || m === 'a_little_wet'
            ? `Yes — your last check recorded "${m.replace(/_/g, ' ')}", which is wetter than ideal.`
            : m === 'very_dry' || m === 'a_little_dry'
              ? `Actually, your last check recorded "${m.replace(/_/g, ' ')}" — it needs gentle moisture rather than drying out.`
              : 'No — your last check recorded "Damp, like a wrung-out sponge," which is right on target.',
      identifiedIssue:
        m === 'very_wet' || m === 'a_little_wet'
          ? 'Excess moisture.'
          : m === 'very_dry' || m === 'a_little_dry'
            ? 'Low moisture.'
            : m === 'not_checked'
              ? 'Moisture not recorded.'
              : 'Moisture is well balanced.',
      possibleReason:
        m === 'very_wet' || m === 'a_little_wet'
          ? 'Rain exposure, wet kitchen scraps, poor drainage, or too few absorbent dry browns.'
          : m === 'very_dry' || m === 'a_little_dry'
            ? 'Evaporation from heat/wind or mostly dry woody browns.'
            : 'Good balance of damp materials and dry browns.',
      recommendedAction:
        m === 'very_wet' || m === 'a_little_wet'
          ? 'Mix in dry leaves or shredded plain cardboard, improve airflow, and check drainage or cover.'
          : m === 'very_dry' || m === 'a_little_dry'
            ? 'Add water slowly while mixing, then re-test with the gloved squeeze test (do not soak).'
            : m === 'not_checked'
              ? 'Wear gloves, squeeze a handful, and log whether it crumbles, holds shape, or drips.'
              : 'Keep checking moisture weekly; cover during heavy rain if open.',
      expectedObservation:
        'After adjusting, a squeezed handful should hold together like a wrung-out sponge without freely dripping.',
      followUpMonitoring: 'Repeat the gloved squeeze test in 2–3 days.',
      dataCited,
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 4. When can I use it / ready question
  if (q.includes('when') || q.includes('use') || q.includes('ready') || q.includes('finish') || q.includes('mature')) {
    const r = analysis.readiness;
    return {
      question,
      pileName: pile.name,
      simpleExplanation:
        assessment.stage === 'possibly_ready'
          ? `Repeated checks suggest "${pile.name}" is possibly ready (${r.percentage ?? '—'}% estimated readiness) — dark, crumbly, and earthy across multiple checks.`
          : `Not yet — "${pile.name}" is currently estimated at "${analysis.simple.currentStageSimple}" (${r.percentage != null ? `${r.percentage}%` : 'not enough data'}). ${analysis.simple.estimatedCompletion || analysis.simple.estimatedCompletionNote}`,
      identifiedIssue:
        r.blockers.length > 0
          ? `What is still needed: ${r.blockers[0]}`
          : 'No major maturity blockers recorded.',
      possibleReason:
        assessment.stage === 'possibly_ready'
          ? 'Consistent maturity indicators persisted across repeated checks.'
          : 'Compost needs both stability (cooled, mild odor) and maturity (dark, crumbly texture repeated over time) before using on sensitive plants.',
      recommendedAction:
        assessment.stage === 'possibly_ready'
          ? 'Sift out coarse twigs if desired; for delicate seedlings or regulated/farm use, run a simple seed-germination test or lab verification.'
          : assessment.mainNextStep,
      expectedObservation:
        'Finished compost stays cool near outdoor air, smells earthy, looks dark and crumbly with few recognizable scraps, and stays that way across repeated checks.',
      followUpMonitoring:
        'Log follow-up checks several days apart until all maturity blockers are cleared.',
      dataCited: [
        ...dataCited,
        `Estimated readiness: ${r.percentage != null ? `${r.percentage}%` : 'Insufficient data'}`,
      ],
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 5. Slow decomposition / improve question
  if (q.includes('slow') || q.includes('improv') || q.includes('faster') || q.includes('stuck')) {
    const issues = analysis.parameters.filter(
      (p) => p.status === 'action_needed' || p.status === 'watch'
    );
    return {
      question,
      pileName: pile.name,
      simpleExplanation:
        issues.length > 0
          ? `Your recorded data shows ${issues.map((i) => i.name.toLowerCase()).join(' and ')} could be improved to help "${pile.name}" break down more smoothly.`
          : `No obvious moisture or odor problem is recorded on "${pile.name}". Breakdown speed also depends on piece size, batch volume, compost method (${pile.method.replace(/_/g, ' ')}), and outdoor season.`,
      identifiedIssue:
        issues.length > 0
          ? issues.map((i) => `${i.name}: ${i.valueDisplay}`).join(' · ')
          : 'No acute parameter issue recorded.',
      possibleReason:
        'Common reasons compost slows down are dryness, compacted low-oxygen layers, large unchopped pieces, too much woody carbon, small pile volume, or cold outdoor weather.',
      recommendedAction:
        issues.length > 0
          ? issues[0].recommendedAction
          : 'Chop new scraps into smaller pieces, maintain wrung-out sponge moisture, and keep roughly 2–3× browns to greens by volume.',
      expectedObservation:
        'Balanced moisture and chopped inputs typically lead to softer material and steadier breakdown over the next 1–2 weeks.',
      followUpMonitoring: 'Log a check in 3–5 days to compare moisture, smell, and texture.',
      dataCited,
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 6. What does this reading mean?
  if (q.includes('mean') || q.includes('reading') || q.includes('ph') || q.includes('number')) {
    const measured = analysis.parameters.filter((p) => p.status !== 'not_measured');
    const summaryParts = measured.map((p) => `${p.name} (${p.valueDisplay}): ${p.explanation}`);
    return {
      question,
      pileName: pile.name,
      simpleExplanation:
        summaryParts.length > 0
          ? summaryParts.slice(0, 3).join(' ')
          : 'Only minimal observations were recorded on your last check.',
      identifiedIssue:
        assessment.conflicts.length > 0
          ? assessment.conflicts[0]
          : `Current stage estimate: ${analysis.simple.currentStageSimple}.`,
      possibleReason:
        'Each reading is evaluated against method-specific reference ranges for your chosen compost system.',
      recommendedAction: assessment.mainNextStep,
      expectedObservation:
        'Switch to the Detailed view anytime to inspect every parameter’s reference range, trend, and why it matters.',
      followUpMonitoring: 'Keep recording the same spots and test kits so trends stay comparable.',
      dataCited,
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  // 7. Default: "Is my compost healthy?" / "What should I do today?"
  return {
    question,
    pileName: pile.name,
    simpleExplanation: `${analysis.simple.healthLabel}: ${analysis.simple.headline} (Current stage: ${analysis.simple.currentStageSimple}${analysis.readiness.percentage != null ? `, readiness ~${analysis.readiness.percentage}%` : ''}).`,
    identifiedIssue:
      assessment.conflicts.length > 0
        ? assessment.conflicts[0]
        : analysis.smartAlerts.length > 0
          ? analysis.smartAlerts[0].whatHappened
          : 'No urgent problems detected in your recorded checks.',
    possibleReason:
      assessment.conflicts.length > 0
        ? 'Some observations in your latest check point to different stages.'
        : analysis.smartAlerts.length > 0
          ? analysis.smartAlerts[0].whyImportant
          : 'Your recorded moisture, smell, and temperature fit your chosen compost method.',
    recommendedAction: assessment.mainNextStep,
    expectedObservation:
      analysis.dailyTasks.length > 0
        ? `Completing today’s priority task ("${analysis.dailyTasks[0].title}") should keep your batch moving smoothly toward the next stage.`
        : 'Conditions should stay steady and continue progressing gradually.',
    followUpMonitoring:
      'Log another check in 2–4 days (or after making any adjustment) so NSCT can track whether conditions improve.',
    dataCited,
    disclaimer: DISCLAIMER_TEXT,
  };
}
