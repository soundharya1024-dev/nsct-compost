import { COMPOST_METHODS, type ActionType, type CompostMethod } from '@shared/types';

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatDateTime(iso: string, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timeZone || getBrowserTimeZone(),
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function formatShortDate(iso: string, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timeZone || getBrowserTimeZone(),
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function toLocalDateTimeInputValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function methodLabel(method: CompostMethod): string {
  return COMPOST_METHODS.find((m) => m.value === method)?.label || method;
}

export const MOISTURE_LABELS: Record<string, string> = {
  very_dry: 'Very dry',
  a_little_dry: 'A little dry',
  damp: 'Damp, like a wrung-out sponge',
  a_little_wet: 'A little wet',
  very_wet: 'Very wet',
  not_checked: 'Not checked',
};

export const SMELL_LABELS: Record<string, string> = {
  not_checked: 'Not checked',
  earthy: 'Earthy',
  no_strong_smell: 'No strong smell',
  sour: 'Sour',
  rotten: 'Rotten',
  ammonia_like: 'Ammonia-like',
  other: 'Other',
};

export const APPEARANCE_LABELS: Record<string, string> = {
  '': 'Not checked',
  not_sure: 'Not sure',
  mostly_fresh_scraps: 'Mostly fresh scraps',
  many_original_pieces: 'Many original pieces remain',
  some_pieces_remain: 'Some pieces remain',
  dark_and_crumbly: 'Dark and crumbly',
  compact_or_clumpy: 'Compact or clumpy',
};

export const ACTION_LABELS: Record<ActionType, string> = {
  added_water: 'Added water',
  added_dry_material: 'Added dry material',
  turned_or_mixed: 'Turned or mixed',
  added_new_material: 'Added new material',
  covered_or_uncovered: 'Covered or uncovered',
  removed_unwanted_material: 'Removed unwanted material',
  other: 'Other action',
};

export const PH_METHOD_LABELS: Record<string, string> = {
  not_tested: 'Not tested',
  test_strips: 'Test strips',
  digital_meter: 'Digital pH meter',
  liquid_drop_kit: 'Liquid drop test kit',
  slurry_meter: 'Slurry meter',
  lab_test: 'Laboratory test',
  other: 'Other test kit',
};

export const TIME_ZONES = [
  getBrowserTimeZone(),
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Sydney',
].filter((tz, i, arr) => arr.indexOf(tz) === i);
