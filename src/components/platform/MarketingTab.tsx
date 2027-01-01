import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  MessageCircle,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { trackActivityEvent } from '../../lib/activity-tracker';
import {
  OUTREACH_TONES,
  normalizeUaePhone,
  renderOutreachTemplate,
  type OutreachTone,
} from '../../lib/merchant-utils';
import type { Lang } from '../../i18n';
import type { MerchantRow } from './types';

interface MarketingMessage {
  id: string;
  merchant_name: string;
  channel: string;
  language: string;
  tone: string;
  rendered_subject: string | null;
  rendered_body: string;
  recipient_value: string;
  approval_status: string;
  send_status: string;
  is_suppressed: boolean;
}

interface SuppressionRow {
  id: string;
  contact_value: string;
  channel: string;
  reason: string;
  created_at: string;
}

export function MarketingTab({ lang }: { lang: Lang }) {
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [messages, setMessages] = useState<MarketingMessage[]>([]);
  const [suppressions, setSuppressions] = useState<SuppressionRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [merchantSearch, setMerchantSearch] = useState('');
  const [channel, setChannel] = useState<'whatsapp_manual' | 'sms' | 'email' | 'social'>('whatsapp_manual');
  const [msgLang, setMsgLang] = useState<'ar' | 'en' | 'bi'>('ar');
  const [tone, setTone] = useState<OutreachTone>('short_whatsapp');
  const [campaignName, setCampaignName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supReason, setSupReason] = useState('Requested opt-out');
  const [queueFilter, setQueueFilter] = useState<'all' | 'pending_review' | 'approved'>('all');
  const [copiedPreview, setCopiedPreview] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAr = lang === 'ar';

  async function loadAll() {
    setError(null);
    try {
      const [mRes, mkRes] = await Promise.all([
        apiFetch('/api/merchants', { lang }),
        apiFetch('/api/marketing', { lang }),
      ]);
      const mJson = await parseJsonSafe<{ merchants: MerchantRow[] }>(mRes, lang);
      const mkJson = await parseJsonSafe<{ messages: MarketingMessage[]; suppressions: SuppressionRow[] }>(mkRes, lang);
      setMerchants(mJson.merchants ?? []);
      setMessages(mkJson.messages ?? []);
      setSuppressions(mkJson.suppressions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load marketing data');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const eligibleMerchants = useMemo(() => {
    const q = merchantSearch.trim().toLowerCase();
    return merchants.filter((m) => {
      if (m.is_suppressed || !(m.phone_e164 || m.email)) return false;
      if (!q) return true;
      return [m.name, m.emirate, m.category, m.phone_e164, m.email].some((v) =>
        String(v ?? '').toLowerCase().includes(q),
      );
    });
  }, [merchants, merchantSearch]);

  const filteredMessages = useMemo(() => {
    if (queueFilter === 'all') return messages;
    return messages.filter((m) => m.approval_status === queueFilter);
  }, [messages, queueFilter]);

  const previewMerchant = merchants.find((m) => selectedIds.includes(m.id)) ?? eligibleMerchants[0] ?? merchants[0];
  const livePreview = renderOutreachTemplate({
    tone,
    language: msgLang,
    merchantName: previewMerchant?.name ?? (isAr ? 'متجر العطور' : 'Sample Store'),
    city: previewMerchant?.emirate ?? 'Dubai',
  });

  function handleCopyPreview() {
    void navigator.clipboard?.writeText(livePreview.body).then(() => {
      setCopiedPreview(true);
      setTimeout(() => setCopiedPreview(false), 1600);
    });
  }

  function handleSelectVisible() {
    const visibleIds = eligibleMerchants.slice(0, 60).map((m) => m.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  }

  async function handleGenerateDrafts() {
    if (selectedIds.length === 0) {
      setError(isAr ? 'اختر تاجراً واحداً على الأقل.' : 'Select at least one merchant.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/marketing/drafts', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignName: campaignName || undefined,
          channel,
          language: msgLang,
          tone,
          merchantIds: selectedIds,
        }),
      });
      const json = await parseJsonSafe<{ createdCount: number; blockedCount: number }>(res, lang);
      setNotice(
        isAr
          ? `تم إنشاء ${json.createdCount} مسودة للمراجعة (تم حجب ${json.blockedCount} بسبب قائمة إلغاء الاشتراك).`
          : `Created ${json.createdCount} drafts for manual review (${json.blockedCount} blocked by suppression list).`,
      );
      setSelectedIds([]);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create drafts');
    }
  }

  async function handleUpdateMsg(id: string, patch: { approvalStatus?: 'approved' | 'rejected'; sendStatus?: 'opened_manual' | 'sent' | 'skipped' }) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/marketing/messages/${id}`, {
        method: 'PATCH',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      await parseJsonSafe(res, lang);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function handleAddSuppression(e: React.FormEvent) {
    e.preventDefault();
    if (!supContact.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/marketing/suppressions', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactValue: supContact, channel: 'all', reason: supReason }),
      });
      await parseJsonSafe(res, lang);
      setSupContact('');
      setNotice(isAr ? 'تمت إضافة جهة الاتصال لقائمة إلغاء الاشتراك.' : 'Added to suppression list.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression failed');
    }
  }

  const pendingCount = messages.filter((m) => m.approval_status === 'pending_review').length;
  const approvedCount = messages.filter((m) => m.approval_status === 'approved').length;

  return (
    <div className="space-y-6">
      {/* Compliance Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#179A4B]/30 bg-[#179A4B]/8 p-4 text-xs leading-relaxed text-[#146B37] dark:text-[#A3F0C2]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {isAr
            ? 'الالتزام والخصوصية: لا يقوم النظام بالإرسال العشوائي التلقائي عبر واتساب غير الرسمي. كل رسالة تمر ببوابة المراجعة والموافقة اليدوية وفحص قائمة إلغاء الاشتراك ثم تُفتح يدوياً عبر رابط wa.me أو sms: أو mailto: الرسمي.'
            : 'Compliance first: No unofficial bulk WhatsApp automation. Every message requires manual review/approval, checks the opt-out suppression list, and opens via official wa.me / sms: / mailto: click-to-contact links.'}
        </span>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#C81D25] bg-[#C81D25]/10 px-4 py-2.5 text-xs font-semibold text-[#8C1118] dark:text-[#FF9DA2]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#179A4B] bg-[#179A4B]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Composer */}
        <section className="space-y-5 rounded-2xl border border-[#E4E7EC] bg-white p-5 dark:border-[#232733] dark:bg-[#12151C] sm:p-6 lg:col-span-7">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#14171D] dark:text-white">
              {isAr ? 'إنشاء رسائل وقوالب تسويق مخصصة' : 'Personalized Outreach Composer'}
            </h2>
            <p className="text-xs text-[#667085] dark:text-[#98A2B3]">
              {isAr
                ? 'اختر القالب المناسب والقناة واللغة، ثم حدد التجار لتوليد مسودات جاهزة للموافقة.'
                : 'Choose a template, channel, and language, then select merchants to generate ready-to-approve drafts.'}
            </p>
          </div>

          {/* Visual Template Picker Grid */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#344054] dark:text-[#CBD5E1]">
              {isAr ? 'قالب الرسالة' : 'Message Template'}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {OUTREACH_TONES.map((t) => {
                const active = tone === t.code;
                return (
                  <button
                    key={t.code}
                    type="button"
                    onClick={() => setTone(t.code)}
                    className={`rounded-xl border px-3 py-2.5 text-start text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#C81D25] bg-[#C81D25]/8 text-[#C81D25] dark:border-[#F05259] dark:bg-[#C81D25]/15 dark:text-[#FF9DA2]'
                        : 'border-[#E4E7EC] bg-[#F7F8FA] text-[#344054] hover:border-[#C81D25]/50 dark:border-[#232733] dark:bg-[#0B0D12] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {isAr ? t.labelAr : t.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Channel / Language / Campaign */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as typeof channel)}
              className="min-h-[40px] rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] px-3 text-xs focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242] dark:bg-[#0B0D12]"
            >
              <option value="whatsapp_manual">WhatsApp (wa.me)</option>
              <option value="sms">SMS</option>
              <option value="email">Email</option>
              <option value="social">Social Copy</option>
            </select>
            <select
              value={msgLang}
              onChange={(e) => setMsgLang(e.target.value as typeof msgLang)}
              className="min-h-[40px] rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] px-3 text-xs focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242] dark:bg-[#0B0D12]"
            >
              <option value="ar">العربية</option>
              <option value="en">English</option>
              <option value="bi">{isAr ? 'ثنائي اللغة' : 'Bilingual'}</option>
            </select>
            <input
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder={isAr ? 'اسم الحملة (اختياري)' : 'Campaign name (optional)'}
              className="min-h-[40px] rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] px-3 text-xs focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242] dark:bg-[#0B0D12]"
            />
          </div>

          {/* Live Template Preview with Copy Button */}
          <div className="rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] p-4 dark:border-[#232733] dark:bg-[#0B0D12]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#667085] dark:text-[#98A2B3]">
                {isAr ? 'معاينة حية للقالب:' : 'Live Template Preview:'}
              </span>
              <button
                type="button"
                onClick={handleCopyPreview}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#344054] transition-colors hover:bg-[#EAECF0] dark:text-[#CBD5E1] dark:hover:bg-[#1F2430]"
              >
                {copiedPreview ? <Check className="h-3.5 w-3.5 text-[#179A4B]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedPreview ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ النص' : 'Copy')}</span>
              </button>
            </div>
            <div className="whitespace-pre-line text-xs leading-relaxed text-[#14171D] dark:text-[#E5E7EB]">
              {livePreview.body}
            </div>
          </div>

          {/* Searchable Merchant Recipient List */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
                <input
                  type="search"
                  value={merchantSearch}
                  onChange={(e) => setMerchantSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث باسم التاجر أو الإمارة...' : 'Filter merchants...'}
                  className="min-h-[36px] w-full rounded-lg border border-[#D0D5DD] bg-[#F9FAFB] pe-3 ps-8 text-xs focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242] dark:bg-[#0B0D12]"
                />
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button type="button" onClick={handleSelectVisible} className="font-semibold text-[#C81D25] hover:underline dark:text-[#F05259]">
                  {isAr ? 'تحديد الظاهر' : 'Select visible'}
                </button>
                <span className="text-[#D0D5DD]">·</span>
                <button type="button" onClick={() => setSelectedIds([])} className="font-medium text-[#667085] hover:text-[#14171D] dark:hover:text-white">
                  {isAr ? 'مسح' : 'Clear'}
                </button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto rounded-xl border border-[#E4E7EC] dark:border-[#232733]">
              {eligibleMerchants.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#667085] dark:text-[#98A2B3]">
                  {isAr
                    ? 'لا يوجد تجار مؤهلون للتواصل حالياً.'
                    : 'No eligible merchants available for outreach.'}
                </div>
              ) : (
                eligibleMerchants.slice(0, 60).map((m) => {
                  const checked = selectedIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex cursor-pointer items-center gap-2.5 border-b border-[#EAECF0] px-3.5 py-2.5 text-xs last:border-b-0 transition-colors hover:bg-[#F9FAFB] dark:border-[#1F2430] dark:hover:bg-[#191D27] ${
                        checked ? 'bg-[#C81D25]/6 dark:bg-[#C81D25]/12' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) => (checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]))
                        }
                        className="h-4 w-4 accent-[#C81D25]"
                      />
                      <span className="flex-1 font-medium text-[#14171D] dark:text-white">{m.name}</span>
                      <span className="hidden text-[11px] text-[#667085] sm:inline">{m.emirate}</span>
                      <span className="font-code text-[11px] text-[#667085]" dir="ltr">{m.phone_e164 ?? m.email}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateDrafts()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C81D25] text-xs font-bold text-white transition-colors hover:bg-[#A9161D]"
          >
            <Send className="h-4 w-4" />
            <span>
              {isAr
                ? `توليد مسودات المراجعة (${selectedIds.length} محدد)`
                : `Generate Review Drafts (${selectedIds.length} selected)`}
            </span>
          </button>
        </section>

        {/* Suppression / Opt-Out List */}
        <section className="space-y-4 rounded-2xl border border-[#E4E7EC] bg-white p-5 dark:border-[#232733] dark:bg-[#12151C] sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Ban className="h-4 w-4 text-[#C81D25]" />
            <h3 className="text-sm font-bold text-[#14171D] dark:text-white">
              {isAr ? 'قائمة إلغاء الاشتراك والحجب (Opt-Out)' : 'Suppression / Opt-Out List'}
            </h3>
          </div>
          <p className="text-xs text-[#667085] dark:text-[#98A2B3]">
            {isAr
              ? 'أي رقم أو بريد مضاف هنا يُحجب تلقائياً من جميع المسودات المستقبلية.'
              : 'Any phone or email added here is automatically blocked from future campaign drafts.'}
          </p>
          <form onSubmit={handleAddSuppression} className="space-y-2.5">
            <input
              required
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              dir="ltr"
              placeholder="+9715XXXXXXXX or email@domain.com"
              className="font-code min-h-[40px] w-full rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] px-3 text-xs focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242] dark:bg-[#0B0D12]"
            />
            <input
              value={supReason}
              onChange={(e) => setSupReason(e.target.value)}
              placeholder={isAr ? 'سبب الإيقاف' : 'Opt-out reason'}
              className="min-h-[38px] w-full rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] px-3 text-xs focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242] dark:bg-[#0B0D12]"
            />
            <button
              type="submit"
              className="min-h-[40px] w-full rounded-xl bg-[#0B192C] text-xs font-bold text-white transition-colors hover:bg-[#1E293B] dark:bg-[#2C3242] dark:hover:bg-[#3A4256]"
            >
              {isAr ? 'إضافة لقائمة الحجب' : 'Add to Suppression List'}
            </button>
          </form>
          <div className="max-h-60 divide-y divide-[#EAECF0] overflow-y-auto text-xs dark:divide-[#1F2430]">
            {suppressions.length === 0 ? (
              <p className="py-8 text-center text-[#667085] dark:text-[#98A2B3]">
                {isAr ? 'لا توجد جهات محجوبة حالياً.' : 'No suppressed contacts.'}
              </p>
            ) : (
              suppressions.map((s) => (
                <div key={s.id} className="py-2.5">
                  <div className="font-code font-semibold text-[#14171D] dark:text-white" dir="ltr">{s.contact_value}</div>
                  <div className="text-[11px] text-[#667085]">{s.channel} · {s.reason}</div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Approval & Manual Send Queue */}
      <section className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232733] dark:bg-[#12151C]">
        <div className="flex flex-col gap-3 border-b border-[#E4E7EC] px-5 py-4 dark:border-[#232733] sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm font-bold text-[#14171D] dark:text-white">
            {isAr ? `بوابة الموافقة وسجل الرسائل (${messages.length})` : `Approval Queue & Audit Log (${messages.length})`}
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F2F4F7] p-1 text-xs dark:bg-[#0B0D12]">
            {[
              { id: 'all' as const, labelAr: `الكل (${messages.length})`, labelEn: `All (${messages.length})` },
              { id: 'pending_review' as const, labelAr: `قيد المراجعة (${pendingCount})`, labelEn: `Pending (${pendingCount})` },
              { id: 'approved' as const, labelAr: `معتمد (${approvedCount})`, labelEn: `Approved (${approvedCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueFilter(tab.id)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  queueFilter === tab.id
                    ? 'bg-white text-[#14171D] shadow-xs dark:bg-[#232733] dark:text-white'
                    : 'text-[#667085] hover:text-[#14171D] dark:hover:text-white'
                }`}
              >
                {isAr ? tab.labelAr : tab.labelEn}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#EAECF0] dark:divide-[#1F2430]">
          {filteredMessages.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#667085] dark:text-[#98A2B3]">
              {isAr
                ? 'لا توجد مسودات في هذا القسم حالياً. اختر قالباً وتجاراً بالأعلى لتوليد رسائل مخصصة.'
                : 'No messages in this queue yet. Select a template and merchants above to prepare personalized outreach.'}
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const wa = normalizeUaePhone(msg.recipient_value).waDigits;
              const link =
                msg.channel === 'whatsapp_manual' && wa
                  ? `https://wa.me/${wa}?text=${encodeURIComponent(msg.rendered_body)}`
                  : msg.channel === 'sms' && wa
                    ? `sms:+${wa}?body=${encodeURIComponent(msg.rendered_body)}`
                    : msg.channel === 'email' && msg.recipient_value.includes('@')
                      ? `mailto:${msg.recipient_value}?subject=${encodeURIComponent(msg.rendered_subject ?? '')}&body=${encodeURIComponent(msg.rendered_body)}`
                      : null;

              return (
                <div key={msg.id} className="flex flex-col gap-3 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-[#14171D] dark:text-white">{msg.merchant_name}</span>
                      <span className="font-code text-[#667085]" dir="ltr">{msg.recipient_value}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#344054] dark:text-[#CBD5E1]">
                        {msg.approval_status === 'approved' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#179A4B]" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-[#B45309]" />
                        )}
                        {msg.approval_status === 'approved'
                          ? isAr ? 'معتمد' : 'Approved'
                          : msg.approval_status === 'pending_review'
                            ? isAr ? 'قيد المراجعة' : 'Pending Review'
                            : msg.approval_status}
                      </span>
                      <span className="text-[11px] text-[#667085]">· {msg.send_status}</span>
                    </div>
                    <p className="max-w-3xl whitespace-pre-line text-xs leading-relaxed text-[#475467] dark:text-[#A8B1C1]">
                      {msg.rendered_body}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {msg.approval_status === 'pending_review' && (
                      <button
                        type="button"
                        onClick={() => void handleUpdateMsg(msg.id, { approvalStatus: 'approved' })}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#C81D25] dark:bg-[#2C3242] dark:hover:bg-[#C81D25]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isAr ? 'موافقة' : 'Approve'}</span>
                      </button>
                    )}
                    {msg.approval_status === 'approved' && link && (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          void handleUpdateMsg(msg.id, { sendStatus: 'opened_manual' });
                          trackActivityEvent({
                            eventType: msg.channel === 'whatsapp_manual' ? 'whatsapp_opened' : 'message_logged',
                            merchantName: msg.merchant_name,
                            channel: msg.channel,
                            page: 'marketing',
                          });
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#179A4B] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#13803E]"
                      >
                        {msg.channel === 'email' ? <Mail className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" />}
                        <span>
                          {msg.channel === 'whatsapp_manual'
                            ? isAr ? 'فتح واتساب' : 'Open WhatsApp'
                            : isAr ? 'فتح يدوياً' : 'Open Manually'}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
