import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Box,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Download,
  Edit3,
  Flame,
  History,
  Home,
  Leaf,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  Smartphone,
  Sparkles,
  Sprout,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { api, type EnrichedSite } from './api';
import {
  clearDeviceBackup,
  readDeviceBackup,
  syncServerBackupToDevice,
} from './lib/deviceBackup';
import { NsctLogo } from './components/NsctLogo';
import { GlossaryDrawer } from './components/GlossaryDrawer';
import { PileModal, SiteModal } from './components/SitePileModals';
import { PileWorkspace } from './components/PileWorkspace';
import { HistoryView } from './components/HistoryView';
import { RemindersAlertsView } from './components/RemindersAlertsView';
import { GuidanceCmsView } from './components/GuidanceCmsView';
import { AccountPrivacyView } from './components/AccountPrivacyView';
import { DailyTasksCard } from './components/DailyTasksCard';
import { CompostAssistantPanel } from './components/CompostAssistantPanel';
import { CalculatorView } from './components/CalculatorView';
import { formatDateTime, getBrowserTimeZone, methodLabel } from './utils/format';
import type {
  AlertHistoryRecord,
  CompostMethod,
  DailyTaskItem,
  Reminder,
  Site,
  SmartAlertItem,
  User,
} from '@shared/types';

type NavPage = 'dashboard' | 'calculator' | 'pile' | 'history' | 'alerts' | 'guidance' | 'account';

function MethodIcon({ method, size = 22 }: { method: CompostMethod; size?: number }) {
  switch (method) {
    case 'hot_pile':
    case 'in_vessel':
    case 'windrow':
      return <Flame size={size} aria-hidden="true" />;
    case 'worm_bin':
      return <Sprout size={size} aria-hidden="true" />;
    case 'passive_pile':
      return <Leaf size={size} aria-hidden="true" />;
    case 'tumbler':
      return <RefreshCw size={size} aria-hidden="true" />;
    default:
      return <Box size={size} aria-hidden="true" />;
  }
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [sites, setSites] = useState<EnrichedSite[]>([]);
  const [alerts, setAlerts] = useState<SmartAlertItem[]>([]);
  const [alertHistory, setAlertHistory] = useState<AlertHistoryRecord[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [page, setPage] = useState<NavPage>('calculator');
  const [activePileId, setActivePileId] = useState<string | null>(null);
  const [calcPileId, setCalcPileId] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [glossaryTerm, setGlossaryTerm] = useState<string | undefined>(undefined);

  const [showSiteModal, setShowSiteModal] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | undefined>(undefined);
  const [addPileSiteId, setAddPileSiteId] = useState<string | null>(null);

  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isStandalone, setIsStandalone] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
      : false
  );
  const restoredFromDeviceRef = useRef(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      setShowInstallHelp(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const refreshData = useCallback(async () => {
    setLoadError('');
    try {
      const [meRes, sitesRes, alertsRes] = await Promise.all([
        api.me(),
        api.getSites(),
        api.getAlerts(),
      ]);

      // Auto-restore from on-device backup if the cloud server restarted empty (e.g. Render Free sleep)
      if (sitesRes.sites.length === 0 && !restoredFromDeviceRef.current) {
        const localBackup = readDeviceBackup();
        if (localBackup) {
          restoredFromDeviceRef.current = true;
          try {
            const restored = await api.restoreBackup(localBackup);
            if (restored.restoredSites > 0) {
              const [freshSites, freshAlerts] = await Promise.all([
                api.getSites(),
                api.getAlerts(),
              ]);
              setUser(meRes.user);
              setSites(freshSites.sites);
              setAlerts(freshAlerts.alerts);
              setReminders(freshAlerts.reminders);
              setAlertHistory(freshAlerts.alertHistory || []);
              notify('Restored your saved reports from this device.');
              return;
            }
          } catch {
            // Non-fatal; continue showing empty state
          }
        }
      }

      setUser(meRes.user);
      setSites(sitesRes.sites);
      setAlerts(alertsRes.alerts);
      setReminders(alertsRes.reminders);
      setAlertHistory(alertsRes.alertHistory || []);

      if (sitesRes.sites.length > 0) {
        void syncServerBackupToDevice();
      }
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  function openGlossary(term?: string) {
    setGlossaryTerm(term);
    setGlossaryOpen(true);
  }

  function openPile(pileId: string) {
    setActivePileId(pileId);
    setPage('pile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openCalculator(pileId?: string) {
    setCalcPileId(pileId || null);
    setPage('calculator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigate(target: NavPage) {
    setPage(target);
    setMoreMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleLoadSample() {
    setLoadingSample(true);
    try {
      await api.loadSampleGarden(getBrowserTimeZone());
      await refreshData();
      notify('Sample garden loaded.');
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setLoadingSample(false);
    }
  }

  async function handleDeleteSite(site: EnrichedSite) {
    if (!window.confirm(`Delete "${site.name}" and its piles?`)) return;
    await api.deleteSite(site.id);
    if (sites.length <= 1) {
      clearDeviceBackup();
    }
    await refreshData();
    notify(`Deleted "${site.name}".`);
  }

  const allPiles = sites.flatMap((s) =>
    s.piles.map((p) => ({ ...p, siteName: s.name, timeZone: s.timeZone }))
  );
  const totalPiles = allPiles.length;
  const totalChecks = allPiles.reduce((sum, p) => sum + p.checkCount, 0);
  const healthyPiles = allPiles.filter((p) => p.healthStatus === 'healthy').length;
  const attentionPiles = allPiles.filter(
    (p) => p.healthStatus === 'needs_attention' || p.healthStatus === 'needs_recheck'
  ).length;

  const aggregatedDailyTasks: DailyTaskItem[] = allPiles
    .flatMap((p) => p.dailyTasks || [])
    .slice(0, 6);

  const recentPilesWithReadings = allPiles
    .filter((p) => p.latestCheckAt)
    .sort((a, b) => Date.parse(b.latestCheckAt || '') - Date.parse(a.latestCheckAt || ''))
    .slice(0, 4);

  async function handleDashboardToggleTask(task: DailyTaskItem) {
    if (task.completedToday) {
      // Reload pile detail to find today's completion ID if unchecking from Dashboard
      const detail = await api.getPileDetail(task.pileId);
      const todayPrefix = new Date().toISOString().slice(0, 10);
      const match = detail.taskCompletions.find(
        (c) => c.taskKey === task.taskKey && c.completedAt.startsWith(todayPrefix)
      );
      if (match) {
        await api.uncompleteTask(match.id);
        notify(`Unmarked "${task.title}".`);
      }
    } else {
      await api.completeTask(task.pileId, {
        taskKey: task.taskKey,
        taskTitle: task.title,
      });
      notify(`Completed "${task.title}".`);
    }
    await refreshData();
  }

  return (
    <div className="app-container">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {isOffline && (
        <div className="offline-banner" role="status">
          <WifiOff size={16} /> Offline — reconnect to save changes.
        </div>
      )}

      {/* Clean Modern Responsive Top Header */}
      <header className="top-header">
        <div className="top-header-inner">
          <button
            type="button"
            onClick={() => openCalculator()}
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
              textAlign: 'left',
            }}
            aria-label="NSCT Home"
          >
            <NsctLogo size={42} variant="light" subtitle="Organic Compost Care" />
          </button>

          <nav className="desktop-nav" aria-label="Main navigation">
            <button
              type="button"
              className={`desktop-nav-btn ${page === 'calculator' ? 'active' : ''}`}
              onClick={() => openCalculator()}
            >
              <Calculator size={16} /> Calculator
            </button>
            <button
              type="button"
              className={`desktop-nav-btn ${page === 'history' ? 'active' : ''}`}
              onClick={() => navigate('history')}
            >
              <History size={16} /> Reports
            </button>
          </nav>

          {!isStandalone ? (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={async () => {
                if (installPrompt) {
                  await installPrompt.prompt();
                  setInstallPrompt(null);
                } else {
                  setShowInstallHelp(true);
                }
              }}
              aria-label="Install NSCT phone app"
            >
              <Smartphone size={15} /> Install App
            </button>
          ) : (
            <div style={{ width: 1 }} aria-hidden="true" />
          )}
        </div>
      </header>

      <main id="main-content" className="page-content">
        {loading ? (
          <div className="card">Loading NSCT...</div>
        ) : loadError ? (
          <div className="card form-stack">
            <div className="callout callout-caution" role="alert">
              <AlertTriangle size={18} />
              <span>{loadError}</span>
            </div>
            <div>
              <button type="button" className="btn btn-primary" onClick={refreshData}>
                Retry
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* HOME: CLEAN, CALM, ORGANIZED DASHBOARD (PHASE 10) */}
            {page === 'dashboard' && (
              <div className="form-stack" style={{ gap: 24 }}>
                {/* 1. OVERALL COMPOST HEALTH HERO */}
                <section className="hero-banner" aria-label="Overall Compost Health Overview">
                  <div>
                    <div className="hero-eyebrow">
                      <Leaf size={13} aria-hidden="true" /> NSCT · Organic Compost Intelligence
                    </div>
                    <h1>
                      {totalPiles === 0
                        ? 'Healthy compost, made crystal clear'
                        : attentionPiles === 0
                          ? `All ${totalPiles} compost batch${totalPiles === 1 ? ' is' : 'es are'} progressing well`
                          : `${attentionPiles} of ${totalPiles} batch${totalPiles === 1 ? '' : 'es'} need${attentionPiles === 1 ? 's' : ''} attention`}
                    </h1>
                    <p>
                      {totalPiles === 0
                        ? 'Understand your compost in seconds with Simple View, or switch to Detailed and Expert scientific views anytime.'
                        : `${healthyPiles} healthy · ${attentionPiles} needing attention · ${totalChecks} total check${totalChecks === 1 ? '' : 's'} logged. Open any batch for Simple, Detailed, or Expert analysis.`}
                    </p>
                    <div className="hero-chips">
                      <span className="hero-chip">
                        <Home size={14} /> {sites.length} Site{sites.length === 1 ? '' : 's'}
                      </span>
                      <span className="hero-chip">
                        <Sprout size={14} /> {totalPiles} Batch{totalPiles === 1 ? '' : 'es'}
                      </span>
                      <span className="hero-chip">
                        <ClipboardCheck size={14} /> {totalChecks} Check{totalChecks === 1 ? '' : 's'}
                      </span>
                      {alerts.length > 0 && (
                        <span className="hero-chip" style={{ borderColor: '#f6d28b' }}>
                          <Bell size={14} /> {alerts.length} Active Alert{alerts.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    <div className="row-wrap" style={{ marginTop: 20 }}>
                      <button
                        type="button"
                        className="btn btn-light"
                        onClick={() => openCalculator()}
                      >
                        <Calculator size={18} /> Compost Calculator
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost-light"
                        onClick={() => {
                          setEditingSite(undefined);
                          setShowSiteModal(true);
                        }}
                      >
                        <Plus size={18} /> New Site
                      </button>
                      {sites.length === 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost-light"
                          onClick={handleLoadSample}
                          disabled={loadingSample}
                        >
                          <Sparkles size={17} />
                          {loadingSample ? 'Loading...' : 'Explore Sample Garden'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="hero-crest" aria-hidden="true">
                    <img src="/nsct-logo.jpg" alt="" />
                  </div>
                </section>

                {/* 2. MY COMPOST BATCHES */}
                {sites.length === 0 ? (
                  <div className="empty-state">
                    <NsctLogo size={82} variant="light" showWordmark={false} />
                    <h2 style={{ margin: 0 }}>Start your first compost site</h2>
                    <p className="field-hint" style={{ margin: 0, maxWidth: 440 }}>
                      Add your backyard, garden, or farm site, choose your compost method, and get
                      instant plain-English health checks, readiness progress, and next steps.
                    </p>
                    <div className="row-wrap" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          setEditingSite(undefined);
                          setShowSiteModal(true);
                        }}
                      >
                        <Plus size={18} /> Create Site
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft"
                        onClick={handleLoadSample}
                        disabled={loadingSample}
                      >
                        <Sparkles size={16} /> Try Sample Garden
                      </button>
                    </div>
                  </div>
                ) : (
                  sites.map((site) => (
                    <section key={site.id} className="form-stack" style={{ gap: 14 }}>
                      <div className="row-between">
                        <div>
                          <span className="section-eyebrow">My Compost</span>
                          <h2 style={{ margin: '2px 0 0', fontSize: '1.35rem' }}>{site.name}</h2>
                          {site.location && <div className="field-hint">{site.location}</div>}
                        </div>
                        <div className="row-wrap" style={{ gap: 8 }}>
                          {(site.role === 'owner' || site.role === 'editor') && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => setAddPileSiteId(site.id)}
                            >
                              <Plus size={15} /> Add Compost Pile
                            </button>
                          )}
                          {site.role === 'owner' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setEditingSite(site);
                                  setShowSiteModal(true);
                                }}
                                aria-label={`Edit ${site.name}`}
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleDeleteSite(site)}
                                aria-label={`Delete ${site.name}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {site.piles.length === 0 ? (
                        <div className="card row-between">
                          <span style={{ color: 'var(--ink-secondary)' }}>
                            No compost batches added yet. Add a pile, bin, tumbler, or worm bin to
                            start tracking.
                          </span>
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            onClick={() => setAddPileSiteId(site.id)}
                          >
                            <Plus size={15} /> Add Batch
                          </button>
                        </div>
                      ) : (
                        <div className="pile-grid">
                          {site.piles.map((pile) => (
                            <button
                              key={pile.id}
                              type="button"
                              className="pile-visual-card"
                              onClick={() => openPile(pile.id)}
                            >
                              <div className={`pile-card-banner method-${pile.method}`}>
                                <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap' }}>
                                  <div className="pile-banner-icon">
                                    <MethodIcon method={pile.method} />
                                  </div>
                                  <div>
                                    <div
                                      style={{
                                        fontSize: '0.74rem',
                                        opacity: 0.9,
                                        fontWeight: 700,
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.06em',
                                      }}
                                    >
                                      {methodLabel(pile.method)}
                                    </div>
                                    <div
                                      style={{
                                        fontFamily: 'var(--font-serif)',
                                        fontSize: '1.2rem',
                                        fontWeight: 700,
                                      }}
                                    >
                                      {pile.name}
                                    </div>
                                  </div>
                                </div>
                                {pile.readinessPercentage != null && (
                                  <div
                                    title={`Estimated readiness: ${pile.readinessPercentage}%`}
                                    style={{
                                      flexShrink: 0,
                                      width: 52,
                                      height: 52,
                                      position: 'relative',
                                      display: 'grid',
                                      placeItems: 'center',
                                    }}
                                  >
                                    <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
                                      <circle
                                        cx="26"
                                        cy="26"
                                        r="21"
                                        fill="rgba(0,0,0,0.16)"
                                        stroke="rgba(255,255,255,0.28)"
                                        strokeWidth="4"
                                      />
                                      <circle
                                        cx="26"
                                        cy="26"
                                        r="21"
                                        fill="none"
                                        stroke="#f7e3b5"
                                        strokeWidth="4"
                                        strokeLinecap="round"
                                        strokeDasharray={2 * Math.PI * 21}
                                        strokeDashoffset={
                                          2 * Math.PI * 21 * (1 - pile.readinessPercentage / 100)
                                        }
                                        transform="rotate(-90 26 26)"
                                      />
                                    </svg>
                                    <span
                                      className="mono"
                                      style={{
                                        position: 'absolute',
                                        fontSize: '0.74rem',
                                        fontWeight: 800,
                                        color: '#ffffff',
                                      }}
                                    >
                                      {pile.readinessPercentage}%
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="pile-card-body">
                                <div className="row-between">
                                  <div className="row-wrap" style={{ gap: 6 }}>
                                    <span
                                      className={`pill ${
                                        pile.healthStatus === 'healthy'
                                          ? 'pill-possibly_ready'
                                          : pile.healthStatus === 'needs_attention'
                                            ? 'pill-attention'
                                            : pile.healthStatus === 'needs_recheck'
                                              ? 'pill-mixed_or_insufficient'
                                              : 'pill-starting'
                                      }`}
                                    >
                                      {pile.healthLabel || pile.stageLabel}
                                    </span>
                                    {(pile.currentStageSimple || pile.stageLabel) !==
                                      (pile.healthLabel || pile.stageLabel) && (
                                      <span className={`pill pill-${pile.stage}`}>
                                        {pile.currentStageSimple || pile.stageLabel}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {(pile.latestTempDisplay || pile.latestMoisture) && (
                                  <div className="pile-card-metrics">
                                    <div className="pile-card-metric">
                                      <div className="pile-card-metric-label">Temperature</div>
                                      <div className="pile-card-metric-val mono">
                                        {pile.latestTempDisplay || 'Not checked'}
                                      </div>
                                    </div>
                                    <div className="pile-card-metric">
                                      <div className="pile-card-metric-label">Moisture</div>
                                      <div className="pile-card-metric-val">
                                        {pile.latestMoisture && pile.latestMoisture !== 'not_checked'
                                          ? pile.latestMoisture.replace(/_/g, ' ')
                                          : 'Not checked'}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                <div style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                                  <strong style={{ color: 'var(--ink)' }}>Next action:</strong>{' '}
                                  {pile.mainNextStep}
                                </div>
                              </div>

                              <div className="pile-card-footer">
                                <span className="field-hint">
                                  {pile.checkCount} check{pile.checkCount === 1 ? '' : 's'}
                                </span>
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    fontWeight: 700,
                                    color: 'var(--brand)',
                                  }}
                                >
                                  Open Batch <ArrowRight size={15} className="pile-card-arrow" />
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  ))
                )}

                {/* 3. TODAY'S TASKS + IMPORTANT ALERTS & RECENT READINGS */}
                {totalPiles > 0 && (
                  <div className="grid-2" style={{ alignItems: 'start' }}>
                    <DailyTasksCard
                      tasks={aggregatedDailyTasks}
                      showPileName
                      onToggleTask={handleDashboardToggleTask}
                      onOpenPile={openPile}
                    />

                    <section className="card form-stack" style={{ gap: 14 }} aria-label="Important alerts and recent readings">
                      <div className="row-between">
                        <div>
                          <span className="section-eyebrow">
                            <Bell size={13} /> Important Alerts &amp; Recent Readings
                          </span>
                          <h3 style={{ margin: '2px 0 0', fontSize: '1.15rem' }}>
                            At a glance
                          </h3>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate('alerts')}
                        >
                          All Alerts ({alerts.length})
                        </button>
                      </div>

                      {alerts.length > 0 ? (
                        <div className="form-stack" style={{ gap: 8 }}>
                          {alerts.slice(0, 3).map((a) => (
                            <div
                              key={a.id}
                              className={`callout ${
                                a.urgency === 'High'
                                  ? 'callout-caution'
                                  : a.urgency === 'Medium'
                                    ? 'callout-attention'
                                    : 'callout-info'
                              }`}
                              style={{ padding: '10px 12px' }}
                            >
                              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                              <div style={{ flex: 1, fontSize: '0.86rem' }}>
                                <div className="row-between">
                                  <strong>
                                    {a.pileName}: {a.title}
                                  </strong>
                                  <span className="pill pill-neutral" style={{ fontSize: '0.72rem' }}>
                                    {a.urgency}
                                  </span>
                                </div>
                                <div style={{ marginTop: 3 }}>{a.whatToDo}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="card-subtle row-wrap" style={{ fontSize: '0.88rem', color: '#144d2f' }}>
                          <CheckCircle2 size={17} />
                          <span>No urgent alerts right now — all monitored readings look calm.</span>
                        </div>
                      )}

                      {recentPilesWithReadings.length > 0 && (
                        <div className="form-stack" style={{ gap: 6 }}>
                          <span className="mini-stat-label">Recent Readings</span>
                          {recentPilesWithReadings.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className="card-subtle row-between"
                              style={{
                                padding: '9px 12px',
                                cursor: 'pointer',
                                border: '1px solid var(--border)',
                                textAlign: 'left',
                                width: '100%',
                              }}
                              onClick={() => openPile(p.id)}
                            >
                              <div>
                                <strong style={{ fontSize: '0.88rem' }}>{p.name}</strong>
                                <div className="field-hint" style={{ fontSize: '0.76rem' }}>
                                  {p.latestTempDisplay || 'No temp'} ·{' '}
                                  {p.latestMoisture && p.latestMoisture !== 'not_checked'
                                    ? p.latestMoisture.replace(/_/g, ' ')
                                    : 'moisture not checked'}
                                </div>
                              </div>
                              <span className="field-hint" style={{ fontSize: '0.76rem' }}>
                                {p.latestCheckAt ? formatDateTime(p.latestCheckAt, p.timeZone) : ''}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {/* 4. PERSONAL COMPOST ASSISTANT ON HOME */}
                {totalPiles > 0 && (
                  <CompostAssistantPanel
                    piles={allPiles.map((p) => ({ id: p.id, name: p.name, method: p.method }))}
                    compact
                  />
                )}
              </div>
            )}

            {/* COMPOST CALCULATOR (DEFAULT HOME) */}
            {page === 'calculator' && user && (
              <CalculatorView
                sites={sites}
                preferredUnit={user.preferredTempUnit}
                initialPileId={calcPileId}
                onOpenReports={() => navigate('history')}
                onSavedToPile={async () => {
                  await refreshData();
                  navigate('history');
                }}
                onNotify={notify}
              />
            )}

            {/* SINGLE PILE SCREEN */}
            {page === 'pile' && activePileId && user && (
              <PileWorkspace
                pileId={activePileId}
                user={user}
                onBack={() => navigate('dashboard')}
                onOpenGlossary={openGlossary}
                onOpenCalculator={openCalculator}
                onNotify={notify}
                onSitesChanged={refreshData}
              />
            )}

            {/* HISTORY, REPORTS & GRAPHS */}
            {page === 'history' && (
              <HistoryView
                sites={sites}
                onOpenPile={openPile}
                onLoadSample={handleLoadSample}
                loadingSample={loadingSample}
                onDataChanged={refreshData}
                onNotify={notify}
              />
            )}

            {/* SMART ALERTS & REMINDERS */}
            {page === 'alerts' && user && (
              <RemindersAlertsView
                user={user}
                sites={sites}
                alerts={alerts}
                reminders={reminders}
                alertHistory={alertHistory}
                onRefresh={refreshData}
                onOpenPile={openPile}
                onUserUpdated={(u) => setUser(u)}
              />
            )}

            {/* GUIDE & SOURCES */}
            {page === 'guidance' && user && <GuidanceCmsView user={user} />}

            {/* ACCOUNT, SHARING, BACKUP & PRIVACY */}
            {page === 'account' && user && (
              <AccountPrivacyView
                user={user}
                sites={sites}
                onUserChanged={(u) => setUser(u)}
                onRefreshSites={refreshData}
              />
            )}
          </>
        )}
      </main>

      {/* Native Mobile Bottom Bar — Only 2 Clean Tabs: Calculator & Reports */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`bottom-nav-btn ${page === 'calculator' ? 'active' : ''}`}
          onClick={() => openCalculator()}
        >
          <Calculator size={20} /> Calculator
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${page === 'history' ? 'active' : ''}`}
          onClick={() => navigate('history')}
        >
          <History size={20} /> Reports
        </button>
      </nav>

      {/* Modals & Drawers */}
      {showSiteModal && (
        <SiteModal
          initialSite={editingSite}
          onClose={() => {
            setShowSiteModal(false);
            setEditingSite(undefined);
          }}
          onSaved={(savedSite) => {
            setShowSiteModal(false);
            setEditingSite(undefined);
            refreshData();
            notify(editingSite ? `Updated "${savedSite.name}".` : `Created "${savedSite.name}".`);
          }}
        />
      )}

      {addPileSiteId && (
        <PileModal
          siteId={addPileSiteId}
          onClose={() => setAddPileSiteId(null)}
          onSaved={(savedPile) => {
            setAddPileSiteId(null);
            refreshData();
            openPile(savedPile.id);
            notify(`Added "${savedPile.name}".`);
          }}
        />
      )}

      <GlossaryDrawer
        open={glossaryOpen}
        highlightedTerm={glossaryTerm}
        onClose={() => setGlossaryOpen(false)}
      />

      {showInstallHelp && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
          onClick={() => setShowInstallHelp(false)}
        >
          <div
            className="modal"
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="row" style={{ gap: 10 }}>
                <Smartphone size={20} color="#1f4d36" />
                <h2 id="install-app-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                  Install NSCT on Your Phone
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowInstallHelp(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body form-stack" style={{ gap: 12 }}>
              <p className="field-hint" style={{ margin: 0 }}>
                Install <strong>NSCT</strong> to your Home Screen so it opens full-screen like a
                native app and keeps a backup of your saved reports on your phone.
              </p>
              <div className="card-subtle form-stack" style={{ gap: 6 }}>
                <strong>Android (Chrome):</strong>
                <span className="field-hint">
                  Tap the <strong>⋮</strong> menu (top-right) → tap{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </span>
              </div>
              <div className="card-subtle form-stack" style={{ gap: 6 }}>
                <strong>iPhone / iPad (Safari):</strong>
                <span className="field-hint">
                  Tap the <strong>Share</strong> icon (bottom bar) → scroll down and tap{' '}
                  <strong>Add to Home Screen</strong> → tap <strong>Add</strong>.
                </span>
              </div>
              <div className="card-subtle form-stack" style={{ gap: 6 }}>
                <strong>Computer (Chrome / Edge):</strong>
                <span className="field-hint">
                  Click the <strong>Install icon</strong> in the right side of the address bar.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowInstallHelp(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`toast-bar ${toast.isError ? 'error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
