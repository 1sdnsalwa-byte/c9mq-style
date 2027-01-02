/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut } from 'firebase/auth';
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  Calculator,
  Compass,
  Kanban,
  Languages,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Moon,
  Palette,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import { apiFetch, ensureCsrfToken, parseJsonSafe } from './lib/api-client';
import { buildAuthorizedFirebaseDomains } from './lib/firebase-domains';
import { maskEmail } from './lib/privacy';
import { COPY, type Lang } from './i18n';
import { LoginPanel, type AuthenticatedUser } from './components/LoginPanel';
import { PublicSite } from './components/PublicSite';
import { OperationsTab } from './components/OperationsTab';
import { OverviewTab } from './components/OverviewTab';
import { InvariantsLabTab } from './components/InvariantsLabTab';
import { ArchitectureTab } from './components/ArchitectureTab';
import { ArtifactsTab } from './components/ArtifactsTab';
import { DeliveryAmbientBackdrop } from './components/DeliveryAmbientBackdrop';
import { BrandLogo } from './components/platform/BrandLogo';
import { BiDashboardTab } from './components/platform/BiDashboardTab';
import { MerchantsTab } from './components/platform/MerchantsTab';
import { OwnerMerchantsTab } from './components/platform/OwnerMerchantsTab';
import { CrmPipelineTab } from './components/platform/CrmPipelineTab';
import { DiscoveryTab } from './components/platform/DiscoveryTab';
import { AssistantTab } from './components/platform/AssistantTab';
import { MarketingTab } from './components/platform/MarketingTab';
import { OnboardingTab } from './components/platform/OnboardingTab';
import { CommissionsTab } from './components/platform/CommissionsTab';
import { UaeMapTab } from './components/platform/UaeMapTab';
import { PricingToolsTab } from './components/platform/PricingToolsTab';
import { NotificationsSettingsTab } from './components/platform/NotificationsSettingsTab';
import { SalesAcademyTab } from './components/platform/SalesAcademyTab';
import { LeadIntakeTab } from './components/platform/LeadIntakeTab';
import { BrandKitTab } from './components/platform/BrandKitTab';
import { TeamAccessTab } from './components/platform/TeamAccessTab';
import { TeamActivityTab } from './components/platform/TeamActivityTab';
import { useActivityHeartbeat } from './lib/activity-tracker';

type MainTabKey =
  | 'bi'
  | 'intake'
  | 'academy'
  | 'brandkit'
  | 'merchants'
  | 'my_merchants'
  | 'crm'
  | 'discovery'
  | 'assistant'
  | 'marketing'
  | 'onboarding'
  | 'commissions'
  | 'map'
  | 'team'
  | 'team_activity'
  | 'calculator'
  | 'settings';

type CalcSubTab = 'operations' | 'overview' | 'pricing_tools' | 'invariants' | 'artifacts';
type ThemeMode = 'dark' | 'light';

const VALID_MAIN_TABS = new Set<MainTabKey>([
  'bi',
  'intake',
  'academy',
  'brandkit',
  'merchants',
  'my_merchants',
  'crm',
  'discovery',
  'assistant',
  'marketing',
  'onboarding',
  'commissions',
  'map',
  'team',
  'team_activity',
  'calculator',
  'settings',
]);
const VALID_CALC_SUBTABS = new Set<CalcSubTab>([
  'operations',
  'overview',
  'pricing_tools',
  'invariants',
  'artifacts',
]);

function parseUrlNavState() {
  if (typeof window === 'undefined') {
    return {
      tab: 'bi' as MainTabKey,
      sub: 'operations' as CalcSubTab,
      showLogin: false,
      resetToken: null as string | null,
      inviteToken: null as string | null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab') as MainTabKey | null;
  const rawSub = params.get('sub') as CalcSubTab | null;
  const resetToken = params.get('reset')?.trim() || null;
  const inviteToken = params.get('invite')?.trim() || null;
  const showLogin = params.get('login') === '1' || Boolean(resetToken) || Boolean(inviteToken);
  return {
    tab: rawTab && VALID_MAIN_TABS.has(rawTab) ? rawTab : ('bi' as MainTabKey),
    sub: rawSub && VALID_CALC_SUBTABS.has(rawSub) ? rawSub : ('operations' as CalcSubTab),
    showLogin,
    resetToken,
    inviteToken,
  };
}

export default function App() {
  const initialNav = parseUrlNavState();
  const [lang, setLang] = useState<Lang>('ar');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [activeTab, setActiveTab] = useState<MainTabKey>(initialNav.tab);
  const [calcSubTab, setCalcSubTab] = useState<CalcSubTab>(initialNav.sub);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [showLoginView, setShowLoginView] = useState(initialNav.showLogin);
  const [resetToken, setResetToken] = useState<string | null>(initialNav.resetToken);
  const [inviteToken, setInviteToken] = useState<string | null>(initialNav.inviteToken);
  const [previewPublicSite, setPreviewPublicSite] = useState(false);
  const [authorizedDomains, setAuthorizedDomains] = useState<string[]>(() =>
    buildAuthorizedFirebaseDomains(auth.app.options.authDomain),
  );

  const t = COPY[lang];

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    function handlePopState() {
      const next = parseUrlNavState();
      setActiveTab(next.tab);
      setCalcSubTab(next.sub);
      setShowLoginView(next.showLogin);
      setResetToken(next.resetToken);
      setInviteToken(next.inviteToken);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  function syncUrlParams(
    updates: { tab?: MainTabKey; sub?: CalcSubTab; login?: boolean; clearTokens?: boolean },
    replace = false,
  ) {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (updates.clearTokens) {
      params.delete('reset');
      params.delete('invite');
    }
    if (updates.tab) {
      params.set('tab', updates.tab);
      if (updates.tab !== 'calculator') params.delete('sub');
    }
    if (updates.sub) {
      params.set('sub', updates.sub);
    }
    if (updates.login === true) {
      params.set('login', '1');
    } else if (updates.login === false) {
      params.delete('login');
    }
    const qs = params.toString();
    const target = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    if (replace) {
      window.history.replaceState(null, '', target);
    } else {
      window.history.pushState(null, '', target);
    }
  }

  async function refreshBadge() {
    try {
      const res = await apiFetch('/api/bi/summary', { lang });
      const json = await parseJsonSafe<{ kpis?: { unreadNotifications?: number } }>(res, lang);
      setUnreadCount(Number(json.kpis?.unreadNotifications ?? 0));
    } catch {
      // ignore badge fetch errors
    }
  }

  useEffect(() => {
    let active = true;

    async function bootstrapAuth() {
      try {
        await ensureCsrfToken(lang);
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        const data = await parseJsonSafe<{
          authenticated: boolean;
          user: AuthenticatedUser | null;
          firebaseAuthorizedDomains?: string[];
        }>(res, lang);
        if (active) {
          if (Array.isArray(data.firebaseAuthorizedDomains) && data.firebaseAuthorizedDomains.length > 0) {
            setAuthorizedDomains(data.firebaseAuthorizedDomains);
          }
          if (data.authenticated && data.user) {
            setAuthUser(data.user);
            setAuthChecked(true);
            return;
          }
        }
      } catch {
        // Fallback to unauthenticated login state cleanly
      }
      if (active) {
        setAuthChecked(true);
      }
    }

    void bootstrapAuth();

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active || !fbUser) return;
      try {
        const token = await fbUser.getIdToken();
        if (!active) return;
        const res = await apiFetch('/api/auth/firebase', {
          method: 'POST',
          lang,
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJsonSafe<{ user: AuthenticatedUser }>(res, lang);
        if (active && data.user) {
          setAuthUser(data.user);
        }
      } catch {
        // Ignore silent Firebase sync failures
      } finally {
        if (active) {
          setAuthChecked(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authUser) void refreshBadge();
  }, [authUser]);

  useActivityHeartbeat({ enabled: Boolean(authUser), page: activeTab });

  async function handleSignOut() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Best-effort revocation
    }
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
    setAuthUser(null);
    setActiveTab('bi');
    setShowLoginView(false);
    setMobileMenuOpen(false);
    syncUrlParams({ tab: 'bi', login: false, clearTokens: true }, true);
  }

  const canManageTeam =
    authUser !== null && (authUser.roleCode === 'owner' || authUser.permissions.includes('users:manage'));

  const canReadReports =
    authUser !== null && (authUser.roleCode === 'owner' || authUser.permissions.includes('reports:read'));

  const rawNavGroups: ReadonlyArray<{
    id: string;
    label: string;
    items: ReadonlyArray<{ key: MainTabKey; label: string; icon: typeof LayoutDashboard }>;
  }> = [
    {
      id: 'executive',
      label: lang === 'ar' ? 'الإدارة والنمو' : 'Executive & Growth',
      items: [
        { key: 'bi', label: t.navBi, icon: LayoutDashboard },
        { key: 'merchants', label: t.navMerchants, icon: Users },
        ...(authUser?.roleCode === 'owner'
          ? [{ key: 'my_merchants' as const, label: lang === 'ar' ? 'صفحتي الشخصية' : 'My Private Page', icon: ShieldCheck }]
          : []),
        { key: 'crm', label: t.navCrm, icon: Kanban },
        { key: 'discovery', label: t.navDiscovery, icon: Compass },
        { key: 'map', label: t.navMap, icon: MapPin },
      ],
    },
    {
      id: 'remote-sales',
      label: lang === 'ar' ? 'المبيعات عن بُعد والهوية' : 'Remote Sales & Brand',
      items: [
        { key: 'intake', label: t.navLeadIntake, icon: UserPlus },
        { key: 'academy', label: t.navSalesAcademy, icon: BookOpen },
        { key: 'brandkit', label: t.navBrandKit, icon: Palette },
      ],
    },
    {
      id: 'partners',
      label: lang === 'ar' ? 'التسويق والشراكات' : 'Partners & Outreach',
      items: [
        { key: 'marketing', label: t.navMarketing, icon: Megaphone },
        { key: 'onboarding', label: t.navOnboarding, icon: UserCheck },
        ...(authUser?.roleCode === 'owner'
          ? [{ key: 'commissions' as const, label: t.navCommissions, icon: Award }]
          : []),
        { key: 'assistant', label: t.navAssistant, icon: Sparkles },
      ],
    },
    {
      id: 'operations',
      label: lang === 'ar' ? 'الإدارة والعمليات' : 'Admin & Operations',
      items: [
        ...(canManageTeam ? [{ key: 'team' as const, label: t.navTeamAccess, icon: ShieldCheck }] : []),
        ...(authUser?.roleCode === 'owner'
          ? [{ key: 'team_activity' as const, label: t.navTeamActivity, icon: Activity }]
          : []),
        { key: 'calculator', label: t.navCalculator, icon: Calculator },
        { key: 'settings', label: t.navSettings, icon: Bell },
      ],
    },
  ];

  // Enforce per-rep allowedTabs visibility (Owners always see everything)
  const restrictedTabs =
    authUser && authUser.roleCode !== 'owner' && authUser.accessPolicy
      ? new Set(authUser.accessPolicy.allowedTabs)
      : null;

  const navGroups = rawNavGroups
    .map((group) => ({
      ...group,
      items: restrictedTabs
        ? group.items.filter((item) => restrictedTabs.has(item.key))
        : group.items,
    }))
    .filter((group) => group.items.length > 0);

  const navItems = navGroups.flatMap((g) => g.items);
  const activeNav = navItems.find((n) => n.key === activeTab) ?? navItems[0] ?? rawNavGroups[0].items[0];
  const effectiveTab: MainTabKey = navItems.some((n) => n.key === activeTab)
    ? activeTab
    : (navItems[0]?.key ?? 'bi');

  function selectTab(key: string) {
    const next = key as MainTabKey;
    setActiveTab(next);
    setMobileMenuOpen(false);
    syncUrlParams({ tab: next, sub: next === 'calculator' ? calcSubTab : undefined, login: false });
  }

  function selectCalcSubTab(sub: CalcSubTab) {
    setCalcSubTab(sub);
    syncUrlParams({ tab: 'calculator', sub, login: false });
  }

  // Public Website Preview (for authenticated Owner)
  if (authUser && previewPublicSite) {
    return (
      <PublicSite
        lang={lang}
        theme={theme}
        onToggleLang={() => setLang((p) => (p === 'ar' ? 'en' : 'ar'))}
        onToggleTheme={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
        onOpenLogin={() => setPreviewPublicSite(false)}
      />
    );
  }

  // Unauthenticated view: Public Website by default, with clean Team Login portal
  if (!authChecked || !authUser) {
    if (authChecked && !showLoginView) {
      return (
        <PublicSite
          lang={lang}
          theme={theme}
          onToggleLang={() => setLang((p) => (p === 'ar' ? 'en' : 'ar'))}
          onToggleTheme={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
          onOpenLogin={() => {
            setShowLoginView(true);
            syncUrlParams({ login: true });
          }}
        />
      );
    }

    return (
      <div className="relative min-h-screen bg-[#F7F7F5] text-[#111318] transition-colors dark:bg-[#0D0F14] dark:text-[#F3F4F6]">
        <DeliveryAmbientBackdrop subtle={false} />
        <header className="sticky top-0 z-30 border-b border-[#E5E3DD] bg-white/90 backdrop-blur-sm dark:border-[#242934] dark:bg-[#111318]/90">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => {
                setShowLoginView(false);
                syncUrlParams({ login: false, clearTokens: true });
              }}
              className="flex items-center gap-2.5 text-start"
            >
              <BrandLogo size={34} />
              <div className="leading-tight">
                <div className="text-sm font-extrabold text-[#111318] dark:text-white">{t.brand}</div>
                <div className="text-[11px] font-semibold text-[#9A7828] dark:text-[#DFBE70]">
                  {lang === 'ar' ? 'العودة للموقع العام' : 'Back to Public Site'}
                </div>
              </div>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLang((p) => (p === 'ar' ? 'en' : 'ar'))}
                data-testid="lang-toggle-btn"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D1C7] bg-white px-3 text-xs font-semibold hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22]"
              >
                <Languages className="h-3.5 w-3.5" />
                <span>{t.langToggle}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
                data-testid="theme-toggle-btn"
                aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D1C7] bg-white px-3 text-xs font-semibold hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22]"
              >
                {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-[#DFBE70]" /> : <Moon className="h-3.5 w-3.5 text-[#C8A24A]" />}
                <span>{theme === 'dark' ? t.themeLight : t.themeDark}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6">
          {!authChecked ? (
            <div className="rounded-xl border border-[#E5DCD9] bg-white p-12 text-center text-sm text-[#6B5F5C] dark:border-[#2A2D37] dark:bg-[#15171E] dark:text-[#A49B98]">
              {lang === 'ar' ? 'جاري التحقق من الجلسة...' : 'Verifying workspace session...'}
            </div>
          ) : (
            <LoginPanel
              lang={lang}
              authorizedDomains={authorizedDomains}
              initialResetToken={resetToken}
              initialInviteToken={inviteToken}
              onClearTokenParams={() => {
                setResetToken(null);
                setInviteToken(null);
                syncUrlParams({ clearTokens: true }, true);
              }}
              onOpenPublicSite={() => {
                setShowLoginView(false);
                syncUrlParams({ login: false, clearTokens: true });
              }}
              onAuthenticated={(user) => {
                setAuthUser(user);
                setShowLoginView(false);
                setResetToken(null);
                setInviteToken(null);
                const nextTab =
                  user.roleCode !== 'owner' && user.accessPolicy?.allowedTabs?.length
                    ? (user.accessPolicy.allowedTabs[0] as MainTabKey)
                    : activeTab;
                const safeTab = VALID_MAIN_TABS.has(nextTab) ? nextTab : 'bi';
                setActiveTab(safeTab);
                syncUrlParams({ tab: safeTab, login: false, clearTokens: true }, true);
              }}
            />
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen bg-[#F7F7F5] text-[#111318] transition-colors dark:bg-[#0D0F14] dark:text-[#F3F4F6]">
      <DeliveryAmbientBackdrop subtle />

      {/* Mobile Sidebar Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Enterprise Charcoal Sidebar Navigation (256px) */}
      <aside
        className={`fixed inset-y-0 start-0 z-50 flex w-64 flex-col border-e border-[#242934] bg-[#111318] text-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : lang === 'ar' ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <button
            type="button"
            onClick={() => selectTab('bi')}
            className="flex items-center gap-2.5 text-start"
          >
            <BrandLogo size={34} />
            <div className="leading-tight">
              <div className="text-sm font-extrabold text-white">{t.brand}</div>
              <div className="text-[10px] font-semibold tracking-wider text-[#DFBE70]">
                {t.brandSub}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-white/70 hover:text-[#DFBE70] lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary" className="flex-1 space-y-4 overflow-y-auto p-3">
          {navGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              <div className="px-3 pb-0.5 text-[10px] font-bold tracking-wide text-white/45">
                {group.label}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTab(item.key)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#C8A24A] text-[#111318]'
                        : 'text-white/75 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.key === 'settings' && unreadCount > 0 && (
                      <span
                        className={`ms-auto font-num rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active ? 'bg-[#111318] text-[#DFBE70]' : 'bg-[#C8A24A] text-[#111318]'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer Account & Controls */}
        <div className="shrink-0 space-y-2 border-t border-white/10 p-3">
          <div className="px-2 text-[11px]">
            <div className="truncate font-semibold text-white">{maskEmail(authUser.email)}</div>
            <div className="text-white/60">
              {lang === 'ar' ? authUser.roleNameAr : authUser.roleNameEn}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            data-testid="sign-out-btn"
            className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 text-xs font-semibold text-white transition-colors hover:border-[#C8A24A] hover:text-[#DFBE70]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Strict Top Header (Breadcrumb + Max 2 compact controls) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#E5E3DD] bg-white/90 px-4 backdrop-blur-sm dark:border-[#242934] dark:bg-[#111318]/90 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#D4D1C7] p-1.5 text-[#111318] dark:border-[#2F3542] dark:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
              <span>{t.brand}</span>
              <span className="mx-1.5">/</span>
              <span className="font-bold text-[#111318] dark:text-white">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((p) => (p === 'ar' ? 'en' : 'ar'))}
              data-testid="lang-toggle-btn"
              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4D1C7] bg-white px-2.5 text-xs font-semibold hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22]"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{t.langToggle}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
              data-testid="theme-toggle-btn"
              aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4D1C7] bg-white px-2.5 text-xs font-semibold hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-[#DFBE70]" /> : <Moon className="h-3.5 w-3.5 text-[#C8A24A]" />}
              <span className="hidden sm:inline">{theme === 'dark' ? t.themeLight : t.themeDark}</span>
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {authUser.roleCode !== 'owner' && (
            <div
              role="status"
              className="mb-4 flex items-center gap-2 rounded-lg border border-[#D4D1C7] bg-white px-3.5 py-2.5 text-xs font-medium text-[#374151] dark:border-[#242934] dark:bg-[#181B22] dark:text-[#D1D5DB]"
              dir="rtl"
            >
              <Activity className="h-3.5 w-3.5 shrink-0 text-[#C8A24A]" />
              <span>
                تنبيه: يتم تسجيل نشاطك داخل هذا التطبيق فقط (تسجيل الدخول، مدة الاستخدام، وإجراءات التجار) لأغراض المتابعة الإدارية. لا يتم تسجيل كلمات المرور أو محتوى الرسائل أو أي نشاط خارج التطبيق.
              </span>
            </div>
          )}
          {effectiveTab === 'bi' && (
            <BiDashboardTab
              lang={lang}
              isOwner={authUser.roleCode === 'owner'}
              onNavigate={selectTab}
              onDataChanged={() => void refreshBadge()}
            />
          )}
          {effectiveTab === 'intake' && <LeadIntakeTab lang={lang} onNavigate={selectTab} />}
          {effectiveTab === 'academy' && <SalesAcademyTab lang={lang} />}
          {effectiveTab === 'brandkit' && <BrandKitTab lang={lang} />}
          {effectiveTab === 'merchants' && <MerchantsTab lang={lang} onChanged={() => void refreshBadge()} />}
          {effectiveTab === 'my_merchants' && authUser.roleCode === 'owner' && (
            <OwnerMerchantsTab lang={lang} />
          )}
          {effectiveTab === 'crm' && <CrmPipelineTab lang={lang} onChanged={() => void refreshBadge()} />}
          {effectiveTab === 'discovery' && <DiscoveryTab lang={lang} onChanged={() => void refreshBadge()} />}
          {effectiveTab === 'assistant' && <AssistantTab lang={lang} />}
          {effectiveTab === 'marketing' && <MarketingTab lang={lang} />}
          {effectiveTab === 'onboarding' && <OnboardingTab lang={lang} onChanged={() => void refreshBadge()} />}
          {effectiveTab === 'commissions' && authUser.roleCode === 'owner' && (
            <CommissionsTab lang={lang} onChanged={() => void refreshBadge()} />
          )}
          {effectiveTab === 'map' && <UaeMapTab lang={lang} />}
          {effectiveTab === 'team' && canManageTeam && (
            <TeamAccessTab lang={lang} onPreviewPublicSite={() => setPreviewPublicSite(true)} />
          )}
          {effectiveTab === 'team_activity' && authUser.roleCode === 'owner' && (
            <TeamActivityTab lang={lang} />
          )}
          {effectiveTab === 'settings' && (
            <NotificationsSettingsTab
              lang={lang}
              isOwner={authUser.roleCode === 'owner'}
              onReadAll={() => void refreshBadge()}
            />
          )}

          {/* Preserved Legacy Delivery Operations & Financial Control Calculator */}
          {effectiveTab === 'calculator' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2 border-b border-[#E5E3DD] pb-4 dark:border-[#242934]">
                {(
                  [
                    ['operations', t.navOperations],
                    ['overview', t.navOverview],
                    ['pricing_tools', lang === 'ar' ? 'الأسعار والأدوات التشغيلية' : 'Rates & Operations Tools'],
                    ['invariants', t.navInvariants],
                    ...(canReadReports ? [['artifacts', t.navArtifacts] as const] : []),
                  ] as ReadonlyArray<readonly [CalcSubTab, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectCalcSubTab(key)}
                    className={`min-h-[38px] whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                      calcSubTab === key
                        ? 'bg-[#111318] text-[#DFBE70]'
                        : 'border border-[#D4D1C7] bg-white text-[#111318] hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22] dark:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {calcSubTab === 'operations' && <OperationsTab lang={lang} user={authUser} />}
              {calcSubTab === 'overview' && <OverviewTab lang={lang} />}
              {calcSubTab === 'pricing_tools' && <PricingToolsTab lang={lang} />}
              {calcSubTab === 'invariants' && <InvariantsLabTab lang={lang} />}
              {calcSubTab === 'artifacts' && canReadReports && (
                <div className="space-y-12">
                  <ArchitectureTab lang={lang} />
                  <ArtifactsTab lang={lang} />
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
