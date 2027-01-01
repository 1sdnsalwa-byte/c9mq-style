import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserX,
  Users,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import type { Lang } from '../../i18n';

interface RepActivityRow {
  userId: string;
  name: string;
  email: string;
  isActive: boolean;
  roleCode: string;
  roleNameAr: string;
  roleNameEn: string;
  isManagedRep: boolean;
  accountCreatedAt: string;
  accountCreatedAtUae: string;
  firstLoginAt: string | null;
  firstLoginAtUae: string | null;
  lastLoginAt: string | null;
  lastLoginAtUae: string | null;
  neverLoggedIn: boolean;
  totalLogins: number;
  sessionsCount: number;
  totalActiveSeconds: number;
  merchantsAdded: number;
  merchantsClaimed: number;
  merchantsEdited: number;
  followUpsCompleted: number;
  callsLogged: number;
  messagesLogged: number;
  whatsappOpened: number;
  deliveredOrders: number;
  commissionFils: number;
  commissionAed: number;
  lastActivityAt: string | null;
  lastActivityAtUae: string | null;
  isInactive: boolean;
}

interface SessionRow {
  id: string;
  userId: string;
  userName: string;
  roleCode: string;
  startedAt: string;
  startedAtUae: string;
  endedAt: string | null;
  endedAtUae: string | null;
  activeSeconds: number;
  wallSeconds: number;
  status: 'active' | 'closed_logout' | 'auto_closed';
  endedWithoutLogout: boolean;
  ipAddress: string | null;
}

interface EventRow {
  id: string;
  source: 'audit' | 'crm';
  occurredAt: string;
  occurredAtUae: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  eventType: string;
  labelEn: string;
  labelAr: string;
  targetName: string | null;
  merchantId: string | null;
}

interface BucketRow {
  key: string;
  sessions: number;
  activeSeconds: number;
  merchantsActions: number;
  contactsAndWhatsapp: number;
  followUps: number;
}

interface TeamActivityPayload {
  timezone: string;
  period: 'daily' | 'weekly' | 'monthly' | 'custom';
  range: { fromDate: string; toDate: string };
  inactiveDays: number;
  readOnly: boolean;
  generatedAtUae: string;
  kpis: {
    totalReps: number;
    neverLoggedInCount: number;
    inactiveRepsCount: number;
    totalActiveSeconds: number;
    totalSessions: number;
    totalMerchantsAdded: number;
    totalFollowUpsCompleted: number;
    totalWhatsappOpened: number;
    totalCallsLogged: number;
    totalDeliveredOrders: number;
    totalCommissionAed: number;
  };
  reps: RepActivityRow[];
  inactiveReps: RepActivityRow[];
  buckets: BucketRow[];
  sessions: SessionRow[];
  events: EventRow[];
}

interface MfaStatus {
  enabled: boolean;
  configuredAt: string | null;
  backupCodesRemaining: number;
}

interface MfaSetupPayload {
  setupToken: string;
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
  expiresInSeconds: number;
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(rem).padStart(2, '0')}s`;
  return `${rem}s`;
}

type SubView = 'reps' | 'sessions' | 'events' | 'security';

export function TeamActivityTab({ lang }: { lang: Lang }) {
  const ar = lang === 'ar';
  const [subView, setSubView] = useState<SubView>('reps');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [repId, setRepId] = useState('');
  const [activityType, setActivityType] = useState('');
  const [inactiveDays, setInactiveDays] = useState(3);

  const [data, setData] = useState<TeamActivityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Owner 2FA state
  const [mfaStatus, setMfaStatus] = useState<MfaStatus | null>(null);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupPayload | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [mfaBackupCodes, setMfaBackupCodes] = useState<string[] | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaMessage, setMfaMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const buildQueryString = useCallback(() => {
    const q = new URLSearchParams();
    q.set('period', period);
    q.set('inactiveDays', String(inactiveDays));
    if (period === 'custom' && fromDate && toDate) {
      q.set('from', fromDate);
      q.set('to', toDate);
    }
    if (repId) q.set('repId', repId);
    if (activityType) q.set('activityType', activityType);
    return q.toString();
  }, [period, inactiveDays, fromDate, toDate, repId, activityType]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString();
      const [sumRes, mfaRes] = await Promise.all([
        apiFetch(`/api/team-activity/summary?${qs}`, { lang }),
        apiFetch('/api/auth/mfa/status', { lang }),
      ]);
      const sumJson = await parseJsonSafe<TeamActivityPayload>(sumRes, lang);
      const mfaJson = await parseJsonSafe<MfaStatus>(mfaRes, lang);
      setData(sumJson);
      setMfaStatus(mfaJson);
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'تعذر تحميل نشاط الفريق.' : 'Failed to load team activity.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString, lang, ar]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function copyText(text: string, id: string) {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  }

  async function handleExportCsv() {
    try {
      const qs = buildQueryString();
      const res = await apiFetch(`/api/team-activity/export?${qs}`, { lang });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `team-activity-${data?.range.fromDate ?? 'export'}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'فشل تصدير الملف.' : 'Export failed.');
    }
  }

  async function handleStartMfaSetup() {
    setMfaBusy(true);
    setMfaError(null);
    setMfaMessage(null);
    setMfaBackupCodes(null);
    try {
      const res = await apiFetch('/api/auth/mfa/setup', { method: 'POST', lang });
      const json = await parseJsonSafe<MfaSetupPayload>(res, lang);
      setMfaSetup(json);
      setMfaCode('');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : ar ? 'تعذر بدء إعداد التحقق بخطوتين.' : 'Failed to start setup.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleEnableMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaSetup) return;
    setMfaBusy(true);
    setMfaError(null);
    try {
      const res = await apiFetch('/api/auth/mfa/enable', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setupToken: mfaSetup.setupToken, code: mfaCode.trim() }),
      });
      const json = await parseJsonSafe<{
        enabled: boolean;
        configuredAt: string;
        backupCodes: string[];
        backupCodesRemaining: number;
      }>(res, lang);
      setMfaStatus({
        enabled: json.enabled,
        configuredAt: json.configuredAt,
        backupCodesRemaining: json.backupCodesRemaining,
      });
      setMfaBackupCodes(json.backupCodes);
      setMfaSetup(null);
      setMfaCode('');
      setMfaMessage(ar ? 'تم تفعيل التحقق بخطوتين لحساب المالك بنجاح.' : 'Two-step verification enabled for your owner account.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : ar ? 'رمز التحقق غير صحيح.' : 'Invalid code.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleDisableMfa(e: React.FormEvent) {
    e.preventDefault();
    setMfaBusy(true);
    setMfaError(null);
    setMfaMessage(null);
    try {
      const res = await apiFetch('/api/auth/mfa/disable', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: mfaDisableCode.trim() }),
      });
      await parseJsonSafe(res, lang);
      setMfaStatus({ enabled: false, configuredAt: null, backupCodesRemaining: 0 });
      setMfaDisableCode('');
      setMfaBackupCodes(null);
      setMfaMessage(ar ? 'تم تعطيل التحقق بخطوتين.' : 'Two-step verification disabled.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : ar ? 'رمز التحقق غير صحيح.' : 'Invalid code.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleRegenerateBackups() {
    setMfaBusy(true);
    setMfaError(null);
    try {
      const res = await apiFetch('/api/auth/mfa/regenerate-backups', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: mfaDisableCode.trim() }),
      });
      const json = await parseJsonSafe<{ backupCodes: string[]; backupCodesRemaining: number }>(res, lang);
      setMfaBackupCodes(json.backupCodes);
      setMfaStatus((prev) => (prev ? { ...prev, backupCodesRemaining: json.backupCodesRemaining } : prev));
      setMfaDisableCode('');
      setMfaMessage(ar ? 'تم إنشاء رموز استرداد جديدة.' : 'New backup codes generated.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : ar ? 'أدخل رمز تحقق صحيح أولاً.' : 'Enter a valid code first.');
    } finally {
      setMfaBusy(false);
    }
  }

  const allRepOptions = data?.reps ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="h-5 w-5 text-[#D4202A]" />
            <h1 className="text-lg font-extrabold text-[#231F20] dark:text-[#F4F1EF]">
              {ar ? 'نشاط الفريق (للمالك فقط)' : 'Team Activity (Owner Only)'}
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-[#D4202A]/30 bg-[#D4202A]/10 px-2 py-0.5 text-[11px] font-bold text-[#D4202A]">
              <Lock className="h-3 w-3" />
              {ar ? 'للقراءة فقط' : 'Read-Only'}
            </span>
          </div>
          <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
            {ar
              ? 'بتوقيت الإمارات (Asia/Dubai, UTC+4). يتوقف احتساب الوقت عند الخمول 5 دقائق، وتُغلق الجلسات المتروكة تلقائياً. لا تُسجل كلمات المرور أو الرموز أو محتوى الرسائل.'
              : 'All timestamps in UAE time (Asia/Dubai, UTC+4). Active time stops after 5 minutes idle; sessions without logout auto-close. Passwords, tokens, and message contents are never recorded.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCD2CE] bg-white px-3 text-xs font-semibold hover:border-[#D4202A] dark:border-[#343846] dark:bg-[#1D202A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{ar ? 'تحديث' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#D4202A] px-3.5 text-xs font-bold text-white hover:bg-[#B91B24]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{ar ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5DCD9] bg-white p-4 dark:border-[#2A2D37] dark:bg-[#15171E] sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{ar ? 'الفترة' : 'Period'}</span>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as 'daily' | 'weekly' | 'monthly' | 'custom')}
            className="w-full rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-2 text-xs dark:border-[#343846] dark:bg-[#1D202A]"
          >
            <option value="daily">{ar ? 'يومي (اليوم)' : 'Daily (Today)'}</option>
            <option value="weekly">{ar ? 'أسبوعي (7 أيام)' : 'Weekly (7 days)'}</option>
            <option value="monthly">{ar ? 'شهري (30 يوم)' : 'Monthly (30 days)'}</option>
            <option value="custom">{ar ? 'نطاق مخصص' : 'Custom range'}</option>
          </select>
        </label>

        {period === 'custom' && (
          <>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{ar ? 'من' : 'From'}</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-2 text-xs dark:border-[#343846] dark:bg-[#1D202A]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{ar ? 'إلى' : 'To'}</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-2 text-xs dark:border-[#343846] dark:bg-[#1D202A]"
              />
            </label>
          </>
        )}

        <label className="space-y-1 text-xs">
          <span className="font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{ar ? 'المندوب / العضو' : 'Rep / Member'}</span>
          <select
            value={repId}
            onChange={(e) => setRepId(e.target.value)}
            className="w-full rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-2 text-xs dark:border-[#343846] dark:bg-[#1D202A]"
          >
            <option value="">{ar ? 'جميع الأعضاء' : 'All members'}</option>
            {allRepOptions.map((r) => (
              <option key={r.userId} value={r.userId}>
                {r.name} ({r.roleCode})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{ar ? 'نوع النشاط' : 'Event Type'}</span>
          <select
            value={activityType}
            onChange={(e) => setActivityType(e.target.value)}
            className="w-full rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-2 text-xs dark:border-[#343846] dark:bg-[#1D202A]"
          >
            <option value="">{ar ? 'كل الأحداث' : 'All events'}</option>
            <option value="activity.whatsapp_opened">{ar ? 'تم فتح واتساب' : 'WhatsApp opened'}</option>
            <option value="activity.call_clicked">{ar ? 'اتصال مسجّل' : 'Call logged'}</option>
            <option value="activity.message_logged">{ar ? 'رسالة مسجّلة' : 'Message logged'}</option>
            <option value="merchant.created">{ar ? 'إضافة تاجر' : 'Merchant added'}</option>
            <option value="merchant.claimed">{ar ? 'استلام تاجر' : 'Merchant claimed'}</option>
            <option value="merchant.updated">{ar ? 'تعديل تاجر' : 'Merchant edited'}</option>
            <option value="activity.followup_completed">{ar ? 'إتمام متابعة' : 'Follow-up completed'}</option>
            <option value="auth.login">{ar ? 'تسجيل دخول' : 'Signed in'}</option>
            <option value="activity.session_auto_closed">{ar ? 'إغلاق جلسة تلقائياً' : 'Session ended (timeout)'}</option>
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{ar ? 'حد عدم النشاط (أيام)' : 'Inactive After (Days)'}</span>
          <select
            value={inactiveDays}
            onChange={(e) => setInactiveDays(Number(e.target.value))}
            className="w-full rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-2 text-xs dark:border-[#343846] dark:bg-[#1D202A]"
          >
            <option value={1}>{ar ? 'يوم واحد' : '1 day'}</option>
            <option value={3}>{ar ? '3 أيام' : '3 days'}</option>
            <option value={7}>{ar ? '7 أيام' : '7 days'}</option>
            <option value={14}>{ar ? '14 يوماً' : '14 days'}</option>
          </select>
        </label>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-[#D4202A]/40 bg-[#D4202A]/10 px-4 py-3 text-xs font-semibold text-[#D4202A]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DCD9] pb-3 dark:border-[#2A2D37]">
        {(
          [
            ['reps', ar ? 'ملخص المندوبين' : 'Per-Rep Summary', Users],
            ['sessions', ar ? 'الجلسات والوقت النشط' : 'Sessions & Duration', Clock],
            ['events', ar ? 'سجل الأحداث (قراءة فقط)' : 'Activity Feed (Read-Only)', Activity],
            ['security', ar ? 'التحقق بخطوتين للمالك (2FA)' : 'Owner 2-Step Verification', ShieldCheck],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubView(key)}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition-colors ${
              subView === key
                ? 'bg-[#D4202A] text-white'
                : 'border border-[#DCD2CE] bg-white text-[#231F20] hover:border-[#D4202A] dark:border-[#343846] dark:bg-[#15171E] dark:text-[#F4F1EF]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* KPI Summary Strip */}
      {data && subView !== 'security' && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <KpiCard label={ar ? 'إجمالي المندوبين' : 'Total Reps'} value={data.kpis.totalReps} />
            <KpiCard
              label={ar ? 'لم يسجل دخول أبداً' : 'Never Logged In'}
              value={data.kpis.neverLoggedInCount}
              highlight={data.kpis.neverLoggedInCount > 0}
            />
            <KpiCard
              label={ar ? 'غير نشطين' : 'Inactive Reps'}
              value={data.kpis.inactiveRepsCount}
              highlight={data.kpis.inactiveRepsCount > 0}
            />
            <KpiCard label={ar ? 'الوقت النشط' : 'Active Time'} value={formatDuration(data.kpis.totalActiveSeconds)} />
            <KpiCard label={ar ? 'تم فتح واتساب' : 'WhatsApp Opened'} value={data.kpis.totalWhatsappOpened} />
            <KpiCard
              label={ar ? 'طلبات مُسلّمة / عمولة' : 'Delivered / Comm.'}
              value={`${data.kpis.totalDeliveredOrders} / ${data.kpis.totalCommissionAed.toFixed(2)}`}
            />
          </div>

          {/* Inactive Reps Alert List */}
          {data.inactiveReps.length > 0 && (
            <div className="rounded-xl border border-[#D4202A]/30 bg-[#FDF3F3] p-4 dark:border-[#5C2528] dark:bg-[#231416]">
              <div className="mb-2 flex items-center gap-2 text-xs font-extrabold text-[#D4202A]">
                <UserX className="h-4 w-4" />
                <span>
                  {ar
                    ? `قائمة الأعضاء غير النشطين (${data.inactiveReps.length})`
                    : `Inactive Reps (${data.inactiveReps.length})`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.inactiveReps.map((r) => (
                  <div
                    key={r.userId}
                    className="rounded-lg border border-[#E5DCD9] bg-white px-3 py-1.5 text-xs dark:border-[#3A282A] dark:bg-[#191516]"
                  >
                    <span className="font-bold text-[#231F20] dark:text-[#F4F1EF]">{r.name}</span>{' '}
                    <span className="text-[#6B5F5C] dark:text-[#B5A9A5]">
                      {r.neverLoggedIn
                        ? ar
                          ? '— لم يسجل دخول أبداً'
                          : '— Never logged in'
                        : ar
                          ? `— آخر نشاط: ${r.lastActivityAtUae ?? '—'}`
                          : `— Last active: ${r.lastActivityAtUae ?? '—'}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Period Rollup Chart */}
          {subView === 'reps' && data.buckets.length > 0 && (
            <div className="rounded-xl border border-[#E5DCD9] bg-white p-4 dark:border-[#2A2D37] dark:bg-[#15171E]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                  {ar
                    ? `ملخص ${period === 'daily' ? 'يومي' : period === 'weekly' ? 'أسبوعي' : period === 'monthly' ? 'شهري' : 'النطاق'} (بتوقيت الإمارات)`
                    : `${period.charAt(0).toUpperCase() + period.slice(1)} Summary (UAE Time)`}
                </h2>
                <span className="text-[11px] text-[#7A6F6B]">{data.range.fromDate} → {data.range.toDate}</span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.buckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5DCD9" opacity={0.4} />
                    <XAxis dataKey="key" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="sessions" name={ar ? 'جلسات' : 'Sessions'} fill="#231F20" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="merchantsActions" name={ar ? 'إجراءات تجار' : 'Merchant Actions'} fill="#D4202A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="contactsAndWhatsapp" name={ar ? 'اتصالات وفتح واتساب' : 'Calls / WA Opened'} fill="#1FA855" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="followUps" name={ar ? 'متابعات مكتملة' : 'Follow-Ups Done'} fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}

      {/* Per-Rep Summary Table */}
      {subView === 'reps' && (
        <div className="overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-start text-xs">
              <thead className="border-b border-[#E5DCD9] bg-[#F8F6F5] text-[11px] font-bold text-[#5C514E] dark:border-[#2A2D37] dark:bg-[#191C25] dark:text-[#B9B1AE]">
                <tr>
                  <th className="px-3 py-3 text-start">{ar ? 'العضو' : 'Rep'}</th>
                  <th className="px-3 py-3 text-start">{ar ? 'تاريخ الإنشاء' : 'Created'}</th>
                  <th className="px-3 py-3 text-start">{ar ? 'أول دخول / آخر دخول' : 'First / Last Login'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'الجلسات / الوقت النشط' : 'Sessions / Active'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'تجار (إضافة/استلام/تعديل)' : 'Merchants (A/C/E)'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'متابعات' : 'Follow-Ups'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'اتصالات / رسائل' : 'Calls / Msgs'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'تم فتح واتساب' : 'WhatsApp Opened'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'طلبات مُسلّمة' : 'Delivered'}</th>
                  <th className="px-3 py-3 text-end">{ar ? 'العمولة (د.إ)' : 'Commission (AED)'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
                {loading && !data ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-[#7A6F6B]">
                      {ar ? 'جاري التحميل...' : 'Loading activity...'}
                    </td>
                  </tr>
                ) : (data?.reps ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-[#7A6F6B]">
                      {ar ? 'لا توجد بيانات.' : 'No members found.'}
                    </td>
                  </tr>
                ) : (
                  (data?.reps ?? []).map((r) => (
                    <tr key={r.userId} className="hover:bg-[#FAF8F7] dark:hover:bg-[#191C25]">
                      <td className="px-3 py-3">
                        <div className="font-bold text-[#231F20] dark:text-[#F4F1EF]">{r.name}</div>
                        <div className="text-[11px] text-[#7A6F6B]">{r.email}</div>
                        <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                          <span className="text-[#5C514E] dark:text-[#A49B98]">{ar ? r.roleNameAr : r.roleNameEn}</span>
                          {r.neverLoggedIn && (
                            <span className="rounded bg-[#D4202A]/10 px-1.5 py-0.5 text-[#D4202A]">
                              {ar ? 'لم يسجل دخول أبداً' : 'Never logged in'}
                            </span>
                          )}
                          {!r.isActive && (
                            <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {ar ? 'معطّل' : 'Disabled'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-num text-[11px] text-[#5C514E] dark:text-[#A49B98]">{r.accountCreatedAtUae}</td>
                      <td className="px-3 py-3 font-num text-[11px]">
                        <div>{ar ? 'أول:' : '1st:'} {r.firstLoginAtUae ?? '—'}</div>
                        <div className="text-[#7A6F6B]">{ar ? 'آخر:' : 'Last:'} {r.lastLoginAtUae ?? '—'}</div>
                      </td>
                      <td className="px-3 py-3 text-center font-num">
                        <div className="font-bold">{r.sessionsCount}</div>
                        <div className="text-[11px] text-[#7A6F6B]">{formatDuration(r.totalActiveSeconds)}</div>
                      </td>
                      <td className="px-3 py-3 text-center font-num">
                        {r.merchantsAdded} / {r.merchantsClaimed} / {r.merchantsEdited}
                      </td>
                      <td className="px-3 py-3 text-center font-num font-semibold">{r.followUpsCompleted}</td>
                      <td className="px-3 py-3 text-center font-num">
                        <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3 text-[#6B5F5C]" />{r.callsLogged}</span>
                        <span className="mx-1 text-[#B9B1AE]">/</span>
                        <span>{r.messagesLogged}</span>
                      </td>
                      <td className="px-3 py-3 text-center font-num">
                        <span className="inline-flex items-center gap-1 font-bold text-[#1FA855]">
                          <MessageCircle className="h-3 w-3" />
                          {r.whatsappOpened}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center font-num font-bold">{r.deliveredOrders}</td>
                      <td className="px-3 py-3 text-end font-num font-bold text-[#D4202A]">
                        {r.commissionAed.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sessions Log (Read-Only) */}
      {subView === 'sessions' && (
        <div className="overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-start text-xs">
              <thead className="border-b border-[#E5DCD9] bg-[#F8F6F5] text-[11px] font-bold text-[#5C514E] dark:border-[#2A2D37] dark:bg-[#191C25] dark:text-[#B9B1AE]">
                <tr>
                  <th className="px-3 py-3 text-start">{ar ? 'العضو' : 'Member'}</th>
                  <th className="px-3 py-3 text-start">{ar ? 'بداية الجلسة (الإمارات)' : 'Start (UAE)'}</th>
                  <th className="px-3 py-3 text-start">{ar ? 'نهاية الجلسة (الإمارات)' : 'End (UAE)'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'المدة النشطة' : 'Active Duration'}</th>
                  <th className="px-3 py-3 text-center">{ar ? 'الحالة' : 'Status'}</th>
                  <th className="px-3 py-3 text-end">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
                {(data?.sessions ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#7A6F6B]">
                      {ar ? 'لا توجد جلسات في هذه الفترة.' : 'No sessions in this range.'}
                    </td>
                  </tr>
                ) : (
                  (data?.sessions ?? []).map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF8F7] dark:hover:bg-[#191C25]">
                      <td className="px-3 py-2.5 font-bold">{s.userName} <span className="text-[10px] font-normal text-[#7A6F6B]">({s.roleCode})</span></td>
                      <td className="px-3 py-2.5 font-num text-[11px]">{s.startedAtUae}</td>
                      <td className="px-3 py-2.5 font-num text-[11px]">{s.endedAtUae ?? (ar ? 'نشطة الآن' : 'Active')}</td>
                      <td className="px-3 py-2.5 text-center font-num font-bold">{formatDuration(s.activeSeconds)}</td>
                      <td className="px-3 py-2.5 text-center text-[11px] font-semibold">
                        {s.status === 'active'
                          ? <span className="text-[#1FA855]">{ar ? 'نشطة' : 'Active'}</span>
                          : s.status === 'auto_closed'
                            ? <span className="text-amber-600">{ar ? 'أُغلقت تلقائياً (دون خروج)' : 'Auto-closed (no logout)'}</span>
                            : <span className="text-[#6B5F5C]">{ar ? 'تسجيل خروج' : 'Signed out'}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-end font-num text-[11px] text-[#7A6F6B]">{s.ipAddress ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Read-Only Events Feed */}
      {subView === 'events' && (
        <div className="overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
          <div className="border-b border-[#E5DCD9] bg-[#F8F6F5] px-4 py-2.5 text-[11px] font-semibold text-[#6B5F5C] dark:border-[#2A2D37] dark:bg-[#191C25] dark:text-[#A49B98]">
            {ar
              ? 'سجل للقراءة فقط — نقر زر واتساب يُسجل باسم "تم فتح واتساب" وليس "مُرسل"، ولا تُسجل أي نصوص رسائل.'
              : 'Read-only feed — WhatsApp button clicks are labeled "WhatsApp opened" (never "sent"), and message contents are never logged.'}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-start text-xs">
              <thead className="border-b border-[#E5DCD9] text-[11px] font-bold text-[#5C514E] dark:border-[#2A2D37] dark:text-[#B9B1AE]">
                <tr>
                  <th className="px-3 py-2.5 text-start">{ar ? 'الوقت (الإمارات)' : 'Time (UAE)'}</th>
                  <th className="px-3 py-2.5 text-start">{ar ? 'العضو' : 'Member'}</th>
                  <th className="px-3 py-2.5 text-start">{ar ? 'الحدث' : 'Event'}</th>
                  <th className="px-3 py-2.5 text-start">{ar ? 'التاجر / المرجع' : 'Merchant / Ref'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
                {(data?.events ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-[#7A6F6B]">
                      {ar ? 'لا توجد أحداث مسجلة في هذه الفترة.' : 'No activity events in this range.'}
                    </td>
                  </tr>
                ) : (
                  (data?.events ?? []).map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#FAF8F7] dark:hover:bg-[#191C25]">
                      <td className="px-3 py-2.5 font-num text-[11px] text-[#6B5F5C]">{ev.occurredAtUae}</td>
                      <td className="px-3 py-2.5 font-semibold">{ev.actorName}</td>
                      <td className="px-3 py-2.5 font-bold">
                        {ev.eventType === 'activity.whatsapp_opened' ? (
                          <span className="inline-flex items-center gap-1 text-[#1FA855]">
                            <MessageCircle className="h-3.5 w-3.5" />
                            {ar ? ev.labelAr : ev.labelEn}
                          </span>
                        ) : (
                          <span>{ar ? ev.labelAr : ev.labelEn}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[#5C514E] dark:text-[#A49B98]">{ev.targetName ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Owner Two-Step Verification (TOTP) Management */}
      {subView === 'security' && (
        <div className="rounded-xl border border-[#E5DCD9] bg-white p-6 dark:border-[#2A2D37] dark:bg-[#15171E]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className={`h-6 w-6 ${mfaStatus?.enabled ? 'text-[#1FA855]' : 'text-[#D4202A]'}`} />
              <div>
                <h2 className="text-base font-extrabold text-[#231F20] dark:text-[#F4F1EF]">
                  {ar ? 'التحقق بخطوتين لحساب المالك (2FA / TOTP)' : 'Owner Two-Step Verification (2FA / TOTP)'}
                </h2>
                <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                  {ar
                    ? 'يحمي حساب المالك برمز متغير كل 30 ثانية من Google Authenticator أو Microsoft Authenticator أو Authy عند كل تسجيل دخول (بالبريد أو Google).'
                    : 'Protects your owner account with a 30-second authenticator code on every password or Google sign-in.'}
                </p>
              </div>
            </div>
            <span
              className={`rounded px-2.5 py-1 text-xs font-bold ${
                mfaStatus?.enabled
                  ? 'bg-[#1FA855]/10 text-[#1FA855]'
                  : 'bg-[#D4202A]/10 text-[#D4202A]'
              }`}
            >
              {mfaStatus?.enabled ? (ar ? 'مفعّل' : 'Enabled') : (ar ? 'غير مفعّل' : 'Not Enabled')}
            </span>
          </div>

          {mfaMessage && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#1FA855]/30 bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#1FA855]">
              <CheckCircle2 className="h-4 w-4" />
              <span>{mfaMessage}</span>
            </div>
          )}
          {mfaError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#D4202A]/30 bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#D4202A]">
              <AlertTriangle className="h-4 w-4" />
              <span>{mfaError}</span>
            </div>
          )}

          {/* One-time backup codes display */}
          {mfaBackupCodes && (
            <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-50 p-4 dark:bg-amber-950/30">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                  {ar ? 'رموز الاسترداد الاحتياطية (تظهر مرة واحدة فقط — احفظها الآن)' : 'One-Time Recovery Codes (shown once — save now)'}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(mfaBackupCodes.join('\n'), 'backups')}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-[#15171E] dark:text-amber-200"
                >
                  <Copy className="h-3 w-3" />
                  {copiedKey === 'backups' ? (ar ? 'تم النسخ' : 'Copied') : (ar ? 'نسخ الكل' : 'Copy all')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 font-num text-xs font-bold sm:grid-cols-4">
                {mfaBackupCodes.map((code) => (
                  <div key={code} className="rounded border border-amber-300/60 bg-white px-2.5 py-1.5 text-center dark:border-amber-700 dark:bg-[#12141B]">
                    {code}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!mfaStatus?.enabled && !mfaSetup && (
            <button
              type="button"
              disabled={mfaBusy}
              onClick={() => void handleStartMfaSetup()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#D4202A] px-5 text-xs font-bold text-white hover:bg-[#B91B24] disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{ar ? 'إعداد التحقق بخطوتين الآن' : 'Set Up Two-Step Verification'}</span>
            </button>
          )}

          {mfaSetup && (
            <form onSubmit={(e) => void handleEnableMfa(e)} className="grid gap-6 md:grid-cols-[240px_1fr]">
              <div className="flex flex-col items-center gap-2 rounded-xl border border-[#E5DCD9] bg-white p-3">
                <img src={mfaSetup.qrDataUrl} alt="Authenticator QR Code" className="h-52 w-52" />
                <a
                  href={mfaSetup.otpauthUri}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D4202A] hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{ar ? 'فتح في تطبيق المصادقة' : 'Open in Authenticator App'}</span>
                </a>
              </div>

              <div className="space-y-4">
                <div className="text-xs text-[#5C514E] dark:text-[#B9B1AE]">
                  {ar
                    ? '1. امسح رمز QR بتطبيق Google Authenticator أو Microsoft Authenticator أو Authy، أو أدخل المفتاح يدوياً:'
                    : '1. Scan the QR code in Google Authenticator, Microsoft Authenticator, or Authy, or enter the key manually:'}
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 font-num text-xs font-bold tracking-wider dark:border-[#343846] dark:bg-[#191C25]">
                    {mfaSetup.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(mfaSetup.secret, 'secret')}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#DCD2CE] px-3 text-xs font-semibold hover:border-[#D4202A]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copiedKey === 'secret' ? (ar ? 'نُسخ' : 'Copied') : (ar ? 'نسخ' : 'Copy')}</span>
                  </button>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="font-bold">
                    {ar ? '2. أدخل الرمز المكون من 6 أرقام لتأكيد التفعيل:' : '2. Enter the 6-digit code from the app to enable:'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="000000"
                    className="w-48 rounded-lg border border-[#DCD2CE] bg-white px-3 py-2.5 text-center font-num text-base font-bold tracking-widest dark:border-[#343846] dark:bg-[#191C25]"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={mfaBusy}
                    className="min-h-[40px] rounded-lg bg-[#1FA855] px-5 text-xs font-bold text-white hover:bg-[#198E47] disabled:opacity-60"
                  >
                    {ar ? 'تأكيد وتفعيل' : 'Verify & Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMfaSetup(null)}
                    className="min-h-[40px] rounded-lg border border-[#DCD2CE] px-4 text-xs font-semibold"
                  >
                    {ar ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {mfaStatus?.enabled && (
            <div className="space-y-4">
              <div className="text-xs text-[#5C514E] dark:text-[#A49B98]">
                {ar
                  ? `رموز الاسترداد المتبقية: ${mfaStatus.backupCodesRemaining}`
                  : `Remaining one-time recovery codes: ${mfaStatus.backupCodesRemaining}`}
              </div>
              <form onSubmit={(e) => void handleDisableMfa(e)} className="flex flex-wrap items-end gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold">
                    {ar ? 'أدخل الرمز الحالي لإدارة الحماية:' : 'Enter current 6-digit or recovery code:'}
                  </span>
                  <input
                    type="text"
                    required
                    value={mfaDisableCode}
                    onChange={(e) => setMfaDisableCode(e.target.value)}
                    placeholder="000000 / XXXX-XXXX"
                    className="w-52 rounded-lg border border-[#DCD2CE] bg-white px-3 py-2 font-num text-xs font-bold dark:border-[#343846] dark:bg-[#191C25]"
                  />
                </label>
                <button
                  type="button"
                  disabled={mfaBusy || mfaDisableCode.trim().length < 6}
                  onClick={() => void handleRegenerateBackups()}
                  className="min-h-[38px] rounded-lg border border-[#DCD2CE] px-4 text-xs font-bold hover:border-[#D4202A] disabled:opacity-50"
                >
                  {ar ? 'تجديد رموز الاسترداد' : 'Regenerate Recovery Codes'}
                </button>
                <button
                  type="submit"
                  disabled={mfaBusy || mfaDisableCode.trim().length < 6}
                  className="min-h-[38px] rounded-lg border border-[#D4202A]/40 bg-[#D4202A]/10 px-4 text-xs font-bold text-[#D4202A] hover:bg-[#D4202A] hover:text-white disabled:opacity-50"
                >
                  {ar ? 'تعطيل التحقق بخطوتين' : 'Disable 2FA'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, highlight = false }: { label: string; value: string | number; highlight?: boolean }) {
  return (
    <div
      className={`rounded-xl border p-3.5 ${
        highlight
          ? 'border-[#D4202A]/40 bg-[#FDF3F3] dark:border-[#5C2528] dark:bg-[#231416]'
          : 'border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]'
      }`}
    >
      <div className="text-[11px] font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{label}</div>
      <div className={`mt-1 font-num text-xl font-extrabold ${highlight ? 'text-[#D4202A]' : 'text-[#231F20] dark:text-[#F4F1EF]'}`}>
        {value}
      </div>
    </div>
  );
}
