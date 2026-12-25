import type { CompostMethod, TemperatureReading, TemperatureUnit } from './types.js';

export const VALID_METHODS: CompostMethod[] = [
  'hot_pile',
  'passive_pile',
  'bin',
  'tumbler',
  'worm_bin',
  'in_vessel',
  'windrow',
  'other',
  'not_sure',
];

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateSiteInput(input: {
  name?: string;
  timeZone?: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  if (!input.name || !input.name.trim()) {
    errors.name = 'Site name is required.';
  } else if (input.name.trim().length > 120) {
    errors.name = 'Site name must be 120 characters or fewer.';
  }
  if (input.timeZone) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: input.timeZone });
    } catch {
      errors.timeZone = 'Please choose a valid time zone.';
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validatePileInput(input: {
  name?: string;
  method?: string;
  startDate?: string;
  intendedUse?: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  if (!input.name || !input.name.trim()) {
    errors.name = 'Pile or bin name is required.';
  } else if (input.name.trim().length > 120) {
    errors.name = 'Pile name must be 120 characters or fewer.';
  }
  if (!input.method || !VALID_METHODS.includes(input.method as CompostMethod)) {
    errors.method =
      'Please choose a compost method before tracking numeric targets.';
  }
  if (input.startDate && Number.isNaN(Date.parse(input.startDate))) {
    errors.startDate = 'Please provide a valid start date (or leave blank if unknown).';
  }
  const validUses = ['garden', 'landscaping', 'farm', 'potting_mix', 'commercial_use', 'other'];
  if (!input.intendedUse || !validUses.includes(input.intendedUse)) {
    errors.intendedUse = 'Please select an intended use.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateCheckInput(input: {
  observedAt?: string;
  temperatureReadings?: Partial<TemperatureReading>[];
  moistureMeterPercent?: number | string | null;
  phValue?: number | string | null;
  phTestMethod?: string;
  phKitColorLabel?: string;
  cnRatio?: number | string | null;
  oxygenPercent?: number | string | null;
  ecMsCm?: number | string | null;
  organicMatterPercent?: number | string | null;
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.observedAt || Number.isNaN(Date.parse(input.observedAt))) {
    errors.observedAt = 'Please enter a valid date and time for this check.';
  }

  if (Array.isArray(input.temperatureReadings)) {
    input.temperatureReadings.forEach((reading, idx) => {
      if (reading.value === undefined || reading.value === null || Number.isNaN(Number(reading.value))) {
        errors[`temperature_${idx}`] = `Temperature reading #${idx + 1} must be a valid number.`;
        return;
      }
      const val = Number(reading.value);
      const unit: TemperatureUnit = reading.unit === 'F' ? 'F' : 'C';
      const min = unit === 'C' ? -40 : -40;
      const max = unit === 'C' ? 110 : 230;
      if (val < min || val > max) {
        errors[`temperature_${idx}`] = `Temperature reading #${idx + 1} (${val}°${unit}) is outside realistic compost bounds (${min} to ${max}°${unit}).`;
      }
      if (reading.location === 'custom' && (!reading.customLocation || !reading.customLocation.trim())) {
        errors[`temperature_loc_${idx}`] = `Please name the custom location for reading #${idx + 1}.`;
      }
    });
  }

  if (
    input.moistureMeterPercent !== undefined &&
    input.moistureMeterPercent !== null &&
    input.moistureMeterPercent !== ''
  ) {
    const pct = Number(input.moistureMeterPercent);
    if (Number.isNaN(pct) || pct < 0 || pct > 100) {
      errors.moistureMeterPercent = 'Moisture percentage must be between 0 and 100%.';
    }
  }

  if (
    input.phValue !== undefined &&
    input.phValue !== null &&
    input.phValue !== ''
  ) {
    const ph = Number(input.phValue);
    if (Number.isNaN(ph) || ph < 0 || ph > 14) {
      errors.phValue = 'pH must be a number between 0 and 14.';
    }
  }

  if (input.cnRatio !== undefined && input.cnRatio !== null && input.cnRatio !== '') {
    const cn = Number(input.cnRatio);
    if (Number.isNaN(cn) || cn < 1 || cn > 200) {
      errors.cnRatio = 'C:N ratio must be between 1 and 200 (e.g., 30 for 30:1).';
    }
  }

  if (
    input.oxygenPercent !== undefined &&
    input.oxygenPercent !== null &&
    input.oxygenPercent !== ''
  ) {
    const o2 = Number(input.oxygenPercent);
    if (Number.isNaN(o2) || o2 < 0 || o2 > 25) {
      errors.oxygenPercent = 'Oxygen percentage must be between 0% and 25%.';
    }
  }

  if (input.ecMsCm !== undefined && input.ecMsCm !== null && input.ecMsCm !== '') {
    const ec = Number(input.ecMsCm);
    if (Number.isNaN(ec) || ec < 0 || ec > 30) {
      errors.ecMsCm = 'Electrical conductivity (EC) must be between 0 and 30 mS/cm.';
    }
  }

  if (
    input.organicMatterPercent !== undefined &&
    input.organicMatterPercent !== null &&
    input.organicMatterPercent !== ''
  ) {
    const om = Number(input.organicMatterPercent);
    if (Number.isNaN(om) || om < 0 || om > 100) {
      errors.organicMatterPercent = 'Organic matter percentage must be between 0% and 100%.';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateActionInput(input: {
  actionType?: string;
  performedAt?: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const validTypes = [
    'added_water',
    'added_dry_material',
    'turned_or_mixed',
    'added_new_material',
    'covered_or_uncovered',
    'removed_unwanted_material',
    'other',
  ];
  if (!input.actionType || !validTypes.includes(input.actionType)) {
    errors.actionType = 'Please choose an action type.';
  }
  if (!input.performedAt || Number.isNaN(Date.parse(input.performedAt))) {
    errors.performedAt = 'Please enter a valid date and time.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateGuidanceRuleInput(input: {
  title?: string;
  sourceTitle?: string;
  sourceUrl?: string;
  sourcePublishedOrReviewedDate?: string;
  plainLanguageCaveat?: string;
  applicableMethods?: string[];
  minValue?: number | null;
  maxValue?: number | null;
}): ValidationResult {
  const errors: Record<string, string> = {};
  if (!input.title || !input.title.trim()) errors.title = 'Title is required.';
  if (!input.sourceTitle || !input.sourceTitle.trim()) {
    errors.sourceTitle = 'Source title is required.';
  }
  if (!input.sourceUrl || !/^https?:\/\/.+/.test(input.sourceUrl.trim())) {
    errors.sourceUrl = 'A valid http(s) source URL is required.';
  }
  if (
    !input.sourcePublishedOrReviewedDate ||
    Number.isNaN(Date.parse(input.sourcePublishedOrReviewedDate))
  ) {
    errors.sourcePublishedOrReviewedDate = 'A valid publication or review date is required.';
  }
  if (!input.plainLanguageCaveat || !input.plainLanguageCaveat.trim()) {
    errors.plainLanguageCaveat = 'A plain-language caveat is required for every rule.';
  }
  if (!Array.isArray(input.applicableMethods) || input.applicableMethods.length === 0) {
    errors.applicableMethods = 'Select at least one applicable compost method.';
  }
  if (
    input.minValue !== null &&
    input.minValue !== undefined &&
    input.maxValue !== null &&
    input.maxValue !== undefined &&
    Number(input.minValue) > Number(input.maxValue)
  ) {
    errors.minValue = 'Minimum value cannot be greater than maximum value.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
