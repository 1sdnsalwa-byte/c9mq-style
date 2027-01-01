import { useEffect, useState } from 'react';
import { CheckSquare, Printer, Square, UserCheck } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import {
  ONBOARDING_STAGES,
  defaultOnboardingChecklist,
  type OnboardingChecklistItem,
  type OnboardingStage,
} from '../../lib/merchant-utils';
import { BRAND_CONFIG } from '../../config/brand';
import type { Lang } from '../../i18n';
import type { MerchantRow } from './types';

interface OnboardingRow {
  id: string;
  merchant_id: string;
  merchant_name: string;
  phone_e164: string | null;
  category: string;
  emirate: string;
  stage: OnboardingStage;
  legal_business_name: string | null;
  trade_license_no: string | null;
  pickup_address: string | null;
  expected_daily_volume: number | null;
  cod_settlement_bank: string | null;
  operational_notes: string;
  checklist_json: OnboardingChecklistItem[];
}

export function OnboardingTab({ lang, onChanged }: { lang: Lang; onChanged?: () => void }) {
  const [items, setItems] = useState<OnboardingRow[]>([]);
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [selectedMerchantId, setSelectedMerchantId] = useState('');
  const [activeRow, setActiveRow] = useState<OnboardingRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    try {
      const [oRes, mRes] = await Promise.all([
        apiFetch('/api/onboarding', { lang }),
        apiFetch('/api/merchants', { lang }),
      ]);
      const oJson = await parseJsonSafe<{ items: OnboardingRow[] }>(oRes, lang);
      const mJson = await parseJsonSafe<{ merchants: MerchantRow[] }>(mRes, lang);
      setItems(oJson.items ?? []);
      setMerchants(mJson.merchants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load onboarding records');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function startOnboarding() {
    if (!selectedMerchantId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/onboarding/${selectedMerchantId}`, {
        method: 'PUT',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 'docs_requested', checklist: defaultOnboardingChecklist() }),
      });
      await parseJsonSafe(res, lang);
      setSelectedMerchantId('');
      setNotice(lang === 'ar' ? 'تم بدء ملف تأهيل التاجر بنجاح.' : 'Merchant onboarding started.');
      await loadAll();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start onboarding');
    }
  }

  async function saveRow(row: OnboardingRow) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/onboarding/${row.merchant_id}`, {
        method: 'PUT',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage: row.stage,
          legalBusinessName: row.legal_business_name ?? undefined,
          tradeLicenseNo: row.trade_license_no ?? undefined,
          pickupAddress: row.pickup_address ?? undefined,
          expectedDailyVolume: row.expected_daily_volume,
          codSettlementBank: row.cod_settlement_bank ?? undefined,
          operationalNotes: row.operational_notes ?? '',
          checklist: row.checklist_json?.length ? row.checklist_json : defaultOnboardingChecklist(),
        }),
      });
      await parseJsonSafe(res, lang);
      setNotice(lang === 'ar' ? 'تم حفظ بيانات تسجيل التاجر بنجاح.' : 'Onboarding record saved.');
      await loadAll();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <UserCheck className="h-5 w-5 text-[#D4202A]" />
          <div>
            <h2 className="text-sm font-bold">{lang === 'ar' ? `تسجيل وتأهيل التجار لدى ${BRAND_CONFIG.nameAr}` : `${BRAND_CONFIG.nameEn} Merchant Onboarding`}</h2>
            <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
              {lang === 'ar' ? 'تتبع الرخصة التجارية، عنوان الاستلام، تسوية COD، وقائمة التحقق قبل التفعيل.' : 'Track trade license, pickup address, COD settlement details, and activation checklist.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={selectedMerchantId} onChange={(e) => setSelectedMerchantId(e.target.value)} className="min-h-[38px] max-w-[240px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
            <option value="">{lang === 'ar' ? 'اختر تاجراً لبدء التسجيل...' : 'Pick merchant to onboard...'}</option>
            {merchants.slice(0, 120).map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.emirate})</option>
            ))}
          </select>
          <button type="button" onClick={() => void startOnboarding()} disabled={!selectedMerchantId} className="min-h-[38px] rounded-lg bg-[#D4202A] px-4 text-xs font-bold text-white disabled:opacity-50">
            {lang === 'ar' ? 'بدء التأهيل' : 'Start Onboarding'}
          </button>
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">{error}</div>}
      {notice && <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">{notice}</div>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          {items.length === 0 ? (
            <div className="rounded-xl border border-[#E5DCD9] bg-white p-8 text-center text-xs text-[#8E8683] dark:border-[#2A2D37] dark:bg-[#15171E]">
              {lang === 'ar' ? 'لا توجد طلبات تأهيل مفتوحة بعد.' : 'No onboarding files open yet.'}
            </div>
          ) : (
            items.map((row) => {
              const list = Array.isArray(row.checklist_json) ? row.checklist_json : [];
              const done = list.filter((i) => i.done).length;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setActiveRow({ ...row, checklist_json: list.length ? list : defaultOnboardingChecklist() })}
                  className={`w-full rounded-xl border p-4 text-start transition-colors ${
                    activeRow?.id === row.id
                      ? 'border-[#D4202A] bg-[#D4202A]/5'
                      : 'border-[#E5DCD9] bg-white hover:border-[#D4202A]/50 dark:border-[#2A2D37] dark:bg-[#15171E]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{row.merchant_name}</span>
                    <span className="font-num text-[#D4202A]">{done}/{list.length || 7}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#6B5F5C] dark:text-[#A49B98]">
                    {row.emirate} · {ONBOARDING_STAGES.find((s) => s.code === row.stage)?.[lang === 'ar' ? 'labelAr' : 'labelEn'] ?? row.stage}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {activeRow ? (
            <div className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
              <div className="flex items-center justify-between border-b border-[#E5DCD9] pb-3 dark:border-[#2A2D37]">
                <div>
                  <h3 className="text-base font-bold">{activeRow.merchant_name}</h3>
                  <p className="font-code text-xs text-[#7A6F6B]" dir="ltr">{activeRow.phone_e164 ?? '—'}</p>
                </div>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD2CE] px-3 py-1.5 text-xs font-semibold dark:border-[#343846]">
                  <Printer className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'طباعة الملخص' : 'Print Summary'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="text-[#6B5F5C]">{lang === 'ar' ? 'مرحلة التسجيل' : 'Onboarding Stage'}</span>
                  <select value={activeRow.stage} onChange={(e) => setActiveRow({ ...activeRow, stage: e.target.value as OnboardingStage })} className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
                    {ONBOARDING_STAGES.map((s) => <option key={s.code} value={s.code}>{lang === 'ar' ? s.labelAr : s.labelEn}</option>)}
                  </select>
                </label>
                <label className="text-xs">
                  <span className="text-[#6B5F5C]">{lang === 'ar' ? 'رقم الرخصة التجارية' : 'Trade License No.'}</span>
                  <input value={activeRow.trade_license_no ?? ''} onChange={(e) => setActiveRow({ ...activeRow, trade_license_no: e.target.value })} className="font-code mt-1 min-h-[38px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
                </label>
                <label className="text-xs">
                  <span className="text-[#6B5F5C]">{lang === 'ar' ? 'عنوان الاستلام' : 'Pickup Address'}</span>
                  <input value={activeRow.pickup_address ?? ''} onChange={(e) => setActiveRow({ ...activeRow, pickup_address: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
                </label>
                <label className="text-xs">
                  <span className="text-[#6B5F5C]">{lang === 'ar' ? 'متوسط الطلبات اليومي المتوقع' : 'Expected Daily Volume'}</span>
                  <input type="number" min={0} value={activeRow.expected_daily_volume ?? ''} onChange={(e) => setActiveRow({ ...activeRow, expected_daily_volume: e.target.value ? Number(e.target.value) : null })} className="font-num mt-1 min-h-[38px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
                </label>
                <label className="text-xs sm:col-span-2">
                  <span className="text-[#6B5F5C]">{lang === 'ar' ? 'البنك / ملاحظة تسوية COD' : 'COD Settlement Bank / IBAN Note'}</span>
                  <input value={activeRow.cod_settlement_bank ?? ''} onChange={(e) => setActiveRow({ ...activeRow, cod_settlement_bank: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
                </label>
              </div>

              <div className="space-y-2 border-t border-[#E5DCD9] pt-3 dark:border-[#2A2D37]">
                <div className="text-xs font-bold">{lang === 'ar' ? 'قائمة التحقق من الجاهزية' : 'Readiness Checklist'}</div>
                {activeRow.checklist_json.map((chk, idx) => (
                  <button
                    key={chk.key}
                    type="button"
                    onClick={() => {
                      const next = activeRow.checklist_json.map((c, i) => (i === idx ? { ...c, done: !c.done } : c));
                      setActiveRow({ ...activeRow, checklist_json: next });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg border border-[#EFE8E5] px-3 py-2 text-start text-xs hover:border-[#D4202A] dark:border-[#232630]"
                  >
                    {chk.done ? <CheckSquare className="h-4 w-4 text-[#1FA855]" /> : <Square className="h-4 w-4 text-[#8E8683]" />}
                    <span className={chk.done ? 'line-through text-[#8E8683]' : ''}>{lang === 'ar' ? chk.labelAr : chk.labelEn}</span>
                  </button>
                ))}
              </div>

              <button type="button" onClick={() => void saveRow(activeRow)} className="min-h-[40px] w-full rounded-lg bg-[#D4202A] text-xs font-bold text-white hover:bg-[#B81922]">
                {lang === 'ar' ? 'حفظ التحديثات' : 'Save Onboarding File'}
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCD2CE] p-12 text-center text-xs text-[#8E8683] dark:border-[#343846]">
              {lang === 'ar' ? 'اختر ملف تاجر من القائمة لاستعراض وتعديل قائمة التحقق.' : 'Select a merchant onboarding file to review checklist and details.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
