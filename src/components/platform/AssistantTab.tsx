import { useState } from 'react';
import { Copy, Send, Sparkles } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { BRAND_CONFIG } from '../../config/brand';
import type { Lang } from '../../i18n';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  records?: Array<Record<string, unknown>>;
  draftOutreach?: string | null;
}

const SAMPLE_PROMPTS_AR = [
  `أعطني ملخص بيانات ${BRAND_CONFIG.nameAr} الحالية`,
  'تجار العطور والعود في قاعدة بياناتي',
  'من التجار الذين يحتاجون متابعة وتواصل؟',
  'ملخص عمولات الإحالة والتقديرات الشهرية',
  'أفضل التجار حسب عدد الطلبات',
  'ما هي أسعار التوصيل الحالية؟',
  'التجار في الشارقة',
];

const SAMPLE_PROMPTS_EN = [
  `Give me a live summary of my ${BRAND_CONFIG.nameEn} data`,
  'Find perfume and oud stores in my database',
  'Which merchants need follow-up?',
  'Estimate my monthly commission',
  'Show top merchants by recorded orders',
  'What are the current delivery prices?',
  'Find merchants in Sharjah',
];

export function AssistantTab({ lang }: { lang: Lang }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text:
        lang === 'ar'
          ? `مرحباً! أنا مساعد تطوير الأعمال لمنصة ${BRAND_CONFIG.nameAr}.\nأعمل مباشرة فوق بيانات PostgreSQL الفعلية (بدون أي مفتاح API خارجي مدفوع أو أرقام مختلقة). اختر أحد الأسئلة السريعة أدناه أو اكتب سؤالك.`
          : `Welcome! I am the ${BRAND_CONFIG.nameEn} Business Development Assistant.\nI query your live PostgreSQL database directly — zero paid external API keys, zero fabricated metrics. Try a quick prompt below or ask your own question.`,
    },
  ]);

  async function ask(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setLoading(true);
    try {
      const res = await apiFetch('/api/assistant/query', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean, lang }),
      });
      const json = await parseJsonSafe<{
        answer: string;
        records?: Array<Record<string, unknown>>;
        draftOutreach?: string | null;
      }>(res, lang);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: json.answer,
          records: json.records,
          draftOutreach: json.draftOutreach,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تنفيذ الاستعلام' : 'Query failed',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const samples = lang === 'ar' ? SAMPLE_PROMPTS_AR : SAMPLE_PROMPTS_EN;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#D4202A]" />
          <h2 className="text-sm font-bold">{lang === 'ar' ? 'استعلامات تنفيذية سريعة' : 'Quick Executive Queries'}</h2>
        </div>
        <p className="text-xs leading-relaxed text-[#6B5F5C] dark:text-[#A49B98]">
          {lang === 'ar'
            ? 'جميع الإجابات مستخرجة من الجداول الفعلية (merchants, merchant_orders, referral_commission_ledger).'
            : 'All answers are computed live from your real PostgreSQL tables with zero hallucinated stats.'}
        </p>
        <div className="space-y-2">
          {samples.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => void ask(p)}
              disabled={loading}
              className="w-full rounded-lg border border-[#E5DCD9] bg-[#F8F6F5] px-3 py-2.5 text-start text-xs font-medium transition-colors hover:border-[#D4202A] disabled:opacity-60 dark:border-[#2A2D37] dark:bg-[#0D0E12] dark:hover:border-[#E5393F]"
            >
              {p}
            </button>
          ))}
        </div>
      </section>

      <section className="flex min-h-[540px] flex-col rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-8">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`rounded-xl border p-4 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'ms-8 border-[#D4202A]/35 bg-[#D4202A]/8 text-[#231F20] dark:bg-[#E5393F]/15 dark:text-[#F4F1EF]'
                  : 'me-4 border-[#E5DCD9] bg-[#F8F6F5] text-[#231F20] dark:border-[#2A2D37] dark:bg-[#0D0E12] dark:text-[#F4F1EF]'
              }`}
            >
              <div className="whitespace-pre-line">{msg.text}</div>

              {msg.records && msg.records.length > 0 && (
                <div className="mt-3 overflow-x-auto rounded-lg border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
                  <table className="w-full text-[11px]">
                    <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
                      {msg.records.slice(0, 10).map((r, ri) => (
                        <tr key={ri}>
                          <td className="px-3 py-1.5 font-semibold">{String(r.name ?? '—')}</td>
                          <td className="px-3 py-1.5 text-[#6B5F5C] dark:text-[#A49B98]">{String(r.emirate ?? r.category ?? '')}</td>
                          <td className="font-code px-3 py-1.5 text-end" dir="ltr">
                            {String(r.phone_e164 ?? (r.total_orders != null ? `${r.total_orders} orders` : r.pipeline_stage ?? ''))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {msg.draftOutreach && (
                <div className="mt-3 rounded-lg border border-[#1FA855]/35 bg-[#1FA855]/8 p-3">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#146B37] dark:text-[#6EE7A0]">
                    <span>{lang === 'ar' ? 'مسودة رسالة تواصل مقترحة' : 'Suggested Outreach Draft'}</span>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(msg.draftOutreach ?? '')}
                      className="inline-flex items-center gap-1 hover:underline"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="whitespace-pre-line text-[11px]">{msg.draftOutreach}</div>
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="text-xs text-[#8E8683]">{lang === 'ar' ? 'جاري البحث في قاعدة البيانات...' : 'Querying PostgreSQL...'}</div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          className="flex items-center gap-2 border-t border-[#E5DCD9] p-4 dark:border-[#2A2D37]"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={lang === 'ar' ? 'اسأل عن تجارك، العمولات، أو المتابعات...' : 'Ask about your merchants, commissions, or follow-ups...'}
            className="min-h-[42px] flex-1 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs focus:border-[#D4202A] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12]"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#111318] px-4 text-xs font-bold text-[#DFBE70] hover:bg-[#242934] disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'إرسال' : 'Ask'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
