import express, { type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { initDatabase, createId } from './db.js';
import {
  canEditRole,
  createSession,
  getSiteRoleForUser,
  GUEST_COOKIE,
  hashPassword,
  resolveOrCreateUser,
  rowToUser,
  SESSION_COOKIE,
  setAuthCookie,
  verifyPassword,
} from './auth.js';
import {
  getAllGuidanceRules,
  getRevisionsForRule,
  getSensorReadingsForPile,
  mapActionRow,
  mapCheckRow,
  mapPileRow,
  mapReminderRow,
  mapSensorDeviceRow,
  mapSiteRow,
} from './mappers.js';
import { buildCsvExport, buildPdfExport, type ExportBundle } from './exports.js';
import { seedExampleGarden } from './sampleData.js';
import {
  assessPileStage,
  getPublishedRulesForMethod,
} from '../shared/stageEngine.js';
import { analyzeCompostBatch } from '../shared/analysisEngine.js';
import { answerCompostQuestion } from '../shared/assistantEngine.js';
import {
  VALID_METHODS,
  validateActionInput,
  validateCheckInput,
  validateGuidanceRuleInput,
  validatePileInput,
  validateSiteInput,
} from '../shared/validation.js';
import type {
  AlertHistoryRecord,
  CheckRecord,
  CompostMethod,
  Pile,
  Reminder,
  SensorDevice,
  SensorReading,
  ShareRole,
  Site,
  SmartAlertItem,
  TaskCompletionRecord,
  TemperatureReading,
  User,
} from '../shared/types.js';

export interface AppInstance {
  app: express.Express;
  db: DatabaseSync;
}

export function createApp(options?: {
  dbPath?: string;
  uploadsDir?: string;
}): AppInstance {
  const db = initDatabase(options?.dbPath);
  const uploadsDir =
    options?.uploadsDir ||
    process.env.COMPOST_COACH_UPLOADS_DIR ||
    path.resolve(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const app = express();
  app.set('trust proxy', 1);

  // Security headers (Phase 12)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());
  app.use('/uploads', express.static(uploadsDir));

  // Lightweight sliding-window auth rate limiter (protects login/register against brute force)
  const authAttempts = new Map<string, number[]>();
  function checkAuthRateLimit(req: Request, res: Response): boolean {
    const ip = String(req.ip || 'local');
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const recent = (authAttempts.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= 60) {
      res.status(429).json({ error: 'Too many authentication requests. Please wait a few minutes.' });
      return false;
    }
    recent.push(now);
    authAttempts.set(ip, recent);
    return true;
  }

  // Helpers scoped to db
  function getUserSites(user: User): Site[] {
    const ownedRows = db
      .prepare('SELECT * FROM sites WHERE owner_id = ? ORDER BY created_at DESC')
      .all(user.id) as Record<string, unknown>[];

    const sharedRows = db
      .prepare(
        `SELECT s.*, ss.role AS shared_role
         FROM site_shares ss
         JOIN sites s ON s.id = ss.site_id
         WHERE lower(ss.member_email) = lower(?) AND s.owner_id != ?
         ORDER BY s.created_at DESC`
      )
      .all(user.email, user.id) as Record<string, unknown>[];

    const sites: Site[] = [];
    for (const r of ownedRows) {
      sites.push(mapSiteRow(db, r, 'owner'));
    }
    for (const r of sharedRows) {
      sites.push(mapSiteRow(db, r, r.shared_role as ShareRole));
    }
    return sites;
  }

  function getAccessiblePile(pileId: string, user: User): { pile: Pile; site: Site; role: ShareRole } | null {
    const pileRow = db
      .prepare('SELECT * FROM piles WHERE id = ?')
      .get(pileId) as Record<string, unknown> | undefined;
    if (!pileRow) return null;
    const siteId = String(pileRow.site_id);
    const role = getSiteRoleForUser(db, siteId, user);
    if (!role) return null;
    const siteRow = db
      .prepare('SELECT * FROM sites WHERE id = ?')
      .get(siteId) as Record<string, unknown>;
    return {
      pile: mapPileRow(pileRow),
      site: mapSiteRow(db, siteRow, role),
      role,
    };
  }

  function getChecksForPile(pileId: string): CheckRecord[] {
    const rows = db
      .prepare('SELECT * FROM checks WHERE pile_id = ? ORDER BY observed_at DESC')
      .all(pileId) as Record<string, unknown>[];
    return rows.map(mapCheckRow);
  }

  function getAckSet(userId: string): Set<string> {
    const rows = db
      .prepare('SELECT fingerprint FROM alert_acknowledgements WHERE user_id = ?')
      .all(userId) as { fingerprint: string }[];
    return new Set(rows.map((r) => r.fingerprint));
  }

  function getTaskCompletionsForPile(pileId: string, pileName?: string): TaskCompletionRecord[] {
    const rows = db
      .prepare('SELECT * FROM task_completions WHERE pile_id = ? ORDER BY completed_at DESC LIMIT 60')
      .all(pileId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      pileId: String(r.pile_id),
      pileName,
      taskKey: String(r.task_key),
      taskTitle: String(r.task_title),
      completedAt: String(r.completed_at),
      notes: r.notes ? String(r.notes) : undefined,
    }));
  }

  function recordAlertHistory(pileId: string, smartAlerts: SmartAlertItem[]): void {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const checkExisting = db.prepare(
      'SELECT id FROM alert_history WHERE pile_id = ? AND fingerprint = ? AND substr(recorded_at, 1, 10) = ?'
    );
    const insertHist = db.prepare(
      `INSERT INTO alert_history (id, pile_id, fingerprint, title, urgency, what_happened, recorded_at, acknowledged_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const now = new Date().toISOString();
    for (const a of smartAlerts) {
      const exists = checkExisting.get(pileId, a.fingerprint, todayPrefix);
      if (!exists) {
        insertHist.run(
          createId('ah'),
          pileId,
          a.fingerprint,
          a.title,
          a.urgency,
          a.whatHappened,
          now,
          a.acknowledgedAt || null
        );
      }
    }
  }

  function getAlertHistoryForPile(pileId: string, pileName?: string): AlertHistoryRecord[] {
    const rows = db
      .prepare('SELECT * FROM alert_history WHERE pile_id = ? ORDER BY recorded_at DESC LIMIT 50')
      .all(pileId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      pileId: String(r.pile_id),
      pileName,
      fingerprint: String(r.fingerprint),
      title: String(r.title),
      urgency: (r.urgency || 'Low') as AlertHistoryRecord['urgency'],
      whatHappened: String(r.what_happened),
      recordedAt: String(r.recorded_at),
      acknowledgedAt: r.acknowledged_at ? String(r.acknowledged_at) : null,
    }));
  }

  function buildPileDetail(pile: Pile, site: Site, user: User) {
    const checks = getChecksForPile(pile.id);
    const actionRows = db
      .prepare('SELECT * FROM actions WHERE pile_id = ? ORDER BY performed_at DESC')
      .all(pile.id) as Record<string, unknown>[];
    const actions = actionRows.map(mapActionRow);

    const sensorRows = db
      .prepare('SELECT * FROM sensor_devices WHERE pile_id = ? ORDER BY created_at ASC')
      .all(pile.id) as Record<string, unknown>[];
    const sensors = sensorRows.map(mapSensorDeviceRow);
    const sensorReadings = getSensorReadingsForPile(db, pile.id);

    const reminderRows = db
      .prepare('SELECT * FROM reminders WHERE pile_id = ? ORDER BY next_due_at ASC')
      .all(pile.id) as Record<string, unknown>[];
    const reminders = reminderRows.map((r) => mapReminderRow(r, pile.name));
    const taskCompletions = getTaskCompletionsForPile(pile.id, pile.name);

    const rules = getAllGuidanceRules(db);
    const { assessment, analysis } = analyzeCompostBatch({
      pile,
      checks,
      rules,
      sensors,
      sensorReadings,
      reminders,
      taskCompletions,
      acknowledgedFingerprints: getAckSet(user.id),
      allowRepeatAlerts: user.allowRepeatAlerts,
    });

    recordAlertHistory(pile.id, analysis.smartAlerts);
    const alertHistory = getAlertHistoryForPile(pile.id, pile.name);
    const applicableRules = getPublishedRulesForMethod(rules, pile.method);

    return {
      pile,
      site,
      checks,
      actions,
      sensors,
      sensorReadings,
      reminders,
      assessment,
      analysis,
      alerts: analysis.smartAlerts,
      taskCompletions,
      alertHistory,
      applicableRules,
    };
  }

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // --- AUTH, ACCOUNTS & PRIVACY ---
  app.get('/api/auth/me', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    res.json({ user });
  });

  app.post('/api/auth/register', (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;
    const current = resolveOrCreateUser(db, req, res);
    const { email, password, displayName } = req.body || {};
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!password || String(password).length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE lower(email) = ?')
      .get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(String(password));
    const cleanName = String(displayName || cleanEmail.split('@')[0]).trim();

    if (current.isGuest) {
      // Preserve current.isAdmin (so secondary guests do not escalate into global CMS admin)
      db.prepare(
        `UPDATE users
         SET email = ?, display_name = ?, password_hash = ?, is_guest = 0
         WHERE id = ?`
      ).run(cleanEmail, cleanName, passwordHash, current.id);
      const token = createSession(db, current.id);
      setAuthCookie(res, SESSION_COOKIE, token);
      res.clearCookie(GUEST_COOKIE);
      const updated = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(current.id) as Record<string, unknown>;
      res.status(201).json({ user: rowToUser(updated as never) });
      return;
    }

    const adminCountRow = db
      .prepare('SELECT COUNT(*) as c FROM users WHERE is_admin = 1')
      .get() as { c: number };
    const isAdmin = !adminCountRow || adminCountRow.c === 0 ? 1 : 0;

    const userId = createId('usr');
    db.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, is_guest, is_admin, preferred_temp_unit, allow_repeat_alerts, created_at)
       VALUES (?, ?, ?, ?, 0, ?, 'C', 0, ?)`
    ).run(userId, cleanEmail, cleanName, passwordHash, isAdmin, now);
    const token = createSession(db, userId);
    setAuthCookie(res, SESSION_COOKIE, token);
    const created = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown>;
    res.status(201).json({ user: rowToUser(created as never) });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM users WHERE lower(email) = lower(?) AND is_guest = 0')
      .get(String(email).trim()) as
      | (Record<string, unknown> & { password_hash: string | null })
      | undefined;

    if (!row || !row.password_hash || !verifyPassword(String(password), row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = createSession(db, String(row.id));
    setAuthCookie(res, SESSION_COOKIE, token);
    res.clearCookie(GUEST_COOKIE);
    res.json({ user: rowToUser(row as never) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    res.clearCookie(SESSION_COOKIE);
    res.json({ ok: true });
  });

  app.patch('/api/auth/preferences', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const { preferredTempUnit, allowRepeatAlerts, displayName } = req.body || {};
    const nextUnit = preferredTempUnit === 'F' ? 'F' : preferredTempUnit === 'C' ? 'C' : user.preferredTempUnit;
    const nextRepeat =
      typeof allowRepeatAlerts === 'boolean'
        ? allowRepeatAlerts
          ? 1
          : 0
        : user.allowRepeatAlerts
          ? 1
          : 0;
    const nextName =
      typeof displayName === 'string' && displayName.trim()
        ? displayName.trim().slice(0, 80)
        : user.displayName;

    db.prepare(
      'UPDATE users SET preferred_temp_unit = ?, allow_repeat_alerts = ?, display_name = ? WHERE id = ?'
    ).run(nextUnit, nextRepeat, nextName, user.id);

    const updated = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(user.id) as Record<string, unknown>;
    res.json({ user: rowToUser(updated as never) });
  });

  app.get('/api/auth/backup', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const sites = getUserSites(user);
    const siteDetails = sites.map((site) => {
      const pileRows = db
        .prepare('SELECT * FROM piles WHERE site_id = ?')
        .all(site.id) as Record<string, unknown>[];
      return {
        site,
        piles: pileRows.map((pr) => buildPileDetail(mapPileRow(pr), site, user)),
      };
    });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="nsct-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          user: {
            email: user.email,
            displayName: user.displayName,
            isGuest: user.isGuest,
            preferredTempUnit: user.preferredTempUnit,
          },
          sites: siteDetails,
        },
        null,
        2
      )
    );
  });

  app.post('/api/auth/restore', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const payload = req.body;
    if (!payload || !Array.isArray(payload.sites)) {
      res.status(400).json({ error: 'Invalid NSCT backup file (expected a "sites" array).' });
      return;
    }
    const now = new Date().toISOString();
    let restoredSites = 0;
    let restoredPiles = 0;
    let restoredChecks = 0;

    for (const sEntry of payload.sites) {
      const s = sEntry?.site;
      if (!s || !s.name) continue;
      const newSiteId = createId('site');
      db.prepare(
        `INSERT INTO sites (id, owner_id, name, location, time_zone, notes, is_private, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        newSiteId,
        user.id,
        String(s.name).slice(0, 120),
        s.location ? String(s.location) : null,
        s.timeZone ? String(s.timeZone) : 'UTC',
        s.notes ? String(s.notes) : null,
        now,
        now
      );
      restoredSites += 1;

      const pilesList = Array.isArray(sEntry.piles) ? sEntry.piles : [];
      for (const pBundle of pilesList) {
        const p = pBundle?.pile;
        if (!p || !p.name || !p.method) continue;
        const newPileId = createId('pile');
        db.prepare(
          `INSERT INTO piles (
            id, site_id, name, method, start_date, intended_use,
            dimensions_or_volume, materials_used_json, notes, cover_photo_url,
            expect_active_heating, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newPileId,
          newSiteId,
          String(p.name).slice(0, 120),
          p.method,
          p.startDate || now.slice(0, 10),
          p.intendedUse || 'garden',
          p.dimensionsOrVolume || null,
          JSON.stringify(Array.isArray(p.materialsUsed) ? p.materialsUsed : []),
          p.notes || null,
          p.coverPhotoUrl || null,
          p.expectActiveHeating ? 1 : 0,
          now,
          now
        );
        restoredPiles += 1;

        const chkList = Array.isArray(pBundle.checks) ? pBundle.checks : [];
        for (const c of chkList) {
          db.prepare(
            `INSERT INTO checks (
              id, pile_id, observed_at, source,
              temperature_readings_json, temperature_descriptive,
              moisture_level, moisture_meter_percent, moisture_meter_device, moisture_meter_method,
              ph_test_method, ph_value, ph_kit_name, ph_kit_color_label, ph_photo_url,
              smell, smell_notes, appearance, appearance_photo_urls_json,
              last_turned, structure, drainage,
              greens_added_json, browns_added_json, materials_volume_note, large_pieces_chopped,
              pests_json, pest_notes, cn_ratio, cn_ratio_source, oxygen_percent, ec_ms_cm, organic_matter_percent,
              pile_size, ambient_weather, browns_to_greens_ratio, cover_status, biological_signs_json,
              notes, is_edited, edit_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            createId('chk'),
            newPileId,
            c.observedAt || now,
            c.source === 'sensor' ? 'sensor' : 'manual',
            JSON.stringify(Array.isArray(c.temperatureReadings) ? c.temperatureReadings : []),
            c.temperatureDescriptive || 'unknown',
            c.moistureLevel || 'not_checked',
            c.moistureMeterPercent ?? null,
            c.moistureMeterDevice || null,
            c.moistureMeterMethod || null,
            c.phTestMethod || 'not_tested',
            c.phValue ?? null,
            c.phKitName || null,
            c.phKitColorLabel || null,
            c.phPhotoUrl || null,
            c.smell || 'not_checked',
            c.smellNotes || null,
            c.appearance || '',
            JSON.stringify(Array.isArray(c.appearancePhotoUrls) ? c.appearancePhotoUrls : []),
            c.lastTurned || 'unknown',
            c.structure || 'unknown',
            c.drainage || 'unknown',
            JSON.stringify(Array.isArray(c.greensAdded) ? c.greensAdded : []),
            JSON.stringify(Array.isArray(c.brownsAdded) ? c.brownsAdded : []),
            c.materialsVolumeNote || null,
            c.largePiecesChopped || 'unknown',
            JSON.stringify(Array.isArray(c.pests) ? c.pests : []),
            c.pestNotes || null,
            c.cnRatio ?? null,
            c.cnRatioSource || null,
            c.oxygenPercent ?? null,
            c.ecMsCm ?? null,
            c.organicMatterPercent ?? null,
            c.pileSize || null,
            c.ambientWeather || null,
            c.brownsToGreensRatio || null,
            c.coverStatus || null,
            JSON.stringify(Array.isArray(c.biologicalSigns) ? c.biologicalSigns : []),
            c.notes || null,
            c.isEdited ? 1 : 0,
            Number(c.editCount || 0),
            c.createdAt || now,
            now
          );
          restoredChecks += 1;
        }
      }
    }

    res.status(201).json({ restoredSites, restoredPiles, restoredChecks });
  });

  app.delete('/api/auth/account', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    res.clearCookie(SESSION_COOKIE);
    res.clearCookie(GUEST_COOKIE);
    res.json({ deleted: true });
  });

  // --- OPTIONAL PHOTO UPLOADS ---
  app.post('/api/uploads', (req, res) => {
    resolveOrCreateUser(db, req, res);
    const { dataUrl, filename } = req.body || {};
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Only image uploads (PNG, JPG, WebP) are supported.' });
      return;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Unsupported image format. Use PNG, JPEG, or WebP.' });
      return;
    }
    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      res.status(413).json({ error: 'Image must be 5 MB or smaller.' });
      return;
    }
    const safeName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(uploadsDir, safeName), buffer);
    res.status(201).json({
      url: `/uploads/${safeName}`,
      originalFilename: filename || safeName,
    });
  });

  // --- SAMPLE DATA HELPER ---
  app.post('/api/sample-garden', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const timeZone = String(req.body?.timeZone || 'UTC');
    const { siteId } = seedExampleGarden(db, user.id, timeZone);
    res.status(201).json({ siteId });
  });

  // --- SITES & SHARING ---
  app.get('/api/sites', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const sites = getUserSites(user);
    const rules = getAllGuidanceRules(db);

    const enriched = sites.map((site) => {
      const pileRows = db
        .prepare('SELECT * FROM piles WHERE site_id = ? ORDER BY created_at DESC')
        .all(site.id) as Record<string, unknown>[];
      const piles = pileRows.map((pr) => {
        const pile = mapPileRow(pr);
        const checks = getChecksForPile(pile.id);
        const sensorRows = db
          .prepare('SELECT * FROM sensor_devices WHERE pile_id = ?')
          .all(pile.id) as Record<string, unknown>[];
        const sensors = sensorRows.map(mapSensorDeviceRow);
        const sensorReadings = getSensorReadingsForPile(db, pile.id);
        const remRows = db
          .prepare('SELECT * FROM reminders WHERE pile_id = ?')
          .all(pile.id) as Record<string, unknown>[];
        const reminders = remRows.map((r) => mapReminderRow(r, pile.name));
        const taskCompletions = getTaskCompletionsForPile(pile.id, pile.name);

        const { assessment, analysis } = analyzeCompostBatch({
          pile,
          checks,
          rules,
          sensors,
          sensorReadings,
          reminders,
          taskCompletions,
          acknowledgedFingerprints: getAckSet(user.id),
          allowRepeatAlerts: user.allowRepeatAlerts,
        });

        const latestCheck = checks[0];
        const latestTempDisplay = latestCheck?.temperatureReadings?.[0]
          ? `${latestCheck.temperatureReadings[0].value}°${latestCheck.temperatureReadings[0].unit}`
          : latestCheck && latestCheck.temperatureDescriptive !== 'unknown'
            ? latestCheck.temperatureDescriptive
            : null;

        return {
          ...pile,
          checkCount: checks.length,
          latestCheckAt: latestCheck?.observedAt || null,
          latestTempDisplay,
          latestMoisture: latestCheck?.moistureLevel || 'not_checked',
          stage: assessment.stage,
          stageLabel: assessment.stageLabel,
          confidence: assessment.confidence,
          mainNextStep: assessment.mainNextStep,
          attentionCount: analysis.smartAlerts.length,
          healthStatus: analysis.simple.healthStatus,
          healthLabel: analysis.simple.healthLabel,
          headline: analysis.simple.headline,
          readinessPercentage: analysis.readiness.percentage,
          readinessLabel: analysis.simple.readinessLabel,
          currentStageSimple: analysis.simple.currentStageSimple,
          dailyTasks: analysis.dailyTasks,
        };
      });
      return { ...site, piles };
    });

    res.json({ sites: enriched });
  });

  app.post('/api/sites', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const { name, location, timeZone, notes } = req.body || {};
    const tz = timeZone || 'UTC';
    const check = validateSiteInput({ name, timeZone: tz });
    if (!check.valid) {
      res.status(400).json({ error: Object.values(check.errors)[0], errors: check.errors });
      return;
    }
    const id = createId('site');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO sites (id, owner_id, name, location, time_zone, notes, is_private, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(id, user.id, name.trim(), location?.trim() || null, tz, notes?.trim() || null, now, now);

    const row = db.prepare('SELECT * FROM sites WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ site: mapSiteRow(db, row, 'owner') });
  });

  app.patch('/api/sites/:siteId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const role = getSiteRoleForUser(db, req.params.siteId, user);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only site owners can update site settings.' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM sites WHERE id = ?')
      .get(req.params.siteId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Site not found.' });
      return;
    }
    const name = req.body?.name ?? String(existing.name);
    const timeZone = req.body?.timeZone ?? String(existing.time_zone);
    const check = validateSiteInput({ name, timeZone });
    if (!check.valid) {
      res.status(400).json({ error: Object.values(check.errors)[0], errors: check.errors });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE sites SET name = ?, location = ?, time_zone = ?, notes = ?, updated_at = ? WHERE id = ?`
    ).run(
      name.trim(),
      req.body?.location !== undefined ? req.body.location?.trim() || null : existing.location,
      timeZone,
      req.body?.notes !== undefined ? req.body.notes?.trim() || null : existing.notes,
      now,
      req.params.siteId
    );
    const updated = db
      .prepare('SELECT * FROM sites WHERE id = ?')
      .get(req.params.siteId) as Record<string, unknown>;
    res.json({ site: mapSiteRow(db, updated, 'owner') });
  });

  app.delete('/api/sites/:siteId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const role = getSiteRoleForUser(db, req.params.siteId, user);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only site owners can delete a site.' });
      return;
    }
    db.prepare('DELETE FROM sites WHERE id = ?').run(req.params.siteId);
    res.json({ deleted: true });
  });

  app.post('/api/sites/:siteId/shares', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const role = getSiteRoleForUser(db, req.params.siteId, user);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only site owners can manage sharing.' });
      return;
    }
    const { memberEmail, memberName, role: shareRole } = req.body || {};
    if (!memberEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(memberEmail))) {
      res.status(400).json({ error: 'Please enter a valid team member email.' });
      return;
    }
    if (!['owner', 'editor', 'viewer'].includes(shareRole)) {
      res.status(400).json({ error: 'Role must be owner, editor, or viewer.' });
      return;
    }
    const cleanEmail = String(memberEmail).trim().toLowerCase();
    const cleanName = String(memberName || cleanEmail.split('@')[0]).trim();
    const now = new Date().toISOString();

    const existing = db
      .prepare('SELECT id FROM site_shares WHERE site_id = ? AND lower(member_email) = ?')
      .get(req.params.siteId, cleanEmail) as { id: string } | undefined;

    if (existing) {
      db.prepare('UPDATE site_shares SET member_name = ?, role = ? WHERE id = ?').run(
        cleanName,
        shareRole,
        existing.id
      );
    } else {
      db.prepare(
        `INSERT INTO site_shares (id, site_id, member_email, member_name, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(createId('shr'), req.params.siteId, cleanEmail, cleanName, shareRole, now);
    }
    const updatedSite = db
      .prepare('SELECT * FROM sites WHERE id = ?')
      .get(req.params.siteId) as Record<string, unknown>;
    res.status(201).json({ site: mapSiteRow(db, updatedSite, 'owner') });
  });

  app.delete('/api/sites/:siteId/shares/:shareId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const role = getSiteRoleForUser(db, req.params.siteId, user);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only site owners can remove shared members.' });
      return;
    }
    db.prepare('DELETE FROM site_shares WHERE id = ? AND site_id = ?').run(
      req.params.shareId,
      req.params.siteId
    );
    const updatedSite = db
      .prepare('SELECT * FROM sites WHERE id = ?')
      .get(req.params.siteId) as Record<string, unknown>;
    res.json({ site: mapSiteRow(db, updatedSite, 'owner') });
  });

  // --- PILES ---
  app.post('/api/piles', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const {
      siteId,
      name,
      method,
      startDate,
      intendedUse,
      dimensionsOrVolume,
      materialsUsed,
      notes,
      coverPhotoUrl,
      expectActiveHeating,
    } = req.body || {};

    const role = getSiteRoleForUser(db, String(siteId || ''), user);
    if (!canEditRole(role)) {
      res.status(403).json({ error: 'You do not have permission to add piles to this site.' });
      return;
    }
    const check = validatePileInput({ name, method, startDate, intendedUse });
    if (!check.valid) {
      res.status(400).json({ error: Object.values(check.errors)[0], errors: check.errors });
      return;
    }
    const id = createId('pile');
    const now = new Date().toISOString();
    const expectHeat =
      expectActiveHeating !== undefined
        ? expectActiveHeating
          ? 1
          : 0
        : method === 'hot_pile' || method === 'in_vessel' || method === 'windrow'
          ? 1
          : 0;

    db.prepare(
      `INSERT INTO piles (
        id, site_id, name, method, start_date, intended_use,
        dimensions_or_volume, materials_used_json, notes, cover_photo_url,
        expect_active_heating, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      siteId,
      name.trim(),
      method,
      startDate || '',
      intendedUse,
      dimensionsOrVolume?.trim() || null,
      JSON.stringify(Array.isArray(materialsUsed) ? materialsUsed : []),
      notes?.trim() || null,
      coverPhotoUrl || null,
      expectHeat,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM piles WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ pile: mapPileRow(created) });
  });

  app.get('/api/piles/:pileId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access) {
      res.status(404).json({ error: 'Pile not found or access denied.' });
      return;
    }
    res.json(buildPileDetail(access.pile, access.site, user));
  });

  app.patch('/api/piles/:pileId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access) {
      res.status(404).json({ error: 'Pile not found.' });
      return;
    }
    if (!canEditRole(access.role)) {
      res.status(403).json({ error: 'Viewers cannot edit piles.' });
      return;
    }

    const existing = access.pile;
    const nextName = req.body?.name ?? existing.name;
    const nextMethod = (req.body?.method ?? existing.method) as CompostMethod;
    const nextStartDate = req.body?.startDate ?? existing.startDate;
    const nextUse = req.body?.intendedUse ?? existing.intendedUse;

    const check = validatePileInput({
      name: nextName,
      method: nextMethod,
      startDate: nextStartDate,
      intendedUse: nextUse,
    });
    if (!check.valid) {
      res.status(400).json({ error: Object.values(check.errors)[0], errors: check.errors });
      return;
    }

    const now = new Date().toISOString();
    const methodChangedAt =
      nextMethod !== existing.method ? now : existing.methodChangedAt || null;
    const nextExpectHeat =
      req.body?.expectActiveHeating !== undefined
        ? req.body.expectActiveHeating
          ? 1
          : 0
        : nextMethod === 'hot_pile' || nextMethod === 'in_vessel' || nextMethod === 'windrow'
          ? 1
          : nextMethod === 'worm_bin' || nextMethod === 'passive_pile' || nextMethod === 'not_sure'
            ? 0
            : existing.expectActiveHeating
              ? 1
              : 0;

    db.prepare(
      `UPDATE piles
       SET name = ?, method = ?, method_changed_at = ?, start_date = ?, intended_use = ?,
           dimensions_or_volume = ?, materials_used_json = ?, notes = ?, cover_photo_url = ?,
           expect_active_heating = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextName.trim(),
      nextMethod,
      methodChangedAt,
      nextStartDate,
      nextUse,
      req.body?.dimensionsOrVolume !== undefined
        ? req.body.dimensionsOrVolume?.trim() || null
        : existing.dimensionsOrVolume || null,
      req.body?.materialsUsed !== undefined
        ? JSON.stringify(Array.isArray(req.body.materialsUsed) ? req.body.materialsUsed : [])
        : JSON.stringify(existing.materialsUsed),
      req.body?.notes !== undefined
        ? req.body.notes?.trim() || null
        : existing.notes || null,
      req.body?.coverPhotoUrl !== undefined
        ? req.body.coverPhotoUrl || null
        : existing.coverPhotoUrl || null,
      nextExpectHeat,
      now,
      existing.id
    );

    const updatedRow = db
      .prepare('SELECT * FROM piles WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    res.json({ pile: mapPileRow(updatedRow), methodChanged: nextMethod !== existing.method });
  });

  app.delete('/api/piles/:pileId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access) {
      res.status(404).json({ error: 'Pile not found.' });
      return;
    }
    if (access.role !== 'owner') {
      res.status(403).json({ error: 'Only site owners can delete a pile.' });
      return;
    }
    db.prepare('DELETE FROM piles WHERE id = ?').run(access.pile.id);
    res.json({ deleted: true });
  });

  // --- MANUAL CHECKS (PARTIAL ALLOWED, EDITED INDICATOR PRESERVED) ---
  app.post('/api/piles/:pileId/checks', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access) {
      res.status(404).json({ error: 'Pile not found.' });
      return;
    }
    if (!canEditRole(access.role)) {
      res.status(403).json({ error: 'Viewers cannot add checks.' });
      return;
    }

    const body = req.body || {};
    const observedAt = body.observedAt || new Date().toISOString();
    const validation = validateCheckInput({ ...body, observedAt });
    if (!validation.valid) {
      res.status(400).json({
        error: Object.values(validation.errors)[0],
        errors: validation.errors,
      });
      return;
    }

    const id = createId('chk');
    const now = new Date().toISOString();
    const tempReadings = Array.isArray(body.temperatureReadings)
      ? body.temperatureReadings.map((r: Record<string, unknown>) => ({
          id: String(r.id || createId('tr')),
          value: Number(r.value),
          unit: r.unit === 'F' ? 'F' : 'C',
          location: r.location || 'center',
          customLocation: r.customLocation ? String(r.customLocation).trim() : undefined,
          thermometerDevice: r.thermometerDevice
            ? String(r.thermometerDevice).trim()
            : undefined,
          probeDepth: r.probeDepth ? String(r.probeDepth).trim() : undefined,
        }))
      : [];

    const moisturePct =
      body.moistureMeterPercent !== undefined &&
      body.moistureMeterPercent !== null &&
      body.moistureMeterPercent !== ''
        ? Number(body.moistureMeterPercent)
        : null;

    const phVal =
      body.phValue !== undefined && body.phValue !== null && body.phValue !== ''
        ? Number(body.phValue)
        : null;
    const cnVal =
      body.cnRatio !== undefined && body.cnRatio !== null && body.cnRatio !== ''
        ? Number(body.cnRatio)
        : null;
    const o2Val =
      body.oxygenPercent !== undefined && body.oxygenPercent !== null && body.oxygenPercent !== ''
        ? Number(body.oxygenPercent)
        : null;
    const ecVal =
      body.ecMsCm !== undefined && body.ecMsCm !== null && body.ecMsCm !== ''
        ? Number(body.ecMsCm)
        : null;
    const omVal =
      body.organicMatterPercent !== undefined &&
      body.organicMatterPercent !== null &&
      body.organicMatterPercent !== ''
        ? Number(body.organicMatterPercent)
        : null;

    db.prepare(
      `INSERT INTO checks (
        id, pile_id, observed_at, source,
        temperature_readings_json, temperature_descriptive,
        moisture_level, moisture_meter_percent, moisture_meter_device, moisture_meter_method,
        ph_test_method, ph_value, ph_kit_name, ph_kit_color_label, ph_photo_url,
        smell, smell_notes, appearance, appearance_photo_urls_json,
        last_turned, structure, drainage,
        greens_added_json, browns_added_json, materials_volume_note, large_pieces_chopped,
        pests_json, pest_notes, cn_ratio, cn_ratio_source, oxygen_percent, ec_ms_cm, organic_matter_percent,
        pile_size, ambient_weather, browns_to_greens_ratio, cover_status, biological_signs_json,
        notes, is_edited, edit_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    ).run(
      id,
      access.pile.id,
      observedAt,
      body.source === 'sensor' ? 'sensor' : 'manual',
      JSON.stringify(tempReadings),
      body.temperatureDescriptive || 'unknown',
      body.moistureLevel || 'not_checked',
      moisturePct,
      body.moistureMeterDevice?.trim() || null,
      body.moistureMeterMethod || null,
      body.phTestMethod || 'not_tested',
      phVal,
      body.phKitName?.trim() || null,
      body.phKitColorLabel?.trim() || null,
      body.phPhotoUrl || null,
      body.smell || 'not_checked',
      body.smellNotes?.trim() || null,
      body.appearance || '',
      JSON.stringify(Array.isArray(body.appearancePhotoUrls) ? body.appearancePhotoUrls : []),
      body.lastTurned || 'unknown',
      body.structure || 'unknown',
      body.drainage || 'unknown',
      JSON.stringify(Array.isArray(body.greensAdded) ? body.greensAdded : []),
      JSON.stringify(Array.isArray(body.brownsAdded) ? body.brownsAdded : []),
      body.materialsVolumeNote?.trim() || null,
      body.largePiecesChopped || 'unknown',
      JSON.stringify(Array.isArray(body.pests) ? body.pests : []),
      body.pestNotes?.trim() || null,
      cnVal,
      body.cnRatioSource || null,
      o2Val,
      ecVal,
      omVal,
      body.pileSize || null,
      body.ambientWeather || null,
      body.brownsToGreensRatio || null,
      body.coverStatus || null,
      JSON.stringify(Array.isArray(body.biologicalSigns) ? body.biologicalSigns : []),
      body.notes?.trim() || null,
      now,
      now
    );

    const row = db.prepare('SELECT * FROM checks WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({
      check: mapCheckRow(row),
      detail: buildPileDetail(access.pile, access.site, user),
    });
  });

  app.patch('/api/checks/:checkId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT * FROM checks WHERE id = ?')
      .get(req.params.checkId) as Record<string, unknown> | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Check record not found.' });
      return;
    }
    const existing = mapCheckRow(existingRow);
    const access = getAccessiblePile(existing.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'You do not have permission to edit this check.' });
      return;
    }

    const body = req.body || {};
    const observedAt = body.observedAt ?? existing.observedAt;
    const validation = validateCheckInput({
      observedAt,
      temperatureReadings: body.temperatureReadings ?? existing.temperatureReadings,
      moistureMeterPercent:
        body.moistureMeterPercent !== undefined
          ? body.moistureMeterPercent
          : existing.moistureMeterPercent,
      phValue: body.phValue !== undefined ? body.phValue : existing.phValue,
    });
    if (!validation.valid) {
      res.status(400).json({
        error: Object.values(validation.errors)[0],
        errors: validation.errors,
      });
      return;
    }

    const tempReadings =
      body.temperatureReadings !== undefined
        ? body.temperatureReadings.map((r: Record<string, unknown>) => ({
            id: String(r.id || createId('tr')),
            value: Number(r.value),
            unit: r.unit === 'F' ? 'F' : 'C',
            location: r.location || 'center',
            customLocation: r.customLocation ? String(r.customLocation).trim() : undefined,
            thermometerDevice: r.thermometerDevice
              ? String(r.thermometerDevice).trim()
              : undefined,
            probeDepth: r.probeDepth ? String(r.probeDepth).trim() : undefined,
          }))
        : existing.temperatureReadings;

    const moisturePct =
      body.moistureMeterPercent === undefined
        ? existing.moistureMeterPercent
        : body.moistureMeterPercent === null || body.moistureMeterPercent === ''
          ? null
          : Number(body.moistureMeterPercent);

    const phVal =
      body.phValue === undefined
        ? existing.phValue
        : body.phValue === null || body.phValue === ''
          ? null
          : Number(body.phValue);

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE checks SET
        observed_at = ?,
        temperature_readings_json = ?,
        temperature_descriptive = ?,
        moisture_level = ?,
        moisture_meter_percent = ?,
        moisture_meter_device = ?,
        moisture_meter_method = ?,
        ph_test_method = ?,
        ph_value = ?,
        ph_kit_name = ?,
        ph_kit_color_label = ?,
        ph_photo_url = ?,
        smell = ?,
        smell_notes = ?,
        appearance = ?,
        appearance_photo_urls_json = ?,
        last_turned = ?,
        structure = ?,
        drainage = ?,
        greens_added_json = ?,
        browns_added_json = ?,
        materials_volume_note = ?,
        large_pieces_chopped = ?,
        pests_json = ?,
        pest_notes = ?,
        cn_ratio = ?,
        cn_ratio_source = ?,
        oxygen_percent = ?,
        ec_ms_cm = ?,
        organic_matter_percent = ?,
        notes = ?,
        is_edited = 1,
        edit_count = edit_count + 1,
        updated_at = ?
      WHERE id = ?`
    ).run(
      observedAt,
      JSON.stringify(tempReadings),
      body.temperatureDescriptive ?? existing.temperatureDescriptive,
      body.moistureLevel ?? existing.moistureLevel,
      moisturePct ?? null,
      body.moistureMeterDevice !== undefined
        ? body.moistureMeterDevice?.trim() || null
        : existing.moistureMeterDevice || null,
      body.moistureMeterMethod !== undefined
        ? body.moistureMeterMethod || null
        : existing.moistureMeterMethod || null,
      body.phTestMethod ?? existing.phTestMethod,
      phVal ?? null,
      body.phKitName !== undefined
        ? body.phKitName?.trim() || null
        : existing.phKitName || null,
      body.phKitColorLabel !== undefined
        ? body.phKitColorLabel?.trim() || null
        : existing.phKitColorLabel || null,
      body.phPhotoUrl !== undefined
        ? body.phPhotoUrl || null
        : existing.phPhotoUrl || null,
      body.smell ?? existing.smell,
      body.smellNotes !== undefined
        ? body.smellNotes?.trim() || null
        : existing.smellNotes || null,
      body.appearance !== undefined ? body.appearance : existing.appearance || '',
      JSON.stringify(
        body.appearancePhotoUrls !== undefined
          ? body.appearancePhotoUrls
          : existing.appearancePhotoUrls
      ),
      body.lastTurned ?? existing.lastTurned,
      body.structure ?? existing.structure,
      body.drainage ?? existing.drainage,
      JSON.stringify(body.greensAdded ?? existing.greensAdded),
      JSON.stringify(body.brownsAdded ?? existing.brownsAdded),
      body.materialsVolumeNote !== undefined
        ? body.materialsVolumeNote?.trim() || null
        : existing.materialsVolumeNote || null,
      body.largePiecesChopped ?? existing.largePiecesChopped,
      JSON.stringify(body.pests ?? existing.pests),
      body.pestNotes !== undefined
        ? body.pestNotes?.trim() || null
        : existing.pestNotes || null,
      body.cnRatio === undefined
        ? existing.cnRatio ?? null
        : body.cnRatio === null || body.cnRatio === ''
          ? null
          : Number(body.cnRatio),
      body.cnRatioSource !== undefined
        ? body.cnRatioSource || null
        : existing.cnRatioSource || null,
      body.oxygenPercent === undefined
        ? existing.oxygenPercent ?? null
        : body.oxygenPercent === null || body.oxygenPercent === ''
          ? null
          : Number(body.oxygenPercent),
      body.ecMsCm === undefined
        ? existing.ecMsCm ?? null
        : body.ecMsCm === null || body.ecMsCm === ''
          ? null
          : Number(body.ecMsCm),
      body.organicMatterPercent === undefined
        ? existing.organicMatterPercent ?? null
        : body.organicMatterPercent === null || body.organicMatterPercent === ''
          ? null
          : Number(body.organicMatterPercent),
      body.notes !== undefined ? body.notes?.trim() || null : existing.notes || null,
      now,
      existing.id
    );

    const updated = db
      .prepare('SELECT * FROM checks WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    res.json({
      check: mapCheckRow(updated),
      detail: buildPileDetail(access.pile, access.site, user),
    });
  });

  app.delete('/api/checks/:checkId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT pile_id FROM checks WHERE id = ?')
      .get(req.params.checkId) as { pile_id: string } | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Check record not found.' });
      return;
    }
    const access = getAccessiblePile(existingRow.pile_id, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    db.prepare('DELETE FROM checks WHERE id = ?').run(req.params.checkId);
    res.json({ deleted: true, detail: buildPileDetail(access.pile, access.site, user) });
  });

  // --- ACTION LOG ---
  app.post('/api/piles/:pileId/actions', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access) {
      res.status(404).json({ error: 'Pile not found.' });
      return;
    }
    if (!canEditRole(access.role)) {
      res.status(403).json({ error: 'Viewers cannot log actions.' });
      return;
    }
    const { actionType, performedAt, amount, notes } = req.body || {};
    const when = performedAt || new Date().toISOString();
    const check = validateActionInput({ actionType, performedAt: when });
    if (!check.valid) {
      res.status(400).json({ error: Object.values(check.errors)[0], errors: check.errors });
      return;
    }
    const id = createId('act');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO actions (id, pile_id, action_type, performed_at, amount, notes, is_edited, edit_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    ).run(id, access.pile.id, actionType, when, amount?.trim() || null, notes?.trim() || null, now, now);

    const row = db.prepare('SELECT * FROM actions WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({
      action: mapActionRow(row),
      detail: buildPileDetail(access.pile, access.site, user),
    });
  });

  app.patch('/api/actions/:actionId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT * FROM actions WHERE id = ?')
      .get(req.params.actionId) as Record<string, unknown> | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Action not found.' });
      return;
    }
    const existing = mapActionRow(existingRow);
    const access = getAccessiblePile(existing.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const actionType = req.body?.actionType ?? existing.actionType;
    const performedAt = req.body?.performedAt ?? existing.performedAt;
    const check = validateActionInput({ actionType, performedAt });
    if (!check.valid) {
      res.status(400).json({ error: Object.values(check.errors)[0], errors: check.errors });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE actions
       SET action_type = ?, performed_at = ?, amount = ?, notes = ?,
           is_edited = 1, edit_count = edit_count + 1, updated_at = ?
       WHERE id = ?`
    ).run(
      actionType,
      performedAt,
      req.body?.amount !== undefined ? req.body.amount?.trim() || null : existing.amount || null,
      req.body?.notes !== undefined ? req.body.notes?.trim() || null : existing.notes || null,
      now,
      existing.id
    );
    const updated = db
      .prepare('SELECT * FROM actions WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    res.json({
      action: mapActionRow(updated),
      detail: buildPileDetail(access.pile, access.site, user),
    });
  });

  app.delete('/api/actions/:actionId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT pile_id FROM actions WHERE id = ?')
      .get(req.params.actionId) as { pile_id: string } | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Action not found.' });
      return;
    }
    const access = getAccessiblePile(existingRow.pile_id, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    db.prepare('DELETE FROM actions WHERE id = ?').run(req.params.actionId);
    res.json({ deleted: true, detail: buildPileDetail(access.pile, access.site, user) });
  });

  // --- STATELESS COMPOST CALCULATOR (Enter readings -> Calculate -> Explain -> Optional Save) ---
  app.post('/api/calculate', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const body = req.body || {};
    const rules = getAllGuidanceRules(db);

    let targetPile: Pile | null = null;
    let existingChecks: CheckRecord[] = [];
    let existingSensors: SensorDevice[] = [];
    let existingSensorReadings: SensorReading[] = [];
    let existingReminders: Reminder[] = [];
    let existingCompletions: TaskCompletionRecord[] = [];

    if (body.pileId) {
      const access = getAccessiblePile(String(body.pileId), user);
      if (!access) {
        res.status(404).json({ error: 'Selected batch not found or access denied.' });
        return;
      }
      targetPile = {
        ...access.pile,
        method: (body.method || access.pile.method) as CompostMethod,
        intendedUse: (body.intendedUse || access.pile.intendedUse) as Pile['intendedUse'],
        expectActiveHeating:
          body.expectActiveHeating !== undefined
            ? Boolean(body.expectActiveHeating)
            : access.pile.expectActiveHeating,
      };
      existingChecks = getChecksForPile(access.pile.id);
      const sensorRows = db
        .prepare('SELECT * FROM sensor_devices WHERE pile_id = ?')
        .all(access.pile.id) as Record<string, unknown>[];
      existingSensors = sensorRows.map(mapSensorDeviceRow);
      existingSensorReadings = getSensorReadingsForPile(db, access.pile.id);
      const remRows = db
        .prepare('SELECT * FROM reminders WHERE pile_id = ?')
        .all(access.pile.id) as Record<string, unknown>[];
      existingReminders = remRows.map((r) => mapReminderRow(r, access.pile.name));
      existingCompletions = getTaskCompletionsForPile(access.pile.id, access.pile.name);
    } else {
      const method = (body.method || '') as CompostMethod;
      if (!VALID_METHODS.includes(method)) {
        res.status(400).json({
          error: 'Please select a compost method before calculating.',
        });
        return;
      }
      const nowIso = new Date().toISOString();
      targetPile = {
        id: 'calc_preview',
        siteId: 'calc_site',
        name: String(body.pileName || 'Quick Calculator Batch').slice(0, 120),
        method,
        startDate: body.startDate ? String(body.startDate) : '',
        intendedUse: (body.intendedUse || 'garden') as Pile['intendedUse'],
        materialsUsed: Array.isArray(body.materialsUsed) ? body.materialsUsed : [],
        expectActiveHeating:
          body.expectActiveHeating !== undefined
            ? Boolean(body.expectActiveHeating)
            : method === 'hot_pile' || method === 'in_vessel' || method === 'windrow',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const chk = body.check || {};
    const observedAt = chk.observedAt || new Date().toISOString();
    const rawTemps = Array.isArray(chk.temperatureReadings) ? chk.temperatureReadings : [];
    const parsedTemps: TemperatureReading[] = rawTemps.map(
      (r: Partial<TemperatureReading>, idx: number) => ({
        id: r.id || `calc_t_${idx}`,
        value: Number(r.value),
        unit: r.unit === 'F' ? 'F' : 'C',
        location: (r.location || 'center') as TemperatureReading['location'],
        customLocation: r.customLocation?.trim() || undefined,
        thermometerDevice: r.thermometerDevice?.trim() || undefined,
        probeDepth: r.probeDepth?.trim() || undefined,
      })
    );

    const validation = validateCheckInput({
      observedAt,
      temperatureReadings: parsedTemps,
      moistureMeterPercent: chk.moistureMeterPercent,
      phValue: chk.phValue,
      phTestMethod: chk.phTestMethod,
      phKitColorLabel: chk.phKitColorLabel,
      cnRatio: chk.cnRatio,
      oxygenPercent: chk.oxygenPercent,
      ecMsCm: chk.ecMsCm,
      organicMatterPercent: chk.organicMatterPercent,
    });
    if (!validation.valid) {
      res.status(400).json({
        error: Object.values(validation.errors)[0],
        errors: validation.errors,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const previewCheck: CheckRecord = {
      id: 'calc_check_preview',
      pileId: targetPile.id,
      observedAt,
      source: 'manual',
      temperatureReadings: parsedTemps,
      temperatureDescriptive: chk.temperatureDescriptive || 'unknown',
      moistureLevel: chk.moistureLevel || 'not_checked',
      moistureMeterPercent:
        chk.moistureMeterPercent !== undefined &&
        chk.moistureMeterPercent !== null &&
        chk.moistureMeterPercent !== ''
          ? Number(chk.moistureMeterPercent)
          : null,
      moistureMeterDevice: chk.moistureMeterDevice || '',
      moistureMeterMethod: chk.moistureMeterMethod || '',
      phTestMethod: chk.phTestMethod || 'not_tested',
      phValue:
        chk.phValue !== undefined && chk.phValue !== null && chk.phValue !== ''
          ? Number(chk.phValue)
          : null,
      phKitName: chk.phKitName || '',
      phKitColorLabel: chk.phKitColorLabel || '',
      phPhotoUrl: chk.phPhotoUrl || '',
      smell: chk.smell || 'not_checked',
      smellNotes: chk.smellNotes || '',
      appearance: chk.appearance || '',
      appearancePhotoUrls: Array.isArray(chk.appearancePhotoUrls) ? chk.appearancePhotoUrls : [],
      lastTurned: chk.lastTurned || 'unknown',
      structure: chk.structure || 'unknown',
      drainage: chk.drainage || 'unknown',
      greensAdded: Array.isArray(chk.greensAdded) ? chk.greensAdded : [],
      brownsAdded: Array.isArray(chk.brownsAdded) ? chk.brownsAdded : [],
      materialsVolumeNote: chk.materialsVolumeNote || '',
      largePiecesChopped: chk.largePiecesChopped || 'unknown',
      pests: Array.isArray(chk.pests) ? chk.pests : [],
      pestNotes: chk.pestNotes || '',
      cnRatio:
        chk.cnRatio !== undefined && chk.cnRatio !== null && chk.cnRatio !== ''
          ? Number(chk.cnRatio)
          : null,
      cnRatioSource: chk.cnRatioSource || '',
      oxygenPercent:
        chk.oxygenPercent !== undefined && chk.oxygenPercent !== null && chk.oxygenPercent !== ''
          ? Number(chk.oxygenPercent)
          : null,
      ecMsCm:
        chk.ecMsCm !== undefined && chk.ecMsCm !== null && chk.ecMsCm !== ''
          ? Number(chk.ecMsCm)
          : null,
      organicMatterPercent:
        chk.organicMatterPercent !== undefined &&
        chk.organicMatterPercent !== null &&
        chk.organicMatterPercent !== ''
          ? Number(chk.organicMatterPercent)
          : null,
      pileSize: chk.pileSize || 'unknown',
      ambientWeather: chk.ambientWeather || 'unknown',
      brownsToGreensRatio: chk.brownsToGreensRatio || 'unknown',
      coverStatus: chk.coverStatus || 'unknown',
      biologicalSigns: Array.isArray(chk.biologicalSigns) ? chk.biologicalSigns : [],
      notes: chk.notes || '',
      isEdited: false,
      editCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const combinedChecks = [previewCheck, ...existingChecks];
    const { assessment, analysis } = analyzeCompostBatch({
      pile: targetPile,
      checks: combinedChecks,
      rules,
      sensors: existingSensors,
      sensorReadings: existingSensorReadings,
      reminders: existingReminders,
      taskCompletions: existingCompletions,
      acknowledgedFingerprints: getAckSet(user.id),
      allowRepeatAlerts: user.allowRepeatAlerts,
    });

    res.json({
      pile: targetPile,
      previewCheck,
      historyChecksIncluded: existingChecks.length,
      assessment,
      analysis,
      applicableRules: getPublishedRulesForMethod(rules, targetPile.method),
      saved: false,
    });
  });

  // --- SENSORS (SENSOR-READY DESIGN) ---
  app.post('/api/piles/:pileId/sensors', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const {
      name,
      model,
      sensorType,
      probeLocation,
      customLocation,
      probeDepth,
      calibrationDate,
      batteryPercent,
      connectionStatus,
      staleAfterHours,
      accuracyReviewed,
      reviewNotes,
    } = req.body || {};

    if (!name || !String(name).trim() || !model || !String(model).trim()) {
      res.status(400).json({ error: 'Device name and model are required.' });
      return;
    }
    const validTypes = [
      'temperature_probe',
      'moisture_sensor',
      'ambient_temp_humidity',
      'other_reviewed',
    ];
    if (!validTypes.includes(sensorType)) {
      res.status(400).json({ error: 'Unsupported sensor type.' });
      return;
    }
    if (sensorType === 'other_reviewed' && !accuracyReviewed) {
      res.status(400).json({
        error:
          'Other sensor types can only be connected after device accuracy and compatibility have been reviewed.',
      });
      return;
    }

    const id = createId('sen');
    const now = new Date().toISOString();
    const apiKey = `cc_sen_${crypto.randomBytes(20).toString('hex')}`;
    const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
    const apiKeyPrefix = `${apiKey.slice(0, 14)}...`;

    db.prepare(
      `INSERT INTO sensor_devices (
        id, pile_id, name, model, sensor_type, probe_location, custom_location,
        probe_depth, calibration_date, battery_percent, connection_status,
        stale_after_hours, accuracy_reviewed, review_notes, api_key_hash, api_key_prefix,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      access.pile.id,
      String(name).trim(),
      String(model).trim(),
      sensorType,
      probeLocation || 'center',
      customLocation?.trim() || null,
      probeDepth?.trim() || null,
      calibrationDate || null,
      batteryPercent !== undefined && batteryPercent !== null && batteryPercent !== ''
        ? Number(batteryPercent)
        : null,
      connectionStatus || 'connected',
      Number(staleAfterHours || 6),
      accuracyReviewed === false ? 0 : 1,
      reviewNotes?.trim() || null,
      apiKeyHash,
      apiKeyPrefix,
      now,
      now
    );

    const created = db
      .prepare('SELECT * FROM sensor_devices WHERE id = ?')
      .get(id) as Record<string, unknown>;
    res.status(201).json({ sensor: mapSensorDeviceRow(created), apiKey });
  });

  app.post('/api/sensors/:sensorId/rotate-key', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT * FROM sensor_devices WHERE id = ?')
      .get(req.params.sensorId) as Record<string, unknown> | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Sensor device not found.' });
      return;
    }
    const existing = mapSensorDeviceRow(existingRow);
    const access = getAccessiblePile(existing.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const apiKey = `cc_sen_${crypto.randomBytes(20).toString('hex')}`;
    const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
    const apiKeyPrefix = `${apiKey.slice(0, 14)}...`;
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE sensor_devices SET api_key_hash = ?, api_key_prefix = ?, updated_at = ? WHERE id = ?'
    ).run(apiKeyHash, apiKeyPrefix, now, existing.id);

    const updated = db
      .prepare('SELECT * FROM sensor_devices WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    res.json({ sensor: mapSensorDeviceRow(updated), apiKey });
  });

  app.patch('/api/sensors/:sensorId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT * FROM sensor_devices WHERE id = ?')
      .get(req.params.sensorId) as Record<string, unknown> | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Sensor device not found.' });
      return;
    }
    const existing = mapSensorDeviceRow(existingRow);
    const access = getAccessiblePile(existing.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE sensor_devices
       SET name = ?, model = ?, probe_location = ?, custom_location = ?, probe_depth = ?,
           calibration_date = ?, battery_percent = ?, connection_status = ?,
           stale_after_hours = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      req.body?.name?.trim() || existing.name,
      req.body?.model?.trim() || existing.model,
      req.body?.probeLocation ?? existing.probeLocation,
      req.body?.customLocation !== undefined
        ? req.body.customLocation?.trim() || null
        : existing.customLocation || null,
      req.body?.probeDepth !== undefined
        ? req.body.probeDepth?.trim() || null
        : existing.probeDepth || null,
      req.body?.calibrationDate !== undefined
        ? req.body.calibrationDate || null
        : existing.calibrationDate || null,
      req.body?.batteryPercent !== undefined
        ? req.body.batteryPercent === null || req.body.batteryPercent === ''
          ? null
          : Number(req.body.batteryPercent)
        : existing.batteryPercent ?? null,
      req.body?.connectionStatus ?? existing.connectionStatus,
      req.body?.staleAfterHours !== undefined
        ? Number(req.body.staleAfterHours)
        : existing.staleAfterHours,
      now,
      existing.id
    );
    const updated = db
      .prepare('SELECT * FROM sensor_devices WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    res.json({ sensor: mapSensorDeviceRow(updated) });
  });

  app.delete('/api/sensors/:sensorId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const existingRow = db
      .prepare('SELECT pile_id FROM sensor_devices WHERE id = ?')
      .get(req.params.sensorId) as { pile_id: string } | undefined;
    if (!existingRow) {
      res.status(404).json({ error: 'Sensor device not found.' });
      return;
    }
    const access = getAccessiblePile(existingRow.pile_id, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    db.prepare('DELETE FROM sensor_devices WHERE id = ?').run(req.params.sensorId);
    res.json({ deleted: true });
  });

  app.post('/api/sensors/:sensorId/readings', (req, res) => {
    const sensorRow = db
      .prepare('SELECT * FROM sensor_devices WHERE id = ?')
      .get(req.params.sensorId) as Record<string, unknown> | undefined;
    if (!sensorRow) {
      res.status(404).json({ error: 'Sensor device not found.' });
      return;
    }
    const sensor = mapSensorDeviceRow(sensorRow);

    // Support EITHER per-device Bearer API key (ESP32 / Pi / LoRaWAN) OR authenticated user session
    const authHeader = String(req.headers.authorization || '');
    let authenticatedViaKey = false;
    let sessionUser: User | null = null;
    let sessionAccess: { pile: Pile; site: Site; role: ShareRole } | null = null;

    if (authHeader.startsWith('Bearer ')) {
      const providedKey = authHeader.slice(7).trim();
      const storedHash = sensorRow.api_key_hash ? String(sensorRow.api_key_hash) : '';
      if (!storedHash || !providedKey) {
        res.status(401).json({ error: 'Invalid or missing sensor API key.' });
        return;
      }
      const providedHashBuf = crypto.createHash('sha256').update(providedKey).digest();
      const storedHashBuf = Buffer.from(storedHash, 'hex');
      if (
        providedHashBuf.length !== storedHashBuf.length ||
        !crypto.timingSafeEqual(providedHashBuf, storedHashBuf)
      ) {
        res.status(401).json({ error: 'Invalid sensor API key.' });
        return;
      }
      authenticatedViaKey = true;
    } else {
      sessionUser = resolveOrCreateUser(db, req, res);
      sessionAccess = getAccessiblePile(sensor.pileId, sessionUser);
      if (!sessionAccess || !canEditRole(sessionAccess.role)) {
        res.status(403).json({
          error:
            'Permission denied. Send an Authorization: Bearer <sensor_api_key> header for hardware devices.',
        });
        return;
      }
    }

    const {
      metric,
      value,
      unit,
      recordedAt,
      batteryPercent,
      connectionStatus,
      dataQuality,
      isStaleOverride,
    } = req.body || {};

    if (value === undefined || value === null || Number.isNaN(Number(value))) {
      res.status(400).json({ error: 'A numeric measurement value is required.' });
      return;
    }
    const validMetrics = [
      'temperature',
      'moisture_percent',
      'ambient_temperature',
      'ambient_humidity',
    ];
    const resolvedMetric = validMetrics.includes(metric)
      ? metric
      : sensor.sensorType === 'moisture_sensor'
        ? 'moisture_percent'
        : 'temperature';
    const resolvedUnit =
      unit || (resolvedMetric.includes('temperature') ? '°C' : '%');
    const timestamp = recordedAt || new Date().toISOString();
    const now = new Date().toISOString();
    const connStatus = connectionStatus || sensor.connectionStatus;
    const bat =
      batteryPercent !== undefined && batteryPercent !== null && batteryPercent !== ''
        ? Number(batteryPercent)
        : sensor.batteryPercent ?? null;

    const id = createId('srd');
    db.prepare(
      `INSERT INTO sensor_readings (
        id, sensor_device_id, pile_id, metric, value, unit, recorded_at,
        probe_location, custom_location, probe_depth, calibration_date,
        battery_percent, connection_status, data_quality, is_stale_override, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      sensor.id,
      sensor.pileId,
      resolvedMetric,
      Number(value),
      resolvedUnit,
      timestamp,
      sensor.probeLocation,
      sensor.customLocation || null,
      sensor.probeDepth || null,
      sensor.calibrationDate || null,
      bat,
      connStatus,
      dataQuality || 'good',
      isStaleOverride ? 1 : 0,
      now
    );

    db.prepare(
      'UPDATE sensor_devices SET last_reading_at = ?, battery_percent = ?, connection_status = ?, updated_at = ? WHERE id = ?'
    ).run(timestamp, bat, connStatus, now, sensor.id);

    if (authenticatedViaKey || !sessionAccess || !sessionUser) {
      res.status(201).json({
        id,
        sensorId: sensor.id,
        pileId: sensor.pileId,
        metric: resolvedMetric,
        value: Number(value),
        unit: resolvedUnit,
        recordedAt: timestamp,
        accepted: true,
      });
      return;
    }

    res.status(201).json({
      id,
      detail: buildPileDetail(sessionAccess.pile, sessionAccess.site, sessionUser),
    });
  });

  // --- REMINDERS & ALERTS ---
  app.post('/api/piles/:pileId/reminders', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const { focus, title, cadenceDays, nextDueAt, notes } = req.body || {};
    const validFocus = ['general_check', 'temperature', 'moisture', 'smell', 'appearance'];
    if (!validFocus.includes(focus)) {
      res.status(400).json({ error: 'Invalid reminder focus.' });
      return;
    }
    if (!title || !String(title).trim()) {
      res.status(400).json({ error: 'Reminder title is required.' });
      return;
    }
    const days = Math.max(1, Math.min(365, Number(cadenceDays || 3)));
    const due =
      nextDueAt && !Number.isNaN(Date.parse(nextDueAt))
        ? new Date(nextDueAt).toISOString()
        : new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
    const id = createId('rem');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reminders (id, pile_id, focus, title, cadence_days, next_due_at, enabled, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(id, access.pile.id, focus, String(title).trim(), days, due, notes?.trim() || null, now, now);

    const created = db
      .prepare('SELECT * FROM reminders WHERE id = ?')
      .get(id) as Record<string, unknown>;
    res.status(201).json({ reminder: mapReminderRow(created, access.pile.name) });
  });

  app.patch('/api/reminders/:reminderId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const row = db
      .prepare('SELECT * FROM reminders WHERE id = ?')
      .get(req.params.reminderId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const existing = mapReminderRow(row);
    const access = getAccessiblePile(existing.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE reminders
       SET title = ?, focus = ?, cadence_days = ?, next_due_at = ?, enabled = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      req.body?.title?.trim() || existing.title,
      req.body?.focus || existing.focus,
      req.body?.cadenceDays !== undefined
        ? Math.max(1, Math.min(365, Number(req.body.cadenceDays)))
        : existing.cadenceDays,
      req.body?.nextDueAt || existing.nextDueAt,
      req.body?.enabled !== undefined ? (req.body.enabled ? 1 : 0) : existing.enabled ? 1 : 0,
      req.body?.notes !== undefined ? req.body.notes?.trim() || null : existing.notes || null,
      now,
      existing.id
    );
    const updated = db
      .prepare('SELECT * FROM reminders WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    res.json({ reminder: mapReminderRow(updated, access.pile.name) });
  });

  app.delete('/api/reminders/:reminderId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const row = db
      .prepare('SELECT pile_id FROM reminders WHERE id = ?')
      .get(req.params.reminderId) as { pile_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const access = getAccessiblePile(row.pile_id, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    db.prepare('DELETE FROM reminders WHERE id = ?').run(req.params.reminderId);
    res.json({ deleted: true });
  });

  app.get('/api/alerts', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const sites = getUserSites(user);
    const rules = getAllGuidanceRules(db);
    const ackSet = getAckSet(user.id);
    const allAlerts: SmartAlertItem[] = [];
    const allReminders: ReturnType<typeof mapReminderRow>[] = [];
    const allAlertHistory: AlertHistoryRecord[] = [];

    for (const site of sites) {
      const pileRows = db
        .prepare('SELECT * FROM piles WHERE site_id = ?')
        .all(site.id) as Record<string, unknown>[];
      for (const pr of pileRows) {
        const pile = mapPileRow(pr);
        const checks = getChecksForPile(pile.id);
        const sensorRows = db
          .prepare('SELECT * FROM sensor_devices WHERE pile_id = ?')
          .all(pile.id) as Record<string, unknown>[];
        const sensors = sensorRows.map(mapSensorDeviceRow);
        const sensorReadings = getSensorReadingsForPile(db, pile.id);
        const remRows = db
          .prepare('SELECT * FROM reminders WHERE pile_id = ? ORDER BY next_due_at ASC')
          .all(pile.id) as Record<string, unknown>[];
        const reminders = remRows.map((r) => mapReminderRow(r, pile.name));
        allReminders.push(...reminders);
        const taskCompletions = getTaskCompletionsForPile(pile.id, pile.name);

        const { analysis } = analyzeCompostBatch({
          pile,
          checks,
          rules,
          sensors,
          sensorReadings,
          reminders,
          taskCompletions,
          acknowledgedFingerprints: ackSet,
          allowRepeatAlerts: user.allowRepeatAlerts,
        });
        recordAlertHistory(pile.id, analysis.smartAlerts);
        allAlerts.push(...analysis.smartAlerts);
        allAlertHistory.push(...getAlertHistoryForPile(pile.id, pile.name));
      }
    }

    allAlertHistory.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
    res.json({ alerts: allAlerts, reminders: allReminders, alertHistory: allAlertHistory.slice(0, 60) });
  });

  app.post('/api/alerts/acknowledge', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const { fingerprint } = req.body || {};
    if (!fingerprint) {
      res.status(400).json({ error: 'Alert fingerprint is required.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR REPLACE INTO alert_acknowledgements (id, user_id, fingerprint, acknowledged_at)
       VALUES (?, ?, ?, ?)`
    ).run(createId('ack'), user.id, String(fingerprint), now);
    db.prepare('UPDATE alert_history SET acknowledged_at = ? WHERE fingerprint = ?').run(
      now,
      String(fingerprint)
    );
    res.json({ acknowledged: true });
  });

  // --- PERSONAL COMPOST ASSISTANT (PHASE 6 — 100% DATA-GROUNDED) ---
  app.post('/api/piles/:pileId/assistant', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access) {
      res.status(404).json({ error: 'Pile not found or access denied.' });
      return;
    }
    const question = String(req.body?.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please ask a question about your compost batch.' });
      return;
    }
    const detail = buildPileDetail(access.pile, access.site, user);
    const answer = answerCompostQuestion({
      question,
      pile: access.pile,
      checks: detail.checks,
      assessment: detail.assessment,
      analysis: detail.analysis,
    });
    res.json({ answer });
  });

  // --- DAILY TASKS & COMPLETION HISTORY (PHASE 8) ---
  app.post('/api/piles/:pileId/tasks/complete', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const access = getAccessiblePile(req.params.pileId, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const { taskKey, taskTitle, notes } = req.body || {};
    if (!taskKey || !taskTitle) {
      res.status(400).json({ error: 'taskKey and taskTitle are required.' });
      return;
    }
    const now = new Date().toISOString();
    const id = createId('tsk');
    db.prepare(
      `INSERT INTO task_completions (id, pile_id, task_key, task_title, completed_at, notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, access.pile.id, String(taskKey), String(taskTitle).trim(), now, notes?.trim() || null);

    res.status(201).json({
      id,
      detail: buildPileDetail(access.pile, access.site, user),
    });
  });

  app.delete('/api/tasks/:completionId', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const row = db
      .prepare('SELECT pile_id FROM task_completions WHERE id = ?')
      .get(req.params.completionId) as { pile_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Task completion record not found.' });
      return;
    }
    const access = getAccessiblePile(row.pile_id, user);
    if (!access || !canEditRole(access.role)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    db.prepare('DELETE FROM task_completions WHERE id = ?').run(req.params.completionId);
    res.json({ deleted: true, detail: buildPileDetail(access.pile, access.site, user) });
  });

  // --- ANALYTICS: DAILY/WEEKLY SUMMARY, BATCH COMPARISON, HISTORY (PHASE 9) ---
  app.get('/api/analytics/summary', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const sites = getUserSites(user);
    const rules = getAllGuidanceRules(db);
    const ackSet = getAckSet(user.id);
    const nowMs = Date.now();
    const dayAgoMs = nowMs - 24 * 3600 * 1000;
    const weekAgoMs = nowMs - 7 * 24 * 3600 * 1000;

    let checksToday = 0;
    let checksThisWeek = 0;
    let actionsThisWeek = 0;
    let tasksCompletedThisWeek = 0;

    const batchComparison: Array<{
      pileId: string;
      pileName: string;
      siteName: string;
      method: CompostMethod;
      healthStatus: string;
      healthLabel: string;
      stageLabel: string;
      readinessPercentage: number | null;
      latestTempDisplay: string;
      latestMoisture: string;
      checkCount: number;
      alertCount: number;
      nextAction: string;
    }> = [];
    const taskHistory: TaskCompletionRecord[] = [];
    const alertHistory: AlertHistoryRecord[] = [];

    for (const site of sites) {
      const pileRows = db
        .prepare('SELECT * FROM piles WHERE site_id = ?')
        .all(site.id) as Record<string, unknown>[];
      for (const pr of pileRows) {
        const pile = mapPileRow(pr);
        const checks = getChecksForPile(pile.id);
        const actions = (
          db.prepare('SELECT * FROM actions WHERE pile_id = ?').all(pile.id) as Record<
            string,
            unknown
          >[]
        ).map(mapActionRow);
        const sensors = (
          db.prepare('SELECT * FROM sensor_devices WHERE pile_id = ?').all(pile.id) as Record<
            string,
            unknown
          >[]
        ).map(mapSensorDeviceRow);
        const sensorReadings = getSensorReadingsForPile(db, pile.id);
        const reminders = (
          db.prepare('SELECT * FROM reminders WHERE pile_id = ?').all(pile.id) as Record<
            string,
            unknown
          >[]
        ).map((r) => mapReminderRow(r, pile.name));
        const completions = getTaskCompletionsForPile(pile.id, pile.name);
        taskHistory.push(...completions);

        for (const c of checks) {
          const ms = Date.parse(c.observedAt);
          if (ms >= dayAgoMs) checksToday += 1;
          if (ms >= weekAgoMs) checksThisWeek += 1;
        }
        for (const a of actions) {
          if (Date.parse(a.performedAt) >= weekAgoMs) actionsThisWeek += 1;
        }
        for (const t of completions) {
          if (Date.parse(t.completedAt) >= weekAgoMs) tasksCompletedThisWeek += 1;
        }

        const { analysis } = analyzeCompostBatch({
          pile,
          checks,
          rules,
          sensors,
          sensorReadings,
          reminders,
          taskCompletions: completions,
          acknowledgedFingerprints: ackSet,
          allowRepeatAlerts: user.allowRepeatAlerts,
        });
        alertHistory.push(...getAlertHistoryForPile(pile.id, pile.name));

        const latestCheck = checks[0];
        const latestTempDisplay = latestCheck?.temperatureReadings?.[0]
          ? `${latestCheck.temperatureReadings[0].value}°${latestCheck.temperatureReadings[0].unit}`
          : latestCheck && latestCheck.temperatureDescriptive !== 'unknown'
            ? latestCheck.temperatureDescriptive
            : '—';

        batchComparison.push({
          pileId: pile.id,
          pileName: pile.name,
          siteName: site.name,
          method: pile.method,
          healthStatus: analysis.simple.healthStatus,
          healthLabel: analysis.simple.healthLabel,
          stageLabel: analysis.simple.currentStageSimple,
          readinessPercentage: analysis.readiness.percentage,
          latestTempDisplay,
          latestMoisture: latestCheck?.moistureLevel?.replace(/_/g, ' ') || 'not checked',
          checkCount: checks.length,
          alertCount: analysis.smartAlerts.length,
          nextAction: analysis.simple.nextAction,
        });
      }
    }

    taskHistory.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
    alertHistory.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));

    res.json({
      dailyWeekly: {
        checksToday,
        checksThisWeek,
        actionsThisWeek,
        tasksCompletedThisWeek,
        totalBatches: batchComparison.length,
      },
      batchComparison,
      taskHistory: taskHistory.slice(0, 50),
      alertHistory: alertHistory.slice(0, 50),
    });
  });

  // --- HISTORY FILTER & SEARCH ---
  app.get('/api/history', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    const { siteId, pileId, method, dateFrom, dateTo, stage, readingType, q } =
      req.query as Record<string, string | undefined>;

    const sites = getUserSites(user).filter((s) => !siteId || s.id === siteId);
    const rules = getAllGuidanceRules(db);
    const searchLower = q ? q.trim().toLowerCase() : '';

    const entries: Array<{
      kind: 'check' | 'action' | 'sensor';
      id: string;
      timestamp: string;
      siteId: string;
      siteName: string;
      timeZone: string;
      pileId: string;
      pileName: string;
      method: CompostMethod;
      pileStage: string;
      data: unknown;
    }> = [];

    for (const site of sites) {
      const pileRows = db
        .prepare('SELECT * FROM piles WHERE site_id = ?')
        .all(site.id) as Record<string, unknown>[];

      for (const pr of pileRows) {
        const pile = mapPileRow(pr);
        if (pileId && pile.id !== pileId) continue;
        if (method && pile.method !== method) continue;

        const checks = getChecksForPile(pile.id);
        const sensorReadings = getSensorReadingsForPile(db, pile.id);
        const assessment = assessPileStage({
          pile,
          checks,
          rules,
          freshSensorReadings: sensorReadings.filter((s) => !s.isStale),
        });
        if (stage && assessment.stage !== stage) continue;

        const inDateRange = (iso: string) => {
          const t = Date.parse(iso);
          if (dateFrom && t < Date.parse(dateFrom)) return false;
          if (dateTo && t > Date.parse(`${dateTo}T23:59:59.999Z`)) return false;
          return true;
        };

        if (
          !readingType ||
          readingType === 'all' ||
          readingType === 'manual_check' ||
          readingType === 'temperature' ||
          readingType === 'moisture' ||
          readingType === 'ph'
        ) {
          for (const c of checks) {
            if (!inDateRange(c.observedAt)) continue;
            if (readingType === 'temperature' && c.temperatureReadings.length === 0 && c.temperatureDescriptive === 'unknown') continue;
            if (readingType === 'moisture' && c.moistureLevel === 'not_checked' && c.moistureMeterPercent == null) continue;
            if (readingType === 'ph' && c.phTestMethod === 'not_tested') continue;
            if (searchLower) {
              const haystack = [
                c.notes,
                c.smellNotes,
                c.pestNotes,
                c.phKitName,
                c.phKitColorLabel,
                c.materialsVolumeNote,
                pile.name,
                pile.notes,
              ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              if (!haystack.includes(searchLower)) continue;
            }
            entries.push({
              kind: 'check',
              id: c.id,
              timestamp: c.observedAt,
              siteId: site.id,
              siteName: site.name,
              timeZone: site.timeZone,
              pileId: pile.id,
              pileName: pile.name,
              method: pile.method,
              pileStage: assessment.stage,
              data: c,
            });
          }
        }

        if (!readingType || readingType === 'all' || readingType === 'action') {
          const actionRows = db
            .prepare('SELECT * FROM actions WHERE pile_id = ?')
            .all(pile.id) as Record<string, unknown>[];
          for (const ar of actionRows) {
            const a = mapActionRow(ar);
            if (!inDateRange(a.performedAt)) continue;
            if (searchLower) {
              const haystack = [a.notes, a.amount, a.actionType, pile.name]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              if (!haystack.includes(searchLower)) continue;
            }
            entries.push({
              kind: 'action',
              id: a.id,
              timestamp: a.performedAt,
              siteId: site.id,
              siteName: site.name,
              timeZone: site.timeZone,
              pileId: pile.id,
              pileName: pile.name,
              method: pile.method,
              pileStage: assessment.stage,
              data: a,
            });
          }
        }

        if (!readingType || readingType === 'all' || readingType === 'sensor') {
          for (const sr of sensorReadings) {
            if (!inDateRange(sr.recordedAt)) continue;
            if (searchLower) {
              const haystack = [sr.deviceName, sr.deviceModel, sr.probeLocation, pile.name]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              if (!haystack.includes(searchLower)) continue;
            }
            entries.push({
              kind: 'sensor',
              id: sr.id,
              timestamp: sr.recordedAt,
              siteId: site.id,
              siteName: site.name,
              timeZone: site.timeZone,
              pileId: pile.id,
              pileName: pile.name,
              method: pile.method,
              pileStage: assessment.stage,
              data: sr,
            });
          }
        }
      }
    }

    entries.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    res.json({ entries });
  });

  // --- EXPORTS (CSV & PDF) ---
  function gatherExportBundles(req: Request, res: Response): ExportBundle[] {
    const user = resolveOrCreateUser(db, req, res);
    const { siteId, pileId } = req.query as Record<string, string | undefined>;
    const sites = getUserSites(user).filter((s) => !siteId || s.id === siteId);
    const rules = getAllGuidanceRules(db);
    const bundles: ExportBundle[] = [];

    for (const site of sites) {
      const pileRows = db
        .prepare('SELECT * FROM piles WHERE site_id = ?')
        .all(site.id) as Record<string, unknown>[];
      for (const pr of pileRows) {
        const pile = mapPileRow(pr);
        if (pileId && pile.id !== pileId) continue;
        const checks = getChecksForPile(pile.id);
        const actions = (
          db
            .prepare('SELECT * FROM actions WHERE pile_id = ? ORDER BY performed_at DESC')
            .all(pile.id) as Record<string, unknown>[]
        ).map(mapActionRow);
        const sensorReadings = getSensorReadingsForPile(db, pile.id);
        const { assessment, analysis } = analyzeCompostBatch({
          pile,
          checks,
          rules,
          sensors: [],
          sensorReadings,
          reminders: [],
          taskCompletions: [],
          acknowledgedFingerprints: new Set(),
          allowRepeatAlerts: false,
        });
        const applicableRules = getPublishedRulesForMethod(rules, pile.method);
        bundles.push({
          site,
          pile,
          checks,
          actions,
          sensorReadings,
          assessment,
          estimatedDaysRemaining: analysis.simple.estimatedCompletion || analysis.simple.estimatedDaysRemainingLabel,
          readinessPercentage: analysis.readiness.percentage,
          activeDaysRange: analysis.simple.activeDaysRange,
          curingDaysRange: analysis.simple.curingDaysRange,
          speedUpTip: analysis.simple.speedUpTip,
          daysBreakdown: analysis.simple.daysCalculationBreakdown,
          applicableRules,
        });
      }
    }
    return bundles;
  }

  app.get('/api/export/csv', (req, res) => {
    const bundles = gatherExportBundles(req, res);
    const csv = buildCsvExport(bundles);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="nsct-records-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.send(csv);
  });

  app.get('/api/export/pdf', async (req, res) => {
    try {
      const bundles = gatherExportBundles(req, res);
      const pdfBuffer = await buildPdfExport(bundles);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="nsct-report-${new Date().toISOString().slice(0, 10)}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err) {
      res.status(500).json({ error: `Failed to generate PDF report: ${(err as Error).message}` });
    }
  });

  app.post('/api/calculate/pdf', async (req, res) => {
    try {
      const user = resolveOrCreateUser(db, req, res);
      const body = req.body || {};
      const pile = body.pile as Pile | undefined;
      const previewCheck = body.previewCheck as CheckRecord | undefined;
      const assessment = body.assessment as ReturnType<typeof assessPileStage> | undefined;
      const applicableRules = Array.isArray(body.applicableRules) ? body.applicableRules : [];
      if (!pile || !previewCheck || !assessment) {
        res.status(400).json({ error: 'Calculate a result first before downloading PDF.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const virtualSite: Site = {
        id: pile.siteId || 'calc_site',
        ownerId: user.id,
        name: 'NSCT Compost Check Report',
        timeZone: 'UTC',
        isPrivate: true,
        role: 'owner',
        shares: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const pdfBuffer = await buildPdfExport([
        {
          site: virtualSite,
          pile,
          checks: [previewCheck],
          actions: [],
          sensorReadings: [],
          assessment,
          estimatedDaysRemaining: body.estimatedDaysRemaining
            ? String(body.estimatedDaysRemaining)
            : undefined,
          readinessPercentage:
            body.readinessPercentage !== undefined && body.readinessPercentage !== null
              ? Number(body.readinessPercentage)
              : null,
          activeDaysRange: body.activeDaysRange ? String(body.activeDaysRange) : null,
          curingDaysRange: body.curingDaysRange ? String(body.curingDaysRange) : null,
          speedUpTip: body.speedUpTip ? String(body.speedUpTip) : null,
          daysBreakdown: Array.isArray(body.daysBreakdown) ? body.daysBreakdown : undefined,
          applicableRules,
        },
      ]);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="nsct-report-${new Date().toISOString().slice(0, 10)}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err) {
      res.status(500).json({ error: `Failed to generate PDF report: ${(err as Error).message}` });
    }
  });

  // --- VERSIONED GUIDANCE CMS & ADMIN REVIEW WORKFLOW ---
  app.get('/api/guidance', (req, res) => {
    resolveOrCreateUser(db, req, res);
    const { method } = req.query as { method?: CompostMethod };
    const rules = getAllGuidanceRules(db);
    if (method) {
      res.json({ rules: getPublishedRulesForMethod(rules, method) });
      return;
    }
    res.json({ rules });
  });

  app.get('/api/guidance/:ruleId/revisions', (req, res) => {
    resolveOrCreateUser(db, req, res);
    const revisions = getRevisionsForRule(db, req.params.ruleId);
    res.json({ revisions });
  });

  app.post('/api/guidance/:ruleId/drafts', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    if (!user.isAdmin) {
      res.status(403).json({ error: 'Admin access is required to propose guidance edits.' });
      return;
    }
    const existingRule = db
      .prepare('SELECT * FROM guidance_rules WHERE id = ?')
      .get(req.params.ruleId);
    if (!existingRule) {
      res.status(404).json({ error: 'Guidance rule not found.' });
      return;
    }
    const { proposedData, changeSummary } = req.body || {};
    const validation = validateGuidanceRuleInput(proposedData || {});
    if (!validation.valid) {
      res.status(400).json({
        error: Object.values(validation.errors)[0],
        errors: validation.errors,
      });
      return;
    }
    if (!changeSummary || !String(changeSummary).trim()) {
      res.status(400).json({ error: 'Please explain why this guidance edit is being proposed.' });
      return;
    }
    const draftId = createId('drf');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO guidance_drafts (id, rule_id, proposed_data_json, change_summary, submitted_by, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending_review', ?)`
    ).run(
      draftId,
      req.params.ruleId,
      JSON.stringify(proposedData),
      String(changeSummary).trim(),
      user.displayName,
      now
    );

    res.status(201).json({ draftId, rules: getAllGuidanceRules(db) });
  });

  app.post('/api/guidance/drafts/:draftId/review', (req, res) => {
    const user = resolveOrCreateUser(db, req, res);
    if (!user.isAdmin) {
      res.status(403).json({ error: 'Admin access is required to review drafts.' });
      return;
    }
    const { decision, reviewerNotes } = req.body || {};
    if (decision !== 'approve' && decision !== 'reject') {
      res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
      return;
    }
    const draft = db
      .prepare('SELECT * FROM guidance_drafts WHERE id = ?')
      .get(req.params.draftId) as Record<string, unknown> | undefined;
    if (!draft || draft.status !== 'pending_review') {
      res.status(404).json({ error: 'Pending draft not found.' });
      return;
    }

    const now = new Date().toISOString();
    if (decision === 'reject') {
      db.prepare(
        "UPDATE guidance_drafts SET status = 'rejected', reviewer_notes = ?, reviewed_at = ? WHERE id = ?"
      ).run(reviewerNotes?.trim() || 'Rejected during review.', now, req.params.draftId);
      res.json({ status: 'rejected', rules: getAllGuidanceRules(db) });
      return;
    }

    // Approve & publish: increment version, update rule, append immutable revision history
    const ruleId = String(draft.rule_id);
    const currentRule = db
      .prepare('SELECT version FROM guidance_rules WHERE id = ?')
      .get(ruleId) as { version: number };
    const nextVersion = Number(currentRule.version || 1) + 1;
    const proposed = JSON.parse(String(draft.proposed_data_json));

    db.prepare(
      `UPDATE guidance_rules SET
        title = ?, category = ?, applicable_methods_json = ?,
        min_value = ?, max_value = ?, unit = ?,
        secondary_min = ?, secondary_max = ?, secondary_unit = ?,
        summary = ?, plain_language_caveat = ?,
        source_title = ?, source_url = ?, source_date = ?,
        status = 'published', version = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      proposed.title,
      proposed.category,
      JSON.stringify(proposed.applicableMethods),
      proposed.minValue ?? null,
      proposed.maxValue ?? null,
      proposed.unit ?? null,
      proposed.secondaryMin ?? null,
      proposed.secondaryMax ?? null,
      proposed.secondaryUnit ?? null,
      proposed.summary,
      proposed.plainLanguageCaveat,
      proposed.sourceTitle,
      proposed.sourceUrl,
      proposed.sourcePublishedOrReviewedDate,
      nextVersion,
      now,
      ruleId
    );

    db.prepare(
      "UPDATE guidance_drafts SET status = 'approved', reviewer_notes = ?, reviewed_at = ? WHERE id = ?"
    ).run(reviewerNotes?.trim() || 'Approved and published.', now, req.params.draftId);

    db.prepare(
      `INSERT INTO guidance_revisions (id, rule_id, version, change_summary, changed_by, approved_by, snapshot_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      createId('rev'),
      ruleId,
      nextVersion,
      String(draft.change_summary),
      String(draft.submitted_by),
      user.displayName,
      String(draft.proposed_data_json),
      now
    );

    res.json({ status: 'approved', version: nextVersion, rules: getAllGuidanceRules(db) });
  });

  // Clean JSON error handler (prevents raw stack traces on malformed payloads)
  app.use((err: Error, _req: Request, res: Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  // Serve built client in production if present
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return { app, db };
}
