import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { createApp } from '../server/app.js';

class CookieClient {
  private cookies = new Map<string, string>();
  constructor(private baseUrl: string) {}

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private captureCookies(res: Response) {
    const setCookies = res.headers.getSetCookie?.() || [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const name = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1).trim();
        if (!val) this.cookies.delete(name);
        else this.cookies.set(name, val);
      }
    }
  }

  async fetch(pathname: string, init?: RequestInit) {
    const headers: Record<string, string> = {
      ...(init?.headers as Record<string, string> | undefined),
    };
    const cookieStr = this.cookieHeader();
    if (cookieStr) headers.cookie = cookieStr;
    if (init?.body && !headers['content-type']) {
      headers['content-type'] = 'application/json';
    }
    const res = await fetch(`${this.baseUrl}${pathname}`, { ...init, headers });
    this.captureCookies(res);
    return res;
  }
}

describe('Compost Coach Full-Stack API & Persistence', () => {
  let tmpDir: string;
  let dbPath: string;
  let server: Server;
  let baseUrl: string;
  let closeDb: () => void;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'compost-coach-test-'));
    dbPath = path.join(tmpDir, 'test.db');
    const instance = createApp({ dbPath, uploadsDir: path.join(tmpDir, 'uploads') });
    closeDb = () => instance.db.close();
    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports sites, piles, partial checks, editing indicator, sensors, exports, sharing roles, and guidance CMS workflow', async () => {
    const owner = new CookieClient(baseUrl);

    // 1. Create multiple sites without needing an account first
    const s1Res = await owner.fetch('/api/sites', {
      method: 'POST',
      body: JSON.stringify({ name: 'Backyard Plot', location: 'Home', timeZone: 'UTC' }),
    });
    assert.equal(s1Res.status, 201);
    const { site: site1 } = await s1Res.json();

    const s2Res = await owner.fetch('/api/sites', {
      method: 'POST',
      body: JSON.stringify({ name: 'Community Garden', timeZone: 'America/New_York' }),
    });
    assert.equal(s2Res.status, 201);

    // 2. Reject pile without method
    const badPileRes = await owner.fetch('/api/piles', {
      method: 'POST',
      body: JSON.stringify({
        siteId: site1.id,
        name: 'Missing Method Pile',
        startDate: '2026-12-01',
        intendedUse: 'garden',
      }),
    });
    assert.equal(badPileRes.status, 400);

    // 3. Create hot pile and worm bin
    const hotRes = await owner.fetch('/api/piles', {
      method: 'POST',
      body: JSON.stringify({
        siteId: site1.id,
        name: 'Hot Bay 1',
        method: 'hot_pile',
        startDate: '2026-12-01',
        intendedUse: 'garden',
        dimensionsOrVolume: '1 m³',
        materialsUsed: ['Dry leaves', 'Food scraps'],
      }),
    });
    assert.equal(hotRes.status, 201);
    const { pile: hotPile } = await hotRes.json();

    const wormRes = await owner.fetch('/api/piles', {
      method: 'POST',
      body: JSON.stringify({
        siteId: site1.id,
        name: 'Kitchen Worm Bin',
        method: 'worm_bin',
        startDate: '2026-12-01',
        intendedUse: 'garden',
      }),
    });
    assert.equal(wormRes.status, 201);
    const { pile: wormPile } = await wormRes.json();

    // 4. Save a partial check (moisture + pH strip color ONLY, no numeric pH, no temp)
    const partialRes = await owner.fetch(`/api/piles/${hotPile.id}/checks`, {
      method: 'POST',
      body: JSON.stringify({
        observedAt: '2026-12-20T12:00:00.000Z',
        moistureLevel: 'damp',
        phTestMethod: 'test_strips',
        phKitColorLabel: 'Olive green',
        notes: 'Partial quick check before rain',
      }),
    });
    assert.equal(partialRes.status, 201);
    const { check: savedCheck } = await partialRes.json();
    assert.equal(savedCheck.phValue, null);
    assert.equal(savedCheck.phKitColorLabel, 'Olive green');
    assert.equal(savedCheck.isEdited, false);

    // 5. Edit check and confirm edited indicator is preserved
    const editRes = await owner.fetch(`/api/checks/${savedCheck.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        temperatureReadings: [{ value: 135, unit: 'F', location: 'center' }],
        smell: 'earthy',
        appearance: 'some_pieces_remain',
      }),
    });
    assert.equal(editRes.status, 200);
    const { check: editedCheck } = await editRes.json();
    assert.equal(editedCheck.isEdited, true);
    assert.equal(editedCheck.editCount, 1);
    assert.equal(editedCheck.temperatureReadings[0].value, 135);
    assert.equal(editedCheck.temperatureReadings[0].unit, 'F');

    // 6. Log separate action
    const actRes = await owner.fetch(`/api/piles/${hotPile.id}/actions`, {
      method: 'POST',
      body: JSON.stringify({
        actionType: 'turned_or_mixed',
        performedAt: '2026-12-20T13:00:00.000Z',
        amount: 'Full bay',
        notes: 'Turned outer leaves into core',
      }),
    });
    assert.equal(actRes.status, 201);

    // 7. Worm bin detail must never include hot-pile rules
    const wormDetailRes = await owner.fetch(`/api/piles/${wormPile.id}`);
    const wormDetail = await wormDetailRes.json();
    assert.ok(wormDetail.applicableRules.some((r: { slug: string }) => r.slug === 'worm-bin-preferred-temp'));
    assert.ok(!wormDetail.applicableRules.some((r: { slug: string }) => r.slug.startsWith('hot-pile-')));

    // 8. Register a sensor and post a stale reading (>6h old) — verify stale flag and no alert
    const senRes = await owner.fetch(`/api/piles/${hotPile.id}/sensors`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Probe 1',
        model: 'PT100-X',
        sensorType: 'temperature_probe',
        probeLocation: 'center',
        staleAfterHours: 6,
      }),
    });
    assert.equal(senRes.status, 201);
    const { sensor, apiKey } = await senRes.json();
    assert.ok(typeof apiKey === 'string' && apiKey.startsWith('cc_sen_'));

    // Raw hardware POST without cookies succeeds with Bearer API key, rejects bad key (401)
    const badKeyRes = await fetch(`${baseUrl}/api/sensors/${sensor.id}/readings`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer cc_sen_wrongkey',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ metric: 'temperature', value: 55, unit: '°C' }),
    });
    assert.equal(badKeyRes.status, 401);

    const goodKeyRes = await fetch(`${baseUrl}/api/sensors/${sensor.id}/readings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ metric: 'temperature', value: 55, unit: '°C', dataQuality: 'good' }),
    });
    assert.equal(goodKeyRes.status, 201);

    const staleTime = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const srRes = await owner.fetch(`/api/sensors/${sensor.id}/readings`, {
      method: 'POST',
      body: JSON.stringify({
        metric: 'temperature',
        value: 82,
        unit: '°C',
        recordedAt: staleTime,
      }),
    });
    assert.equal(srRes.status, 201);
    const srData = await srRes.json();
    const staleEntry = srData.detail.sensorReadings.find((r: { value: number }) => r.value === 82);
    assert.equal(staleEntry.isStale, true);
    assert.equal(
      srData.detail.alerts.some((a: { fingerprint: string }) => a.fingerprint.includes('hot_pile_overheating')),
      false
    );

    // 9. Export CSV & PDF and verify units, dates, and cited source URLs
    const csvRes = await owner.fetch(`/api/export/csv?pileId=${hotPile.id}`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('135°F'));
    assert.ok(csvText.includes('https://www.epa.gov/sustainable-management-food/approaches-composting'));
    assert.ok(csvText.includes('https://www.compost.css.cornell.edu/monitor/monitorph.html'));

    const pdfRes = await owner.fetch(`/api/export/pdf?pileId=${hotPile.id}`);
    assert.equal(pdfRes.status, 200);
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString('utf8'), '%PDF-');

    // 10. Guidance CMS admin review workflow
    const rulesRes = await owner.fetch('/api/guidance');
    const { rules } = await rulesRes.json();
    const targetRule = rules.find((r: { slug: string }) => r.slug === 'hot-pile-active-temp');
    assert.equal(targetRule.version, 1);

    const draftRes = await owner.fetch(`/api/guidance/${targetRule.id}/drafts`, {
      method: 'POST',
      body: JSON.stringify({
        proposedData: {
          title: targetRule.title,
          category: targetRule.category,
          applicableMethods: targetRule.applicableMethods,
          minValue: 45,
          maxValue: 71,
          unit: '°C',
          secondaryMin: 113,
          secondaryMax: 160,
          secondaryUnit: '°F',
          summary: targetRule.summary,
          plainLanguageCaveat: `${targetRule.plainLanguageCaveat} Verified for 2026.`,
          sourceTitle: targetRule.sourceTitle,
          sourceUrl: targetRule.sourceUrl,
          sourcePublishedOrReviewedDate: '2026-01-15',
        },
        changeSummary: 'Annual editorial review of EPA citation date',
      }),
    });
    assert.equal(draftRes.status, 201);
    const { draftId } = await draftRes.json();

    const approveRes = await owner.fetch(`/api/guidance/drafts/${draftId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'approve', reviewerNotes: 'Verified against EPA page' }),
    });
    assert.equal(approveRes.status, 200);
    const approveData = await approveRes.json();
    assert.equal(approveData.version, 2);

    const revRes = await owner.fetch(`/api/guidance/${targetRule.id}/revisions`);
    const { revisions } = await revRes.json();
    assert.equal(revisions.length, 2);

    // 11. Upgrade owner to registered account and share site with a Viewer account
    const regOwner = await owner.fetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'owner@example.com',
        password: 'securepassword123',
        displayName: 'Garden Owner',
      }),
    });
    assert.equal(regOwner.status, 201);

    const shareRes = await owner.fetch(`/api/sites/${site1.id}/shares`, {
      method: 'POST',
      body: JSON.stringify({
        memberEmail: 'viewer@example.com',
        memberName: 'Garden Viewer',
        role: 'viewer',
      }),
    });
    assert.equal(shareRes.status, 201);

    const viewer = new CookieClient(baseUrl);
    const regViewer = await viewer.fetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'viewer@example.com',
        password: 'viewerpassword123',
        displayName: 'Garden Viewer',
      }),
    });
    assert.equal(regViewer.status, 201);

    // Viewer can read the shared pile, but CANNOT post a check (403)
    const viewerRead = await viewer.fetch(`/api/piles/${hotPile.id}`);
    assert.equal(viewerRead.status, 200);
    // Verify security headers are set on responses
    assert.equal(viewerRead.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(viewerRead.headers.get('x-frame-options'), 'DENY');

    const viewerWrite = await viewer.fetch(`/api/piles/${hotPile.id}/checks`, {
      method: 'POST',
      body: JSON.stringify({ moistureLevel: 'damp' }),
    });
    assert.equal(viewerWrite.status, 403);

    // 12. Security check: Secondary user is NOT admin and cannot edit Guidance CMS (403)
    const viewerMe = await (await viewer.fetch('/api/auth/me')).json();
    assert.equal(viewerMe.user.isAdmin, false);
    const viewerDraft = await viewer.fetch(`/api/guidance/${targetRule.id}/drafts`, {
      method: 'POST',
      body: JSON.stringify({
        proposedData: { title: 'Unauthorized edit' },
        changeSummary: 'Should fail',
      }),
    });
    assert.equal(viewerDraft.status, 403);

    // 13. Security isolation: Uninvited third user cannot access Owner's private pile
    const outsider = new CookieClient(baseUrl);
    await outsider.fetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'outsider@example.com',
        password: 'outsiderpassword123',
        displayName: 'Outsider',
      }),
    });
    const outsiderRead = await outsider.fetch(`/api/piles/${hotPile.id}`);
    assert.ok(outsiderRead.status === 403 || outsiderRead.status === 404);

    // 14. Malformed JSON returns clean 400 JSON error (no HTML stack trace)
    const malformedRes = await owner.fetch('/api/sites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid json',
    });
    assert.equal(malformedRes.status, 400);
    const malformedBody = await malformedRes.json();
    assert.ok(typeof malformedBody.error === 'string');

    // 15. Optional scientific fields validation + persistence + Assistant + Daily Tasks + Analytics + Backup Restore
    const badSci = await owner.fetch(`/api/piles/${hotPile.id}/checks`, {
      method: 'POST',
      body: JSON.stringify({ oxygenPercent: 45 }),
    });
    assert.equal(badSci.status, 400);

    const sciRes = await owner.fetch(`/api/piles/${hotPile.id}/checks`, {
      method: 'POST',
      body: JSON.stringify({
        observedAt: '2026-12-21T10:00:00.000Z',
        temperatureReadings: [{ value: 58, unit: 'C', location: 'center' }],
        moistureLevel: 'damp',
        smell: 'earthy',
        appearance: 'some_pieces_remain',
        cnRatio: 28,
        cnRatioSource: 'measured',
        oxygenPercent: 12.5,
        ecMsCm: 2.1,
        organicMatterPercent: 52,
      }),
    });
    assert.equal(sciRes.status, 201);
    const sciBody = await sciRes.json();
    assert.equal(sciBody.check.cnRatio, 28);
    assert.equal(sciBody.check.oxygenPercent, 12.5);
    assert.equal(sciBody.detail.analysis.parameters.length, 9);
    assert.ok(sciBody.detail.analysis.journey.steps.length === 6);

    // Personal Compost Assistant endpoint
    const askRes = await owner.fetch(`/api/piles/${hotPile.id}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ question: 'Is my compost healthy?' }),
    });
    assert.equal(askRes.status, 200);
    const { answer } = await askRes.json();
    assert.equal(answer.pileName, 'Hot Bay 1');
    assert.ok(answer.recommendedAction.length > 5);
    assert.ok(answer.dataCited.some((d: string) => d.includes('58°C')));

    // Daily task completion + undo
    const taskRes = await owner.fetch(`/api/piles/${hotPile.id}/tasks/complete`, {
      method: 'POST',
      body: JSON.stringify({ taskKey: 'check_moisture', taskTitle: 'Check moisture' }),
    });
    assert.equal(taskRes.status, 201);
    const taskBody = await taskRes.json();
    assert.ok(taskBody.detail.taskCompletions.some((t: { taskKey: string }) => t.taskKey === 'check_moisture'));

    // Analytics summary endpoint
    const analyticsRes = await owner.fetch('/api/analytics/summary');
    assert.equal(analyticsRes.status, 200);
    const analytics = await analyticsRes.json();
    assert.ok(analytics.dailyWeekly.totalBatches >= 2);
    assert.ok(analytics.batchComparison.length >= 2);
    assert.ok(analytics.taskHistory.length >= 1);

    const undoTaskRes = await owner.fetch(`/api/tasks/${taskBody.id}`, { method: 'DELETE' });
    assert.equal(undoTaskRes.status, 200);

    // JSON Backup & Restore round-trip
    const backupRes = await owner.fetch('/api/auth/backup');
    assert.equal(backupRes.status, 200);
    const backupJson = await backupRes.json();
    const restoreRes = await outsider.fetch('/api/auth/restore', {
      method: 'POST',
      body: JSON.stringify(backupJson),
    });
    assert.equal(restoreRes.status, 201);
    const restoreCounts = await restoreRes.json();
    assert.equal(restoreCounts.restoredSites, 2);
    assert.equal(restoreCounts.restoredPiles, 2);
    assert.ok(restoreCounts.restoredChecks >= 2);

    // 16. New methods (in_vessel, windrow, not_sure), optional startDate, new intended uses (potting_mix, commercial_use) & stateless /api/calculate
    const windrowRes = await owner.fetch('/api/piles', {
      method: 'POST',
      body: JSON.stringify({
        siteId: site1.id,
        name: 'Farm Windrow A',
        method: 'windrow',
        startDate: '',
        intendedUse: 'commercial_use',
      }),
    });
    assert.equal(windrowRes.status, 201);

    const pottingRes = await owner.fetch('/api/piles', {
      method: 'POST',
      body: JSON.stringify({
        siteId: site1.id,
        name: 'Unsure Bin',
        method: 'not_sure',
        intendedUse: 'potting_mix',
      }),
    });
    assert.equal(pottingRes.status, 201);

    // Stateless Calculator: active hot pile produces days remaining range + quality signs without saving
    const calcHot = await owner.fetch('/api/calculate', {
      method: 'POST',
      body: JSON.stringify({
        method: 'hot_pile',
        intendedUse: 'potting_mix',
        check: {
          temperatureReadings: [
            { value: 56, unit: 'C', location: 'center', thermometerDevice: 'Reotemp 24' },
          ],
          moistureLevel: 'damp',
          smell: 'earthy',
          appearance: 'some_pieces_remain',
          lastTurned: 'not_normally_turned',
        },
      }),
    });
    assert.equal(calcHot.status, 200);
    const calcHotBody = await calcHot.json();
    assert.equal(calcHotBody.saved, false);
    assert.ok(calcHotBody.analysis.simple.estimatedDaysRemainingRange);
    assert.ok(calcHotBody.analysis.simple.qualitySigns.length >= 4);
    assert.ok(calcHotBody.analysis.simple.intendedUseGuidance.toLowerCase().includes('potting'));

    // Stateless Calculator: not_sure method returns "Not enough information" for time remaining & zero hot-pile rules
    const calcUnsure = await owner.fetch('/api/calculate', {
      method: 'POST',
      body: JSON.stringify({
        method: 'not_sure',
        check: {
          temperatureReadings: [{ value: 18, unit: 'C', location: 'not_sure' }],
        },
      }),
    });
    assert.equal(calcUnsure.status, 200);
    const calcUnsureBody = await calcUnsure.json();
    assert.equal(calcUnsureBody.analysis.simple.estimatedDaysRemainingLabel, 'Not enough information');
    assert.equal(
      calcUnsureBody.applicableRules.some((r: { slug: string }) => r.slug.startsWith('hot-pile-')),
      false
    );
  });

  it('persists data across closing and reopening the database and server', async () => {
    // Reopen a brand new app instance against the exact same SQLite file
    const reopened = createApp({ dbPath, uploadsDir: path.join(tmpDir, 'uploads') });
    let reopenedServer!: Server;
    let reopenedUrl = '';
    await new Promise<void>((resolve) => {
      reopenedServer = reopened.app.listen(0, () => {
        const addr = reopenedServer.address() as { port: number };
        reopenedUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    try {
      const client = new CookieClient(reopenedUrl);
      const loginRes = await client.fetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'owner@example.com',
          password: 'securepassword123',
        }),
      });
      assert.equal(loginRes.status, 200);

      const sitesRes = await client.fetch('/api/sites');
      const { sites } = await sitesRes.json();
      assert.equal(sites.length, 2);
      const backyard = sites.find((s: { name: string }) => s.name === 'Backyard Plot');
      assert.ok(backyard);
      assert.equal(backyard.piles.length, 4);

      const guidanceRes = await client.fetch('/api/guidance');
      const { rules } = await guidanceRes.json();
      const hotRule = rules.find((r: { slug: string }) => r.slug === 'hot-pile-active-temp');
      assert.equal(hotRule.version, 2);
    } finally {
      await new Promise<void>((resolve) => reopenedServer.close(() => resolve()));
      reopened.db.close();
    }
  });
});
