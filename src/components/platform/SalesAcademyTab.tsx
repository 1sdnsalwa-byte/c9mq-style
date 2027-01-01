import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  MessageSquareText,
  Printer,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Lang } from '../../i18n';
import { BRAND_CONFIG } from '../../config/brand';
import {
  DAILY_ROUTINE,
  OBJECTION_HANDLING_9,
  ROLE_PLAY_EXERCISES,
  SALES_SCRIPTS_14,
  SEVEN_DAY_TRAINING,
  THIRTY_DAY_PLAN,
  TRAINING_MANUAL_SECTIONS,
} from '../../lib/sales-academy-data';

interface Props {
  lang: Lang;
}

type SubView = 'manual' | 'scripts' | 'objections' | 'routine';
type ScriptDialect = 'emirati' | 'msa' | 'en';
type ScriptFilter = 'all' | 'intro' | 'sector' | 'followup' | 'question' | 'closing';

const CHECKLIST_STORAGE_KEY = 'platform_seven_day_training_done_v1';

export function SalesAcademyTab({ lang }: Props) {
  const [subView, setSubView] = useState<SubView>('scripts');
  const [dialect, setDialect] = useState<ScriptDialect>(lang === 'ar' ? 'emirati' : 'en');
  const [filter, setFilter] = useState<ScriptFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [completedDays, setCompletedDays] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'number') : [];
    } catch {
      return [];
    }
  });

  // End-of-day quick report state (sales activity counts only — zero financials!)
  const [eod, setEod] = useState({
    repName: '',
    researched: '15',
    newLeads: '12',
    conversations: '6',
    interested: '3',
    sentToOwner: '2',
    notes: '',
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(completedDays));
    } catch {
      // ignore storage errors
    }
  }, [completedDays]);

  function copyText(id: string, text: string) {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  }

  function toggleDay(day: number) {
    setCompletedDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  const filteredScripts = filter === 'all' ? SALES_SCRIPTS_14 : SALES_SCRIPTS_14.filter((s) => s.category === filter);

  const eodReportText =
    lang === 'ar'
      ? `تقرير نهاية اليوم — استقطاب التجار (${BRAND_CONFIG.nameAr})\nالمندوبة: ${eod.repName || '—'}\nالتاريخ: ${new Date().toISOString().slice(0, 10)}\n• متاجر تم بحثها: ${eod.researched}\n• عملاء جدد مضافون: ${eod.newLeads}\n• محادثات ناجحة: ${eod.conversations}\n• تجار مهتمون: ${eod.interested}\n• إحالات أُرسلت للمالك: ${eod.sentToOwner}\n• ملاحظات/اعتراضات متكررة: ${eod.notes || 'لا توجد'}`
      : `Daily Sales Acquisition Report — ${BRAND_CONFIG.nameEn}\nRep: ${eod.repName || '—'}\nDate: ${new Date().toISOString().slice(0, 10)}\n• Businesses researched: ${eod.researched}\n• New leads logged: ${eod.newLeads}\n• Successful conversations: ${eod.conversations}\n• Interested merchants: ${eod.interested}\n• Handed over to owner: ${eod.sentToOwner}\n• Key notes/objections: ${eod.notes || 'None'}`;

  const tabs: ReadonlyArray<{ key: SubView; label: string; icon: typeof BookOpen }> = [
    { key: 'scripts', label: lang === 'ar' ? '14 سيناريو جاهز' : '14 Sales Scripts', icon: MessageSquareText },
    { key: 'objections', label: lang === 'ar' ? 'معالجة الاعتراضات (9)' : '9 Objections Guide', icon: ShieldAlert },
    { key: 'manual', label: lang === 'ar' ? 'دليل التدريب + 7 أيام' : 'Training & 7-Day Plan', icon: BookOpen },
    { key: 'routine', label: lang === 'ar' ? 'الروتين اليومي وخطة 30 يوماً' : 'Daily Routine & 30-Day Plan', icon: Clock },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#1D6CF2]/25 bg-[#0B1F3A] p-6 text-white">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-1.5">
            <div className="text-xs font-semibold text-[#F97316]">
              {lang === 'ar'
                ? 'أكاديمية المبيعات عن بُعد · بدون حسابات أو عمولات'
                : 'Remote Sales Enablement · Zero Financial Complexity'}
            </div>
            <h2 className="text-xl font-extrabold lg:text-2xl">
              {lang === 'ar'
                ? 'تدريب المندوبات، سيناريوهات التواصل، ودليل معالجة الاعتراضات'
                : 'Representative Training, Ready Scripts & Objection Playbook'}
            </h2>
            <p className="text-xs leading-relaxed text-white/80">
              {lang === 'ar'
                ? 'مصمّم خصيصاً لتدريب مندوبة المبيعات عن بُعد (مقيمة في أبوظبي — دارجة مغربية + لهجة إماراتية/خليجية + إنجليزية) ولإضافة مندوبات جدد بسهولة دون أي وعود غير مؤكدة.'
                : 'Built to onboard remote UAE sales reps fast — featuring Emirati/Gulf Arabic, Professional Arabic, Moroccan delivery tips, and English scripts without unsupported promises.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-2 self-start rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 print:hidden"
          >
            <Printer className="h-4 w-4" />
            <span>{lang === 'ar' ? 'طباعة الدليل' : 'Print Guide'}</span>
          </button>
        </div>
      </section>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DCD9] pb-3 dark:border-[#2A2D37] print:hidden">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = subView === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubView(tab.key)}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#1D6CF2]'
                  : 'border border-[#DCD2CE] bg-white text-[#4A413E] hover:border-[#1D6CF2] dark:border-[#343846] dark:bg-[#15171E] dark:text-[#CFC8C5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. 14 Ready-to-Use Scripts */}
      {subView === 'scripts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DCD9] bg-white p-3.5 dark:border-[#2A2D37] dark:bg-[#15171E] print:hidden">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', lang === 'ar' ? 'الكل (14)' : 'All (14)'],
                  ['intro', lang === 'ar' ? 'الافتتاح' : 'Intro'],
                  ['sector', lang === 'ar' ? 'حسب القطاع' : 'By Sector'],
                  ['followup', lang === 'ar' ? 'المتابعة' : 'Follow-Up'],
                  ['question', lang === 'ar' ? 'الرد على الأسئلة' : 'Questions'],
                  ['closing', lang === 'ar' ? 'الإغلاق' : 'Closing'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    filter === k
                      ? 'bg-[#F97316] text-white'
                      : 'bg-[#F5F0EE] text-[#5A4F4B] hover:bg-[#EAE1DD] dark:bg-[#1E222D] dark:text-[#C5BEBB]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#F5F0EE] p-1 dark:bg-[#0D0E12]">
              {(
                [
                  ['emirati', lang === 'ar' ? 'إماراتية / خليجية' : 'Emirati AR'],
                  ['msa', lang === 'ar' ? 'عربية مهنية' : 'Formal AR'],
                  ['en', 'English'],
                ] as const
              ).map(([d, lbl]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDialect(d)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    dialect === d ? 'bg-[#0B1F3A] text-white dark:bg-[#1D6CF2]' : 'text-[#5A4F4B] dark:text-[#A49B98]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredScripts.map((script) => {
              const activeText =
                dialect === 'emirati' ? script.emirati : dialect === 'msa' ? script.msa : script.en;
              const isCopied = copiedId === `${script.id}-${dialect}`;
              return (
                <article
                  key={script.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                          {lang === 'ar' ? script.titleAr : script.titleEn}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[#7A6F6B] dark:text-[#968E8B]">
                          {lang === 'ar' ? script.whenToUseAr : script.whenToUseEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(`${script.id}-${dialect}`, activeText)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#DCD2CE] px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#1D6CF2] dark:border-[#343846] print:hidden"
                      >
                        {isCopied ? <Check className="h-3.5 w-3.5 text-[#1FA855]" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                        <span>{isCopied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                      </button>
                    </div>

                    <div
                      dir={dialect === 'en' ? 'ltr' : 'rtl'}
                      className="whitespace-pre-line rounded-lg border border-[#E5DCD9] bg-[#F8F6F5] p-3.5 text-xs leading-relaxed text-[#231F20] dark:border-[#2A2D37] dark:bg-[#0D0E12] dark:text-[#EDE8E6]"
                    >
                      {activeText}
                    </div>

                    <div className="rounded-lg bg-[#1D6CF2]/8 px-3 py-2 text-[11px] leading-relaxed text-[#0B1F3A] dark:bg-[#1D6CF2]/15 dark:text-[#B9D3FF]">
                      <strong className="font-bold">
                        {lang === 'ar' ? 'توجيه للمندوبة (بالدارجة المغربية): ' : 'Coaching tip (Moroccan guidance): '}
                      </strong>
                      {script.moroccanTip}
                    </div>

                    {script.needsConfirmationNote && (
                      <div className="rounded-lg border border-[#F97316]/40 bg-[#F97316]/10 px-3 py-1.5 text-[11px] font-medium text-[#9A3412] dark:text-[#FDBA74]">
                        {script.needsConfirmationNote}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. 9 Objections Handbook */}
      {subView === 'objections' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {OBJECTION_HANDLING_9.map((obj) => (
            <article
              key={obj.id}
              className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                    {lang === 'ar' ? obj.titleAr : obj.titleEn}
                  </h3>
                  <div className="mt-1 text-xs font-semibold text-[#D4202A] dark:text-[#FF8A8E]">
                    {lang === 'ar' ? obj.quoteAr : obj.quoteEn}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(obj.id, lang === 'ar' ? obj.naturalExampleAr : obj.naturalExampleEn)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#DCD2CE] px-2.5 py-1 text-[11px] font-semibold hover:border-[#1D6CF2] dark:border-[#343846] print:hidden"
                >
                  {copiedId === obj.id ? <Check className="h-3 w-3 text-[#1FA855]" /> : <ClipboardCopy className="h-3 w-3" />}
                  <span>{lang === 'ar' ? 'نسخ الرد' : 'Copy'}</span>
                </button>
              </div>
              <dl className="space-y-2 text-xs leading-relaxed">
                <div>
                  <dt className="font-bold text-[#5A4F4B] dark:text-[#BDB4B0]">
                    {lang === 'ar' ? 'ماذا يعني التاجر فعلياً؟' : 'What they likely mean:'}
                  </dt>
                  <dd className="text-[#231F20] dark:text-[#E5DFDC]">{lang === 'ar' ? obj.hiddenMeaningAr : obj.hiddenMeaningEn}</dd>
                </div>
                <div>
                  <dt className="font-bold text-[#5A4F4B] dark:text-[#BDB4B0]">
                    {lang === 'ar' ? 'الرد المناسب:' : 'Best approach:'}
                  </dt>
                  <dd className="text-[#231F20] dark:text-[#E5DFDC]">{lang === 'ar' ? obj.responseStrategyAr : obj.responseStrategyEn}</dd>
                </div>
                <div className="rounded-lg bg-[#F8F6F5] p-3 dark:bg-[#0D0E12]">
                  <dt className="mb-1 text-[11px] font-bold text-[#1D6CF2]">
                    {lang === 'ar' ? 'مثال طبيعي للمحادثة:' : 'Natural example:'}
                  </dt>
                  <dd className="text-[#231F20] dark:text-[#F4F1EF]">{lang === 'ar' ? obj.naturalExampleAr : obj.naturalExampleEn}</dd>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg bg-[#1FA855]/10 p-2.5 text-[11px] text-[#146B37] dark:text-[#6EE7A0]">
                    <span className="font-bold">{lang === 'ar' ? 'الخطوة التالية: ' : 'Next step: '}</span>
                    {lang === 'ar' ? obj.nextActionAr : obj.nextActionEn}
                  </div>
                  <div className="rounded-lg bg-[#D4202A]/10 p-2.5 text-[11px] text-[#8F1017] dark:text-[#FF9FA2]">
                    <span className="font-bold">{lang === 'ar' ? 'قاعدة التوقف: ' : 'Stop rule: '}</span>
                    {lang === 'ar' ? obj.stopRuleAr : obj.stopRuleEn}
                  </div>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}

      {/* 3. Training Manual A-J + 7-Day Interactive Checklist + Role-Play Exercises */}
      {subView === 'manual' && (
        <div className="space-y-8">
          {/* 7-Day Program */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-bold text-[#231F20] dark:text-[#F4F1EF]">
                <CheckCircle2 className="h-5 w-5 text-[#1D6CF2]" />
                <span>{lang === 'ar' ? 'برنامج تدريب المندوبة لمدة 7 أيام (تفاعلي)' : '7-Day Remote Representative Training Plan'}</span>
              </h3>
              <span className="font-num text-xs font-bold text-[#1D6CF2]">
                {completedDays.length} / {SEVEN_DAY_TRAINING.length} {lang === 'ar' ? 'أيام مكتملة' : 'days completed'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {SEVEN_DAY_TRAINING.map((d) => {
                const done = completedDays.includes(d.day);
                return (
                  <div
                    key={d.day}
                    className={`space-y-2.5 rounded-xl border p-4 transition-colors ${
                      done
                        ? 'border-[#1FA855] bg-[#1FA855]/8 dark:bg-[#1FA855]/12'
                        : 'border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-[#231F20] dark:text-[#F4F1EF]">
                        {lang === 'ar' ? d.titleAr : d.titleEn}
                      </h4>
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() => toggleDay(d.day)}
                        aria-label={lang === 'ar' ? `إكمال اليوم ${d.day}` : `Complete day ${d.day}`}
                        className="mt-0.5 h-4 w-4 accent-[#1FA855]"
                      />
                    </div>
                    <p className="text-[11px] font-medium text-[#6B5F5C] dark:text-[#A49B98]">
                      {lang === 'ar' ? d.goalAr : d.goalEn}
                    </p>
                    <ul className="list-disc space-y-1 ps-4 text-[11px] text-[#3F3735] dark:text-[#D5CECB]">
                      {(lang === 'ar' ? d.tasksAr : d.tasksEn).map((task, idx) => (
                        <li key={idx}>{task}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Manual A-J */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#231F20] dark:text-[#F4F1EF]">
              <BookOpen className="h-5 w-5 text-[#F97316]" />
              <span>{lang === 'ar' ? 'دليل التدريب العملي (أ – ي)' : 'Practical Training Manual (A–J)'}</span>
            </h3>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {TRAINING_MANUAL_SECTIONS.map((sec) => (
                <article
                  key={sec.id}
                  className="space-y-2.5 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A] text-xs font-extrabold text-white dark:bg-[#1D6CF2]">
                      {sec.letter}
                    </span>
                    <h4 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                      {lang === 'ar' ? sec.titleAr : sec.titleEn}
                    </h4>
                  </div>
                  <p className="text-xs leading-relaxed text-[#5A4F4B] dark:text-[#B8B0AC]">
                    {lang === 'ar' ? sec.summaryAr : sec.summaryEn}
                  </p>
                  <ul className="list-disc space-y-1 ps-5 text-xs text-[#231F20] dark:text-[#E5DFDC]">
                    {(lang === 'ar' ? sec.stepsAr : sec.stepsEn).map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                  <div className="rounded-lg bg-[#F97316]/10 px-3 py-2 text-[11px] font-medium text-[#9A3412] dark:text-[#FDBA74]">
                    {lang === 'ar' ? `نصيحة عملية: ${sec.tipAr}` : `Practical tip: ${sec.tipEn}`}
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Practical Role-Play Exercises */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#231F20] dark:text-[#F4F1EF]">
              <Users className="h-5 w-5 text-[#1D6CF2]" />
              <span>{lang === 'ar' ? 'تمارين لعب الأدوار العملية' : 'Practical Role-Play Exercises'}</span>
            </h3>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {ROLE_PLAY_EXERCISES.map((rp) => (
                <article
                  key={rp.id}
                  className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]"
                >
                  <div>
                    <h4 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                      {lang === 'ar' ? rp.titleAr : rp.titleEn}
                    </h4>
                    <p className="mt-1 text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                      {lang === 'ar' ? rp.personaAr : rp.personaEn}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {rp.dialogue.map((line, i) => (
                      <div
                        key={i}
                        className={`rounded-lg p-2.5 text-xs leading-relaxed ${
                          line.speaker === 'rep'
                            ? 'bg-[#1D6CF2]/10 text-[#0B1F3A] dark:bg-[#1D6CF2]/20 dark:text-[#DCEAFF]'
                            : 'bg-[#F5F0EE] text-[#231F20] dark:bg-[#0D0E12] dark:text-[#E5DFDC]'
                        }`}
                      >
                        <strong className="me-1 font-bold">
                          {line.speaker === 'rep'
                            ? lang === 'ar' ? 'المندوبة:' : 'Rep:'
                            : lang === 'ar' ? 'التاجر:' : 'Merchant:'}
                        </strong>
                        {lang === 'ar' ? line.ar : line.en}
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[#EFE8E5] pt-2.5 text-[11px] dark:border-[#232630]">
                    <div className="mb-1 font-bold text-[#146B37] dark:text-[#6EE7A0]">
                      {lang === 'ar' ? 'معايير النجاح:' : 'Success criteria:'}
                    </div>
                    <ul className="list-disc space-y-0.5 ps-4 text-[#4A413E] dark:text-[#CFC8C5]">
                      {(lang === 'ar' ? rp.successCriteriaAr : rp.successCriteriaEn).map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 4. Daily Routine, End-of-Day Report Generator & 30-Day Acquisition Plan */}
      {subView === 'routine' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Daily Schedule */}
            <section className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-7">
              <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                {lang === 'ar' ? 'الروتين اليومي للمندوبة عن بُعد (بتوقيت الإمارات)' : 'Daily Remote Representative Routine (UAE Time)'}
              </h3>
              <div className="space-y-2.5">
                {DAILY_ROUTINE.map((slot, i) => (
                  <div
                    key={i}
                    className="flex flex-col gap-1 rounded-lg border border-[#EFE8E5] bg-[#F8F6F5] p-3 sm:flex-row sm:items-start sm:gap-4 dark:border-[#232630] dark:bg-[#0D0E12]"
                  >
                    <span className="font-num shrink-0 text-xs font-extrabold text-[#1D6CF2]" dir="ltr">
                      {slot.timeAr}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-[#231F20] dark:text-[#F4F1EF]">
                        {lang === 'ar' ? slot.titleAr : slot.titleEn}
                      </div>
                      <div className="text-[11px] text-[#6B5F5C] dark:text-[#A49B98]">
                        {lang === 'ar' ? slot.descAr : slot.descEn}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-[#0B1F3A]/8 p-3 text-[11px] leading-relaxed text-[#0B1F3A] dark:bg-[#1D6CF2]/15 dark:text-[#B9D3FF]">
                <Sparkles className="me-1 inline h-3.5 w-3.5 text-[#F97316]" />
                {lang === 'ar'
                  ? 'نحن نقيس الجودة والتحويل وليس عدد المكالمات العشوائية: (بحث ← محادثة حقيقية ← مهتم ← بيانات مكتملة ← إحالة للمالك ← مُفعّل).'
                  : 'We measure quality and conversion, not call volume alone: (Researched → Connected → Interested → Qualified → Handed Over → Activated).'}
              </div>
            </section>

            {/* Quick EOD WhatsApp Report Generator */}
            <section className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-5">
              <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
                {lang === 'ar' ? 'مولّد تقرير نهاية اليوم للمالك' : 'End-of-Day Report Builder'}
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label className="col-span-2 space-y-1">
                  <span className="font-semibold text-[#5A4F4B] dark:text-[#BDB4B0]">
                    {lang === 'ar' ? 'اسم المندوبة' : 'Representative Name'}
                  </span>
                  <input
                    type="text"
                    value={eod.repName}
                    onChange={(e) => setEod({ ...eod, repName: e.target.value })}
                    className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]"
                  />
                </label>
                {(
                  [
                    ['researched', lang === 'ar' ? 'متاجر تم بحثها' : 'Researched'],
                    ['newLeads', lang === 'ar' ? 'عملاء جدد' : 'New Leads'],
                    ['conversations', lang === 'ar' ? 'محادثات ناجحة' : 'Conversations'],
                    ['interested', lang === 'ar' ? 'تجار مهتمون' : 'Interested'],
                    ['sentToOwner', lang === 'ar' ? 'أُحيل للمالك' : 'Sent to Owner'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="space-y-1">
                    <span className="font-semibold text-[#5A4F4B] dark:text-[#BDB4B0]">{lbl}</span>
                    <input
                      type="number"
                      min="0"
                      value={eod[k]}
                      onChange={(e) => setEod({ ...eod, [k]: e.target.value })}
                      className="font-num w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]"
                    />
                  </label>
                ))}
                <label className="col-span-2 space-y-1">
                  <span className="font-semibold text-[#5A4F4B] dark:text-[#BDB4B0]">
                    {lang === 'ar' ? 'أهم الاعتراضات أو الملاحظات' : 'Key objections / notes'}
                  </span>
                  <textarea
                    rows={2}
                    value={eod.notes}
                    onChange={(e) => setEod({ ...eod, notes: e.target.value })}
                    className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => copyText('eod', eodReportText)}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-[#1FA855] px-4 text-xs font-bold text-white transition-colors hover:bg-[#198E47]"
              >
                {copiedId === 'eod' ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
                <span>
                  {copiedId === 'eod'
                    ? lang === 'ar' ? 'تم نسخ تقرير اليوم لواتساب!' : 'Copied for WhatsApp!'
                    : lang === 'ar' ? 'نسخ تقرير نهاية اليوم لإرساله للمالك' : 'Copy EOD Summary for Owner'}
                </span>
              </button>
            </section>
          </div>

          {/* 30-Day Acquisition Plan */}
          <section className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
            <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
              {lang === 'ar' ? 'خطة استقطاب التجار لمدة 30 يوماً' : '30-Day UAE Merchant Acquisition Plan'}
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {THIRTY_DAY_PLAN.map((wk, idx) => (
                <div key={idx} className="space-y-2 rounded-xl border border-[#EFE8E5] bg-[#F8F6F5] p-4 dark:border-[#232630] dark:bg-[#0D0E12]">
                  <div className="text-xs font-extrabold text-[#F97316]">{lang === 'ar' ? wk.weekAr : wk.weekEn}</div>
                  <div className="text-xs font-bold text-[#231F20] dark:text-[#F4F1EF]">{lang === 'ar' ? wk.focusAr : wk.focusEn}</div>
                  <p className="text-[11px] leading-relaxed text-[#5A4F4B] dark:text-[#B8B0AC]">
                    {lang === 'ar' ? wk.targetsAr : wk.targetsEn}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
