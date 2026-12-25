import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Request, Response } from 'express';
import { createId } from './db.js';
import type { ShareRole, User } from '../shared/types.js';

export const SESSION_COOKIE = 'cc_session';
export const GUEST_COOKIE = 'cc_guest';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

interface DbUserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
  is_guest: number;
  is_admin: number;
  preferred_temp_unit: 'C' | 'F';
  allow_repeat_alerts: number;
  created_at: string;
}

export function rowToUser(row: DbUserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: Boolean(row.is_guest),
    isAdmin: Boolean(row.is_admin),
    preferredTempUnit: row.preferred_temp_unit === 'F' ? 'F' : 'C',
    allowRepeatAlerts: Boolean(row.allow_repeat_alerts),
    createdAt: row.created_at,
  };
}

export function createSession(db: DatabaseSync, userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export function setAuthCookie(res: Response, name: string, value: string): void {
  res.cookie(name, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function resolveOrCreateUser(
  db: DatabaseSync,
  req: Request,
  res: Response
): User {
  const nowIso = new Date().toISOString();
  // Clean up expired sessions periodically
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);

  const sessionToken = req.cookies?.[SESSION_COOKIE];
  if (sessionToken) {
    const row = db
      .prepare(
        `SELECT u.* FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > ?`
      )
      .get(sessionToken, nowIso) as DbUserRow | undefined;
    if (row) return rowToUser(row);
  }

  // Fallback to local guest workspace so users can start tracking without an account
  const guestId = req.cookies?.[GUEST_COOKIE];
  if (guestId) {
    const guestRow = db
      .prepare('SELECT * FROM users WHERE id = ? AND is_guest = 1')
      .get(guestId) as DbUserRow | undefined;
    if (guestRow) return rowToUser(guestRow);
  }

  // Only grant initial admin role when no admin exists yet (prevents multi-user privilege escalation)
  const adminCountRow = db
    .prepare('SELECT COUNT(*) as c FROM users WHERE is_admin = 1')
    .get() as { c: number };
  const grantInitialAdmin = !adminCountRow || adminCountRow.c === 0 ? 1 : 0;

  const newGuestId = createId('guest');
  db.prepare(
    `INSERT INTO users (id, email, display_name, password_hash, is_guest, is_admin, preferred_temp_unit, allow_repeat_alerts, created_at)
     VALUES (?, ?, 'Local Gardener (No Account)', NULL, 1, ?, 'C', 0, ?)`
  ).run(newGuestId, `${newGuestId}@local.compostcoach`, grantInitialAdmin, nowIso);

  setAuthCookie(res, GUEST_COOKIE, newGuestId);
  const created = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(newGuestId) as unknown as DbUserRow;
  return rowToUser(created);
}

export function getSiteRoleForUser(
  db: DatabaseSync,
  siteId: string,
  user: User
): ShareRole | null {
  const site = db
    .prepare('SELECT owner_id FROM sites WHERE id = ?')
    .get(siteId) as { owner_id: string } | undefined;
  if (!site) return null;
  if (site.owner_id === user.id) return 'owner';

  const share = db
    .prepare('SELECT role FROM site_shares WHERE site_id = ? AND lower(member_email) = lower(?)')
    .get(siteId, user.email) as { role: ShareRole } | undefined;
  return share ? share.role : null;
}

export function canEditRole(role: ShareRole | null): boolean {
  return role === 'owner' || role === 'editor';
}
