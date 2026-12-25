import type { DatabaseSync } from 'node:sqlite';
import { isSensorReadingCurrent } from '../shared/stageEngine.js';
import type {
  ActionRecord,
  CheckRecord,
  CompostMethod,
  GuidanceDraft,
  GuidanceRevision,
  GuidanceRule,
  Pile,
  Reminder,
  SensorDevice,
  SensorReading,
  ShareRole,
  Site,
  SiteShare,
} from '../shared/types.js';

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getSharesForSite(db: DatabaseSync, siteId: string): SiteShare[] {
  const rows = db
    .prepare('SELECT * FROM site_shares WHERE site_id = ? ORDER BY created_at ASC')
    .all(siteId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    siteId: String(r.site_id),
    memberEmail: String(r.member_email),
    memberName: String(r.member_name),
    role: r.role as ShareRole,
    createdAt: String(r.created_at),
  }));
}

export function mapSiteRow(
  db: DatabaseSync,
  row: Record<string, unknown>,
  role: ShareRole
): Site {
  const id = String(row.id);
  return {
    id,
    ownerId: String(row.owner_id),
    name: String(row.name),
    location: row.location ? String(row.location) : undefined,
    timeZone: String(row.time_zone),
    notes: row.notes ? String(row.notes) : undefined,
    isPrivate: Boolean(row.is_private),
    role,
    shares: getSharesForSite(db, id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapPileRow(row: Record<string, unknown>): Pile {
  return {
    id: String(row.id),
    siteId: String(row.site_id),
    name: String(row.name),
    method: row.method as CompostMethod,
    methodChangedAt: row.method_changed_at ? String(row.method_changed_at) : undefined,
    startDate: String(row.start_date),
    intendedUse: row.intended_use as Pile['intendedUse'],
    dimensionsOrVolume: row.dimensions_or_volume
      ? String(row.dimensions_or_volume)
      : undefined,
    materialsUsed: parseJson<string[]>(String(row.materials_used_json || '[]'), []),
    notes: row.notes ? String(row.notes) : undefined,
    coverPhotoUrl: row.cover_photo_url ? String(row.cover_photo_url) : undefined,
    expectActiveHeating: Boolean(row.expect_active_heating),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCheckRow(row: Record<string, unknown>): CheckRecord {
  return {
    id: String(row.id),
    pileId: String(row.pile_id),
    observedAt: String(row.observed_at),
    source: row.source === 'sensor' ? 'sensor' : 'manual',
    sensorDeviceId: row.sensor_device_id ? String(row.sensor_device_id) : undefined,
    sensorDeviceName: row.sensor_device_name ? String(row.sensor_device_name) : undefined,
    sensorDeviceModel: row.sensor_device_model ? String(row.sensor_device_model) : undefined,
    sensorReadingQuality: row.sensor_reading_quality
      ? (row.sensor_reading_quality as CheckRecord['sensorReadingQuality'])
      : undefined,
    sensorIsStale: Boolean(row.sensor_is_stale),
    temperatureReadings: parseJson(String(row.temperature_readings_json || '[]'), []),
    temperatureDescriptive: (row.temperature_descriptive || 'unknown') as CheckRecord['temperatureDescriptive'],
    moistureLevel: (row.moisture_level || 'not_checked') as CheckRecord['moistureLevel'],
    moistureMeterPercent:
      row.moisture_meter_percent === null || row.moisture_meter_percent === undefined
        ? null
        : Number(row.moisture_meter_percent),
    moistureMeterDevice: row.moisture_meter_device
      ? String(row.moisture_meter_device)
      : undefined,
    moistureMeterMethod: (row.moisture_meter_method || '') as CheckRecord['moistureMeterMethod'],
    phTestMethod: (row.ph_test_method || 'not_tested') as CheckRecord['phTestMethod'],
    phValue:
      row.ph_value === null || row.ph_value === undefined ? null : Number(row.ph_value),
    phKitName: row.ph_kit_name ? String(row.ph_kit_name) : undefined,
    phKitColorLabel: row.ph_kit_color_label ? String(row.ph_kit_color_label) : undefined,
    phPhotoUrl: row.ph_photo_url ? String(row.ph_photo_url) : undefined,
    smell: (row.smell || 'not_checked') as CheckRecord['smell'],
    smellNotes: row.smell_notes ? String(row.smell_notes) : undefined,
    appearance: (row.appearance || '') as CheckRecord['appearance'],
    appearancePhotoUrls: parseJson<string[]>(
      String(row.appearance_photo_urls_json || '[]'),
      []
    ),
    lastTurned: (row.last_turned || 'unknown') as CheckRecord['lastTurned'],
    structure: (row.structure || 'unknown') as CheckRecord['structure'],
    drainage: (row.drainage || 'unknown') as CheckRecord['drainage'],
    greensAdded: parseJson<string[]>(String(row.greens_added_json || '[]'), []),
    brownsAdded: parseJson<string[]>(String(row.browns_added_json || '[]'), []),
    materialsVolumeNote: row.materials_volume_note
      ? String(row.materials_volume_note)
      : undefined,
    largePiecesChopped: (row.large_pieces_chopped || 'unknown') as CheckRecord['largePiecesChopped'],
    pests: parseJson(String(row.pests_json || '[]'), []),
    pestNotes: row.pest_notes ? String(row.pest_notes) : undefined,
    cnRatio:
      row.cn_ratio === null || row.cn_ratio === undefined ? null : Number(row.cn_ratio),
    cnRatioSource: (row.cn_ratio_source || '') as CheckRecord['cnRatioSource'],
    oxygenPercent:
      row.oxygen_percent === null || row.oxygen_percent === undefined
        ? null
        : Number(row.oxygen_percent),
    ecMsCm:
      row.ec_ms_cm === null || row.ec_ms_cm === undefined ? null : Number(row.ec_ms_cm),
    organicMatterPercent:
      row.organic_matter_percent === null || row.organic_matter_percent === undefined
        ? null
        : Number(row.organic_matter_percent),
    pileSize: (row.pile_size || 'unknown') as CheckRecord['pileSize'],
    ambientWeather: (row.ambient_weather || 'unknown') as CheckRecord['ambientWeather'],
    brownsToGreensRatio: (row.browns_to_greens_ratio || 'unknown') as CheckRecord['brownsToGreensRatio'],
    coverStatus: (row.cover_status || 'unknown') as CheckRecord['coverStatus'],
    biologicalSigns: parseJson(String(row.biological_signs_json || '[]'), []),
    notes: row.notes ? String(row.notes) : undefined,
    isEdited: Boolean(row.is_edited),
    editCount: Number(row.edit_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapActionRow(row: Record<string, unknown>): ActionRecord {
  return {
    id: String(row.id),
    pileId: String(row.pile_id),
    actionType: row.action_type as ActionRecord['actionType'],
    performedAt: String(row.performed_at),
    amount: row.amount ? String(row.amount) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    isEdited: Boolean(row.is_edited),
    editCount: Number(row.edit_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSensorDeviceRow(row: Record<string, unknown>): SensorDevice {
  return {
    id: String(row.id),
    pileId: String(row.pile_id),
    name: String(row.name),
    model: String(row.model),
    sensorType: row.sensor_type as SensorDevice['sensorType'],
    probeLocation: row.probe_location as SensorDevice['probeLocation'],
    customLocation: row.custom_location ? String(row.custom_location) : undefined,
    probeDepth: row.probe_depth ? String(row.probe_depth) : undefined,
    calibrationDate: row.calibration_date ? String(row.calibration_date) : undefined,
    batteryPercent:
      row.battery_percent === null || row.battery_percent === undefined
        ? null
        : Number(row.battery_percent),
    connectionStatus: row.connection_status as SensorDevice['connectionStatus'],
    staleAfterHours: Number(row.stale_after_hours || 6),
    accuracyReviewed: Boolean(row.accuracy_reviewed),
    reviewNotes: row.review_notes ? String(row.review_notes) : undefined,
    apiKeyPrefix: row.api_key_prefix ? String(row.api_key_prefix) : undefined,
    lastReadingAt: row.last_reading_at ? String(row.last_reading_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getSensorReadingsForPile(
  db: DatabaseSync,
  pileId: string,
  nowMs: number = Date.now()
): SensorReading[] {
  const rows = db
    .prepare(
      `SELECT sr.*, sd.name AS device_name, sd.model AS device_model, sd.sensor_type,
              sd.stale_after_hours, sd.connection_status AS device_connection_status
       FROM sensor_readings sr
       JOIN sensor_devices sd ON sd.id = sr.sensor_device_id
       WHERE sr.pile_id = ?
       ORDER BY sr.recorded_at DESC`
    )
    .all(pileId) as Record<string, unknown>[];

  return rows.map((r) => {
    const base: SensorReading = {
      id: String(r.id),
      sensorDeviceId: String(r.sensor_device_id),
      pileId: String(r.pile_id),
      deviceName: String(r.device_name),
      deviceModel: String(r.device_model),
      sensorType: r.sensor_type as SensorReading['sensorType'],
      metric: r.metric as SensorReading['metric'],
      value: Number(r.value),
      unit: String(r.unit),
      recordedAt: String(r.recorded_at),
      probeLocation: r.probe_location as SensorReading['probeLocation'],
      customLocation: r.custom_location ? String(r.custom_location) : undefined,
      probeDepth: r.probe_depth ? String(r.probe_depth) : undefined,
      calibrationDate: r.calibration_date ? String(r.calibration_date) : undefined,
      batteryPercent:
        r.battery_percent === null || r.battery_percent === undefined
          ? null
          : Number(r.battery_percent),
      connectionStatus: (r.connection_status ||
        r.device_connection_status) as SensorReading['connectionStatus'],
      dataQuality: r.data_quality as SensorReading['dataQuality'],
      isStale: Boolean(r.is_stale_override),
      createdAt: String(r.created_at),
    };
    const freshness = isSensorReadingCurrent(
      base,
      Number(r.stale_after_hours || 6),
      nowMs
    );
    return {
      ...base,
      isStale: !freshness.isCurrent,
      staleReason: freshness.reason,
    };
  });
}

export function mapReminderRow(
  row: Record<string, unknown>,
  pileName?: string
): Reminder {
  return {
    id: String(row.id),
    pileId: String(row.pile_id),
    pileName,
    focus: row.focus as Reminder['focus'],
    title: String(row.title),
    cadenceDays: Number(row.cadence_days || 3),
    nextDueAt: String(row.next_due_at),
    enabled: Boolean(row.enabled),
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getAllGuidanceRules(db: DatabaseSync): GuidanceRule[] {
  const rows = db
    .prepare('SELECT * FROM guidance_rules ORDER BY category ASC, title ASC')
    .all() as Record<string, unknown>[];

  const pendingDraftRows = db
    .prepare("SELECT * FROM guidance_drafts WHERE status IN ('draft', 'pending_review') ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];

  const draftByRule = new Map<string, GuidanceDraft>();
  for (const d of pendingDraftRows) {
    const rId = String(d.rule_id);
    if (!draftByRule.has(rId)) {
      draftByRule.set(rId, {
        id: String(d.id),
        ruleId: rId,
        proposedData: parseJson(String(d.proposed_data_json), {} as GuidanceDraft['proposedData']),
        changeSummary: String(d.change_summary),
        submittedBy: String(d.submitted_by),
        status: d.status as GuidanceDraft['status'],
        reviewerNotes: d.reviewer_notes ? String(d.reviewer_notes) : undefined,
        createdAt: String(d.created_at),
        reviewedAt: d.reviewed_at ? String(d.reviewed_at) : undefined,
      });
    }
  }

  return rows.map((r) => {
    const id = String(r.id);
    return {
      id,
      slug: String(r.slug),
      title: String(r.title),
      category: r.category as GuidanceRule['category'],
      applicableMethods: parseJson<CompostMethod[]>(
        String(r.applicable_methods_json || '[]'),
        []
      ),
      minValue: r.min_value === null || r.min_value === undefined ? null : Number(r.min_value),
      maxValue: r.max_value === null || r.max_value === undefined ? null : Number(r.max_value),
      unit: r.unit ? String(r.unit) : null,
      secondaryMin:
        r.secondary_min === null || r.secondary_min === undefined
          ? null
          : Number(r.secondary_min),
      secondaryMax:
        r.secondary_max === null || r.secondary_max === undefined
          ? null
          : Number(r.secondary_max),
      secondaryUnit: r.secondary_unit ? String(r.secondary_unit) : null,
      summary: String(r.summary),
      plainLanguageCaveat: String(r.plain_language_caveat),
      sourceTitle: String(r.source_title),
      sourceUrl: String(r.source_url),
      sourcePublishedOrReviewedDate: String(r.source_date),
      status: r.status as GuidanceRule['status'],
      version: Number(r.version || 1),
      pendingDraft: draftByRule.get(id) || null,
      updatedAt: String(r.updated_at),
    };
  });
}

export function getRevisionsForRule(
  db: DatabaseSync,
  ruleId: string
): GuidanceRevision[] {
  const rows = db
    .prepare('SELECT * FROM guidance_revisions WHERE rule_id = ? ORDER BY version DESC')
    .all(ruleId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    ruleId: String(r.rule_id),
    version: Number(r.version),
    changeSummary: String(r.change_summary),
    changedBy: String(r.changed_by),
    approvedBy: r.approved_by ? String(r.approved_by) : undefined,
    snapshotJson: String(r.snapshot_json),
    createdAt: String(r.created_at),
  }));
}
