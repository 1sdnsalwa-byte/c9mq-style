import { useEffect, useState } from 'react';
import {
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
} from 'firebase/auth';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogIn,
  Mail,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { ApiClientError, apiFetch, parseJsonSafe } from '../lib/api-client';
import { evaluateFirebaseDomainStatus } from '../lib/firebase-domains';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  buildWhatsappUrl,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../config/brand';
import { BrandLogo } from './platform/BrandLogo';
import { SportyDeliveryCar } from './SportyDeliveryCar';
import type { Lang } from '../i18n';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  locale: 'ar' | 'en';
  companyId: string;
  driverId: string | null;
  roleCode: string;
  roleNameEn: string;
  roleNameAr: string;
  permissions: string[];
  accessPolicy?: {
    allowedTabs: string[];
    viewAllLeads: boolean;
    canSendMarketing: boolean;
  } | null;
}

type AuthPortalMode = 'staff' | 'rep' | 'merchant';

interface LoginPanelProps {
  lang: Lang;
  authorizedDomains: string[];
  onAuthenticated: (user: AuthenticatedUser) => void;
  onOpenPublicSite?: () => void;
  initialResetToken?: string | null;
  initialInviteToken?: string | null;
  onClearTokenParams?: () => void;
}

const UAE_EMIRATES = [
  'Dubai',
  'Abu Dhabi',
  'Sharjah',
  'Ajman',
  'Umm Al Quwain',
  'Ras Al Khaimah',
  'Fujairah',
  'Al Ain',
] as const;

const MERCHANT_SECTORS = [
  'Abaya & Fashion',
  'Perfumes & Oud',
  'Cosmetics & Skincare',
  'Online Boutique',
  'Electronics & Accessories',
  'Gifts & Flowers',
  'SME / General Retail',
] as const;

const INITIAL_MERCHANT_FORM = {
  businessName: '',
  contactPerson: '',
  phoneRaw: '',
  email: '',
  category: 'Abaya & Fashion',
  emirate: 'Dubai',
  estimatedDailyOrders: '',
  codRequired: true,
  returnsRequired: true,
  notes: '',
  consentAccepted: false,
  websiteUrlConfirm: '', // hidden honeypot
};

function formatAuthError(err: unknown, lang: Lang, currentHostname: string): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }

  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (code === 'auth/unauthorized-domain') {
    const label = currentHostname || 'unknown';
    return lang === 'ar'
      ? `النطاق الحالي ("${label}") غير مضاف في Firebase Authorized Domains. أضفه من إعدادات Firebase Authentication ثم حدّث FIREBASE_AUTHORIZED_DOMAINS.`
      : `Hostname ("${label}") is not listed in Firebase Authorized Domains. Add it in Firebase Authentication settings and FIREBASE_AUTHORIZED_DOMAINS.`;
  }
  if (code === 'auth/popup-blocked') {
    return lang === 'ar'
      ? 'تم حظر نافذة تسجيل الدخول المنبثقة من المتصفح. يرجى السماح بالنوافذ المنبثقة ثم إعادة المحاولة.'
      : 'Sign-in popup was blocked by the browser. Please allow popups and retry.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return lang === 'ar'
      ? 'تم إغلاق نافذة تسجيل الدخول قبل إتمام المصادقة.'
      : 'Sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/internal-error' || code.startsWith('auth/')) {
    return lang === 'ar'
      ? 'تعذر إتمام المصادقة عبر Google على هذا النطاق أو الجلسة الحالية. تحقق من اعتماد النطاق واتصال المصادقة.'
      : 'Could not complete Google authentication on this hostname or session. Verify authorized domain and connectivity.';
  }
  if (err instanceof Error && !err.message.includes('<')) {
    return err.message;
  }
  return lang === 'ar' ? 'فشل تسجيل الدخول' : 'Authentication failed';
}

export function LoginPanel({
  lang,
  authorizedDomains,
  onAuthenticated,
  onOpenPublicSite,
  initialResetToken = null,
  initialInviteToken = null,
  onClearTokenParams,
}: LoginPanelProps) {
  const [mode, setMode] = useState<AuthPortalMode>('staff');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [emailLinkLoading, setEmailLinkLoading] = useState(false);
  const [emailLinkSent, setEmailLinkSent] = useState<string | null>(null);
  const [runtimeRejectedHost, setRuntimeRejectedHost] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showForgotForm, setShowForgotForm] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotFeedback, setForgotFeedback] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

  const [activeResetToken, setActiveResetToken] = useState<string | null>(initialResetToken);
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [tokenSubmitting, setTokenSubmitting] = useState(false);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [activeInviteToken, setActiveInviteToken] = useState<string | null>(initialInviteToken);
  const [inviteInfo, setInviteInfo] = useState<{ loading: boolean; valid: boolean; name?: string; maskedEmail?: string }>({
    loading: Boolean(initialInviteToken),
    valid: false,
  });

  const [merchantForm, setMerchantForm] = useState(INITIAL_MERCHANT_FORM);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<{ referenceCode: string; message: string; whatsappText: string } | null>(null);

  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  useEffect(() => {
    setActiveResetToken(initialResetToken);
    if (initialResetToken) {
      setTokenError(null);
      setTokenMessage(null);
    }
  }, [initialResetToken]);

  useEffect(() => {
    setActiveInviteToken(initialInviteToken);
    if (!initialInviteToken) return;
    let mounted = true;
    setInviteInfo({ loading: true, valid: false });
    setTokenError(null);
    setTokenMessage(null);
    fetch(`/api/auth/invite?token=${encodeURIComponent(initialInviteToken)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!mounted) return;
        if (res.ok && data.valid) {
          setInviteInfo({ loading: false, valid: true, name: data.name, maskedEmail: data.maskedEmail });
        } else {
          setInviteInfo({ loading: false, valid: false });
          setTokenError(
            lang === 'ar'
              ? data?.errorAr || 'رابط الدعوة غير صالح أو منتهي الصلاحية.'
              : data?.error || 'Invitation link is invalid or expired.',
          );
        }
      })
      .catch(() => {
        if (!mounted) return;
        setInviteInfo({ loading: false, valid: false });
        setTokenError(lang === 'ar' ? 'تعذر التحقق من رابط الدعوة.' : 'Failed to verify invitation link.');
      });
    return () => {
      mounted = false;
    };
  }, [initialInviteToken, lang]);

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const baseDomainStatus = evaluateFirebaseDomainStatus(currentHostname, authorizedDomains);
  const domainStatus =
    runtimeRejectedHost && runtimeRejectedHost === baseDomainStatus.hostname
      ? evaluateFirebaseDomainStatus(currentHostname, [])
      : baseDomainStatus;

  const [zones, setZones] = useState<DeliveryZoneRate[]>(() =>
    DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, baseAed: null, vatPct: 5, totalAed: null })),
  );

  useEffect(() => {
    fetch('/api/public/delivery-rates')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.rates) && data.rates.length > 0) {
          setZones(data.rates);
        }
      })
      .catch(() => {
        // Keep defaults
      });
  }, []);

  const coreZones = zones.slice(0, 3);

  function switchMode(next: AuthPortalMode) {
    setMode(next);
    setError(null);
    setRegError(null);
    setShowForgotForm(false);
    setForgotError(null);
    setForgotFeedback(null);
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setForgotError(null);
    setForgotFeedback(null);
    if (!forgotEmail.trim()) return;
    setForgotLoading(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const data = await parseJsonSafe<{ messageAr?: string; messageEn?: string }>(res, lang);
      setForgotFeedback(
        lang === 'ar'
          ? data.messageAr || 'تم استلام طلبك بأمان.'
          : data.messageEn || 'Request processed safely.',
      );
    } catch (err) {
      setForgotError(formatAuthError(err, lang, currentHostname));
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleResetConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!activeResetToken) return;
    setTokenError(null);
    setTokenMessage(null);
    if (newPass.length < 8) {
      setTokenError(lang === 'ar' ? 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' : 'Password must be at least 8 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setTokenError(lang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      return;
    }
    setTokenSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: activeResetToken, password: newPass }),
      });
      const data = await parseJsonSafe<{ messageAr?: string; messageEn?: string }>(res, lang);
      setTokenMessage(lang === 'ar' ? data.messageAr || 'تم تغيير كلمة المرور.' : data.messageEn || 'Password updated.');
      setNewPass('');
      setConfirmPass('');
      setActiveResetToken(null);
      onClearTokenParams?.();
    } catch (err) {
      setTokenError(formatAuthError(err, lang, currentHostname));
    } finally {
      setTokenSubmitting(false);
    }
  }

  async function handleAcceptInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInviteToken) return;
    setTokenError(null);
    setTokenMessage(null);
    if (newPass.length < 8) {
      setTokenError(lang === 'ar' ? 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' : 'Password must be at least 8 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setTokenError(lang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      return;
    }
    setTokenSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/invite/accept', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: activeInviteToken, password: newPass }),
      });
      const data = await parseJsonSafe<{ messageAr?: string; messageEn?: string }>(res, lang);
      setTokenMessage(lang === 'ar' ? data.messageAr || 'تم تفعيل حسابك بنجاح.' : data.messageEn || 'Account activated.');
      setNewPass('');
      setConfirmPass('');
      setActiveInviteToken(null);
      setMode('rep');
      onClearTokenParams?.();
    } catch (err) {
      setTokenError(formatAuthError(err, lang, currentHostname));
    } finally {
      setTokenSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    if (!domainStatus.authorized) {
      setError(lang === 'ar' ? domainStatus.messageAr : domainStatus.messageEn);
      return;
    }
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch('/api/auth/firebase', {
        method: 'POST',
        lang,
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await parseJsonSafe<{ user?: AuthenticatedUser; mfaRequired?: boolean; challengeToken?: string }>(res, lang);
      if (data.mfaRequired && data.challengeToken) {
        setMfaChallengeToken(data.challengeToken);
        setMfaCode('');
        return;
      }
      if (!data.user) {
        throw new Error(lang === 'ar' ? 'تعذر تحميل بيانات المستخدم بعد المصادقة.' : 'Missing user profile after authentication.');
      }
      onAuthenticated(data.user);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/unauthorized-domain' && baseDomainStatus.hostname) {
        setRuntimeRejectedHost(baseDomainStatus.hostname);
      }
      setError(formatAuthError(err, lang, currentHostname));
    } finally {
      setGoogleLoading(false);
    }
  }


  async function completeFirebaseSignIn(idToken: string) {
    const res = await apiFetch('/api/auth/firebase', {
      method: 'POST',
      lang,
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = await parseJsonSafe<{ user?: AuthenticatedUser; mfaRequired?: boolean; challengeToken?: string }>(res, lang);
    if (data.mfaRequired && data.challengeToken) {
      setMfaChallengeToken(data.challengeToken);
      setMfaCode('');
      return;
    }
    if (!data.user) {
      throw new Error(lang === 'ar' ? 'تعذر تحميل بيانات المستخدم بعد المصادقة.' : 'Missing user profile after authentication.');
    }
    onAuthenticated(data.user);
  }

  // Email verification-code sign-in: Firebase emails a secure sign-in link/code;
  // registration only completes after the owner opens it from their inbox.
  async function handleEmailLinkSend() {
    const target = email.trim().toLowerCase();
    if (!target || !target.includes('@')) {
      setError(lang === 'ar' ? 'أدخل بريدك الإلكتروني أولاً لإرسال كود التحقق.' : 'Enter your email first to receive the verification code.');
      return;
    }
    if (!domainStatus.authorized) {
      setError(lang === 'ar' ? domainStatus.messageAr : domainStatus.messageEn);
      return;
    }
    setError(null);
    setEmailLinkSent(null);
    setEmailLinkLoading(true);
    try {
      await sendSignInLinkToEmail(auth, target, {
        url: `${window.location.origin}/?emailSignIn=1`,
        handleCodeInApp: true,
      });
      window.localStorage.setItem('makankEmailForSignIn', target);
      setEmailLinkSent(target);
    } catch (err) {
      setError(formatAuthError(err, lang, currentHostname));
    } finally {
      setEmailLinkLoading(false);
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined' || !isSignInWithEmailLink(auth, window.location.href)) return;
    let stored = window.localStorage.getItem('makankEmailForSignIn') || '';
    if (!stored) {
      stored = window.prompt(lang === 'ar' ? 'أدخل بريدك الإلكتروني لإتمام التحقق' : 'Enter your email to complete verification') || '';
    }
    if (!stored) return;
    setEmailLinkLoading(true);
    signInWithEmailLink(auth, stored, window.location.href)
      .then(async (cred) => {
        window.localStorage.removeItem('makankEmailForSignIn');
        window.history.replaceState({}, '', window.location.pathname);
        await completeFirebaseSignIn(await cred.user.getIdToken());
      })
      .catch((err) => setError(formatAuthError(err, lang, currentHostname)))
      .finally(() => setEmailLinkLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCredentialLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await parseJsonSafe<{ user?: AuthenticatedUser; mfaRequired?: boolean; challengeToken?: string }>(res, lang);
      if (data.mfaRequired && data.challengeToken) {
        setPassword('');
        setMfaChallengeToken(data.challengeToken);
        setMfaCode('');
        return;
      }
      if (!data.user) {
        throw new Error(lang === 'ar' ? 'تعذر تحميل بيانات المستخدم.' : 'Missing user profile.');
      }
      setPassword('');
      onAuthenticated(data.user);
    } catch (err) {
      setError(formatAuthError(err, lang, currentHostname));
    } finally {
      setLoading(false);
    }
  }

  async function handleMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setError(null);
    setMfaSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/mfa/verify', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken: mfaChallengeToken, code: mfaCode.trim() }),
      });
      const data = await parseJsonSafe<{ user?: AuthenticatedUser }>(res, lang);
      if (!data.user) {
        throw new Error(lang === 'ar' ? 'تعذر التحقق من الحساب.' : 'Verification failed.');
      }
      setMfaChallengeToken(null);
      setMfaCode('');
      onAuthenticated(data.user);
    } catch (err) {
      setError(formatAuthError(err, lang, currentHostname));
    } finally {
      setMfaSubmitting(false);
    }
  }

  async function handleMerchantRegister(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);
    if (!merchantForm.businessName.trim() || !merchantForm.phoneRaw.trim()) {
      setRegError(
        lang === 'ar'
          ? 'يرجى إدخال اسم المتجر ورقم الهاتف التجاري.'
          : 'Please enter your store name and business phone number.',
      );
      return;
    }

    if (!merchantForm.consentAccepted) {
      setRegError(
        lang === 'ar'
          ? 'يرجى تأكيد الموافقة على التواصل معك بخصوص طلب التسجيل.'
          : 'Please confirm consent for us to contact you about your registration.',
      );
      return;
    }

    const dailyNum = merchantForm.estimatedDailyOrders.trim()
      ? parseInt(merchantForm.estimatedDailyOrders.replace(/[^\d]/g, ''), 10)
      : null;

    setRegSubmitting(true);
    try {
      const res = await fetch('/api/public/merchant-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: merchantForm.businessName.trim(),
          contactPerson: merchantForm.contactPerson.trim() || undefined,
          phoneRaw: merchantForm.phoneRaw.trim(),
          email: merchantForm.email.trim() || '',
          category: merchantForm.category,
          emirate: merchantForm.emirate,
          estimatedDailyOrders: Number.isFinite(dailyNum) && (dailyNum ?? 0) >= 0 ? dailyNum : null,
          codRequired: merchantForm.codRequired,
          returnsRequired: merchantForm.returnsRequired,
          consentAccepted: merchantForm.consentAccepted,
          notes: merchantForm.notes.trim() || undefined,
          websiteUrlConfirm: merchantForm.websiteUrlConfirm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRegError(
          lang === 'ar'
            ? data?.errorAr || data?.error || 'حدث خطأ أثناء إرسال الطلب.'
            : data?.error || 'Failed to submit registration.',
        );
        return;
      }
      const refCode = String(data.referenceCode || `${BRAND_CONFIG.referencePrefix}-OK`);
      const submitted = { ...merchantForm };
      const whatsappText =
        lang === 'ar'
          ? [
              `مرحباً، قمت بتسجيل متجر جديد للانضمام إلى ${BRAND_CONFIG.nameAr} عبر الموقع:`,
              `• رقم المرجع: ${refCode}`,
              `• اسم المتجر: ${submitted.businessName.trim()}`,
              submitted.contactPerson.trim() ? `• اسم المسؤول: ${submitted.contactPerson.trim()}` : '',
              `• الهاتف / واتساب: ${submitted.phoneRaw.trim()}`,
              submitted.email.trim() ? `• البريد: ${submitted.email.trim()}` : '',
              `• القطاع: ${submitted.category}`,
              `• الإمارة: ${submitted.emirate}`,
              submitted.estimatedDailyOrders.trim() ? `• الطلبات اليومية المتوقعة: ${submitted.estimatedDailyOrders.trim()}` : '',
              `• الدفع عند الاستلام (COD): ${submitted.codRequired ? 'نعم' : 'لا'}`,
              `• المرتجعات: ${submitted.returnsRequired ? 'نعم' : 'لا'}`,
              submitted.notes.trim() ? `• تفاصيل الطلب / ملاحظات: ${submitted.notes.trim()}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `Hello, I registered a new store to join ${BRAND_CONFIG.nameEn} online:`,
              `• Ref: ${refCode}`,
              `• Store: ${submitted.businessName.trim()}`,
              submitted.contactPerson.trim() ? `• Contact: ${submitted.contactPerson.trim()}` : '',
              `• Phone / WhatsApp: ${submitted.phoneRaw.trim()}`,
              submitted.email.trim() ? `• Email: ${submitted.email.trim()}` : '',
              `• Sector: ${submitted.category}`,
              `• Emirate: ${submitted.emirate}`,
              submitted.estimatedDailyOrders.trim() ? `• Est. Daily Orders: ${submitted.estimatedDailyOrders.trim()}` : '',
              `• COD: ${submitted.codRequired ? 'Yes' : 'No'}`,
              `• Returns: ${submitted.returnsRequired ? 'Yes' : 'No'}`,
              submitted.notes.trim() ? `• Request / Notes: ${submitted.notes.trim()}` : '',
            ]
              .filter(Boolean)
              .join('\n');

      setRegSuccess({
        referenceCode: refCode,
        message:
          lang === 'ar'
            ? String(data.messageAr || 'تم استلام طلبك بنجاح.')
            : String(data.messageEn || 'Registration submitted.'),
        whatsappText,
      });
      setMerchantForm(INITIAL_MERCHANT_FORM);
    } catch {
      setRegError(
        lang === 'ar'
          ? 'تعذر الاتصال بالخادم. يرجى المحاولة بعد قليل.'
          : 'Network error. Please try again shortly.',
      );
    } finally {
      setRegSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl py-4">
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E] lg:grid-cols-12">
        {/* Brand Visual Hero Column (Charcoal & Gold + Original Sporty Car) */}
        <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden bg-[#111318] p-6 text-white lg:col-span-5 lg:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -end-20 -top-20 h-56 w-56 rounded-full bg-[#1677FF]/15 blur-3xl"
          />
          <div className="relative z-10 flex items-center gap-3">
            <BrandLogo size={42} />
            <div>
              <div className="text-lg font-extrabold tracking-tight text-white">
                {lang === 'ar' ? BRAND_CONFIG.nameAr : BRAND_CONFIG.nameEn}
              </div>
              <div className="text-xs font-medium text-[#9CC8FF]">
                {lang === 'ar' ? BRAND_CONFIG.headlineAr : BRAND_CONFIG.headlineEn}
              </div>
            </div>
          </div>

          <div className="relative z-10 my-5">
            <SportyDeliveryCar lang={lang} />
          </div>

          <div className="relative z-10 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9CC8FF]">
              <ShieldCheck className="h-4 w-4" />
              <span>{lang === 'ar' ? 'بوابة الدخول والتسجيل الموحدة' : 'Unified Access & Registration Portal'}</span>
            </div>
            <h2 className="text-xl font-bold leading-snug text-white">
              {lang === 'ar'
                ? 'منظومة إدارة التجار والتوصيل المتكاملة'
                : 'Merchant & Delivery Operations Portal'}
            </h2>
            <p className="text-xs leading-relaxed text-white/75">
              {lang === 'ar'
                ? 'دخول الإدارة والموظفين، دخول مناديب المبيعات بصلاحيات محددة، أو تسجيل متجر جديد والاطلاع على مناطق التغطية.'
                : 'Staff & admin login, sales rep access with scoped permissions, or new merchant registration.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-4 text-xs text-white/90" dir="ltr">
              <a
                href={buildWhatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="font-num inline-flex items-center gap-1.5 hover:text-[#6EE7A0]"
              >
                <MessageCircle className="h-3.5 w-3.5 text-[#1FA855]" />
                {BRAND_CONFIG.whatsappDisplay}
              </a>
              <a
                href={`tel:${BRAND_CONFIG.phoneTel}`}
                className="font-num inline-flex items-center gap-1.5 hover:text-[#9CC8FF]"
              >
                <Phone className="h-3.5 w-3.5 text-[#1677FF]" />
                {BRAND_CONFIG.phoneDisplay}
              </a>
            </div>
          </div>
        </div>

        {/* Auth & Registration Column */}
        <div className="flex flex-col justify-center space-y-5 p-6 lg:col-span-7 lg:p-9">
          {/* Owner Two-Step Verification Challenge */}
          {mfaChallengeToken && (
            <form
              onSubmit={(e) => void handleMfaVerify(e)}
              className="space-y-4 rounded-xl border border-[#D4202A]/35 bg-[#F8F6F5] p-5 dark:border-[#D4202A]/40 dark:bg-[#0D0E12]"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#D4202A]" />
                <h3 className="text-lg font-bold text-[#231F20] dark:text-[#F4F1EF]">
                  {lang === 'ar' ? 'التحقق بخطوتين (2FA)' : 'Two-Step Verification'}
                </h3>
              </div>
              <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                {lang === 'ar'
                  ? 'أدخل الرمز المكون من 6 أرقام من تطبيق المصادقة، أو أحد رموز الاسترداد الاحتياطية.'
                  : 'Enter the 6-digit code from your authenticator app, or a one-time recovery code.'}
              </p>
              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-[#D4202A]/30 bg-[#D4202A]/10 px-3 py-2 text-xs font-semibold text-[#D4202A]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <input
                type="text"
                autoComplete="one-time-code"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="000000 / XXXX-XXXX"
                className="w-full rounded-lg border border-[#DCD2CE] bg-white px-4 py-3 text-center font-num text-lg font-bold tracking-widest dark:border-[#343846] dark:bg-[#15171E]"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={mfaSubmitting}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#D4202A] px-4 text-sm font-bold text-white hover:bg-[#B91B24] disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{mfaSubmitting ? (lang === 'ar' ? 'جاري التحقق...' : 'Verifying...') : (lang === 'ar' ? 'تأكيد الدخول' : 'Verify & Sign In')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaChallengeToken(null);
                    setMfaCode('');
                    setError(null);
                  }}
                  className="min-h-[42px] rounded-lg border border-[#DCD2CE] px-4 text-xs font-semibold hover:border-[#D4202A]"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          )}

          {/* Dedicated Reset-Password or Team-Invite Acceptance View */}
          {(activeResetToken || activeInviteToken) && (
            <div className="space-y-4 rounded-xl border border-[#1D6CF2]/35 bg-[#F8F6F5] p-5 dark:border-[#1D6CF2]/40 dark:bg-[#0D0E12]">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#1D6CF2]" />
                <h3 className="text-lg font-bold text-[#231F20] dark:text-[#F4F1EF]">
                  {activeResetToken
                    ? lang === 'ar' ? 'تعيين كلمة مرور جديدة' : 'Set a New Password'
                    : lang === 'ar' ? `تفعيل حسابك في ${BRAND_CONFIG.nameAr}` : `Activate Your ${BRAND_CONFIG.nameEn} Account`}
                </h3>
              </div>

              {activeInviteToken && inviteInfo.loading && (
                <div className="text-xs text-[#6B5F5C]">{lang === 'ar' ? 'جاري التحقق من رابط الدعوة...' : 'Verifying invitation link...'}</div>
              )}

              {activeInviteToken && !inviteInfo.loading && inviteInfo.valid && (
                <div className="rounded-lg border border-[#1FA855]/35 bg-[#1FA855]/10 px-3 py-2 text-xs text-[#146B37] dark:text-[#6EE7A0]">
                  {lang === 'ar'
                    ? `مرحباً ${inviteInfo.name} (${inviteInfo.maskedEmail}) — اختر كلمة مرورك الخاصة لإتمام التفعيل.`
                    : `Welcome ${inviteInfo.name} (${inviteInfo.maskedEmail}) — choose your own password to activate.`}
                </div>
              )}

              {tokenError && (
                <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-3 py-2 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">
                  {tokenError}
                </div>
              )}

              {(!activeInviteToken || inviteInfo.valid) && (
                <form onSubmit={activeResetToken ? handleResetConfirm : handleAcceptInvite} className="space-y-3">
                  <label className="block text-xs font-medium text-[#5A4F4B] dark:text-[#BDB4B0]">
                    <span>{lang === 'ar' ? 'كلمة المرور الجديدة (8 أحرف على الأقل)' : 'New Password (min 8 chars)'}</span>
                    <input
                      type="password"
                      required
                      minLength={8}
                      dir="ltr"
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="font-code mt-1 min-h-[42px] w-full rounded-lg border border-[#DCD2CE] bg-white px-3 text-sm dark:border-[#343846] dark:bg-[#15171E]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#5A4F4B] dark:text-[#BDB4B0]">
                    <span>{lang === 'ar' ? 'تأكيد كلمة المرور' : 'Confirm Password'}</span>
                    <input
                      type="password"
                      required
                      minLength={8}
                      dir="ltr"
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                      className="font-code mt-1 min-h-[42px] w-full rounded-lg border border-[#DCD2CE] bg-white px-3 text-sm dark:border-[#343846] dark:bg-[#15171E]"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={tokenSubmitting}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] text-sm font-bold text-white hover:bg-[#163157] disabled:opacity-60 dark:bg-[#1D6CF2]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {tokenSubmitting
                        ? lang === 'ar' ? 'جاري الحفظ...' : 'Saving...'
                        : activeResetToken
                          ? lang === 'ar' ? 'حفظ كلمة المرور الجديدة' : 'Update Password'
                          : lang === 'ar' ? 'تفعيل الحساب الآن' : 'Activate Account'}
                    </span>
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setActiveResetToken(null);
                  setActiveInviteToken(null);
                  setTokenError(null);
                  onClearTokenParams?.();
                }}
                className="text-xs font-semibold text-[#6B5F5C] hover:underline dark:text-[#A49B98]"
              >
                {lang === 'ar' ? 'العودة لتسجيل الدخول' : 'Back to sign in'}
              </button>
            </div>
          )}

          {tokenMessage && !activeResetToken && !activeInviteToken && (
            <div className="flex items-center gap-2 rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-3.5 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{tokenMessage}</span>
            </div>
          )}

          {/* 3 Clear Portal Mode Selector Tabs */}
          {!activeResetToken && !activeInviteToken && (
          <>
          <div
            role="tablist"
            aria-label={lang === 'ar' ? 'نوع الدخول أو التسجيل' : 'Access or registration type'}
            className="grid grid-cols-1 gap-2 rounded-xl border border-[#E5DCD9] bg-[#F8F6F5] p-1.5 dark:border-[#2A2D37] dark:bg-[#0D0E12] sm:grid-cols-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'staff'}
              data-testid="portal-mode-staff"
              onClick={() => switchMode('staff')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                mode === 'staff'
                  ? 'bg-[#111318] text-[#9CC8FF]'
                  : 'text-[#4A413E] hover:bg-white dark:text-[#BDB4B0] dark:hover:bg-[#15171E]'
              }`}
            >
              <Briefcase className="h-3.5 w-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'rep'}
              data-testid="portal-mode-rep"
              onClick={() => switchMode('rep')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                mode === 'rep'
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#1D6CF2]'
                  : 'text-[#4A413E] hover:bg-white dark:text-[#BDB4B0] dark:hover:bg-[#15171E]'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'مندوب مبيعات' : 'Sales Rep'}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'merchant'}
              data-testid="portal-mode-merchant"
              onClick={() => switchMode('merchant')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                mode === 'merchant'
                  ? 'bg-[#1FA855] text-white'
                  : 'text-[#4A413E] hover:bg-white dark:text-[#BDB4B0] dark:hover:bg-[#15171E]'
              }`}
            >
              <Store className="h-3.5 w-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'تسجيل تاجر جديد' : 'New Merchant'}</span>
            </button>
          </div>

          {/* MODE 1: STAFF / MANAGEMENT LOGIN */}
          {mode === 'staff' && (
            <>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-[#231F20] dark:text-[#F4F1EF]">
                  {lang === 'ar' ? `تسجيل الدخول إلى ${BRAND_CONFIG.nameAr}` : `Sign in to ${BRAND_CONFIG.nameEn}`}
                </h3>
                <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                  {lang === 'ar'
                    ? 'ادخل بحساب Google (يتحقق Google من إيميلك) أو بكود تحقق يصلك على إيميلك. تُسجَّل بياناتك وتاريخ دخولك لدى الإدارة بصلاحيات محددة لكل حساب.'
                    : 'Sign in with Google (Google verifies your email) or with a verification code emailed to you. Your details and sign-in date are recorded for management with per-account permissions.'}
                </p>
              </div>

              {!domainStatus.authorized && (
                <div
                  data-testid="firebase-domain-notice"
                  className="rounded-lg border border-[#D4202A]/40 bg-[#D4202A]/8 px-3.5 py-3 text-xs leading-relaxed text-[#8F1017] dark:border-[#E5393F]/45 dark:bg-[#E5393F]/10 dark:text-[#FFD6D8]"
                >
                  <div className="mb-1 flex items-center gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#D4202A] dark:text-[#E5393F]" />
                    <span>
                      {lang === 'ar'
                        ? 'الدخول عبر Google غير متاح على هذا النطاق حالياً'
                        : 'Google Sign-In unavailable on this hostname'}
                    </span>
                  </div>
                  <p>{lang === 'ar' ? domainStatus.messageAr : domainStatus.messageEn}</p>
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={!domainStatus.authorized || googleLoading}
                aria-disabled={!domainStatus.authorized || googleLoading}
                data-testid="google-signin-btn"
                className="flex min-h-[46px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-4 py-2.5 text-sm font-semibold text-[#231F20] transition-colors enabled:hover:border-[#D4202A] disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF] dark:enabled:hover:border-[#E5393F]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                <span>
                  {!domainStatus.authorized
                    ? lang === 'ar'
                      ? 'الدخول بحساب Google يتطلب اعتماد النطاق أولاً'
                      : 'Google Sign-In requires Authorized Domain'
                    : googleLoading
                      ? lang === 'ar'
                        ? 'جاري التحقق عبر Google...'
                        : 'Connecting Google...'
                      : lang === 'ar'
                        ? 'الدخول بحساب Google'
                        : 'Sign in with Google'}
                </span>
              </button>


              <div className="space-y-2 rounded-xl border border-[#1677FF]/30 bg-[#1677FF]/5 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2A5B] dark:text-[#9CC8FF]">
                  <Mail className="h-4 w-4" />
                  <span>{lang === 'ar' ? 'أو سجّل بإيميلك: نرسل لك كود تحقق' : 'Or register with your email: we send a verification code'}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#5A4F4B] dark:text-[#BDB4B0]">
                  {lang === 'ar'
                    ? 'اكتب إيميلك في خانة البريد بالأسفل واضغط الزر، وسيصلك رابط/كود تحقق آمن من Firebase. لن يكتمل التسجيل إلا بعد فتحه من بريدك، وتُحفظ بياناتك وتاريخ تسجيلك لدى الإدارة.'
                    : 'Type your email below and press the button; Firebase emails you a secure verification link/code. Registration completes only after you open it, and your details and registration date are recorded for management.'}
                </p>
                <button
                  type="button"
                  onClick={handleEmailLinkSend}
                  disabled={emailLinkLoading}
                  data-testid="email-code-btn"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B2A5B] px-4 text-sm font-bold text-white transition hover:bg-[#1677FF] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span>{emailLinkLoading ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : lang === 'ar' ? 'إرسال كود التحقق إلى إيميلي' : 'Send verification code to my email'}</span>
                </button>
                {emailLinkSent && (
                  <div role="status" className="rounded-lg bg-[#1FA855]/10 px-3 py-2 text-xs font-bold text-[#146B37] dark:text-[#6EE7A0]">
                    {lang === 'ar' ? `أرسلنا كود التحقق إلى ${emailLinkSent} — افتح بريدك واضغط رابط التحقق لإتمام التسجيل.` : `Verification code sent to ${emailLinkSent} — open your inbox and tap the link to finish.`}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-[#7A6F6B] dark:text-[#8E8683]">
                <div className="h-px flex-1 bg-[#E5DCD9] dark:bg-[#2A2D37]" />
                <span>{lang === 'ar' ? 'أو الدخول ببيانات الحساب المعتمدة' : 'or sign in with provisioned credentials'}</span>
                <div className="h-px flex-1 bg-[#E5DCD9] dark:bg-[#2A2D37]" />
              </div>

              <form onSubmit={handleCredentialLogin} className="space-y-4" autoComplete="off">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-[#5A4F4B] dark:text-[#BDB4B0]">
                    <span>{lang === 'ar' ? 'البريد الإلكتروني المؤسسي' : 'Enterprise Email'}</span>
                    <input
                      type="email"
                      name="email"
                      required
                      dir="ltr"
                      autoComplete="off"
                      placeholder="name@company.ae"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="font-code mt-1.5 min-h-[44px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-sm text-[#231F20] focus:border-[#D4202A] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF] dark:focus:border-[#E5393F]"
                    />
                  </label>

                  <label className="block text-xs font-medium text-[#5A4F4B] dark:text-[#BDB4B0]">
                    <span>{lang === 'ar' ? 'كلمة المرور' : 'Password'}</span>
                    <input
                      type="password"
                      name="password"
                      required
                      dir="ltr"
                      autoComplete="off"
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="font-code mt-1.5 min-h-[44px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-sm text-[#231F20] focus:border-[#D4202A] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF] dark:focus:border-[#E5393F]"
                    />
                  </label>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-3 py-2 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  data-testid="login-submit-btn"
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-bold text-[#9CC8FF] transition-colors hover:bg-[#242934] disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" />
                  <span>
                    {loading
                      ? lang === 'ar'
                        ? 'جاري تسجيل الدخول...'
                        : 'Signing in...'
                      : lang === 'ar'
                        ? 'تسجيل الدخول إلى النظام'
                        : 'Sign In to Workspace'}
                  </span>
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5DCD9] pt-3 text-[11px] leading-relaxed text-[#7A6F6B] dark:border-[#2A2D37] dark:text-[#8E8683]">
                <span>
                  {lang === 'ar'
                    ? 'جميع محاولات الدخول وتغييرات الصلاحيات تُسجل تلقائياً في سجل التدقيق غير القابل للتعديل.'
                    : 'All sign-in attempts and authorization events are recorded in the immutable PostgreSQL audit ledger.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotForm((p) => !p);
                    setForgotEmail(email);
                    setForgotError(null);
                    setForgotFeedback(null);
                  }}
                  className="font-bold text-[#1D6CF2] hover:underline"
                >
                  {lang === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                </button>
              </div>
              {showForgotForm && (
                <form onSubmit={handleForgotSubmit} className="space-y-2 rounded-xl border border-[#1D6CF2]/30 bg-[#1D6CF2]/5 p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-[#93C5FD]">
                    <Mail className="h-3.5 w-3.5" />
                    <span>{lang === 'ar' ? 'استعادة كلمة المرور' : 'Reset your password'}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="email"
                      required
                      dir="ltr"
                      placeholder="name@company.ae"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="font-code min-h-[38px] flex-1 rounded-lg border border-[#DCD2CE] bg-white px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
                    />
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="min-h-[38px] rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-bold text-white hover:bg-[#163157] disabled:opacity-60 dark:bg-[#1D6CF2]"
                    >
                      {forgotLoading ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : lang === 'ar' ? 'إرسال الرابط' : 'Send Link'}
                    </button>
                  </div>
                  {forgotError && <div className="font-semibold text-[#D4202A]">{forgotError}</div>}
                  {forgotFeedback && <div className="font-semibold text-[#146B37] dark:text-[#6EE7A0]">{forgotFeedback}</div>}
                </form>
              )}
            </>
          )}

          {/* MODE 2: SALES REPRESENTATIVE LOGIN */}
          {mode === 'rep' && (
            <>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-[#231F20] dark:text-[#F4F1EF]">
                  {lang === 'ar' ? 'بوابة دخول مناديب المبيعات' : 'Sales Representative Portal'}
                </h3>
                <p className="text-xs leading-relaxed text-[#6B5F5C] dark:text-[#A49B98]">
                  {lang === 'ar'
                    ? 'أدخل البريد الإلكتروني وكلمة المرور التي فعّلها لك مدير النظام؛ ستفتح معك تلقائياً الأقسام والصلاحيات المخصصة لك فقط.'
                    : 'Sign in with the email and password activated by your manager. Only your assigned sections and leads will appear.'}
                </p>
              </div>

              <div className="rounded-lg border border-[#1D6CF2]/30 bg-[#1D6CF2]/8 px-3.5 py-2.5 text-xs text-[#0B1F3A] dark:border-[#1D6CF2]/40 dark:bg-[#1D6CF2]/15 dark:text-[#BFDBFE]">
                {lang === 'ar'
                  ? 'إذا لم يتم تفعيل بريدك بعد، تواصل مع الإدارة لتفعيل حسابك وتحديد صلاحيات التسويق وإضافة التجار.'
                  : 'If your email is not activated yet, ask the manager to activate your account from Team & Access.'}
              </div>

              <form onSubmit={handleCredentialLogin} className="space-y-4" autoComplete="off">
                <label className="block text-xs font-medium text-[#5A4F4B] dark:text-[#BDB4B0]">
                  <span>{lang === 'ar' ? 'بريد مندوب المبيعات المفعّل' : 'Activated Rep Email'}</span>
                  <input
                    type="email"
                    name="rep-email"
                    required
                    dir="ltr"
                    autoComplete="off"
                    placeholder="rep@company.ae"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="font-code mt-1.5 min-h-[44px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-sm text-[#231F20] focus:border-[#1D6CF2] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF]"
                  />
                </label>

                <label className="block text-xs font-medium text-[#5A4F4B] dark:text-[#BDB4B0]">
                  <span>{lang === 'ar' ? 'كلمة المرور' : 'Password'}</span>
                  <input
                    type="password"
                    name="rep-password"
                    required
                    dir="ltr"
                    autoComplete="off"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="font-code mt-1.5 min-h-[44px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-sm text-[#231F20] focus:border-[#1D6CF2] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF]"
                  />
                </label>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-3 py-2 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  data-testid="rep-login-submit-btn"
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#163157] disabled:opacity-60 dark:bg-[#1D6CF2] dark:hover:bg-[#1558CC]"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>
                    {loading
                      ? lang === 'ar'
                        ? 'جاري الدخول...'
                        : 'Signing in...'
                      : lang === 'ar'
                        ? 'دخول مندوب المبيعات'
                        : 'Sign In as Sales Rep'}
                  </span>
                </button>
              </form>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotForm((p) => !p);
                    setForgotEmail(email);
                    setForgotError(null);
                    setForgotFeedback(null);
                  }}
                  className="text-xs font-bold text-[#1D6CF2] hover:underline"
                >
                  {lang === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                </button>
              </div>
              {showForgotForm && (
                <form onSubmit={handleForgotSubmit} className="space-y-2 rounded-xl border border-[#1D6CF2]/30 bg-[#1D6CF2]/5 p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-[#93C5FD]">
                    <Mail className="h-3.5 w-3.5" />
                    <span>{lang === 'ar' ? 'استعادة كلمة المرور' : 'Reset your password'}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="email"
                      required
                      dir="ltr"
                      placeholder="rep@company.ae"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="font-code min-h-[38px] flex-1 rounded-lg border border-[#DCD2CE] bg-white px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
                    />
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="min-h-[38px] rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-bold text-white hover:bg-[#163157] disabled:opacity-60 dark:bg-[#1D6CF2]"
                    >
                      {forgotLoading ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : lang === 'ar' ? 'إرسال الرابط' : 'Send Link'}
                    </button>
                  </div>
                  {forgotError && <div className="font-semibold text-[#D4202A]">{forgotError}</div>}
                  {forgotFeedback && <div className="font-semibold text-[#146B37] dark:text-[#6EE7A0]">{forgotFeedback}</div>}
                </form>
              )}
            </>
          )}

          {/* MODE 3: NEW MERCHANT REGISTRATION + PRICING */}
          {mode === 'merchant' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-lg font-bold text-[#231F20] dark:text-[#F4F1EF]">
                    {lang === 'ar' ? 'تسجيل تاجر جديد وأسعار التوصيل الحالية' : 'New Merchant Registration & Delivery Rates'}
                  </h3>
                  <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                    {lang === 'ar'
                      ? 'اطلع على أسعار التوصيل الحالية (شاملة 5% ضريبة) وسجّل بيانات متجرك وطلبك مباشرة.'
                      : 'Review current delivery rates (incl. 5% VAT) and submit your store registration directly.'}
                  </p>
                </div>
                {onOpenPublicSite && (
                  <button
                    type="button"
                    onClick={onOpenPublicSite}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-[11px] font-bold text-[#0B1F3A] hover:border-[#D4202A] dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{lang === 'ar' ? 'عرض الموقع الكامل' : 'Full Website'}</span>
                  </button>
                )}
              </div>

              {/* Dynamic Pricing Strip */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {coreZones.map((zone) => (
                  <div
                    key={zone.id}
                    className="rounded-lg border border-[#E5E3DD] bg-[#F7F7F5] px-3 py-2 text-center dark:border-[#242934] dark:bg-[#111318]"
                  >
                    <div className="text-[10px] font-bold text-[#6B7280] dark:text-[#9CA3AF]">
                      {lang === 'ar' ? zone.titleAr : zone.titleEn}
                    </div>
                    <div className="font-num mt-0.5 text-xs font-extrabold text-[#0B2A5B] dark:text-[#9CC8FF]">
                      {formatZoneRateDisplay(zone, lang)}
                    </div>
                  </div>
                ))}
              </div>

              {regSuccess ? (
                <div className="space-y-3 rounded-xl border border-[#1FA855] bg-[#1FA855]/10 p-4 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-[#1FA855]" />
                  <div className="text-sm font-bold text-[#146B37] dark:text-[#6EE7A0]">{regSuccess.message}</div>
                  <div className="font-num text-xs font-extrabold text-[#111318] dark:text-white" dir="ltr">
                    Ref: {regSuccess.referenceCode}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <a
                      href={buildWhatsappUrl(regSuccess.whatsappText)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1FA855] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#198E47]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span dir="ltr">
                        {lang === 'ar' ? `تأكيد عبر واتساب (${BRAND_CONFIG.whatsappDisplay})` : `WhatsApp (${BRAND_CONFIG.whatsappDisplay})`}
                      </span>
                    </a>
                    <a
                      href={`tel:${BRAND_CONFIG.phoneTel}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1677FF] bg-white px-3 py-1.5 text-xs font-bold text-[#111318] hover:bg-[#1677FF]/10 dark:bg-[#111318] dark:text-[#9CC8FF]"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span dir="ltr">{BRAND_CONFIG.phoneDisplay}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setRegSuccess(null)}
                      className="rounded-lg border border-[#DCD2CE] px-3 py-1.5 text-xs font-semibold text-[#4A413E] dark:border-[#343846] dark:text-[#CFC8C5]"
                    >
                      {lang === 'ar' ? 'تسجيل متجر آخر' : 'Submit Another Request'}
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-lg border border-[#1FA855]/30 bg-white/90 p-2.5 text-start font-sans text-[11px] leading-relaxed text-[#231F20] dark:bg-[#0D0E12] dark:text-[#E5DFDC]">
                    {regSuccess.whatsappText}
                  </pre>
                </div>
              ) : (
                <form onSubmit={handleMerchantRegister} className="space-y-3 text-xs">
                  {/* Hidden honeypot for spam protection */}
                  <input
                    type="text"
                    name="websiteUrlConfirm"
                    tabIndex={-1}
                    autoComplete="off"
                    value={merchantForm.websiteUrlConfirm}
                    onChange={(e) => setMerchantForm((p) => ({ ...p, websiteUrlConfirm: e.target.value }))}
                    className="hidden"
                    aria-hidden="true"
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'اسم المتجر / الشركة *' : 'Store / Company Name *'}</span>
                      <input
                        required
                        type="text"
                        value={merchantForm.businessName}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, businessName: e.target.value }))}
                        className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs focus:border-[#1FA855] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'رقم الهاتف / الواتساب *' : 'Phone / WhatsApp *'}</span>
                      <input
                        required
                        type="tel"
                        dir="ltr"
                        placeholder="+971 50 000 0000"
                        value={merchantForm.phoneRaw}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, phoneRaw: e.target.value }))}
                        className="font-num w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs focus:border-[#1FA855] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'اسم المسؤول' : 'Contact Person'}</span>
                      <input
                        type="text"
                        value={merchantForm.contactPerson}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, contactPerson: e.target.value }))}
                        className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs focus:border-[#1FA855] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'البريد الإلكتروني (اختياري)' : 'Email (optional)'}</span>
                      <input
                        type="email"
                        dir="ltr"
                        value={merchantForm.email}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, email: e.target.value }))}
                        className="font-code w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs focus:border-[#1FA855] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'الإمارة' : 'Emirate'}</span>
                      <select
                        value={merchantForm.emirate}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, emirate: e.target.value }))}
                        className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
                      >
                        {UAE_EMIRATES.map((em) => (
                          <option key={em} value={em}>
                            {em}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'النشاط التجاري' : 'Business Sector'}</span>
                      <select
                        value={merchantForm.category}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, category: e.target.value }))}
                        className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
                      >
                        {MERCHANT_SECTORS.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <label className="space-y-1">
                      <span className="font-semibold">{lang === 'ar' ? 'عدد الطلبات اليومية (تقريبي)' : 'Est. Daily Orders'}</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        placeholder="10"
                        value={merchantForm.estimatedDailyOrders}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, estimatedDailyOrders: e.target.value }))}
                        className="font-num w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
                      />
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={merchantForm.codRequired}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, codRequired: e.target.checked }))}
                        className="h-4 w-4 accent-[#1FA855]"
                      />
                      <span>{lang === 'ar' ? 'دفع عند الاستلام (COD)' : 'Cash on Delivery'}</span>
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={merchantForm.returnsRequired}
                        onChange={(e) => setMerchantForm((p) => ({ ...p, returnsRequired: e.target.checked }))}
                        className="h-4 w-4 accent-[#1FA855]"
                      />
                      <span>{lang === 'ar' ? 'خدمة المرتجعات' : 'Returns Handling'}</span>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-semibold">{lang === 'ar' ? 'تفاصيل الطلب أو ملاحظاتك' : 'Order Request / Notes'}</span>
                    <textarea
                      rows={2}
                      value={merchantForm.notes}
                      onChange={(e) => setMerchantForm((p) => ({ ...p, notes: e.target.value }))}
                      placeholder={lang === 'ar' ? 'اكتب نوع المنتجات أو مواعيد الاستلام المطلوبة...' : 'Describe your products or pickup preferences...'}
                      className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 text-xs focus:border-[#1FA855] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12]"
                    />
                  </label>

                  <label className="flex items-start gap-2 rounded-lg border border-[#E5E3DD] bg-[#F7F7F5] p-2.5 text-[11px] dark:border-[#242934] dark:bg-[#111318]">
                    <input
                      type="checkbox"
                      required
                      checked={merchantForm.consentAccepted}
                      onChange={(e) => setMerchantForm((p) => ({ ...p, consentAccepted: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#1677FF]"
                    />
                    <span className="leading-relaxed text-[#374151] dark:text-[#D1D5DB]">
                      {lang === 'ar'
                        ? 'أوافق على التواصل معي عبر الهاتف أو الواتساب لمتابعة طلب تسجيل متجري.'
                        : 'I agree to be contacted by phone or WhatsApp regarding my store registration.'}
                    </span>
                  </label>

                  {regError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#C81D25] bg-[#C81D25]/10 px-3 py-2 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]"
                    >
                      {regError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={regSubmitting}
                    data-testid="merchant-register-submit-btn"
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#1FA855] px-4 text-sm font-bold text-white transition-colors hover:bg-[#198E47] disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {regSubmitting
                        ? lang === 'ar'
                          ? 'جاري إرسال الطلب...'
                          : 'Submitting...'
                        : lang === 'ar'
                          ? 'إرسال طلب تسجيل التاجر'
                          : 'Submit Merchant Registration'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
}
