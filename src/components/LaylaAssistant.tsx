import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { BRAND_CONFIG, buildWhatsappUrl } from '../config/brand';
import { LAYLA_AVATAR_IMG } from '../assets/makankAssets';
import type { Lang } from '../i18n';

interface Msg {
  from: 'layla' | 'user';
  text: string;
}

type Flow = 'idle' | 'register' | 'order';

const REGISTER_STEPS = ['businessName', 'contactPerson', 'phoneRaw', 'emirate', 'category'] as const;
const ORDER_STEPS = ['store', 'phone', 'destination', 'codAmount', 'notes'] as const;

/**
 * Layla — Marketing & Merchant Registration Manager.
 * Live-help assistant: answers merchant questions with approved prices,
 * registers merchants and order requests into the management panel.
 */
export function LaylaAssistant({ lang }: { lang: Lang }) {
  const isAr = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [flow, setFlow] = useState<Flow>('idle');
  const [step, setStep] = useState(0);
  const [data, setData] = useState<Record<string, string>>({});
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const t = (ar: string, en: string) => (isAr ? ar : en);

  useEffect(() => {
    if (open && msgs.length === 0) {
      setMsgs([
        {
          from: 'layla',
          text: t(
            'أهلاً بك في مكانك لخدمات التوصيل 🌟 أنا ليلى، مديرة التسويق وتسجيل التجار. أقدر أجاوبك عن الأسعار والدفع عند الاستلام، وأسجّل متجرك أو طلبك هنا مباشرة. كيف أقدر أساعدك؟',
            'Welcome to MAKANK Delivery Services 🌟 I am Layla, Marketing & Merchant Registration Manager. I can answer pricing and COD questions, and register your store or order right here. How can I help?',
          ),
        },
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, open]);

  function say(text: string) {
    setMsgs((m) => [...m, { from: 'layla', text }]);
  }

  function answer(qRaw: string): string {
    const q = qRaw.toLowerCase();
    const has = (...words: string[]) => words.some((w) => q.includes(w));
    if (has('سعر', 'أسعار', 'كم', 'price', 'cost', 'rate', '25', '45'))
      return t(
        'أسعارنا المعلنة: داخل الإمارات 25 درهم، المناطق الغربية 45 درهم، عُمان 60 درهم، دول مجلس التعاون 75 درهم. وتوجد عروض كمية: كلما زادت طلباتك قلّ سعر التوصيل للطلب. تحب أسجّل متجرك الآن؟',
        'Our published rates: AED 25 within the UAE, AED 45 western regions, AED 60 Oman, AED 75 GCC. Volume offers apply: more orders, lower per-order rate. Shall I register your store?',
      );
    if (has('استلام', 'كاش', 'فلوس', 'cod', 'cash', 'تحصيل', 'دفع'))
      return t(
        'نعم، يوجد دفع عند الاستلام، وفلوسك توصلك في اليوم التالي مباشرة تحويلاً إلى حسابك أو نقداً إذا فضّلت، بدون تأخير.',
        'Yes, cash on delivery is supported and your money reaches you the next day by transfer or in cash, with no delays.',
      );
    if (has('رخصة', 'ترخيص', 'licence', 'license', 'شركة', 'موثوق', 'ثقة', 'ضمان'))
      return t(
        'اطمئن: بعد تسجيلك معنا تتواصل معك الشركة مباشرة لإتمام التسجيل وترسل لك أي مستندات رسمية تحتاجها، وأنا أتابع تسجيلك خطوة بخطوة حتى يبدأ التوصيل.',
        'Rest assured: after you register with us, the company contacts you directly to complete registration and sends any official documents you need, and I follow up until delivery starts.',
      );
    if (has('مرتجع', 'رفض', 'return', 'rto'))
      return t(
        'نفهم قلقك من المرتجعات. وضّح احتياجك عند التسجيل وسنؤكد معك آلية المرتجعات المناسبة لمتجرك قبل بدء الشحن، مع متابعة دقيقة لكل طلب.',
        'We understand returns concerns. Tell us your needs at registration and we will confirm the right returns setup before shipping, with precise follow-up on every order.',
      );
    if (has('تغطية', 'مناطق', 'إمارات', 'دبي', 'أبوظبي', 'coverage', 'where', 'خليج', 'عمان', 'سعودية'))
      return t(
        'نغطي جميع إمارات الدولة السبع والمناطق الغربية، ونوصّل إلى عُمان ودول مجلس التعاون الخليجي. أين يقع متجرك؟',
        'We cover all seven UAE emirates and the western regions, plus Oman and the GCC. Where is your store located?',
      );
    if (has('تغليف', 'تتبع', 'tracking', 'pack'))
      return t(
        'نوفر تغليفاً آمناً وتتبعاً مباشراً ومتابعة دقيقة لطلبات متجرك حتى باب العميل.',
        'We provide safe packing, live tracking and precise follow-up until your customer’s door.',
      );
    if (has('كمية', 'عرض', 'خصم', 'volume', 'offer', 'discount'))
      return t(
        'توجد عروض خاصة للمتاجر ذات الطلبات الكثيرة، وكلما زاد عدد طلباتك قلّ سعر التوصيل للطلب. سجّل متجرك وعدد طلباتك وسنعرض عليك العرض المناسب.',
        'Special volume offers are available: the more orders you ship, the lower your per-order rate. Register your store and order count for your tailored offer.',
      );
    if (has('سلام', 'مرحب', 'اهلا', 'أهلا', 'hello', 'hi'))
      return t(
        'أهلاً وسهلاً بك 🌟 اسألني عن الأسعار أو الدفع عند الاستلام، أو قل «سجّل متجري» وأبدأ معك فوراً.',
        'Hello and welcome 🌟 Ask me about rates or COD, or say “register my store” and I will start right away.',
      );
    return t(
      `سؤالك وصلني، وسأرد عليك بدقة بعد التأكد حتى لا أعطيك معلومة غير مؤكدة. للرد الفوري تواصل واتساب على ${BRAND_CONFIG.whatsappDisplay}، أو اسألني عن الأسعار والدفع عند الاستلام والتسجيل.`,
      `I have your question and will confirm the exact answer rather than guess. For an instant reply, WhatsApp ${BRAND_CONFIG.whatsappDisplay}, or ask me about rates, COD and registration.`,
    );
  }

  const registerPrompts: Record<string, string> = {
    businessName: t('ممتاز! ما اسم متجرك؟', 'Great! What is your store name?'),
    contactPerson: t('وما اسم المسؤول عن المتجر؟', 'And the contact person’s name?'),
    phoneRaw: t('رقم هاتفك / واتساب للتواصل؟', 'Your phone / WhatsApp number?'),
    emirate: t('في أي إمارة يقع متجرك؟', 'Which emirate is your store in?'),
    category: t('ما نشاط متجرك؟ (عبايات، عطور، تجميل، إلكترونيات...)', 'What does your store sell? (abayas, perfumes, beauty, electronics...)'),
  };
  const orderPrompts: Record<string, string> = {
    store: t('حاضر، أسجّل طلبك. ما اسم متجرك؟', 'Sure, let’s record your order. Your store name?'),
    phone: t('رقم هاتفك / واتساب؟', 'Your phone / WhatsApp?'),
    destination: t('إلى أي إمارة أو منطقة التوصيل؟', 'Delivery to which emirate or area?'),
    codAmount: t('كم مبلغ الدفع عند الاستلام؟ (اكتب 0 إن كان مدفوعاً)', 'Cash-on-delivery amount? (0 if prepaid)'),
    notes: t('أي ملاحظات عن الطلب؟ (المنتج، العنوان، الوقت المناسب)', 'Any order notes? (product, address, preferred time)'),
  };

  async function submitRegister(d: Record<string, string>) {
    setBusy(true);
    try {
      const res = await fetch('/api/public/merchant-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: d.businessName,
          contactPerson: d.contactPerson,
          phoneRaw: d.phoneRaw,
          category: d.category,
          emirate: d.emirate,
          consentAccepted: true,
          codRequired: true,
          returnsRequired: true,
          notes: t('سجّل عبر مساعدة ليلى في الموقع — التسجيل مع الأستاذ محمود صابر', 'Registered via Layla assistant — with Mr. Mahmoud Saber'),
          websiteUrlConfirm: '',
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        say(
          t(
            `تم تسجيل متجرك بنجاح ✅ رقم المرجع: ${out.referenceCode || ''}. سأراجع بياناتك وأتواصل معك، ثم نكمل التسجيل مع الشركة. لأي استفسار فوري واتساب ${BRAND_CONFIG.whatsappDisplay}.`,
            `Your store is registered ✅ Reference: ${out.referenceCode || ''}. I will review your details and contact you, then complete registration with the company. Instant WhatsApp: ${BRAND_CONFIG.whatsappDisplay}.`,
          ),
        );
      } else {
        say(t('تعذر إتمام التسجيل الآن، جرّب مرة أخرى أو تواصل واتساب وسأسجّلك بنفسي.', 'Registration could not be completed now; please retry or WhatsApp us and I will register you personally.'));
      }
    } catch {
      say(t('حدث خطأ في الاتصال، تواصل واتساب وسأساعدك فوراً.', 'Connection error — WhatsApp us and I will help immediately.'));
    } finally {
      setBusy(false);
      setFlow('idle');
      setStep(0);
      setData({});
    }
  }

  async function submitOrder(d: Record<string, string>) {
    setBusy(true);
    try {
      const res = await fetch('/api/public/order-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...d, consentAccepted: true, websiteUrlConfirm: '' }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        say(
          t(
            `تم تسجيل طلبك ✅ رقم المرجع: ${out.referenceCode || ''}. وصل طلبك إلى الإدارة وسنتواصل معك للتأكيد والاستلام.`,
            `Your order is recorded ✅ Reference: ${out.referenceCode || ''}. Management received it and will contact you to confirm pickup.`,
          ),
        );
      } else {
        say(t('تعذر تسجيل الطلب الآن، أرسله واتساب وسنسجّله فوراً.', 'Could not record the order now; send it on WhatsApp and we will record it immediately.'));
      }
    } catch {
      say(t('حدث خطأ في الاتصال، أرسل طلبك واتساب وسنسجّله فوراً.', 'Connection error — send your order on WhatsApp.'));
    } finally {
      setBusy(false);
      setFlow('idle');
      setStep(0);
      setData({});
    }
  }

  function handleUserText(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    setMsgs((m) => [...m, { from: 'user', text }]);
    setInput('');

    if (flow === 'register') {
      const key = REGISTER_STEPS[step];
      const next = { ...data, [key]: text };
      setData(next);
      if (step + 1 < REGISTER_STEPS.length) {
        setStep(step + 1);
        say(registerPrompts[REGISTER_STEPS[step + 1]]);
      } else {
        say(t('جاري تسجيل متجرك...', 'Registering your store...'));
        void submitRegister(next);
      }
      return;
    }
    if (flow === 'order') {
      const key = ORDER_STEPS[step];
      const next = { ...data, [key]: text };
      setData(next);
      if (step + 1 < ORDER_STEPS.length) {
        setStep(step + 1);
        say(orderPrompts[ORDER_STEPS[step + 1]]);
      } else {
        say(t('جاري تسجيل طلبك...', 'Recording your order...'));
        void submitOrder(next);
      }
      return;
    }

    const q = text.toLowerCase();
    if (/(سجّل|سجل|تسجيل|register|join|اشترك)/.test(q) && !/(طلب|order)/.test(q)) {
      setFlow('register');
      setStep(0);
      setData({});
      say(registerPrompts.businessName);
      return;
    }
    if (/(طلب جديد|سجل طلب|سجّل طلب|order)/.test(q)) {
      setFlow('order');
      setStep(0);
      setData({});
      say(orderPrompts.store);
      return;
    }
    say(answer(text));
  }

  const quick = [
    t('كم أسعار التوصيل؟', 'Delivery rates?'),
    t('الدفع عند الاستلام؟', 'Cash on delivery?'),
    t('سجّل متجري', 'Register my store'),
    t('سجّل طلباً جديداً', 'Record a new order'),
  ];

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('دردشة حية مع ليلى', 'Live chat with Layla')}
          className="fixed bottom-5 start-5 z-50 flex items-center gap-2.5 rounded-full bg-[#0B2A5B] py-2 pe-5 ps-2 text-white shadow-[0_14px_36px_rgba(11,42,91,0.5)] transition hover:bg-[#1677FF] sm:bottom-6 sm:start-6"
        >
          <span className="relative">
            <img src={LAYLA_AVATAR_IMG} alt="" width={512} height={512} className="h-11 w-11 rounded-full object-cover ring-2 ring-white" />
            <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-[#1FA855] ring-2 ring-white" />
          </span>
          <span className="text-start leading-tight">
            <span className="block text-sm font-black">{t('ليلى', 'Layla')}</span>
            <span className="block text-[11px] font-semibold text-[#BFE0FF]">{t('دردشة حية • اسألني', 'Live chat • Ask me')}</span>
          </span>
        </button>
      )}

      {open && (
        <section
          aria-label={t('دردشة ليلى للمساعدة', 'Layla help chat')}
          className="fixed bottom-4 start-4 z-50 flex h-[min(620px,calc(100dvh-2rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[1.6rem] border border-[#DCE8F7] bg-white shadow-[0_30px_80px_rgba(3,16,43,0.45)] dark:border-[#242833] dark:bg-[#14171E]"
        >
          <header className="flex items-center gap-3 bg-gradient-to-l from-[#0B2A5B] to-[#1677FF] px-4 py-3 text-white">
            <span className="relative shrink-0">
              <img src={LAYLA_AVATAR_IMG} alt={t('ليلى', 'Layla')} width={512} height={512} className="h-14 w-14 rounded-full object-cover ring-2 ring-white" />
              <span className="absolute bottom-0 end-0 h-3.5 w-3.5 rounded-full bg-[#1FA855] ring-2 ring-white" />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-base font-black">{t('ليلى', 'Layla')}</div>
              <div className="text-xs font-semibold text-[#BFE0FF]">{t('مديرة التسويق وتسجيل التجار', 'Marketing & Merchant Registration Manager')}</div>
              <a href="mailto:layla@makank.ae" className="font-num text-[11px] font-semibold text-white/85 hover:underline" dir="ltr">
                layla@makank.ae
              </a>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('إغلاق الدردشة', 'Close chat')} className="rounded-full p-1.5 hover:bg-white/15">
              <X className="h-5 w-5" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-[#F4F8FE] px-3.5 py-4 dark:bg-[#0E1420]">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'} gap-2`}>
                {m.from === 'layla' && (
                  <img src={LAYLA_AVATAR_IMG} alt="" width={512} height={512} className="mt-1 h-8 w-8 shrink-0 rounded-full object-cover" />
                )}
                <p
                  className={`max-w-[82%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                    m.from === 'user'
                      ? 'rounded-ee-md bg-[#1677FF] text-white'
                      : 'rounded-es-md bg-white text-[#0B2A5B] dark:bg-[#1B2436] dark:text-white'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            ))}
            {busy && <p className="text-xs font-semibold text-[#565D6A]">{t('ليلى تكتب الآن...', 'Layla is typing...')}</p>}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-[#E5EEF9] px-3 py-2 dark:border-[#242833]">
            {quick.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleUserText(q)}
                className="rounded-full border border-[#1677FF]/40 bg-[#1677FF]/5 px-3 py-1.5 text-xs font-bold text-[#0B2A5B] transition hover:bg-[#1677FF] hover:text-white dark:text-[#9CC8FF]"
              >
                {q}
              </button>
            ))}
            <a
              href={buildWhatsappUrl(t('السلام عليكم ليلى، أريد الاستفسار عن تسجيل متجري', 'Hello Layla, I would like to ask about registering my store'))}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-[#1FA855] px-3 py-1.5 text-xs font-bold text-white"
            >
              {t('واتساب مباشر', 'WhatsApp')}
            </a>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleUserText(input);
            }}
            className="flex items-center gap-2 border-t border-[#E5EEF9] p-3 dark:border-[#242833]"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('اكتب سؤالك أو إجابتك هنا...', 'Type your question or answer...')}
              className="min-h-[46px] flex-1 rounded-2xl border border-[#DCE8F7] bg-[#F8FBFF] px-4 text-sm text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label={t('إرسال', 'Send')}
              className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl bg-[#E31E24] text-white transition hover:bg-[#C81D25] disabled:opacity-50"
            >
              <Send className="h-5 w-5 rtl:-scale-x-100" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
