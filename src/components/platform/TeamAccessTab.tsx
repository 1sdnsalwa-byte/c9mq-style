import { useEffect, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Lang } from '../../i18n';
import { BRAND_CONFIG } from '../../config/brand';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';

interface Props {
  lang: Lang;
  onPreviewPublicSite: () => void;
}

interface TeamMember {
  id: string;
  email: string;
  name: string;
  isActive: boolean;
  roleCode: string;
  roleNameAr: string;
  roleNameEn: string;
  hasPassword: boolean;
  isManagedRep: boolean;
  accessPolicy: {
    allowedTabs: string[];
    viewAllLeads: boolean;
    canSendMarketing: boolean;
  } | null;
}

interface OneTimeInvite {
  name: string;
  email: string;
  password: string;
  tabs: string[];
  activatedExisting: boolean;
}

interface PasswordlessInviteLink {
  name: string;
  email: string;
  inviteUrl: string;
  expiresAt: string;
}

const TAB_PERMISSION_OPTIONS: ReadonlyArray<{ key: string; ar: string; en: string }> = [
  { key: 'intake', ar: 'نموذج التاجر والتحويل', en: 'Lead Intake Form' },
  { key: 'merchants', ar: 'سجل التجار', en: 'Merchants Directory' },
  { key: 'marketing', ar: 'الحملات ورسائل التسويق', en: 'Marketing & Outreach' },
  { key: 'academy', ar: 'أكاديمية وسيناريوهات المبيعات', en: 'Training & 14 Scripts' },
  { key: 'brandkit', ar: 'الهوية والكتيب', en: 'Brand Kit & Brochure' },
  { key: 'crm', ar: 'مسار المبيعات (CRM)', en: 'CRM Pipeline' },
  { key: 'discovery', ar: 'فرص السوق', en: 'Market Opportunities' },
  { key: 'map', ar: 'خريطة الإمارات', en: 'UAE Coverage Map' },
  { key: 'onboarding', ar: 'تفعيل التجار', en: 'Partner Onboarding' },
  { key: 'assistant', ar: 'المساعد التنفيذي', en: 'Executive Assistant' },
  { key: 'bi', ar: 'لوحة الإدارة التنفيذية', en: 'Executive Dashboard' },
  { key: 'calculator', ar: 'العمليات والحسابات (حساس)', en: 'Delivery & Accounts (Sensitive)' },
];

const DEFAULT_REP_TABS = ['intake', 'merchants', 'marketing', 'academy', 'brandkit', 'map'];

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#%';
  const arr = new Uint32Array(12);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export function TeamAccessTab({ lang, onPreviewPublicSite }: Props) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newTabs, setNewTabs] = useState<string[]>(DEFAULT_REP_TABS);
  const [newViewAll, setNewViewAll] = useState(false);
  const [newCanMarket, setNewCanMarket] = useState(true);
  const [creating, setCreating] = useState(false);

  const [inviteCard, setInviteCard] = useState<OneTimeInvite | null>(null);
  const [inviteLinkCard, setInviteLinkCard] = useState<PasswordlessInviteLink | null>(null);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [generatingInviteFor, setGeneratingInviteFor] = useState<string | null>(null);
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPass, setResetPass] = useState('');

  const publicUrl = typeof window !== 'undefined' ? window.location.origin : '';

  async function loadTeam() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/team/reps', { lang });
      const data = await parseJsonSafe<{ members: TeamMember[] }>(res, lang);
      setMembers(data.members ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحميل قائمة الفريق.' : 'Failed to load team.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTeam();
  }, []);

  function toggleNewTab(key: string) {
    setNewTabs((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function buildInviteText(inv: OneTimeInvite): string {
    const labels = inv.tabs
      .map((k) => TAB_PERMISSION_OPTIONS.find((o) => o.key === k))
      .filter(Boolean)
      .map((o) => (lang === 'ar' ? o!.ar : o!.en))
      .join(lang === 'ar' ? '، ' : ', ');
    if (lang === 'ar') {
      return [
        `مرحباً ${inv.name}،`,
        `تم تفعيل حسابك كمندوب/ة مبيعات في منظومة ${BRAND_CONFIG.nameAr} (${BRAND_CONFIG.nameEn}).`,
        `رابط الدخول: ${publicUrl}`,
        `اضغط "تسجيل الدخول" ← "مندوب مبيعات"`,
        `البريد الإلكتروني: ${inv.email}`,
        `كلمة المرور المؤقتة: ${inv.password}`,
        labels ? `الأقسام المفعلة لك: ${labels}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
    return [
      `Hello ${inv.name},`,
      `Your ${BRAND_CONFIG.nameEn} sales representative account is now active.`,
      `Login URL: ${publicUrl}`,
      `Choose "Team Login" -> "Sales Rep"`,
      `Email: ${inv.email}`,
      `Temporary password: ${inv.password}`,
      labels ? `Enabled sections: ${labels}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async function handleCreateRep(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreating(true);
    const trimmedName = newName.trim();
    const trimmedEmail = newEmail.trim().toLowerCase();
    const rawPass = newPassword;
    const chosenTabs = newTabs.length > 0 ? [...newTabs] : [...DEFAULT_REP_TABS];

    try {
      const res = await apiFetch('/api/team/reps', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          password: rawPass,
          allowedTabs: chosenTabs,
          viewAllLeads: newViewAll,
          canSendMarketing: newCanMarket,
        }),
      });
      const data = await parseJsonSafe<{ member?: { activatedExisting?: boolean } }>(res, lang);
      const wasExisting = Boolean(data.member?.activatedExisting);
      setNotice(
        wasExisting
          ? lang === 'ar'
            ? `تم تفعيل البريد "${trimmedEmail}" وتحديث كلمة المرور والصلاحيات بنجاح.`
            : `Existing email "${trimmedEmail}" activated with new password and permissions.`
          : lang === 'ar'
            ? `تم إنشاء وتفعيل حساب المندوب/ة "${trimmedName}" بنجاح وتطبيق الصلاحيات المحددة.`
            : `Account for "${trimmedName}" created and activated with selected permissions.`,
      );
      // One-time local memory invite card (never stored in DB or localStorage)
      setInviteCard({
        name: trimmedName,
        email: trimmedEmail,
        password: rawPass,
        tabs: chosenTabs,
        activatedExisting: wasExisting,
      });
      setCopiedInvite(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewTabs(DEFAULT_REP_TABS);
      setNewViewAll(false);
      setNewCanMarket(true);
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تفعيل الحساب.' : 'Failed to activate account.');
    } finally {
      setCreating(false);
    }
  }

  async function updateMemberPolicy(
    member: TeamMember,
    patch: { isActive?: boolean; allowedTabs?: string[]; viewAllLeads?: boolean; canSendMarketing?: boolean },
  ) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/team/reps/${member.id}`, {
        method: 'PATCH',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      await parseJsonSafe(res, lang);
      setNotice(lang === 'ar' ? 'تم تحديث الصلاحيات فوراً.' : 'Permissions updated.');
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحديث الصلاحيات.' : 'Update failed.');
    }
  }

  async function handleResetPassword(member: TeamMember) {
    if (resetPass.length < 8) {
      setError(lang === 'ar' ? 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' : 'Password must be at least 8 characters.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/team/reps/${member.id}/reset-password`, {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: resetPass }),
      });
      await parseJsonSafe(res, lang);
      setNotice(
        lang === 'ar'
          ? `تم تفعيل/تغيير كلمة المرور للحساب "${member.email}" وإلغاء الجلسات القديمة.`
          : `Password updated for "${member.email}" and old sessions revoked.`,
      );
      setInviteCard({
        name: member.name,
        email: member.email,
        password: resetPass,
        tabs: member.accessPolicy?.allowedTabs ?? DEFAULT_REP_TABS,
        activatedExisting: true,
      });
      setCopiedInvite(false);
      setResetId(null);
      setResetPass('');
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'فشل تعيين كلمة المرور.' : 'Reset failed.');
    }
  }

  async function handleGenerateSecureInvite(member: TeamMember) {
    setError(null);
    setNotice(null);
    setGeneratingInviteFor(member.id);
    try {
      const res = await apiFetch(`/api/team/reps/${member.id}/invite`, {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await parseJsonSafe<{
        invite?: { name: string; email: string; inviteUrl: string; expiresAt: string };
      }>(res, lang);
      if (data.invite) {
        setInviteLinkCard(data.invite);
        setCopiedInviteLink(false);
        setNotice(
          lang === 'ar'
            ? `تم إنشاء رابط دعوة آمن صالح لمرة واحدة (48 ساعة) لـ "${member.name}" بدون كلمة مرور دائمة.`
            : `Single-use 48h invite link generated for "${member.name}" without a permanent password.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر إنشاء رابط الدعوة.' : 'Failed to create invite link.');
    } finally {
      setGeneratingInviteFor(null);
    }
  }

  function buildSecureInviteLinkText(inv: PasswordlessInviteLink): string {
    if (lang === 'ar') {
      return [
        `مرحباً ${inv.name}،`,
        `تمت دعوتك لتفعيل حسابك في ${BRAND_CONFIG.nameAr} (${BRAND_CONFIG.nameEn}).`,
        `اضغط على الرابط التالي لاختيار كلمة المرور الخاصة بك (يُستخدم مرة واحدة فقط، صالح لمدة 48 ساعة):`,
        inv.inviteUrl,
      ].join('\n');
    }
    return [
      `Hello ${inv.name},`,
      `You are invited to activate your ${BRAND_CONFIG.nameEn} account.`,
      `Open this single-use link (valid for 48 hours) to choose your own password:`,
      inv.inviteUrl,
    ].join('\n');
  }

  return (
    <div className="space-y-6">
      {/* Public Website Link Share Banner */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#C8A24A]/35 bg-[#111318] p-5 text-white lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#DFBE70]">
            {lang === 'ar' ? 'رابط موقعك العام لتسجيل التجار ودخول المناديب' : 'Public Registration & Rep Login Link'}
          </div>
          <p className="text-xs text-white/85">
            {lang === 'ar'
              ? 'أرسل هذا الرابط للتجار الجدد لعرض الأسعار والتسجيل، أو لمناديب المبيعات للدخول بإيميلهم وكلمة المرور المفعلة.'
              : 'Share this link with new merchants to view rates and register, or with sales reps to sign in with their activated credentials.'}
          </p>
          <div className="font-num pt-1 text-xs font-semibold text-[#93C5FD]" dir="ltr">{publicUrl}</div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) void navigator.clipboard.writeText(publicUrl);
              setCopiedLink(true);
              setTimeout(() => setCopiedLink(false), 2000);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1FA855] px-4 text-xs font-bold text-white hover:bg-[#198E47]"
          >
            {copiedLink ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
            <span>{copiedLink ? (lang === 'ar' ? 'تم النسخ!' : 'Copied!') : lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}</span>
          </button>
          <button
            type="button"
            onClick={onPreviewPublicSite}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20"
          >
            <ExternalLink className="h-4 w-4" />
            <span>{lang === 'ar' ? 'معاينة الموقع العام' : 'Preview Public Site'}</span>
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">
          {notice}
        </div>
      )}

      {/* One-time copyable invitation card (memory only, never persisted) */}
      {inviteCard && (
        <section className="space-y-3 rounded-xl border border-[#1FA855]/60 bg-[#1FA855]/10 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-[#146B37] dark:text-[#6EE7A0]">
                {lang === 'ar'
                  ? `بيانات الدخول جاهزة للإرسال لـ "${inviteCard.name}" (تظهر مرة واحدة فقط)`
                  : `One-time login invite ready for "${inviteCard.name}"`}
              </div>
              <p className="text-[11px] text-[#231F20] dark:text-[#E2DDD9]">
                {lang === 'ar'
                  ? 'انسخ الرسالة الآن وأرسلها عبر واتساب أو البريد. لن تُعرض كلمة المرور مرة أخرى بعد إغلاق هذه البطاقة.'
                  : 'Copy and share now via WhatsApp or email. The password is not stored in plain text and will disappear once closed.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInviteCard(null)}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Dismiss'}
              className="rounded p-1 text-[#4A413E] hover:bg-white/60 dark:text-[#D1CBC7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-[#1FA855]/30 bg-white p-3 text-xs leading-relaxed text-[#231F20] dark:bg-[#0D0E12] dark:text-[#F4F1EF]">
            {buildInviteText(inviteCard)}
          </pre>
          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) void navigator.clipboard.writeText(buildInviteText(inviteCard));
              setCopiedInvite(true);
              setTimeout(() => setCopiedInvite(false), 2000);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1FA855] px-4 text-xs font-bold text-white hover:bg-[#198E47]"
          >
            {copiedInvite ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
            <span>{copiedInvite ? (lang === 'ar' ? 'تم نسخ رسالة الدعوة!' : 'Invite Copied!') : lang === 'ar' ? 'نسخ رسالة الدعوة لواتساب' : 'Copy Invite Message'}</span>
          </button>
        </section>
      )}

      {/* Passwordless one-time secure invitation link card */}
      {inviteLinkCard && (
        <section className="space-y-3 rounded-xl border border-[#1D6CF2]/50 bg-[#1D6CF2]/10 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-[#0B1F3A] dark:text-[#93C5FD]">
                {lang === 'ar'
                  ? `رابط دعوة آمن (بدون كلمة مرور) لـ "${inviteLinkCard.name}"`
                  : `Passwordless secure invite link for "${inviteLinkCard.name}"`}
              </div>
              <p className="text-[11px] text-[#231F20] dark:text-[#E2DDD9]">
                {lang === 'ar'
                  ? 'يختار المندوب كلمة مروره بنفسه عند فتح الرابط. يُستخدم مرة واحدة وينتهي تلقائياً خلال 48 ساعة.'
                  : 'The member chooses their own password. Single-use link expires automatically in 48 hours.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInviteLinkCard(null)}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Dismiss'}
              className="rounded p-1 text-[#4A413E] hover:bg-white/60 dark:text-[#D1CBC7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-[#1D6CF2]/30 bg-white p-3 text-xs leading-relaxed text-[#231F20] dark:bg-[#0D0E12] dark:text-[#F4F1EF]">
            {buildSecureInviteLinkText(inviteLinkCard)}
          </pre>
          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) void navigator.clipboard.writeText(buildSecureInviteLinkText(inviteLinkCard));
              setCopiedInviteLink(true);
              setTimeout(() => setCopiedInviteLink(false), 2000);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 text-xs font-bold text-white hover:bg-[#163157] dark:bg-[#1D6CF2]"
          >
            {copiedInviteLink ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
            <span>
              {copiedInviteLink
                ? lang === 'ar' ? 'تم نسخ الرابط الآمن!' : 'Secure Link Copied!'
                : lang === 'ar' ? 'نسخ رابط الدعوة الآمن لواتساب' : 'Copy Secure Invite Link'}
            </span>
          </button>
        </section>
      )}

      {/* Activate Existing Email OR Create New Sales Representative Account */}
      <form
        onSubmit={handleCreateRep}
        className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]"
      >
        <div className="flex items-center gap-2 border-b border-[#EFE8E5] pb-3 dark:border-[#232630]">
          <UserPlus className="h-5 w-5 text-[#D4202A]" />
          <div>
            <h2 className="text-sm font-bold">
              {lang === 'ar' ? 'تفعيل إيميل / إضافة مندوب مبيعات جديد' : 'Activate Email / Add Sales Representative'}
            </h2>
            <p className="text-[11px] text-[#6B5F5C] dark:text-[#A49B98]">
              {lang === 'ar'
                ? 'أدخل أي بريد إلكتروني (جديد أو موجود مسبقاً) وكلمة مرور وحدّد الأقسام المسموح له برؤيتها؛ سيعمل الدخول فوراً بالصلاحيات المحددة ولن يقدر على تعديل أي حسابات مالية.'
                : 'Enter any email (new or existing), assign a password, and pick visible sections. Login activates immediately with read-only financial protection.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
          <label className="space-y-1">
            <span className="font-semibold">{lang === 'ar' ? 'الاسم الكامل *' : 'Full Name *'}</span>
            <input required type="text" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">{lang === 'ar' ? 'البريد الإلكتروني للدخول *' : 'Login Email *'}</span>
            <input required type="email" dir="ltr" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
          </label>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{lang === 'ar' ? 'كلمة المرور (8 أحرف+) *' : 'Password (8+ chars) *'}</span>
              <button
                type="button"
                onClick={() => {
                  setNewPassword(generateStrongPassword());
                  setShowNewPassword(true);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1D6CF2] hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                <span>{lang === 'ar' ? 'توليد تلقائي' : 'Generate'}</span>
              </button>
            </div>
            <div className="relative">
              <input
                required
                minLength={8}
                type={showNewPassword ? 'text' : 'password'}
                dir="ltr"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="font-code w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 pe-9 dark:border-[#343846] dark:bg-[#0D0E12]"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((p) => !p)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 end-0 flex items-center px-2.5 text-[#6B5F5C]"
              >
                {showNewPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold">{lang === 'ar' ? 'الأقسام المسموح للمندوب رؤيتها:' : 'Visible Sections:'}</div>
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {TAB_PERMISSION_OPTIONS.map((opt) => (
              <label
                key={opt.key}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#EFE8E5] bg-[#F8F6F5] px-3 py-2 dark:border-[#232630] dark:bg-[#0D0E12]"
              >
                <input
                  type="checkbox"
                  checked={newTabs.includes(opt.key)}
                  onChange={() => toggleNewTab(opt.key)}
                  className="h-4 w-4 accent-[#D4202A]"
                />
                <span className="font-medium">{lang === 'ar' ? opt.ar : opt.en}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-5 text-xs font-semibold">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={newViewAll} onChange={(e) => setNewViewAll(e.target.checked)} className="h-4 w-4 accent-[#1D6CF2]" />
            <span>{lang === 'ar' ? 'رؤية جميع التجار في الشركة (بدل التجار المضافين بواسطته فقط)' : 'Can view all company merchants'}</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={newCanMarket} onChange={(e) => setNewCanMarket(e.target.checked)} className="h-4 w-4 accent-[#1FA855]" />
            <span>{lang === 'ar' ? 'يُسمح له بإعداد وإرسال رسائل التسويق' : 'Allowed to send marketing outreach'}</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={creating}
          data-testid="create-rep-submit-btn"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#D4202A] px-5 text-xs font-bold text-white hover:bg-[#E5393F] disabled:opacity-60"
        >
          <UserPlus className="h-4 w-4" />
          <span>{creating ? (lang === 'ar' ? 'جاري التفعيل...' : 'Activating...') : lang === 'ar' ? 'تفعيل الإيميل وتطبيق الصلاحيات' : 'Activate Email & Permissions'}</span>
        </button>
      </form>

      {/* Existing Team Members & Live Access Controls */}
      <section className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Users className="h-4 w-4 text-[#1D6CF2]" />
            <span>{lang === 'ar' ? `حسابات الفريق والصلاحيات (${members.length})` : `Team Accounts & Visibility (${members.length})`}</span>
          </h3>
        </div>

        {loading ? (
          <div className="py-6 text-center text-xs text-[#6B5F5C]">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : (
          <div className="space-y-3">
            {members.map((m) => {
              const isOwner = m.roleCode === 'owner';
              const tabs = m.accessPolicy?.allowedTabs ?? [];
              return (
                <div key={m.id} className="space-y-3 rounded-xl border border-[#EFE8E5] bg-[#F8F6F5] p-4 dark:border-[#232630] dark:bg-[#0D0E12]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
                        <span>{m.name}</span>
                        {isOwner && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#D4202A]/15 px-2 py-0.5 text-[10px] font-bold text-[#D4202A]">
                            <ShieldCheck className="h-3 w-3" />
                            {lang === 'ar' ? 'المالك' : 'Owner'}
                          </span>
                        )}
                        {m.hasPassword ? (
                          <span className="rounded bg-[#1FA855]/15 px-2 py-0.5 text-[10px] font-bold text-[#146B37] dark:text-[#6EE7A0]">
                            {lang === 'ar' ? 'دخول بكلمة مرور مفعّل' : 'Password active'}
                          </span>
                        ) : (
                          <span className="rounded bg-[#F97316]/15 px-2 py-0.5 text-[10px] font-bold text-[#C2410C] dark:text-[#FDBA74]">
                            {lang === 'ar' ? 'بدون كلمة مرور' : 'No password set'}
                          </span>
                        )}
                        {!m.isActive && (
                          <span className="rounded bg-[#8E827E]/20 px-2 py-0.5 text-[10px] font-bold text-[#6B5F5C]">
                            {lang === 'ar' ? 'موقوف' : 'Disabled'}
                          </span>
                        )}
                      </div>
                      <div className="font-num text-xs text-[#6B5F5C] dark:text-[#A49B98]" dir="ltr">
                        {m.email} · {lang === 'ar' ? m.roleNameAr : m.roleNameEn}
                      </div>
                    </div>

                    {!isOwner && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void updateMemberPolicy(m, { isActive: !m.isActive })}
                          className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                            m.isActive
                              ? 'border border-[#D4202A]/40 text-[#D4202A] hover:bg-[#D4202A]/10'
                              : 'bg-[#1FA855] text-white'
                          }`}
                        >
                          {m.isActive ? (lang === 'ar' ? 'إيقاف الحساب' : 'Disable') : lang === 'ar' ? 'تفعيل الحساب' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerateSecureInvite(m)}
                          disabled={generatingInviteFor === m.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#1D6CF2]/40 bg-[#1D6CF2]/10 px-3 py-1.5 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#1D6CF2]/20 disabled:opacity-60 dark:text-[#93C5FD]"
                        >
                          <Link2 className="h-3 w-3" />
                          <span>
                            {generatingInviteFor === m.id
                              ? lang === 'ar' ? 'جاري الإنشاء...' : 'Generating...'
                              : lang === 'ar' ? 'رابط دعوة آمن' : 'Secure Invite Link'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetId(resetId === m.id ? null : m.id);
                            setResetPass('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DCD2CE] bg-white px-3 py-1.5 text-[11px] font-semibold dark:border-[#343846] dark:bg-[#15171E]"
                        >
                          <KeyRound className="h-3 w-3" />
                          <span>
                            {m.hasPassword
                              ? lang === 'ar' ? 'كلمة مرور جديدة' : 'Reset Password'
                              : lang === 'ar' ? 'تفعيل كلمة مرور' : 'Set Password'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {resetId === m.id && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#E5DCD9] pt-2 dark:border-[#2A2D37]">
                      <input
                        type="text"
                        dir="ltr"
                        placeholder={lang === 'ar' ? 'كلمة مرور جديدة (8+ أحرف)' : 'New password (8+ chars)'}
                        value={resetPass}
                        onChange={(e) => setResetPass(e.target.value)}
                        className="font-code rounded-lg border border-[#DCD2CE] bg-white px-3 py-1.5 text-xs dark:border-[#343846] dark:bg-[#15171E]"
                      />
                      <button
                        type="button"
                        onClick={() => setResetPass(generateStrongPassword())}
                        className="rounded-lg border border-[#DCD2CE] bg-white px-2.5 py-1.5 text-[11px] font-semibold dark:border-[#343846] dark:bg-[#15171E]"
                      >
                        {lang === 'ar' ? 'توليد' : 'Generate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResetPassword(m)}
                        className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        {lang === 'ar' ? 'حفظ وتفعيل' : 'Save & Activate'}
                      </button>
                    </div>
                  )}

                  {!isOwner && (
                    <div className="space-y-2 border-t border-[#E5DCD9] pt-2.5 text-[11px] dark:border-[#2A2D37]">
                      <div className="flex flex-wrap gap-4 font-semibold">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(m.accessPolicy?.viewAllLeads)}
                            onChange={(e) => void updateMemberPolicy(m, { viewAllLeads: e.target.checked })}
                            className="accent-[#1D6CF2]"
                          />
                          <span>{lang === 'ar' ? 'يرى جميع التجار' : 'View all leads'}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={m.accessPolicy ? m.accessPolicy.canSendMarketing : true}
                            onChange={(e) => void updateMemberPolicy(m, { canSendMarketing: e.target.checked })}
                            className="accent-[#1FA855]"
                          />
                          <span>{lang === 'ar' ? 'إرسال رسائل التسويق' : 'Send marketing'}</span>
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {TAB_PERMISSION_OPTIONS.map((opt) => {
                          const enabled = tabs.includes(opt.key);
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                const next = enabled ? tabs.filter((t) => t !== opt.key) : [...tabs, opt.key];
                                void updateMemberPolicy(m, { allowedTabs: next });
                              }}
                              className={`rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                                enabled
                                  ? 'bg-[#0B1F3A] text-white dark:bg-[#1D6CF2]'
                                  : 'border border-[#DCD2CE] bg-white text-[#7A6F6B] dark:border-[#343846] dark:bg-[#15171E]'
                              }`}
                            >
                              {lang === 'ar' ? opt.ar : opt.en}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
