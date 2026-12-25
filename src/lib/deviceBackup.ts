import type { AnalyticsSummaryResponse, HistoryEntry } from '../api';

const BACKUP_KEY = 'nsct_device_backup_v1';
const HISTORY_CACHE_KEY = 'nsct_history_cache_v1';

export interface DeviceBackupSnapshot {
  exportedAt: string;
  sites: Array<{
    site: Record<string, unknown>;
    piles: Array<{
      pile: Record<string, unknown>;
      checks?: Array<Record<string, unknown>>;
    }>;
  }>;
}

export async function syncServerBackupToDevice(): Promise<void> {
  try {
    const res = await fetch('/api/auth/backup', { credentials: 'include' });
    if (!res.ok) return;
    const data = (await res.json()) as DeviceBackupSnapshot;
    if (data && Array.isArray(data.sites) && data.sites.length > 0) {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(data));
    }
  } catch {
    // Non-fatal: device storage or network unavailable
  }
}

export function readDeviceBackup(): DeviceBackupSnapshot | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceBackupSnapshot;
    if (!parsed || !Array.isArray(parsed.sites) || parsed.sites.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDeviceBackup(): void {
  try {
    localStorage.removeItem(BACKUP_KEY);
    localStorage.removeItem(HISTORY_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function saveHistoryCacheToDevice(
  entries: HistoryEntry[],
  analytics: AnalyticsSummaryResponse | null
): void {
  try {
    if (entries.length === 0) return;
    localStorage.setItem(
      HISTORY_CACHE_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), entries, analytics })
    );
  } catch {
    // ignore quota errors
  }
}

export function readHistoryCacheFromDevice(): {
  savedAt: string;
  entries: HistoryEntry[];
  analytics: AnalyticsSummaryResponse | null;
} | null {
  try {
    const raw = localStorage.getItem(HISTORY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}
