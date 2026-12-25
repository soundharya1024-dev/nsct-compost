import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessPileStage,
  generateAlertsForPile,
  getPublishedRulesForMethod,
} from '../shared/stageEngine.js';
import { analyzeCompostBatch } from '../shared/analysisEngine.js';
import { answerCompostQuestion } from '../shared/assistantEngine.js';
import { INITIAL_GUIDANCE_RULES } from '../shared/defaultGuidance.js';
import { DISCLAIMER_TEXT } from '../shared/glossary.js';
import type {
  CheckRecord,
  GuidanceRule,
  Pile,
  SensorDevice,
  SensorReading,
} from '../shared/types.js';

const RULES: GuidanceRule[] = INITIAL_GUIDANCE_RULES.map((r, i) => ({
  ...r,
  id: `rule_${i}`,
  status: 'published',
  version: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
}));

function makePile(overrides: Partial<Pile> = {}): Pile {
  return {
    id: 'pile_1',
    siteId: 'site_1',
    name: 'Test Pile',
    method: 'hot_pile',
    startDate: '2024-01-01', // deliberately old (>2 years) to test age alone never means ready
    intendedUse: 'garden',
    materialsUsed: ['Dry leaves', 'Food scraps'],
    expectActiveHeating: true,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCheck(overrides: Partial<CheckRecord> = {}): CheckRecord {
  return {
    id: `chk_${Math.random()}`,
    pileId: 'pile_1',
    observedAt: '2026-12-20T10:00:00.000Z',
    source: 'manual',
    temperatureReadings: [],
    temperatureDescriptive: 'unknown',
    moistureLevel: 'not_checked',
    moistureMeterPercent: null,
    phTestMethod: 'not_tested',
    phValue: null,
    smell: 'not_checked',
    appearance: '',
    appearancePhotoUrls: [],
    lastTurned: 'unknown',
    structure: 'unknown',
    drainage: 'unknown',
    greensAdded: [],
    brownsAdded: [],
    largePiecesChopped: 'unknown',
    pests: [],
    isEdited: false,
    editCount: 0,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

describe('Compost Coach Stage Engine & Method Rules', () => {
  it('never calls compost ready based on age alone', () => {
    const pile = makePile({ startDate: '2022-01-01' });
    const result = assessPileStage({ pile, checks: [], rules: RULES });
    assert.equal(result.stage, 'mixed_or_insufficient');
    assert.equal(result.disclaimer, DISCLAIMER_TEXT);
  });

  it('never calls compost ready from a single cool temperature reading', () => {
    const pile = makePile({ method: 'hot_pile' });
    const check = makeCheck({
      temperatureReadings: [{ id: 't1', value: 16, unit: 'C', location: 'center' }],
    });
    const result = assessPileStage({ pile, checks: [check], rules: RULES });
    assert.equal(result.stage, 'mixed_or_insufficient');
    assert.ok(result.summary.toLowerCase().includes('cool'));
    assert.ok(result.attentionFlags.some((f) => f.code === 'hot_pile_low_activity'));
  });

  it('never calls compost ready from a single pH reading and never suggests lime/sulfur', () => {
    const pile = makePile({ method: 'bin' });
    const check = makeCheck({
      phTestMethod: 'digital_meter',
      phValue: 4.9,
      phKitName: 'Pocket pH',
    });
    const result = assessPileStage({ pile, checks: [check], rules: RULES });
    assert.equal(result.stage, 'mixed_or_insufficient');
    assert.ok(result.attentionFlags.some((f) => f.code === 'ph_unusual'));
    const allText = [result.summary, result.mainNextStep, ...result.additionalSuggestions].join(' ');
    assert.ok(allText.toLowerCase().includes('do not add lime'));
  });

  it('keeps hot-pile temperature rules strictly away from worm bins and passive piles', () => {
    const wormRules = getPublishedRulesForMethod(RULES, 'worm_bin');
    assert.ok(wormRules.some((r) => r.slug === 'worm-bin-preferred-temp'));
    assert.ok(!wormRules.some((r) => r.slug.startsWith('hot-pile-')));

    const passiveRules = getPublishedRulesForMethod(RULES, 'passive_pile');
    assert.ok(!passiveRules.some((r) => r.slug.startsWith('hot-pile-')));

    // Worm bin at 29°C flags too warm for worms, NOT hot pile range
    const wormPile = makePile({ method: 'worm_bin', expectActiveHeating: false });
    const warmWormCheck = makeCheck({
      temperatureReadings: [{ id: 't1', value: 29, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'some_pieces_remain',
    });
    const wormResult = assessPileStage({ pile: wormPile, checks: [warmWormCheck], rules: RULES });
    assert.ok(wormResult.attentionFlags.some((f) => f.code === 'worm_bin_too_warm'));
    assert.ok(!wormResult.guidanceApplied.some((g) => g.slug.startsWith('hot-pile-')));

    // Passive pile at 12°C does NOT trigger hot_pile_low_activity
    const passivePile = makePile({ method: 'passive_pile', expectActiveHeating: false });
    const coolPassiveCheck = makeCheck({
      temperatureReadings: [{ id: 't1', value: 12, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'some_pieces_remain',
    });
    const passiveResult = assessPileStage({
      pile: passivePile,
      checks: [coolPassiveCheck],
      rules: RULES,
    });
    assert.ok(!passiveResult.attentionFlags.some((f) => f.code === 'hot_pile_low_activity'));
  });

  it('flags hot pile above 71°C (160°F) for user attention', () => {
    const pile = makePile({ method: 'hot_pile' });
    const check = makeCheck({
      temperatureReadings: [{ id: 't1', value: 165, unit: 'F', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'many_original_pieces',
    });
    const result = assessPileStage({ pile, checks: [check], rules: RULES });
    assert.ok(result.attentionFlags.some((f) => f.code === 'hot_pile_overheating'));
    assert.ok(result.keyObservationsUsed.some((k) => k.includes('165°F')));
  });

  it('produces mixed signs when observations disagree', () => {
    const pile = makePile({ method: 'hot_pile' });
    const conflictingCheck = makeCheck({
      appearance: 'dark_and_crumbly',
      smell: 'rotten',
      moistureLevel: 'damp',
      temperatureReadings: [{ id: 't1', value: 55, unit: 'C', location: 'center' }],
    });
    const result = assessPileStage({ pile, checks: [conflictingCheck], rules: RULES });
    assert.equal(result.stage, 'mixed_or_insufficient');
    assert.ok(result.conflicts.length >= 2);
  });

  it('requires repeated checks across time before estimating possibly_ready', () => {
    const pile = makePile({ method: 'bin' });
    const firstMatureCheck = makeCheck({
      observedAt: '2026-12-15T10:00:00.000Z',
      appearance: 'dark_and_crumbly',
      smell: 'earthy',
      moistureLevel: 'damp',
      temperatureReadings: [{ id: 't1', value: 19, unit: 'C', location: 'center' }],
    });

    // Only 1 check -> must NOT be possibly_ready yet
    const singleResult = assessPileStage({
      pile,
      checks: [firstMatureCheck],
      rules: RULES,
    });
    assert.equal(singleResult.stage, 'cooling_or_curing');

    // Second mature check days later -> now possibly_ready
    const secondMatureCheck = makeCheck({
      observedAt: '2026-12-20T10:00:00.000Z',
      appearance: 'dark_and_crumbly',
      smell: 'earthy',
      moistureLevel: 'damp',
      temperatureReadings: [{ id: 't2', value: 18, unit: 'C', location: 'center' }],
    });
    const repeatedResult = assessPileStage({
      pile,
      checks: [secondMatureCheck, firstMatureCheck],
      rules: RULES,
    });
    assert.equal(repeatedResult.stage, 'possibly_ready');
    assert.equal(repeatedResult.confidence, 'high');
    assert.equal(repeatedResult.disclaimer, DISCLAIMER_TEXT);
  });

  it('never guesses numeric pH from strip color and never triggers alerts from stale sensors', () => {
    const pile = makePile({ method: 'hot_pile' });
    const colorOnlyCheck = makeCheck({
      phTestMethod: 'test_strips',
      phValue: null,
      phKitColorLabel: 'Light green',
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'some_pieces_remain',
    });
    const res = assessPileStage({ pile, checks: [colorOnlyCheck], rules: RULES });
    assert.ok(
      res.keyObservationsUsed.some((k) => k.includes('Light green') && k.includes('no numeric'))
    );

    // Stale sensor reading of 85°C must NOT trigger overheating alert
    const staleSensor: SensorReading = {
      id: 'sr_1',
      sensorDeviceId: 'sen_1',
      pileId: pile.id,
      deviceName: 'Old Probe',
      deviceModel: 'PT100',
      sensorType: 'temperature_probe',
      metric: 'temperature',
      value: 85,
      unit: '°C',
      recordedAt: '2026-12-01T00:00:00.000Z',
      probeLocation: 'center',
      connectionStatus: 'connected',
      dataQuality: 'good',
      isStale: true,
      staleReason: 'Older than 6h',
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const alertsFromStale = generateAlertsForPile({
      pile,
      checks: [colorOnlyCheck],
      reminders: [],
      rules: RULES,
      sensorReadings: [staleSensor],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.equal(
      alertsFromStale.some((a) => a.fingerprint.includes('hot_pile_overheating')),
      false
    );

    // Fresh connected sensor reading of 76°C DOES trigger attention alert, and acknowledging suppresses repeat
    const freshHotSensor: SensorReading = {
      ...staleSensor,
      id: 'sr_2',
      value: 76,
      isStale: false,
      staleReason: undefined,
      recordedAt: new Date().toISOString(),
    };
    const alertsFromFresh = generateAlertsForPile({
      pile,
      checks: [colorOnlyCheck],
      reminders: [],
      rules: RULES,
      sensorReadings: [freshHotSensor],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.equal(
      alertsFromFresh.some((a) => a.fingerprint === `${pile.id}:hot_pile_overheating`),
      true
    );

    const suppressed = generateAlertsForPile({
      pile,
      checks: [colorOnlyCheck],
      reminders: [],
      rules: RULES,
      sensorReadings: [freshHotSensor],
      acknowledgedFingerprints: new Set([`${pile.id}:hot_pile_overheating`]),
      allowRepeatAlerts: false,
    });
    assert.equal(suppressed.length, 0);
  });

  it('computes transparent readiness, 9-parameter analysis, method-specific journey, smart alerts, and data-grounded assistant answers', () => {
    // 1. Missing readings: readiness must be null (never fabricated) and assistant refuses to guess
    const emptyPile = makePile({ method: 'hot_pile', name: 'Empty Bay' });
    const { assessment: emptyAssess, analysis: emptyAnalysis } = analyzeCompostBatch({
      pile: emptyPile,
      checks: [],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.equal(emptyAnalysis.readiness.percentage, null);
    assert.equal(emptyAnalysis.parameters.length, 9);
    assert.equal(emptyAnalysis.journey.steps.length, 6); // Includes Heating for hot_pile
    assert.ok(emptyAnalysis.journey.steps.some((s) => s.key === 'heating'));

    const emptyAns = answerCompostQuestion({
      question: 'Is my compost healthy?',
      pile: emptyPile,
      checks: [],
      assessment: emptyAssess,
      analysis: emptyAnalysis,
    });
    assert.ok(emptyAns.dataCited.includes('0 checks recorded'));
    assert.equal(emptyAns.disclaimer, DISCLAIMER_TEXT);

    // 2. Worm bin omits Heating stage from journey and uses 15-25°C reference
    const wormPile = makePile({ method: 'worm_bin', name: 'Office Worms', expectActiveHeating: false });
    const wormCheck = makeCheck({
      pileId: wormPile.id,
      temperatureReadings: [{ id: 'wt1', value: 21, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'some_pieces_remain',
    });
    const { analysis: wormAnalysis } = analyzeCompostBatch({
      pile: wormPile,
      checks: [wormCheck],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.equal(wormAnalysis.journey.steps.length, 4);
    assert.equal(wormAnalysis.journey.steps.some((s) => s.key === 'heating'), false);
    assert.equal(wormAnalysis.simple.healthStatus, 'healthy');

    // 3. Conflicting observations cap readiness <= 50% and list blockers
    const conflictCheck = makeCheck({
      appearance: 'dark_and_crumbly',
      smell: 'rotten',
      moistureLevel: 'very_wet',
      temperatureReadings: [{ id: 'ct1', value: 58, unit: 'C', location: 'center' }],
      oxygenPercent: 3.5,
      cnRatio: 16,
      cnRatioSource: 'measured',
      ecMsCm: 5.2,
      organicMatterPercent: 45,
    });
    const disconnectedSensor: SensorDevice = {
      id: 's_disc',
      pileId: emptyPile.id,
      name: 'Core Probe',
      model: 'DS18B20',
      sensorType: 'temperature_probe',
      probeLocation: 'center',
      connectionStatus: 'disconnected',
      staleAfterHours: 6,
      accuracyReviewed: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    };
    const invalidReading: SensorReading = {
      id: 'sr_bad',
      sensorDeviceId: 's_disc',
      pileId: emptyPile.id,
      deviceName: 'Core Probe',
      deviceModel: 'DS18B20',
      sensorType: 'temperature_probe',
      metric: 'temperature',
      value: 199,
      unit: '°C',
      recordedAt: new Date().toISOString(),
      probeLocation: 'center',
      connectionStatus: 'connected',
      dataQuality: 'invalid',
      isStale: false,
      createdAt: new Date().toISOString(),
    };
    const { assessment: conflictAssess, analysis: conflictAnalysis } = analyzeCompostBatch({
      pile: emptyPile,
      checks: [conflictCheck],
      sensors: [disconnectedSensor],
      sensorReadings: [invalidReading],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.ok(conflictAnalysis.readiness.percentage !== null && conflictAnalysis.readiness.percentage <= 50);
    assert.ok(conflictAnalysis.readiness.blockers.length >= 1);
    assert.ok(conflictAnalysis.smartAlerts.some((a) => a.category === 'sensor' && a.title.includes('disconnected')));
    assert.ok(conflictAnalysis.smartAlerts.some((a) => a.category === 'sensor' && a.title.includes('Invalid')));
    assert.ok(conflictAnalysis.smartAlerts.some((a) => a.category === 'aeration' && a.whatHappened.includes('3.5%')));
    for (const alert of conflictAnalysis.smartAlerts) {
      assert.ok(alert.whatHappened.length > 5);
      assert.ok(alert.whyImportant.length > 5);
      assert.ok(alert.whatToDo.length > 5);
      assert.ok(['Low', 'Medium', 'High'].includes(alert.urgency));
    }

    // Assistant answers grounded in real rotten/wet data
    const smellAns = answerCompostQuestion({
      question: 'Why is my compost smelling?',
      pile: emptyPile,
      checks: [conflictCheck],
      assessment: conflictAssess,
      analysis: conflictAnalysis,
    });
    assert.ok(smellAns.simpleExplanation.toLowerCase().includes('rotten'));
    assert.ok(smellAns.recommendedAction.toLowerCase().includes('dry'));
    assert.ok(smellAns.followUpMonitoring.length > 5);

    // 4. Repeated maturity checks produce high readiness score (>= 80%)
    const m1 = makeCheck({
      observedAt: '2026-12-10T10:00:00.000Z',
      temperatureReadings: [{ id: 'm1', value: 19, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'dark_and_crumbly',
      phTestMethod: 'digital_meter',
      phValue: 7.1,
    });
    const m2 = makeCheck({
      observedAt: '2026-12-18T10:00:00.000Z',
      temperatureReadings: [{ id: 'm2', value: 18, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'dark_and_crumbly',
      phTestMethod: 'digital_meter',
      phValue: 7.0,
    });
    const binPile = makePile({ method: 'bin', name: 'Curing Bin' });
    const { analysis: matureAnalysis } = analyzeCompostBatch({
      pile: binPile,
      checks: [m2, m1],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.ok(matureAnalysis.readiness.percentage !== null && matureAnalysis.readiness.percentage >= 80);
    assert.ok(matureAnalysis.readiness.safetyNotice.toLowerCase().includes('never'));

    // 5. Multi-factor Days-to-Ready responds precisely to temperature, moisture, smell & turning
    const optimalHotCheck = makeCheck({
      temperatureReadings: [{ id: 'opt_t', value: 58, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'some_pieces_remain',
      lastTurned: 'today',
    });
    const slowDryHotCheck = makeCheck({
      temperatureReadings: [{ id: 'dry_t', value: 16, unit: 'C', location: 'center' }],
      moistureLevel: 'very_dry',
      smell: 'sour',
      appearance: 'some_pieces_remain',
      lastTurned: 'never',
    });
    const hotBatch = makePile({ method: 'hot_pile', name: 'Speed Comparison Pile' });
    const { analysis: fastAnalysis } = analyzeCompostBatch({
      pile: hotBatch,
      checks: [optimalHotCheck],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    const { analysis: slowAnalysis } = analyzeCompostBatch({
      pile: hotBatch,
      checks: [slowDryHotCheck],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.ok(fastAnalysis.simple.estimatedDaysMax !== null && slowAnalysis.simple.estimatedDaysMin !== null);
    assert.ok(
      fastAnalysis.simple.estimatedDaysMax! < slowAnalysis.simple.estimatedDaysMin!,
      `Expected optimal hot pile (${fastAnalysis.simple.estimatedDaysRemainingRange}) to finish faster than cold dry pile (${slowAnalysis.simple.estimatedDaysRemainingRange})`
    );
    assert.ok(fastAnalysis.simple.daysCalculationBreakdown.length >= 4);
    assert.ok(fastAnalysis.simple.estimatedReadyDateRange);
    assert.ok(fastAnalysis.simple.activeDaysRange && fastAnalysis.simple.curingDaysRange);
    assert.ok(slowAnalysis.simple.speedUpTip && slowAnalysis.simple.speedUpTip.includes('save'));

    // 6. Compost science factors: chopped balanced scraps vs unchopped wood chips, and potting_mix curing buffer
    const choppedBalanced = makeCheck({
      temperatureReadings: [{ id: 'ch_t', value: 58, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'many_original_pieces',
      largePiecesChopped: 'yes',
      greensAdded: ['Fruit and vegetable scraps'],
      brownsAdded: ['Dry leaves'],
    });
    const woodyUnchopped = makeCheck({
      temperatureReadings: [{ id: 'wd_t', value: 58, unit: 'C', location: 'center' }],
      moistureLevel: 'damp',
      smell: 'earthy',
      appearance: 'many_original_pieces',
      largePiecesChopped: 'no',
      brownsAdded: ['Untreated wood chips'],
    });
    const landscapingPile = makePile({ method: 'hot_pile', intendedUse: 'landscaping' });
    const pottingPile = makePile({ method: 'hot_pile', intendedUse: 'potting_mix' });
    const { analysis: choppedRes } = analyzeCompostBatch({
      pile: landscapingPile,
      checks: [choppedBalanced],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    const { analysis: woodyPottingRes } = analyzeCompostBatch({
      pile: pottingPile,
      checks: [woodyUnchopped],
      sensors: [],
      sensorReadings: [],
      reminders: [],
      rules: RULES,
      taskCompletions: [],
      acknowledgedFingerprints: new Set(),
      allowRepeatAlerts: false,
    });
    assert.ok(
      choppedRes.simple.estimatedDaysMax! < woodyPottingRes.simple.estimatedDaysMin!,
      `Expected chopped landscaping pile (${choppedRes.simple.estimatedDaysRemainingRange}) to finish much faster than unchopped wood-chip potting mix (${woodyPottingRes.simple.estimatedDaysRemainingRange})`
    );
  });
});
