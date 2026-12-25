import type { DatabaseSync } from 'node:sqlite';
import { createId } from './db.js';

export function seedExampleGarden(db: DatabaseSync, userId: string, timeZone: string): { siteId: string } {
  const now = new Date();
  const daysAgo = (d: number, hoursOffset = 0) =>
    new Date(now.getTime() - d * 24 * 60 * 60 * 1000 + hoursOffset * 3600 * 1000).toISOString();

  const siteId = createId('site');
  const createdAt = daysAgo(28);

  db.prepare(
    `INSERT INTO sites (id, owner_id, name, location, time_zone, notes, is_private, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    siteId,
    userId,
    'Backyard & Patio Garden (Sample)',
    'Home Garden',
    timeZone || 'UTC',
    'Example site with a hot pile, a worm bin, and organic records to explore method-specific NSCT guidance.',
    createdAt,
    now.toISOString()
  );

  // Pile 1: Active Hot Pile with history, actions, and a connected sensor probe
  const hotPileId = createId('pile');
  db.prepare(
    `INSERT INTO piles (id, site_id, name, method, start_date, intended_use, dimensions_or_volume, materials_used_json, notes, expect_active_heating, created_at, updated_at)
     VALUES (?, ?, ?, 'hot_pile', ?, 'garden', '1 m³ (3×3×3 ft cedar bay)', ?, ?, 1, ?, ?)`
  ).run(
    hotPileId,
    siteId,
    'Bay 1 — Autumn Hot Pile',
    daysAgo(24).slice(0, 10),
    JSON.stringify(['Shredded dry oak leaves', 'Kitchen scraps', 'Coffee grounds', 'Fresh grass clippings']),
    'Built all at once with roughly 3 buckets of dry leaves per bucket of kitchen greens.',
    daysAgo(24),
    now.toISOString()
  );

  const insertCheck = db.prepare(`
    INSERT INTO checks (
      id, pile_id, observed_at, source,
      temperature_readings_json, temperature_descriptive,
      moisture_level, moisture_meter_percent, moisture_meter_device, moisture_meter_method,
      ph_test_method, ph_value, ph_kit_name, ph_kit_color_label,
      smell, appearance, last_turned, structure, drainage,
      greens_added_json, browns_added_json, materials_volume_note, large_pieces_chopped,
      pests_json, notes, is_edited, edit_count, created_at, updated_at
    ) VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
  `);

  // Day -21: Starting
  insertCheck.run(
    createId('chk'), hotPileId, daysAgo(21),
    JSON.stringify([
      { id: createId('tr'), value: 24, unit: 'C', location: 'center' },
      { id: createId('tr'), value: 19, unit: 'C', location: 'edge' },
    ]), 'cool',
    'a_little_dry', 42, 'SoilCheck Pro M2', 'handheld_probe',
    'test_strips', 6.4, 'GardenLab Strips 4-9', 'Yellow-olive',
    'no_strong_smell', 'mostly_fresh_scraps', 'today', 'loose', 'none',
    JSON.stringify(['Food scraps', 'Coffee grounds']), JSON.stringify(['Dry leaves', 'Shredded plain cardboard']), 'Approx 3:1 browns to greens', 'yes',
    JSON.stringify(['no_pests']), 'Just finished building Bay 1. Added water lightly as we layered.', daysAgo(21), daysAgo(21)
  );

  // Day -20 Action: Added water
  db.prepare(
    `INSERT INTO actions (id, pile_id, action_type, performed_at, amount, notes, created_at, updated_at)
     VALUES (?, ?, 'added_water', ?, '8 L watering can', 'Sprinkled slowly while fluffing top layers.', ?, ?)`
  ).run(createId('act'), hotPileId, daysAgo(20), daysAgo(20), daysAgo(20));

  // Day -15: Heating nicely
  insertCheck.run(
    createId('chk'), hotPileId, daysAgo(15),
    JSON.stringify([
      { id: createId('tr'), value: 54, unit: 'C', location: 'center' },
      { id: createId('tr'), value: 41, unit: 'C', location: 'edge' },
    ]), 'hot',
    'damp', 54, 'SoilCheck Pro M2', 'handheld_probe',
    'not_tested', null, null, null,
    'earthy', 'many_original_pieces', 'within_week', 'loose', 'none',
    JSON.stringify([]), JSON.stringify([]), null, 'unknown',
    JSON.stringify(['no_pests']), 'Steaming gently when opened. Center warmed nicely after watering.', daysAgo(15), daysAgo(15)
  );

  // Day -10: Peak heat
  insertCheck.run(
    createId('chk'), hotPileId, daysAgo(10),
    JSON.stringify([
      { id: createId('tr'), value: 62, unit: 'C', location: 'center' },
      { id: createId('tr'), value: 48, unit: 'C', location: 'top' },
    ]), 'hot',
    'damp', 56, 'SoilCheck Pro M2', 'handheld_probe',
    'test_strips', 7.1, 'GardenLab Strips 4-9', 'Green',
    'earthy', 'some_pieces_remain', 'within_week', 'loose', 'none',
    JSON.stringify([]), JSON.stringify([]), null, 'unknown',
    JSON.stringify(['no_pests']), 'Holding strong heat in center; pieces breaking down.', daysAgo(10), daysAgo(10)
  );

  // Day -8 Action: Turned pile
  db.prepare(
    `INSERT INTO actions (id, pile_id, action_type, performed_at, amount, notes, created_at, updated_at)
     VALUES (?, ?, 'turned_or_mixed', ?, 'Full bay turn', 'Moved outer dry edges into center core.', ?, ?)`
  ).run(createId('act'), hotPileId, daysAgo(8), daysAgo(8), daysAgo(8));

  // Day -2: Active steady warmth
  insertCheck.run(
    createId('chk'), hotPileId, daysAgo(2),
    JSON.stringify([
      { id: createId('tr'), value: 51, unit: 'C', location: 'center' },
      { id: createId('tr'), value: 39, unit: 'C', location: 'edge' },
    ]), 'warm',
    'damp', 53, 'SoilCheck Pro M2', 'handheld_probe',
    'test_strips', 7.2, 'GardenLab Strips 4-9', 'Green',
    'earthy', 'some_pieces_remain', 'within_week', 'loose', 'none',
    JSON.stringify([]), JSON.stringify(['Dry leaves']), '1 scoop dry leaves on top', 'unknown',
    JSON.stringify(['no_pests']), 'Nice sponge moisture and pleasant forest floor smell.', daysAgo(2), daysAgo(2)
  );

  // Add a demo temperature probe sensor on Bay 1 (fresh connected reading)
  const probeId = createId('sen');
  db.prepare(
    `INSERT INTO sensor_devices (
      id, pile_id, name, model, sensor_type, probe_location, probe_depth,
      calibration_date, battery_percent, connection_status, stale_after_hours,
      accuracy_reviewed, review_notes, last_reading_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'temperature_probe', 'center', '45 cm', ?, 86, 'connected', 6, 1, 'Verified against ice-water bath before install.', ?, ?, ?)`
  ).run(
    probeId,
    hotPileId,
    'Core Probe A1',
    'CompostSense PT100-LoRa',
    daysAgo(30).slice(0, 10),
    daysAgo(0, -1),
    daysAgo(14),
    now.toISOString()
  );

  db.prepare(
    `INSERT INTO sensor_readings (
      id, sensor_device_id, pile_id, metric, value, unit, recorded_at,
      probe_location, probe_depth, calibration_date, battery_percent,
      connection_status, data_quality, is_stale_override, created_at
    ) VALUES (?, ?, ?, 'temperature', 49.5, '°C', ?, 'center', '45 cm', ?, 86, 'connected', 'good', 0, ?)`
  ).run(createId('srd'), probeId, hotPileId, daysAgo(0, -1), daysAgo(30).slice(0, 10), daysAgo(0, -1));

  // Pile 2: Kitchen Worm Bin (showing separate worm bin 15-25°C range!)
  const wormPileId = createId('pile');
  db.prepare(
    `INSERT INTO piles (id, site_id, name, method, start_date, intended_use, dimensions_or_volume, materials_used_json, notes, expect_active_heating, created_at, updated_at)
     VALUES (?, ?, ?, 'worm_bin', ?, 'garden', '40 L stacked worm tote', ?, ?, 0, ?, ?)`
  ).run(
    wormPileId,
    siteId,
    'Shaded Patio Worm Bin',
    daysAgo(60).slice(0, 10),
    JSON.stringify(['Shredded plain cardboard', 'Fruit & veggie scraps', 'Coffee grounds']),
    'Kept in shaded utility porch; red wigglers fed twice weekly.',
    daysAgo(60),
    now.toISOString()
  );

  insertCheck.run(
    createId('chk'), wormPileId, daysAgo(5),
    JSON.stringify([{ id: createId('tr'), value: 21, unit: 'C', location: 'center' }]), 'cool',
    'damp', null, null, '',
    'test_strips', null, 'Universal Strip', 'Light green',
    'earthy', 'dark_and_crumbly', 'never', 'loose', 'none',
    JSON.stringify(['Food scraps']), JSON.stringify(['Shredded plain cardboard']), 'Small handful scraps covered with cardboard', 'yes',
    JSON.stringify(['no_pests']), 'Lower tray castings look dark and crumbly. Worms active in top tray.', daysAgo(5), daysAgo(5)
  );

  insertCheck.run(
    createId('chk'), wormPileId, daysAgo(1),
    JSON.stringify([{ id: createId('tr'), value: 20, unit: 'C', location: 'center' }]), 'cool',
    'damp', null, null, '',
    'not_tested', null, null, null,
    'earthy', 'dark_and_crumbly', 'never', 'loose', 'none',
    JSON.stringify([]), JSON.stringify([]), null, 'unknown',
    JSON.stringify(['no_pests']), 'Lower tray castings remained dark, crumbly, and earthy across repeated checks.', daysAgo(1), daysAgo(1)
  );

  // Add one reminder
  db.prepare(
    `INSERT INTO reminders (id, pile_id, focus, title, cadence_days, next_due_at, enabled, notes, created_at, updated_at)
     VALUES (?, ?, 'temperature', 'Check Bay 1 core temperature & moisture', 3, ?, 1, 'Check center and edge temperatures with long thermometer.', ?, ?)`
  ).run(createId('rem'), hotPileId, daysAgo(-1), daysAgo(10), now.toISOString());

  return { siteId };
}
