import React, { useState } from 'react';
import {
  Download,
  Lock,
  LogIn,
  LogOut,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, type EnrichedSite } from '../api';
import type { ShareRole, TemperatureUnit, User } from '@shared/types';

export function AccountPrivacyView({
  user,
  sites,
  onUserChanged,
  onRefreshSites,
}: {
  user: User;
  sites: EnrichedSite[];
  onUserChanged: (user: User | null) => void;
  onRefreshSites: () => void;
}) {
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Sharing state per site
  const [shareSiteId, setShareSiteId] = useState(sites.find((s) => s.role === 'owner')?.id || '');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<ShareRole>('editor');
  const [shareError, setShareError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);

  const ownedSites = sites.filter((s) => s.role === 'owner');
  const activeShareSite =
    ownedSites.find((s) => s.id === shareSiteId) || ownedSites[0] || null;

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAuthError('');
    setAuthMessage('');
    try {
      const res =
        authTab === 'register'
          ? await api.register({ email, password, displayName })
          : await api.login({ email, password });
      onUserChanged(res.user);
      setEmail('');
      setPassword('');
      setAuthMessage(
        authTab === 'register'
          ? 'Account created! Any sites and checks from your local session have been saved to your account.'
          : 'Signed in securely.'
      );
      onRefreshSites();
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await api.logout();
    const res = await api.me();
    onUserChanged(res.user);
    onRefreshSites();
  }

  async function handleUnitChange(unit: TemperatureUnit) {
    const res = await api.updatePreferences({ preferredTempUnit: unit });
    onUserChanged(res.user);
  }

  async function handleAddShare(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShareSite) return;
    setShareError('');
    try {
      await api.addShare(activeShareSite.id, {
        memberEmail,
        memberName,
        role: memberRole,
      });
      setMemberEmail('');
      setMemberName('');
      onRefreshSites();
    } catch (err) {
      setShareError((err as Error).message);
    }
  }

  async function handleRemoveShare(siteId: string, shareId: string) {
    await api.removeShare(siteId, shareId);
    onRefreshSites();
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    setRestoreMsg('');
    setRestoreError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.restoreBackup(parsed);
      setRestoreMsg(
        `Backup restored: ${res.restoredSites} site(s), ${res.restoredPiles} batch(es), and ${res.restoredChecks} check(s) added cleanly.`
      );
      onRefreshSites();
    } catch (err) {
      setRestoreError((err as Error).message || 'Could not restore JSON backup file.');
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  }

  async function handleDeleteAccount() {
    await api.deleteAccount();
    const res = await api.me();
    onUserChanged(res.user);
    setConfirmDelete(false);
    onRefreshSites();
  }

  return (
    <div className="form-stack" style={{ gap: 20 }}>
      <div className="grid-2">
        {/* Account Status / Sign-in */}
        <section className="card form-stack" aria-labelledby="acct-heading">
          <div>
            <h1 id="acct-heading" style={{ margin: 0, fontSize: '1.45rem' }}>
              Account &amp; Preferences
            </h1>
            <p className="field-hint" style={{ margin: '4px 0 0' }}>
              Basic manual tracking works right away without an account. Create an account anytime
              to back up across sessions and share sites with team members.
            </p>
          </div>

          <div className="card-subtle">
            <div className="row-between">
              <div>
                <strong>{user.displayName}</strong>
                <div className="field-hint">
                  {user.isGuest
                    ? 'Local no-account workspace (data saved locally in SQLite)'
                    : user.email}
                </div>
              </div>
              <span className={`pill ${user.isGuest ? 'pill-neutral' : 'pill-manual'}`}>
                {user.isGuest ? 'No account needed' : 'Signed in'}
              </span>
            </div>

            {!user.isGuest && (
              <div style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                  <LogOut size={15} /> Sign Out
                </button>
              </div>
            )}
          </div>

          <div className="field">
            <div className="field-label">Preferred default temperature unit</div>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${
                  user.preferredTempUnit === 'C' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => handleUnitChange('C')}
              >
                Celsius (°C)
              </button>
              <button
                type="button"
                className={`btn btn-sm ${
                  user.preferredTempUnit === 'F' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => handleUnitChange('F')}
              >
                Fahrenheit (°F)
              </button>
            </div>
            <span className="field-hint">
              Exact entered units are always preserved on every check even if you switch defaults.
            </span>
          </div>

          {user.isGuest && (
            <form onSubmit={handleAuthSubmit} className="card-subtle form-stack">
              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn btn-sm ${authTab === 'register' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setAuthTab('register')}
                >
                  <UserPlus size={15} /> Create Account
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${authTab === 'login' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setAuthTab('login')}
                >
                  <LogIn size={15} /> Sign In
                </button>
              </div>

              {authError && <div className="callout callout-caution">{authError}</div>}
              {authMessage && <div className="callout callout-info">{authMessage}</div>}

              {authTab === 'register' && (
                <div className="field">
                  <label htmlFor="acct-name">Your name</label>
                  <input
                    id="acct-name"
                    className="input"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Maya Patel"
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="acct-email">Email</label>
                <input
                  id="acct-email"
                  type="email"
                  required
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="field">
                <label htmlFor="acct-pw">Password (8+ characters)</label>
                <input
                  id="acct-pw"
                  type="password"
                  required
                  minLength={8}
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy
                  ? 'Please wait...'
                  : authTab === 'register'
                    ? 'Create Account & Keep Current Data'
                    : 'Sign In'}
              </button>
            </form>
          )}
        </section>

        {/* Privacy & Data Ownership */}
        <section className="card form-stack" aria-labelledby="privacy-heading">
          <div className="row-wrap">
            <Shield size={22} color="#1f4e36" />
            <h2 id="privacy-heading" style={{ margin: 0 }}>
              Privacy, Security &amp; Your Data
            </h2>
          </div>

          <div className="card-subtle" style={{ fontSize: '0.92rem' }}>
            <p style={{ marginTop: 0 }}>
              <strong>What is stored:</strong> Sites, pile details, manual observations, actions,
              reminders, optional photos, optional location notes, and sensor readings you connect.
              Photos and location are always optional.
            </p>
            <p>
              <strong>Who can see it:</strong> Every site is <strong>private by default</strong>.
              Only you — and team members you explicitly invite below — can view or edit your sites.
            </p>
            <p style={{ marginBottom: 0 }}>
              <strong>How data is protected:</strong> Passwords are salted and hashed with scrypt,
              sessions use HttpOnly cookies, and role checks are enforced on every API request. Use
              HTTPS/TLS and encrypted disk storage when deploying to a hosted server.
            </p>
          </div>

          <div className="row-wrap">
            <a className="btn btn-secondary" href="/api/auth/backup" download>
              <Download size={16} /> Export Full JSON Backup
            </a>
            <label className="btn btn-soft" style={{ cursor: 'pointer' }}>
              <Upload size={16} /> {restoring ? 'Restoring...' : 'Restore JSON Backup'}
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleRestoreBackup}
                disabled={restoring}
                style={{ display: 'none' }}
              />
            </label>
            <a className="btn btn-secondary" href="/api/export/csv" download>
              <Download size={16} /> Export All CSV
            </a>
          </div>

          {restoreMsg && (
            <div className="callout callout-info" role="status">
              {restoreMsg}
            </div>
          )}
          {restoreError && (
            <div className="callout callout-caution" role="alert">
              {restoreError}
            </div>
          )}

          <div className="card-subtle" style={{ borderColor: 'var(--caution-border)' }}>
            <strong style={{ color: 'var(--caution-ink)' }}>Delete account &amp; all data</strong>
            <p className="field-hint" style={{ margin: '4px 0 10px' }}>
              Permanently deletes your profile, sites, piles, checks, actions, reminders, and sensor
              logs.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} /> Delete My Data
              </button>
            ) : (
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleDeleteAccount}
                >
                  Confirm Permanent Delete
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Explicit Team Sharing with Roles */}
      <section className="card form-stack" aria-labelledby="sharing-heading">
        <div className="row-between">
          <div className="row-wrap">
            <Users size={22} color="#1f4e36" />
            <div>
              <h2 id="sharing-heading" style={{ margin: 0 }}>
                Site Sharing &amp; Team Roles
              </h2>
              <div className="field-hint">
                Sites stay private by default. Invite community-garden teammates, farm crew, or
                family members with explicit <strong>Owner</strong>, <strong>Editor</strong>, or{' '}
                <strong>Viewer</strong> roles.
              </div>
            </div>
          </div>
          <span className="pill pill-manual">
            <Lock size={13} /> Private by default
          </span>
        </div>

        {ownedSites.length === 0 ? (
          <div className="card-subtle">
            Create a site first to manage team sharing and permissions.
          </div>
        ) : (
          <>
            <div className="field" style={{ maxWidth: 380 }}>
              <label htmlFor="share-site-select">Select site to manage</label>
              <select
                id="share-site-select"
                className="select"
                value={activeShareSite?.id || ''}
                onChange={(e) => setShareSiteId(e.target.value)}
              >
                {ownedSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.shares.length} shared member{s.shares.length === 1 ? '' : 's'})
                  </option>
                ))}
              </select>
            </div>

            {activeShareSite && (
              <>
                <form onSubmit={handleAddShare} className="card-subtle form-stack">
                  <strong>Share &ldquo;{activeShareSite.name}&rdquo; with a team member</strong>
                  {shareError && <div className="field-error">{shareError}</div>}
                  <div className="grid-3">
                    <div className="field">
                      <label htmlFor="sh-email">Member email *</label>
                      <input
                        id="sh-email"
                        type="email"
                        required
                        className="input"
                        value={memberEmail}
                        onChange={(e) => setMemberEmail(e.target.value)}
                        placeholder="teammate@garden.org"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="sh-name">Display name</label>
                      <input
                        id="sh-name"
                        className="input"
                        value={memberName}
                        onChange={(e) => setMemberName(e.target.value)}
                        placeholder="e.g., Sam Rivera"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="sh-role">Role</label>
                      <select
                        id="sh-role"
                        className="select"
                        value={memberRole}
                        onChange={(e) => setMemberRole(e.target.value as ShareRole)}
                      >
                        <option value="viewer">Viewer (read &amp; export only)</option>
                        <option value="editor">Editor (add/edit checks &amp; actions)</option>
                        <option value="owner">Owner (full settings &amp; sharing)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-primary btn-sm">
                      <UserPlus size={15} /> Grant Access
                    </button>
                  </div>
                </form>

                {activeShareSite.shares.length === 0 ? (
                  <p className="field-hint">
                    This site is currently visible only to you (private).
                  </p>
                ) : (
                  <div className="form-stack" style={{ gap: 8 }}>
                    {activeShareSite.shares.map((sh) => (
                      <div key={sh.id} className="card-subtle row-between">
                        <div>
                          <strong>{sh.memberName}</strong> ({sh.memberEmail})
                        </div>
                        <div className="row-wrap">
                          <span className="pill pill-neutral">{sh.role}</span>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleRemoveShare(activeShareSite.id, sh.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
