export type CompostMethod =
  | 'hot_pile'
  | 'passive_pile'
  | 'bin'
  | 'tumbler'
  | 'worm_bin'
  | 'in_vessel'
  | 'windrow'
  | 'other'
  | 'not_sure';

export const COMPOST_METHODS: {
  value: CompostMethod;
  label: string;
  shortLabel: string;
  description: string;
  expectsActiveHeating: boolean;
}[] = [
  {
    value: 'hot_pile',
    label: 'Hot pile',
    shortLabel: 'Hot pile',
    description:
      'Built large enough (often ~1 m³ / 3×3×3 ft) and balanced so microbes generate noticeable heat.',
    expectsActiveHeating: true,
  },
  {
    value: 'passive_pile',
    label: 'Passive pile',
    shortLabel: 'Passive pile',
    description:
      'Cold or slow pile added to over time with minimal turning. Stays closer to outdoor air temperature.',
    expectsActiveHeating: false,
  },
  {
    value: 'bin',
    label: 'Bin',
    shortLabel: 'Bin',
    description:
      'Enclosed or slatted backyard bin. May stay cool or heat moderately depending on size, mix, and airflow.',
    expectsActiveHeating: false,
  },
  {
    value: 'tumbler',
    label: 'Tumbler',
    shortLabel: 'Tumbler',
    description:
      'Rotating drum composters. Easy to aerate; smaller chambers may heat briefly or stay warm rather than very hot.',
    expectsActiveHeating: false,
  },
  {
    value: 'worm_bin',
    label: 'Worm bin',
    shortLabel: 'Worm bin',
    description:
      'Vermicomposting system using composting worms. Needs moderate temperatures — never hot-pile heat.',
    expectsActiveHeating: false,
  },
  {
    value: 'in_vessel',
    label: 'In-vessel',
    shortLabel: 'In-vessel',
    description:
      'Enclosed drum, silo, or controlled chamber with managed aeration and active thermophilic heating.',
    expectsActiveHeating: true,
  },
  {
    value: 'windrow',
    label: 'Windrow',
    shortLabel: 'Windrow',
    description:
      'Long, turned outdoor rows used on farms or facilities with active heating and mechanical or manual turning.',
    expectsActiveHeating: true,
  },
  {
    value: 'other',
    label: 'Other',
    shortLabel: 'Other',
    description:
      'Trench, bokashi pre-ferment, aerated static pile, or custom system. Check system-specific guidance.',
    expectsActiveHeating: false,
  },
  {
    value: 'not_sure',
    label: 'Not sure',
    shortLabel: 'Not sure',
    description:
      'Not sure which system you have yet. NSCT will avoid strict heat targets until your method is known.',
    expectsActiveHeating: false,
  },
];

export type IntendedUse =
  | 'garden'
  | 'landscaping'
  | 'farm'
  | 'potting_mix'
  | 'commercial_use'
  | 'other';

export type TemperatureUnit = 'C' | 'F';
export type TemperatureLocation =
  | 'center'
  | 'edge'
  | 'top'
  | 'bottom'
  | 'multiple_places'
  | 'not_sure'
  | 'custom';
export type TemperatureDescriptive = 'unknown' | 'cool' | 'warm' | 'hot';

export interface TemperatureReading {
  id: string;
  value: number;
  unit: TemperatureUnit;
  location: TemperatureLocation;
  customLocation?: string;
  thermometerDevice?: string;
  probeDepth?: string;
}

export type MoistureLevel =
  | 'very_dry'
  | 'a_little_dry'
  | 'damp'
  | 'a_little_wet'
  | 'very_wet'
  | 'not_checked';

export type MoistureMeterMethod =
  | 'handheld_probe'
  | 'capacitive_sensor'
  | 'oven_dry'
  | 'other';

export type PhTestMethod =
  | 'not_tested'
  | 'test_strips'
  | 'digital_meter'
  | 'liquid_drop_kit'
  | 'slurry_meter'
  | 'lab_test'
  | 'other';

export type SmellOption =
  | 'not_checked'
  | 'earthy'
  | 'no_strong_smell'
  | 'sour'
  | 'rotten'
  | 'ammonia_like'
  | 'other';

export type AppearanceOption =
  | 'not_sure'
  | 'mostly_fresh_scraps'
  | 'many_original_pieces'
  | 'some_pieces_remain'
  | 'dark_and_crumbly'
  | 'compact_or_clumpy';

export type LastTurnedOption =
  | 'unknown'
  | 'today'
  | 'within_week'
  | 'over_week_ago'
  | 'never'
  | 'not_normally_turned';

export type StructureOption = 'unknown' | 'loose' | 'compact';

export type DrainageOption =
  | 'unknown'
  | 'none'
  | 'some_liquid'
  | 'lots_of_liquid';

export type PestOption = 'no_pests' | 'flies' | 'rodents' | 'other';

export type ChoppedOption = 'unknown' | 'yes' | 'partially' | 'no';

export type PileSizeOption = 'unknown' | 'small' | 'medium' | 'large';

export type AmbientWeatherOption = 'unknown' | 'warm' | 'mild' | 'cold';

export type BrownsToGreensRatioOption =
  | 'unknown'
  | 'too_many_greens'
  | 'equal_1_to_1'
  | 'balanced_2_to_3'
  | 'too_many_browns';

export type CoverStatusOption = 'unknown' | 'covered' | 'open_exposed';

export type BiologicalSignOption =
  | 'steam_rising'
  | 'white_fungi'
  | 'earthworms_present'
  | 'bsf_larvae'
  | 'mold_pockets'
  | 'none_noticed';

export type EntrySource = 'manual' | 'sensor';

export type ShareRole = 'owner' | 'editor' | 'viewer';

export type CompostStage =
  | 'starting'
  | 'active'
  | 'cooling_or_curing'
  | 'possibly_ready'
  | 'mixed_or_insufficient';

export type ConfidenceLevel = 'low' | 'medium' | 'high';

export type ActionType =
  | 'added_water'
  | 'added_dry_material'
  | 'turned_or_mixed'
  | 'added_new_material'
  | 'covered_or_uncovered'
  | 'removed_unwanted_material'
  | 'other';

export type SensorType =
  | 'temperature_probe'
  | 'moisture_sensor'
  | 'ambient_temp_humidity'
  | 'other_reviewed';

export type SensorConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'low_battery'
  | 'calibration_due';

export type SensorDataQuality = 'good' | 'suspect' | 'invalid';

export type GuidanceCategory =
  | 'temperature'
  | 'moisture'
  | 'ph'
  | 'materials'
  | 'maturity'
  | 'pests'
  | 'safety';

export type GuidanceStatus = 'draft' | 'pending_review' | 'published' | 'archived';

export interface User {
  id: string;
  email: string;
  displayName: string;
  isGuest: boolean;
  isAdmin: boolean;
  preferredTempUnit: TemperatureUnit;
  allowRepeatAlerts: boolean;
  createdAt: string;
}

export interface SiteShare {
  id: string;
  siteId: string;
  memberEmail: string;
  memberName: string;
  role: ShareRole;
  createdAt: string;
}

export interface Site {
  id: string;
  ownerId: string;
  name: string;
  location?: string;
  timeZone: string;
  notes?: string;
  isPrivate: boolean;
  role: ShareRole;
  shares: SiteShare[];
  createdAt: string;
  updatedAt: string;
}

export interface Pile {
  id: string;
  siteId: string;
  name: string;
  method: CompostMethod;
  methodChangedAt?: string;
  startDate: string;
  intendedUse: IntendedUse;
  dimensionsOrVolume?: string;
  materialsUsed: string[];
  notes?: string;
  coverPhotoUrl?: string;
  expectActiveHeating?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CheckRecord {
  id: string;
  pileId: string;
  observedAt: string;
  source: EntrySource;
  sensorDeviceId?: string;
  sensorDeviceName?: string;
  sensorDeviceModel?: string;
  sensorReadingQuality?: SensorDataQuality;
  sensorIsStale?: boolean;

  // Temperature
  temperatureReadings: TemperatureReading[];
  temperatureDescriptive: TemperatureDescriptive;

  // Moisture
  moistureLevel: MoistureLevel;
  moistureMeterPercent?: number | null;
  moistureMeterDevice?: string;
  moistureMeterMethod?: MoistureMeterMethod | '';

  // pH
  phTestMethod: PhTestMethod;
  phValue?: number | null;
  phKitName?: string;
  phKitColorLabel?: string;
  phPhotoUrl?: string;

  // Smell
  smell: SmellOption;
  smellNotes?: string;

  // Appearance & texture
  appearance?: AppearanceOption | '';
  appearancePhotoUrls: string[];

  // Airflow & turning
  lastTurned: LastTurnedOption;
  structure: StructureOption;
  drainage: DrainageOption;

  // Materials
  greensAdded: string[];
  brownsAdded: string[];
  materialsVolumeNote?: string;
  largePiecesChopped: ChoppedOption;

  // Pests
  pests: PestOption[];
  pestNotes?: string;

  // Optional scientific / advanced parameters (Phase 3 + Deep Compost Science)
  cnRatio?: number | null;
  cnRatioSource?: 'measured' | 'estimated' | '';
  oxygenPercent?: number | null;
  ecMsCm?: number | null;
  organicMatterPercent?: number | null;
  pileSize?: PileSizeOption;
  ambientWeather?: AmbientWeatherOption;
  brownsToGreensRatio?: BrownsToGreensRatioOption;
  coverStatus?: CoverStatusOption;
  biologicalSigns?: BiologicalSignOption[];

  // General
  notes?: string;
  isEdited: boolean;
  editCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ActionRecord {
  id: string;
  pileId: string;
  actionType: ActionType;
  performedAt: string;
  amount?: string;
  notes?: string;
  isEdited: boolean;
  editCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SensorDevice {
  id: string;
  pileId: string;
  name: string;
  model: string;
  sensorType: SensorType;
  probeLocation: TemperatureLocation;
  customLocation?: string;
  probeDepth?: string;
  calibrationDate?: string;
  batteryPercent?: number | null;
  connectionStatus: SensorConnectionStatus;
  staleAfterHours: number;
  accuracyReviewed: boolean;
  reviewNotes?: string;
  apiKeyPrefix?: string;
  lastReadingAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SensorReading {
  id: string;
  sensorDeviceId: string;
  pileId: string;
  deviceName: string;
  deviceModel: string;
  sensorType: SensorType;
  metric: 'temperature' | 'moisture_percent' | 'ambient_temperature' | 'ambient_humidity';
  value: number;
  unit: string;
  recordedAt: string;
  probeLocation: TemperatureLocation;
  customLocation?: string;
  probeDepth?: string;
  calibrationDate?: string;
  batteryPercent?: number | null;
  connectionStatus: SensorConnectionStatus;
  dataQuality: SensorDataQuality;
  isStale: boolean;
  staleReason?: string;
  createdAt: string;
}

export interface Reminder {
  id: string;
  pileId: string;
  pileName?: string;
  focus: 'general_check' | 'temperature' | 'moisture' | 'smell' | 'appearance';
  title: string;
  cadenceDays: number;
  nextDueAt: string;
  enabled: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AlertItem {
  id: string;
  fingerprint: string;
  pileId: string;
  pileName: string;
  severity: 'info' | 'attention' | 'caution';
  title: string;
  reason: string;
  suggestedAction: string;
  sourceNote?: string;
  createdAt: string;
  acknowledgedAt?: string | null;
}

export interface GuidanceRule {
  id: string;
  slug: string;
  title: string;
  category: GuidanceCategory;
  applicableMethods: CompostMethod[];
  minValue?: number | null;
  maxValue?: number | null;
  unit?: string | null;
  secondaryMin?: number | null;
  secondaryMax?: number | null;
  secondaryUnit?: string | null;
  summary: string;
  plainLanguageCaveat: string;
  sourceTitle: string;
  sourceUrl: string;
  sourcePublishedOrReviewedDate: string;
  status: GuidanceStatus;
  version: number;
  pendingDraft?: GuidanceDraft | null;
  updatedAt: string;
}

export interface GuidanceDraft {
  id: string;
  ruleId: string;
  proposedData: {
    title: string;
    category: GuidanceCategory;
    applicableMethods: CompostMethod[];
    minValue?: number | null;
    maxValue?: number | null;
    unit?: string | null;
    secondaryMin?: number | null;
    secondaryMax?: number | null;
    secondaryUnit?: string | null;
    summary: string;
    plainLanguageCaveat: string;
    sourceTitle: string;
    sourceUrl: string;
    sourcePublishedOrReviewedDate: string;
  };
  changeSummary: string;
  submittedBy: string;
  status: 'draft' | 'pending_review' | 'approved' | 'rejected';
  reviewerNotes?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface GuidanceRevision {
  id: string;
  ruleId: string;
  version: number;
  changeSummary: string;
  changedBy: string;
  approvedBy?: string;
  snapshotJson: string;
  createdAt: string;
}

export interface AppliedGuidanceCitation {
  ruleId: string;
  slug: string;
  title: string;
  rangeLabel?: string;
  caveat: string;
  sourceTitle: string;
  sourceUrl: string;
  sourceDate: string;
  version: number;
}

export interface StageAssessment {
  stage: CompostStage;
  stageLabel: string;
  confidence: ConfidenceLevel;
  confidenceReason: string;
  summary: string;
  keyObservationsUsed: string[];
  missingInformation: string[];
  conflicts: string[];
  mainNextStep: string;
  additionalSuggestions: string[];
  disclaimer: string;
  safetyNote: string;
  guidanceApplied: AppliedGuidanceCitation[];
  attentionFlags: {
    code: string;
    severity: 'info' | 'attention' | 'caution';
    title: string;
    reason: string;
    suggestion: string;
    sourceCitation?: string;
  }[];
}

// --- PHASES 2–9: 3-LEVEL UX, SCIENTIFIC ANALYSIS, READINESS, JOURNEY, ASSISTANT, TASKS, SMART ALERTS ---

export type ParameterStatus = 'good' | 'watch' | 'action_needed' | 'not_measured' | 'invalid';
export type ParameterTrend = 'improving' | 'stable' | 'declining' | 'insufficient_data';
export type ValueProvenance = 'measured' | 'estimated' | 'calculated' | 'missing';

export interface ParameterAnalysis {
  key: string;
  name: string;
  valueDisplay: string;
  rawValue?: number | string | null;
  unit: string;
  provenance: ValueProvenance;
  referenceRange: string;
  isValid: boolean;
  inRange: boolean | null;
  suitableForStage: boolean | null;
  status: ParameterStatus;
  trend: ParameterTrend;
  trendNote: string;
  requiresImmediateAction: boolean;
  explanation: string;
  whyItMatters: string;
  recommendedAction: string;
  sourceCitation?: string;
}

export interface ReadinessFactor {
  key: string;
  label: string;
  category: 'stability' | 'maturity';
  status: 'met' | 'partial' | 'unmet' | 'missing';
  pointsEarned: number;
  maxPoints: number;
  valueSummary: string;
  formulaNote: string;
}

export interface ReadinessScore {
  percentage: number | null;
  label: string;
  stabilityScore: number;
  stabilityMax: number;
  maturityScore: number;
  maturityMax: number;
  confidence: ConfidenceLevel;
  confidenceReason: string;
  measuredCoveragePercent: number;
  factors: ReadinessFactor[];
  blockers: string[];
  safetyNotice: string;
}

export interface JourneyStageStep {
  key: string;
  title: string;
  status: 'completed' | 'current' | 'upcoming';
  whatIsHappening: string;
  whatToDo: string;
  conditionsToProgress: string;
}

export interface CompostingJourney {
  methodLabel: string;
  steps: JourneyStageStep[];
  currentStepIndex: number;
  progressPercent: number;
  timelineNote: string;
}

export interface SimpleViewSummary {
  healthStatus: 'healthy' | 'needs_attention' | 'needs_recheck' | 'starting';
  healthLabel: string;
  headline: string;
  actionRequired: boolean;
  readinessLabel: string;
  currentStageSimple: string;
  keyIndicators: Array<{
    label: string;
    status: 'Good' | 'Needs attention' | 'Not checked';
    tone: 'good' | 'warn' | 'neutral';
    detail: string;
  }>;
  qualitySigns: Array<{
    label: string;
    reading: string;
    verdict: 'Good' | 'Watch' | 'Needs action' | 'Not checked';
    tone: 'good' | 'warn' | 'caution' | 'neutral';
    reason: string;
  }>;
  nextAction: string;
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
  daysCalculationBreakdown: Array<{
    factor: string;
    impact: string;
    effect: 'faster' | 'slower' | 'neutral';
    note: string;
  }>;
  intendedUseGuidance: string;
}

export interface SmartAlertItem extends AlertItem {
  whatHappened: string;
  whyImportant: string;
  whatToDo: string;
  urgency: 'Low' | 'Medium' | 'High';
  category: 'temperature' | 'moisture' | 'ph' | 'aeration' | 'progress' | 'sensor' | 'reminder';
}

export interface DailyTaskItem {
  id: string;
  taskKey: string;
  pileId: string;
  pileName: string;
  title: string;
  reason: string;
  priority: 'high' | 'normal';
  completedToday: boolean;
  completedAt?: string | null;
}

export interface TaskCompletionRecord {
  id: string;
  pileId: string;
  pileName?: string;
  taskKey: string;
  taskTitle: string;
  completedAt: string;
  notes?: string;
}

export interface AlertHistoryRecord {
  id: string;
  pileId: string;
  pileName?: string;
  fingerprint: string;
  title: string;
  urgency: 'Low' | 'Medium' | 'High';
  whatHappened: string;
  recordedAt: string;
  acknowledgedAt?: string | null;
}

export interface AssistantAnswer {
  question: string;
  pileName: string;
  simpleExplanation: string;
  identifiedIssue: string;
  possibleReason: string;
  recommendedAction: string;
  expectedObservation: string;
  followUpMonitoring: string;
  dataCited: string[];
  disclaimer: string;
}

export interface BatchAnalysis {
  simple: SimpleViewSummary;
  parameters: ParameterAnalysis[];
  readiness: ReadinessScore;
  journey: CompostingJourney;
  smartAlerts: SmartAlertItem[];
  dailyTasks: DailyTaskItem[];
  healthHistory: Array<{
    date: string;
    healthScore: number;
    healthLabel: string;
    tempC: number | null;
    stageLabel: string;
  }>;
  formulasUsed: Array<{
    name: string;
    formula: string;
    note: string;
  }>;
}
