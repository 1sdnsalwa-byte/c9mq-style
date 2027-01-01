import { useEffect, useState } from 'react';
import { GripVertical, MessageCircle, RefreshCw } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { trackActivityEvent } from '../../lib/activity-tracker';
import { PIPELINE_STAGES, normalizeUaePhone, type PipelineStage } from '../../lib/merchant-utils';
import type { Lang } from '../../i18n';
import type { MerchantRow } from './types';

interface CrmPipelineTabProps {
  lang: Lang;
  onChanged?: () => void;
}

export function CrmPipelineTab({ lang, onChanged }: CrmPipelineTabProps) {
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadPipeline() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/merchants', { lang });
      const json = await parseJsonSafe<{ merchants: MerchantRow[] }>(res, lang);
      setMerchants(json.merchants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pipeline');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPipeline();
  }, []);

  async function moveMerchantToStage(merchantId: string, stage: PipelineStage) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/merchants/${merchantId}`, {
        method: 'PATCH',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipelineStage: stage }),
      });
      await parseJsonSafe(res, lang);
      setMerchants((prev) => prev.map((m) => (m.id === merchantId ? { ...m, pipeline_stage: stage } : m)));
      const label = PIPELINE_STAGES.find((s) => s.code === stage);
      setNotice(
        lang === 'ar'
          ? `تم نقل التاجر إلى مرحلة "${label?.labelAr ?? stage}" (مع تفعيل أتمتة المهام والتأهيل عند الحاجة).`
          : `Moved merchant to "${label?.labelEn ?? stage}" (workflow triggers applied automatically).`,
      );
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stage move failed');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DCD9] bg-white px-4 py-3 dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div>
          <h2 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
            {lang === 'ar' ? 'لوحة مبيعات CRM المرئية (12 مرحلة)' : 'Visual 12-Stage Sales Pipeline (Drag & Drop)'}
          </h2>
          <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
            {lang === 'ar'
              ? 'اسحب أي بطاقة تاجر لإسقاطها في المرحلة التالية. عند النقل إلى "مهتم" تُنشأ مهمة متابعة وسجل تأهيل تلقائياً.'
              : 'Drag any merchant card across stages. Moving to "Interested" auto-creates a follow-up task and onboarding record.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPipeline()}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCD2CE] px-3 text-xs font-semibold hover:border-[#D4202A] dark:border-[#343846]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {error && <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">{error}</div>}
      {notice && <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">{notice}</div>}

      <div className="overflow-x-auto pb-3">
        <div className="flex min-w-max gap-3">
          {PIPELINE_STAGES.map((stage) => {
            const items = merchants.filter((m) => m.pipeline_stage === stage.code);
            return (
              <div
                key={stage.code}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggingId) {
                    void moveMerchantToStage(draggingId, stage.code);
                    setDraggingId(null);
                  }
                }}
                className="flex w-[250px] shrink-0 flex-col rounded-xl border border-[#E5DCD9] bg-[#F8F6F5] dark:border-[#2A2D37] dark:bg-[#111319]"
              >
                <div className="flex items-center justify-between border-b border-[#E5DCD9] px-3 py-2.5 dark:border-[#2A2D37]">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
                    <span className="text-xs font-bold text-[#231F20] dark:text-[#F4F1EF]">
                      {lang === 'ar' ? stage.labelAr : stage.labelEn}
                    </span>
                  </div>
                  <span className="font-num text-xs font-semibold text-[#6B5F5C] dark:text-[#A49B98]">{items.length}</span>
                </div>
                <div className="max-h-[540px] flex-1 space-y-2 overflow-y-auto p-2.5">
                  {items.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-[#8E8683]">
                      {lang === 'ar' ? 'أفلت البطاقة هنا' : 'Drop card here'}
                    </div>
                  ) : (
                    items.slice(0, 60).map((m) => {
                      const wa = normalizeUaePhone(m.phone_e164 ?? m.phone_raw).waDigits;
                      return (
                        <div
                          key={m.id}
                          draggable
                          onDragStart={() => setDraggingId(m.id)}
                          className="cursor-grab rounded-lg border border-[#E5DCD9] bg-white p-2.5 transition-colors hover:border-[#D4202A] active:cursor-grabbing dark:border-[#2A2D37] dark:bg-[#191C25]"
                        >
                          <div className="flex items-start gap-1.5">
                            <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8E8683]" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-bold text-[#231F20] dark:text-[#F4F1EF]">{m.name}</div>
                              <div className="mt-0.5 text-[11px] text-[#6B5F5C] dark:text-[#A49B98]">
                                {m.emirate} · {m.category}
                              </div>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[11px]">
                            <span className="font-code text-[#7A6F6B] dark:text-[#8E8683]" dir="ltr">
                              {m.phone_e164 ?? '—'}
                            </span>
                            {wa && !m.is_suppressed && (
                              <a
                                href={`https://wa.me/${wa}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={lang === 'ar' ? 'فتح واتساب' : 'Open WhatsApp'}
                                title={lang === 'ar' ? 'فتح واتساب' : 'Open WhatsApp'}
                                onClick={() =>
                                  trackActivityEvent({
                                    eventType: 'whatsapp_opened',
                                    merchantId: m.id,
                                    merchantName: m.name,
                                    channel: 'whatsapp',
                                    page: 'crm',
                                  })
                                }
                                className="text-[#1FA855] hover:underline"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
