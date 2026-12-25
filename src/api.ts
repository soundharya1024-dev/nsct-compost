import type {
  ActionRecord,
  AlertHistoryRecord,
  AssistantAnswer,
  BatchAnalysis,
  CheckRecord,
  CompostMethod,
  DailyTaskItem,
  GuidanceRevision,
  GuidanceRule,
  Pile,
  Reminder,
  SensorDevice,
  SensorReading,
  ShareRole,
  Site,
  SmartAlertItem,
  StageAssessment,
  TaskCompletionRecord,
  User,
} from '@shared/types';

export interface EnrichedPileSummary extends Pile {
  checkCount: number;
  latestCheckAt: string | null;
  latestTempDisplay?: string | null;
  latestMoisture?: string;
  stage: StageAssessment['stage'];
  stageLabel: string;
  confidence: StageAssessment['confidence'];
  mainNextStep: string;
  attentionCount: number;
  healthStatus?: BatchAnalysis['simple']['healthStatus'];
  healthLabel?: string;
  headline?: string;
  readinessPercentage?: number | null;
  readinessLabel?: string;
  currentStageSimple?: string;
  dailyTasks?: DailyTaskItem[];
}

export interface EnrichedSite extends Site {
  piles: EnrichedPileSummary[];
}

export interface PileDetailResponse {
  pile: Pile;
  site: Site;
  checks: CheckRecord[];
  actions: ActionRecord[];
  sensors: SensorDevice[];
  sensorReadings: SensorReading[];
  reminders: Reminder[];
  assessment: StageAssessment;
  analysis: BatchAnalysis;
  alerts: SmartAlertItem[];
  taskCompletions: TaskCompletionRecord[];
  alertHistory: AlertHistoryRecord[];
  applicableRules: GuidanceRule[];
}

export interface AnalyticsSummaryResponse {
  dailyWeekly: {
    checksToday: number;
    checksThisWeek: number;
    actionsThisWeek: number;
    tasksCompletedThisWeek: number;
    totalBatches: number;
  };
  batchComparison: Array<{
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
  }>;
  taskHistory: TaskCompletionRecord[];
  alertHistory: AlertHistoryRecord[];
}

export interface HistoryEntry {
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
  data: CheckRecord | ActionRecord | SensorReading;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth & Privacy
  me: () => request<{ user: User }>('/api/auth/me'),
  register: (payload: { email: string; password: string; displayName: string }) =>
    request<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updatePreferences: (payload: {
    preferredTempUnit?: 'C' | 'F';
    allowRepeatAlerts?: boolean;
    displayName?: string;
  }) =>
    request<{ user: User }>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteAccount: () =>
    request<{ deleted: boolean }>('/api/auth/account', { method: 'DELETE' }),
  restoreBackup: (backupPayload: unknown) =>
    request<{ restoredSites: number; restoredPiles: number; restoredChecks: number }>(
      '/api/auth/restore',
      { method: 'POST', body: JSON.stringify(backupPayload) }
    ),

  // Sample garden
  loadSampleGarden: (timeZone: string) =>
    request<{ siteId: string }>('/api/sample-garden', {
      method: 'POST',
      body: JSON.stringify({ timeZone }),
    }),

  // Uploads
  uploadPhoto: (dataUrl: string, filename?: string) =>
    request<{ url: string }>('/api/uploads', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename }),
    }),

  // Sites & Shares
  getSites: () => request<{ sites: EnrichedSite[] }>('/api/sites'),
  createSite: (payload: {
    name: string;
    location?: string;
    timeZone: string;
    notes?: string;
  }) =>
    request<{ site: Site }>('/api/sites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSite: (
    siteId: string,
    payload: { name?: string; location?: string; timeZone?: string; notes?: string }
  ) =>
    request<{ site: Site }>(`/api/sites/${siteId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSite: (siteId: string) =>
    request<{ deleted: boolean }>(`/api/sites/${siteId}`, { method: 'DELETE' }),
  addShare: (
    siteId: string,
    payload: { memberEmail: string; memberName?: string; role: ShareRole }
  ) =>
    request<{ site: Site }>(`/api/sites/${siteId}/shares`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  removeShare: (siteId: string, shareId: string) =>
    request<{ site: Site }>(`/api/sites/${siteId}/shares/${shareId}`, {
      method: 'DELETE',
    }),

  // Piles
  createPile: (payload: Record<string, unknown>) =>
    request<{ pile: Pile }>('/api/piles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPileDetail: (pileId: string) =>
    request<PileDetailResponse>(`/api/piles/${pileId}`),
  updatePile: (pileId: string, payload: Record<string, unknown>) =>
    request<{ pile: Pile; methodChanged: boolean }>(`/api/piles/${pileId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deletePile: (pileId: string) =>
    request<{ deleted: boolean }>(`/api/piles/${pileId}`, { method: 'DELETE' }),

  // Stateless Compost Calculator
  calculate: (payload: {
    pileId?: string;
    pileName?: string;
    method: CompostMethod;
    intendedUse?: Pile['intendedUse'];
    startDate?: string;
    expectActiveHeating?: boolean;
    check: Record<string, unknown>;
  }) =>
    request<{
      pile: Pile;
      previewCheck: CheckRecord;
      historyChecksIncluded: number;
      assessment: StageAssessment;
      analysis: BatchAnalysis;
      applicableRules: GuidanceRule[];
      saved: boolean;
    }>('/api/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Checks
  createCheck: (pileId: string, payload: Record<string, unknown>) =>
    request<{ check: CheckRecord; detail: PileDetailResponse }>(
      `/api/piles/${pileId}/checks`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  updateCheck: (checkId: string, payload: Record<string, unknown>) =>
    request<{ check: CheckRecord; detail: PileDetailResponse }>(
      `/api/checks/${checkId}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  deleteCheck: (checkId: string) =>
    request<{ deleted: boolean; detail: PileDetailResponse }>(
      `/api/checks/${checkId}`,
      { method: 'DELETE' }
    ),

  // Actions
  createAction: (pileId: string, payload: Record<string, unknown>) =>
    request<{ action: ActionRecord; detail: PileDetailResponse }>(
      `/api/piles/${pileId}/actions`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  updateAction: (actionId: string, payload: Record<string, unknown>) =>
    request<{ action: ActionRecord; detail: PileDetailResponse }>(
      `/api/actions/${actionId}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  deleteAction: (actionId: string) =>
    request<{ deleted: boolean; detail: PileDetailResponse }>(
      `/api/actions/${actionId}`,
      { method: 'DELETE' }
    ),

  // Sensors
  createSensor: (pileId: string, payload: Record<string, unknown>) =>
    request<{ sensor: SensorDevice; apiKey: string }>(`/api/piles/${pileId}/sensors`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  rotateSensorKey: (sensorId: string) =>
    request<{ sensor: SensorDevice; apiKey: string }>(
      `/api/sensors/${sensorId}/rotate-key`,
      { method: 'POST' }
    ),
  updateSensor: (sensorId: string, payload: Record<string, unknown>) =>
    request<{ sensor: SensorDevice }>(`/api/sensors/${sensorId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSensor: (sensorId: string) =>
    request<{ deleted: boolean }>(`/api/sensors/${sensorId}`, { method: 'DELETE' }),
  postSensorReading: (sensorId: string, payload: Record<string, unknown>) =>
    request<{ id: string; detail: PileDetailResponse }>(
      `/api/sensors/${sensorId}/readings`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Reminders, Alerts, Assistant, Tasks & Analytics
  getAlerts: () =>
    request<{
      alerts: SmartAlertItem[];
      reminders: Reminder[];
      alertHistory: AlertHistoryRecord[];
    }>('/api/alerts'),
  acknowledgeAlert: (fingerprint: string) =>
    request<{ acknowledged: boolean }>('/api/alerts/acknowledge', {
      method: 'POST',
      body: JSON.stringify({ fingerprint }),
    }),
  askAssistant: (pileId: string, question: string) =>
    request<{ answer: AssistantAnswer }>(`/api/piles/${pileId}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  completeTask: (
    pileId: string,
    payload: { taskKey: string; taskTitle: string; notes?: string }
  ) =>
    request<{ id: string; detail: PileDetailResponse }>(`/api/piles/${pileId}/tasks/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uncompleteTask: (completionId: string) =>
    request<{ deleted: boolean; detail: PileDetailResponse }>(`/api/tasks/${completionId}`, {
      method: 'DELETE',
    }),
  getAnalyticsSummary: () => request<AnalyticsSummaryResponse>('/api/analytics/summary'),
  createReminder: (pileId: string, payload: Record<string, unknown>) =>
    request<{ reminder: Reminder }>(`/api/piles/${pileId}/reminders`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateReminder: (reminderId: string, payload: Record<string, unknown>) =>
    request<{ reminder: Reminder }>(`/api/reminders/${reminderId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteReminder: (reminderId: string) =>
    request<{ deleted: boolean }>(`/api/reminders/${reminderId}`, { method: 'DELETE' }),

  // History
  getHistory: (params: Record<string, string>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    return request<{ entries: HistoryEntry[] }>(`/api/history?${qs.toString()}`);
  },

  // Guidance CMS
  getGuidance: (method?: CompostMethod) =>
    request<{ rules: GuidanceRule[] }>(
      method ? `/api/guidance?method=${encodeURIComponent(method)}` : '/api/guidance'
    ),
  getGuidanceRevisions: (ruleId: string) =>
    request<{ revisions: GuidanceRevision[] }>(`/api/guidance/${ruleId}/revisions`),
  proposeGuidanceDraft: (
    ruleId: string,
    payload: { proposedData: Record<string, unknown>; changeSummary: string }
  ) =>
    request<{ draftId: string; rules: GuidanceRule[] }>(
      `/api/guidance/${ruleId}/drafts`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  reviewGuidanceDraft: (
    draftId: string,
    payload: { decision: 'approve' | 'reject'; reviewerNotes?: string }
  ) =>
    request<{ status: string; rules: GuidanceRule[] }>(
      `/api/guidance/drafts/${draftId}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}
