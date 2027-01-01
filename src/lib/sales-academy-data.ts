// Remote Merchant Acquisition & Sales Enablement Content Library.
// Centralized identity, numbers, and pricing copy imported from src/config/brand.ts.
// Zero fabricated claims, offices, awards, testimonials, or fleet counts.
import { BRAND_CONFIG } from '../config/brand.ts';

const NAME_AR = BRAND_CONFIG.nameAr;
const NAME_EN = BRAND_CONFIG.nameEn;
const PRICING_AR = BRAND_CONFIG.pricingContactAr;
const PRICING_EN = BRAND_CONFIG.pricingContactEn;
const WA_NUM = BRAND_CONFIG.whatsappDisplay;
const CALL_NUM = BRAND_CONFIG.phoneDisplay;

export interface SalesScript {
  id: string;
  number: number;
  category: 'intro' | 'sector' | 'followup' | 'question' | 'closing';
  titleAr: string;
  titleEn: string;
  whenToUseAr: string;
  whenToUseEn: string;
  emirati: string;
  msa: string;
  moroccanTip: string;
  en: string;
  needsConfirmationNote?: string;
}

export interface ObjectionGuide {
  id: string;
  titleAr: string;
  titleEn: string;
  quoteAr: string;
  quoteEn: string;
  hiddenMeaningAr: string;
  hiddenMeaningEn: string;
  responseStrategyAr: string;
  responseStrategyEn: string;
  naturalExampleAr: string;
  naturalExampleEn: string;
  nextActionAr: string;
  nextActionEn: string;
  stopRuleAr: string;
  stopRuleEn: string;
}

export interface TrainingSection {
  id: string;
  letter: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  stepsAr: string[];
  stepsEn: string[];
  tipAr: string;
  tipEn: string;
}

export interface SevenDayItem {
  day: number;
  titleAr: string;
  titleEn: string;
  goalAr: string;
  goalEn: string;
  tasksAr: string[];
  tasksEn: string[];
}

export interface RolePlayExercise {
  id: string;
  titleAr: string;
  titleEn: string;
  personaAr: string;
  personaEn: string;
  scenarioAr: string;
  scenarioEn: string;
  dialogue: Array<{ speaker: 'rep' | 'merchant'; ar: string; en: string }>;
  successCriteriaAr: string[];
  successCriteriaEn: string[];
}

export interface KnowledgeItem {
  id: string;
  topicAr: string;
  topicEn: string;
  status: 'verified' | 'needs_approval' | 'missing';
  detailAr: string;
  detailEn: string;
  sourceNote?: string;
}

export interface WhatsAppPromoCard {
  id: string;
  titleAr: string;
  titleEn: string;
  audienceAr: string;
  audienceEn: string;
  bodyAr: string;
  bodyEn: string;
}

// ============================================================================
// 1. Visual Identity Palette (Deep Charcoal, Crisp White & Refined Gold)
// ============================================================================
export const BRAND_PROPOSAL_COLORS = [
  { nameAr: 'الفحمي الداكن', nameEn: 'Deep Charcoal', hex: '#111318', roleAr: 'الخلفية الأساسية والهوية الراقية', roleEn: 'Primary dark surface & authority' },
  { nameAr: 'الأبيض النقي', nameEn: 'Crisp White', hex: '#FFFFFF', roleAr: 'الوضوح وسهولة القراءة', roleEn: 'Clarity & clean readability' },
  { nameAr: 'الذهبي المعدني', nameEn: 'Refined Gold', hex: '#C8A24A', roleAr: 'اللمسة الفاخرة وعناصر التمييز', roleEn: 'Signature accent & highlights' },
  { nameAr: 'الرمادي الدافئ', nameEn: 'Warm Canvas', hex: '#F7F7F5', roleAr: 'خلفية البطاقات والأقسام الفاتحة', roleEn: 'Soft light canvas' },
] as const;

export const BRAND_APPROVED_COLORS = [
  { nameAr: 'الفحمي الأساسي', nameEn: 'Primary Charcoal', hex: '#111318', roleAr: 'الشعار والترويسات والأزرار الرئيسية', roleEn: 'Logo, headers & primary CTAs' },
  { nameAr: 'الذهبي الفاتح', nameEn: 'Champagne Gold', hex: '#DFBE70', roleAr: 'تدرجات التمييز والتفاصيل الهادئة', roleEn: 'Highlight borders & active indicators' },
  { nameAr: 'أحمر المركبة', nameEn: 'Sporty Car Red', hex: '#C81D25', roleAr: 'لون سيارة التوصيل في الواجهة الرئيسية', roleEn: 'Hero delivery vehicle accent' },
  { nameAr: 'أخضر واتساب', nameEn: 'WhatsApp Green', hex: '#1FA855', roleAr: 'روابط التواصل المباشر', roleEn: 'Direct outreach action links' },
] as const;

// ============================================================================
// 2. Simplified 9-Stage Remote Acquisition Pipeline & Handover Rules
// ============================================================================
export const ACQUISITION_PIPELINE_9 = [
  { key: 'newly_discovered', ar: 'عميل جديد', en: 'New Lead' },
  { key: 'contact_not_attempted', ar: 'تمت محاولة التواصل', en: 'Contact Attempted' },
  { key: 'initial_outreach_sent', ar: 'تم فتح التواصل', en: 'Contact Established' },
  { key: 'interested', ar: 'مهتم', en: 'Interested' },
  { key: 'follow_up_required', ar: 'تم جمع المعلومات', en: 'Information Collected' },
  { key: 'meeting_negotiation', ar: 'أُحيل للمالك', en: 'Sent to Owner' },
  { key: 'registration_in_progress', ar: 'قيد التسجيل', en: 'Registration in Progress' },
  { key: 'active_merchant', ar: 'مُفعّل', en: 'Activated' },
  { key: 'lost_opportunity', ar: 'غير مهتم', en: 'Not Interested' },
] as const;

export const HANDOVER_STEPS_8 = [
  { step: 1, ar: 'إدخال بيانات التاجر المُتحقق منها (الاسم التجاري، المسؤول، الهاتف، الإمارة، رابط المتجر).', en: 'Enter verified merchant details (business name, contact, phone, emirate, website/social).' },
  { step: 2, ar: 'توثيق متطلبات التوصيل (الحجم التقريبي، مناطق التوصيل، COD، المرتجعات).', en: 'Record delivery requirements (volume, delivery zones, COD, returns).' },
  { step: 3, ar: 'تلخيص ما دار في المكالمة أو محادثة واتساب بدون مبالغة أو وعود غير مؤكدة.', en: 'Summarize the conversation objectively without unconfirmed promises.' },
  { step: 4, ar: 'تغيير حالة التاجر إلى «مهتم» أو «تم جمع المعلومات».', en: 'Set the lead status to Interested or Information Collected.' },
  { step: 5, ar: 'إرسال بطاقة الإحالة المنظمة مباشرة إلى المالك عبر النظام أو واتساب.', en: 'Send the formatted handover summary to the owner via CRM / WhatsApp.' },
  { step: 6, ar: 'يتواصل المالك مع التاجر عند الحاجة لتأكيد الأسعار والشروط التشغيلية النهائية.', en: 'The owner contacts the merchant when needed to confirm final rates and operational terms.' },
  { step: 7, ar: 'يُتمّ المالك التسجيل وتحديد التسعيرة المناسبة لكل منطقة من لوحة التحكم.', en: 'The owner completes registration and confirms approved zone pricing.' },
  { step: 8, ar: 'تحديث حالة المتابعة في النظام حتى يصل التاجر إلى «مُفعّل».', en: 'Track onboarding progress in CRM until marked Activated.' },
] as const;

// ============================================================================
// 3. Complete Training Manual (Sections A–J) — Beginner Friendly
// ============================================================================
export const TRAINING_MANUAL_SECTIONS: readonly TrainingSection[] = [
  {
    id: 'a-intro',
    letter: 'A',
    titleAr: 'كيف تُعرّفين عن نفسك بثقة',
    titleEn: 'How to Introduce Yourself Confidently',
    summaryAr: 'الانطباع الأول يُحسم خلال أول 10 ثوانٍ. كوني واضحة، هادئة، واذكري اسمك واسم الخدمة وسبب الاتصال مباشرةً التزاماً بقانون الاتصال التسويقي في الإمارات.',
    summaryEn: 'The first 10 seconds set the tone. Stay calm, polite, and immediately state your name, the brand, and the purpose of your call in compliance with UAE telemarketing rules.',
    stepsAr: [
      'ألقِ التحية بلطف: «السلام عليكم، مساك/صبحك الله بالخير».',
      `اذكري اسمك، وأنكِ تمثلين فريق تطوير الأعمال في ${NAME_AR}.`,
      'استأذني بلباقة: «عندك دقيقة صغيرة بس أعرض عليك خدمة توصيل لمتجركم؟».',
      'إذا كان الوقت غير مناسب، اطلبي موعداً بديلاً وأنهي المكالمة باحترام.',
    ],
    stepsEn: [
      'Open warmly with a polite greeting.',
      `State your name and that you represent ${NAME_EN} business development.`,
      'Ask permission respectfully: “Do you have a quick minute to talk about delivery for your store?”',
      'If they are busy, politely ask for a better time and hang up cleanly.',
    ],
    tipAr: 'ابتسمي أثناء الكلام — نبرة الصوت تعكس الابتسامة وتُشعر التاجر بالراحة فوراً.',
    tipEn: 'Smile while speaking — warmth carries clearly through your voice.',
  },
  {
    id: 'b-company',
    letter: 'B',
    titleAr: `كيف تُعرّفين عن ${NAME_AR}`,
    titleEn: `How to Introduce ${NAME_EN}`,
    summaryAr: 'عرّفي بالخدمة بطريقة واقعية وموثوقة دون المبالغة أو اختلاق أرقام أو جوائز أو وعود غير معتمدة.',
    summaryEn: 'Present the service credibly and accurately without inventing awards, fleet numbers, or unverified guarantees.',
    stepsAr: [
      `وضّحي أن ${NAME_AR} تقدّم خدمات توصيل للمتاجر الإلكترونية والأنشطة التجارية في جميع الإمارات السبع.`,
      'اشرحي أننا نركز على سهولة التنسيق، وضوح الإجراءات، والتواصل المباشر مع التاجر.',
      'عند السؤال عن أي سعر أو شرط خاص، قولي: «أؤكد لك التفاصيل والأسعار المعتمدة مع الإدارة وأرجع لك بها مكتوبة».',
    ],
    stepsEn: [
      `State that ${NAME_EN} provides delivery services for e-commerce stores and businesses across all seven UAE emirates.`,
      'Highlight smooth coordination, clear steps, and direct merchant communication.',
      'For pricing or special conditions, say: “I will confirm the approved details with management and share them in writing.”',
    ],
    tipAr: 'الصدق في البداية يبني ثقة أطول من أي وعد سريع.',
    tipEn: 'Honesty builds far more trust than quick unverified promises.',
  },
  {
    id: 'c-service',
    letter: 'C',
    titleAr: 'كيف تشرحين خدمة التوصيل ببساطة',
    titleEn: 'How to Explain the Delivery Service',
    summaryAr: 'تجنبي الكلام التقني الطويل؛ تحدثي عن القيمة التي تهم صاحب المتجر: تغطية الإمارات السبع، تنسيق واضح، وتسعيرة شفافة حسب المنطقة.',
    summaryEn: 'Skip technical jargon. Focus on what merchants care about: coverage across all seven emirates, clear coordination, and transparent zone-based pricing.',
    stepsAr: [
      'تغطية تشمل الإمارات السبع حسب جدول الرحلات والتنسيق المعتمد.',
      `الأسعار: ${PRICING_AR} (لا تُعطى أي تسعيرة غير منشورة من الإدارة).`,
      'تنبيه مهم: لا تُعطي أي خصم أو سعر من طرفك دون تأكيد كتابي من الإدارة.',
    ],
    stepsEn: [
      'Coverage across all 7 emirates according to the approved route schedule.',
      `Pricing: ${PRICING_EN} (never quote rates that are not published by management).`,
      'Important: Never quote custom discounts unless confirmed in writing by management.',
    ],
    tipAr: 'وجّهي التاجر دائماً لمراجعة التسعيرة حسب منطقته مع الإدارة عبر واتساب.',
    tipEn: 'Always direct the merchant to confirm zone pricing with management via WhatsApp.',
  },
  {
    id: 'd-identify',
    letter: 'D',
    titleAr: 'كيف تختارين المتاجر المناسبة',
    titleEn: 'How to Identify High-Potential Merchants',
    summaryAr: 'ركّزي على المتاجر النشطة التي تبيع يومياً أو أسبوعياً عبر الإنترنت وتحتاج توصيلاً منتظماً داخل الإمارات.',
    summaryEn: 'Prioritize active stores shipping regularly across the UAE.',
    stepsAr: [
      'ابحثي عن: العبايات والأزياء، العطور والعود والبخور، التجميل، البوتيكات، الهدايا، والإلكترونيات والإكسسوارات.',
      'إشارات النشاط الحقيقي: منشورات حديثة، تعليقات يسأل فيها الزبائن عن السعر/التوصيل، توفر واتساب أعمال، أو عبارة «توصيل لكل الإمارات».',
      'وثّقي رابط الحساب أو المتجر وتاريخ البحث قبل الاتصال.',
    ],
    stepsEn: [
      'Focus on: abayas & fashion, perfumes & oud, cosmetics, boutiques, gifts, electronics & accessories.',
      'Look for active signals: recent posts, customers asking about delivery in comments, business WhatsApp link, or “UAE-wide delivery” bio.',
      'Always log the profile URL and research date before reaching out.',
    ],
    tipAr: '15 تاجراً مناسباً ومبحوثاً بدقة أفضل بكثير من 60 اتصالاً عشوائياً.',
    tipEn: '15 well-researched merchants beat 60 random cold calls every single day.',
  },
  {
    id: 'e-questions',
    letter: 'E',
    titleAr: 'الأسئلة الذكية لاكتشاف احتياج التاجر',
    titleEn: 'Asking the Right Discovery Questions',
    summaryAr: 'هدفك هو الاستماع أكثر من الكلام. اسألي أسئلة قصيرة ومفتوحة تساعدك على فهم احتياج التاجر الحقيقي.',
    summaryEn: 'Listen more than you talk. Short, open questions uncover real delivery needs.',
    stepsAr: [
      '«حالياً كيف ترتّبون التوصيل لزبائنكم داخل الإمارات؟»',
      '«كم طلب تقريباً تطلعون باليوم أو بالأسبوع؟»',
      '«هل عندكم مناطق أكثر طلباً، مثل دبي وأبوظبي ولا كل الإمارات؟»',
      '«هل زبائنكم يفضلون الدفع عند الاستلام (COD)؟ وهل تواجهكم تحديات في المرتجعات أو تأخر الرد؟»',
    ],
    stepsEn: [
      '“How are you currently handling deliveries across the UAE?”',
      '“Roughly how many orders do you ship daily or weekly?”',
      '“Which areas do you ship to most — main cities or outer regions too?”',
      '“Do your customers rely on Cash on Delivery (COD), and what matters most to you when choosing a courier?”',
    ],
    tipAr: 'دوني الإجابات فوراً في نموذج التاجر حتى لا تُعيدي طرح نفس الأسئلة عليه لاحقاً.',
    tipEn: 'Log answers right away in the Lead Intake Form so the owner never has to re-ask.',
  },
  {
    id: 'f-value',
    letter: 'F',
    titleAr: 'كيف تُبرزين مزايا التعامل معنا باحتراف',
    titleEn: 'Explaining the Advantages Clearly',
    summaryAr: 'اربطي كل ميزة بما ذكره التاجر، دون وعود مبالغ فيها.',
    summaryEn: 'Connect each verified advantage directly to what the merchant told you matters most.',
    stepsAr: [
      'إذا كان يريد سهولة التسجيل: وجّهيه لصفحة التسجيل السريع أو واتساب المباشر.',
      'إذا كان يهتم بالوضوح: وضّحي أن له قناة تواصل مباشرة مع الإدارة لتأكيد الأسعار والشروط قبل البدء.',
      'إذا كان يريد تغطية واسعة: اشرحي أننا نغطي الإمارات السبع بالتنسيق المعتمد.',
    ],
    stepsEn: [
      'If they want simple onboarding: point to the quick registration form or direct WhatsApp.',
      'If clarity matters: highlight direct coordination with management before starting.',
      'If coverage matters: highlight service coordination across all 7 emirates.',
    ],
    tipAr: 'قولي «ممكن نكون خيار إضافي أو بديل مناسب تجربونه» بدل «نحن الأفضل دائماً».',
    tipEn: `Frame ${NAME_EN} as a reliable option worth evaluating — never attack competitors.`,
  },
  {
    id: 'g-objections',
    letter: 'G',
    titleAr: 'التعامل الهادئ مع الاعتراضات',
    titleEn: 'Handling Objections Calmly',
    summaryAr: 'الاعتراض ليس رفضاً شخصياً؛ غالباً يعني «لا أريد تغيير روتيني بدون سبب واضح» أو «أحتاج وقتاً لأثق بكم».',
    summaryEn: 'An objection is rarely personal — it usually means “I am busy” or “I need to trust you first.”',
    stepsAr: [
      'استمعي حتى ينهي التاجر كلامه بدون مقاطعة.',
      'تقبّلي كلامه بتفهم: «أكيد، معك حق تماماً».',
      'اطرحي سؤالاً لطيفاً أو اعرضي خطوة خفيفة (إرسال تفاصيل التواصل على واتساب للمقارنة مستقبلاً).',
      'إذا رفض بشكل قاطع: اشكريه وأغلقيه باحترام وتوقفي عن الاتصال به.',
    ],
    stepsEn: [
      'Listen completely without interrupting.',
      'Acknowledge calmly: “That makes complete sense.”',
      'Offer one low-pressure next step (e.g., contact summary on WhatsApp).',
      'If firmly declined, thank them politely and mark Not Interested — never push.',
    ],
    tipAr: 'تذكّري قاعدة الإمارات القانونية: إذا قال العميل «لا تتصلوا بي»، يجب التوقف فوراً وإضافته لقائمة عدم التواصل.',
    tipEn: 'UAE compliance rule: If someone declines or opts out, stop immediately and suppress their number.',
  },
  {
    id: 'h-collect',
    letter: 'H',
    titleAr: 'كيف تجمعين بيانات التاجر المهتم بدقة',
    titleEn: 'Collecting Qualified Merchant Details',
    summaryAr: 'اجمعي المعلومات التجارية اللازمة فقط عبر نموذج استقطاب التاجر، ولا تطلبي مستندات شخصية أو بنكية حساسة.',
    summaryEn: 'Collect business qualification details only — never request sensitive personal or banking documents.',
    stepsAr: [
      'املئي الحقول المطلوبة في تبويب «نموذج التاجر والتحويل».',
      'تأكدي من صحة رقم واتساب التجاري والإمارة والنشاط وعدد الطلبات اليومي.',
      'تأكدي من موافقة التاجر على التواصل (Consent).',
    ],
    stepsEn: [
      'Complete the qualification fields in the Lead Intake & Handover tab.',
      'Double-check the business WhatsApp number, emirate, sector, and daily order estimate.',
      'Confirm explicit consent to be contacted.',
    ],
    tipAr: 'كلما كانت البيانات أكمل وأوضح، كان تحويل التاجر إلى عميل فعّال أسرع.',
    tipEn: 'Complete, accurate notes make owner onboarding dramatically faster.',
  },
  {
    id: 'i-handover',
    letter: 'I',
    titleAr: 'آلية إحالة التاجر إلى المالك',
    titleEn: 'Handing Over Qualified Leads to the Owner',
    summaryAr: 'دور المندوبة هو الاستقطاب وتجهيز الفرصة؛ تأكيد الأسعار والتسجيل النهائي يتم عبر المالك فقط.',
    summaryEn: 'Your role ends at delivering a warm, complete lead. Final pricing confirmation and registration belong to the owner.',
    stepsAr: [
      'بعد الحفظ في النظام، اضغطي «نسخ ملخص الإحالة» وأرسليه للمالك.',
      'لا تعدي التاجر بقبول التسجيل الفوري أو بأسعار غير مؤكدة.',
      'أخبري التاجر: «أحلت تفاصيلكم للمسؤول المباشر وسيتواصل معكم لتأكيد السعر حسب المنطقة وكافة الشروط».',
    ],
    stepsEn: [
      'After saving the lead, copy the formatted handover summary and send it to the owner.',
      'Never promise guaranteed approval or unconfirmed custom rates.',
      'Tell the merchant: “I have shared your details with our manager, who will reach out to confirm zone rates and terms.”',
    ],
    tipAr: 'وضوح انتقال المسؤولية يُظهر احترافية عالية للمتجر.',
    tipEn: 'Smooth handovers make the team look organized and trustworthy.',
  },
  {
    id: 'j-followup',
    letter: 'J',
    titleAr: 'المتابعة الاحترافية دون إزعاج',
    titleEn: 'Professional Follow-Up Etiquette',
    summaryAr: 'المتابعة الذكية تحترم وقت التاجر وتلتزم بحدود التواصل القانونية في الإمارات.',
    summaryEn: 'Respectful follow-up keeps doors open while complying strictly with UAE contact limits.',
    stepsAr: [
      'للمكالمات التي لم يُرد عليها: بحد أقصى محاولة واحدة يومياً ومرتين في الأسبوع فقط.',
      'بعد إرسال التفاصيل على واتساب: متابعة واحدة لطيفة بعد 48 ساعة.',
      'التوقيت المسموح للمكالمات التسويقية: من 9:00 صباحاً حتى 6:00 مساءً بتوقيت الإمارات.',
    ],
    stepsEn: [
      'Unanswered calls: maximum once per day and twice per week.',
      'After sending WhatsApp info: one polite check-in after 48 hours.',
      'Legal calling hours: 9:00 AM to 6:00 PM UAE local time only.',
    ],
    tipAr: 'إذا لم يستجب التاجر بعد متابعتين محترمتين، اتركيه في حالة «متابعة لاحقة» أو أغلقيها باحترام.',
    tipEn: 'If there is no response after two polite follow-ups, pause or archive respectfully.',
  },
];

// ============================================================================
// 4. All 14 Ready-to-Use Sales Scripts (4 Languages / Dialects)
// ============================================================================
export const SALES_SCRIPTS_14: readonly SalesScript[] = [
  {
    id: 'script-1',
    number: 1,
    category: 'intro',
    titleAr: '1. أول مكالمة هاتفية تعريفية',
    titleEn: '1. First Telephone Introduction',
    whenToUseAr: 'أول اتصال هاتفي بمتجر جديد بين 9 ص و6 م بتوقيت الإمارات.',
    whenToUseEn: 'Initial cold outreach call during 9 AM–6 PM UAE hours.',
    emirati: `السلام عليكم، صبحك/مساك الله بالخير أخوي/أختي [الاسم]. معاك [اسم المندوبة] من فريق تطوير الأعمال في ${NAME_AR}. أزعجتك؟ عندك دقيقة بسيطة بس أعرّفك على خدمات التوصيل اللي نوفرها للمتاجر داخل الإمارات؟`,
    msa: `السلام عليكم ورحمة الله، معك [اسم المندوبة] من قسم تطوير الأعمال في ${NAME_AR} لخدمات التوصيل في الإمارات. أتواصل معكم بخصوص حلول التوصيل للمتاجر الإلكترونية. هل لديكم دقيقة واحدة الآن؟`,
    moroccanTip: 'بداي بصوت هادي ومبتسم، ما تزربيش. إلا قال ليك "تفضلي" كملي، وإلا قال "مشغول" قوليلو: "ولا يهمك، متى أنسب وقت أرجع أتصل فيك؟".',
    en: `Hello [Name], this is [Rep Name] calling from ${NAME_EN} business development in the UAE. I am reaching out regarding delivery services for online stores — do you have a quick minute?`,
    needsConfirmationNote: 'تأكدي من الالتزام بالقرار الوزاري 56/2024 أثناء المكالمات التسويقية.',
  },
  {
    id: 'script-2',
    number: 2,
    category: 'intro',
    titleAr: '2. رسالة واتساب تعريفية أولى',
    titleEn: '2. First WhatsApp Introduction',
    whenToUseAr: 'للمتاجر التي يُفضّل تواصلها عبر واتساب الأعمال المعتمد.',
    whenToUseEn: 'For stores listing a public business WhatsApp number.',
    emirati: `السلام عليكم وحياكم الله فريق [اسم المتجر]\nمعاكم [اسم المندوبة] من ${NAME_AR} للتوصيل داخل الإمارات.\nلاحظنا شغلكم المميز في [القطاع] وحبيت أشارككم نبذة سريعة عن خيارات التوصيل عندنا. ${PRICING_AR}.\nلو يناسبكم أرتب لكم تواصل سريع مع المسؤول؟\n(وفي حال ما ترغبون في استقبال رسائل تعريفية، فقط اكتبوا "إلغاء").`,
    msa: `السلام عليكم فريق [اسم المتجر]،\nمعكم [اسم المندوبة] من ${NAME_AR} لخدمات التوصيل في دولة الإمارات.\nيسعدنا تعريفكم بخدمات التوصيل المخصصة للمتاجر (${PRICING_AR}).\nإذا كنتم لا تفضلون تلقي رسائل تعريفية، يُرجى الرد بكلمة "إلغاء".`,
    moroccanTip: 'دائماً خلي الرسالة قصيرة، زيدِي اسم المتجر الحقيقي باش ما تبانش منسوخة، وما تنسايش جملة "إلغاء".',
    en: `Hello [Store Name] team,\nThis is [Rep Name] from ${NAME_EN} in the UAE. We support online stores with delivery across all 7 emirates. ${PRICING_EN}.\nWould you like me to connect you with our manager?\n(Reply "Stop" if you prefer not to receive messages.)`,
  },
  {
    id: 'script-3',
    number: 3,
    category: 'sector',
    titleAr: '3. التقديم لصاحبة بوتيك أو عبايات',
    titleEn: '3. Introduction to a Boutique / Abaya Owner',
    whenToUseAr: 'متاجر العبايات والجلابيات والبوتيكات الراقية.',
    whenToUseEn: 'Fashion boutiques and abaya brands.',
    emirati: `يعطيكم العافية، بصراحة تصاميمكم وايد راقية. أنا [اسم المندوبة] من ${NAME_AR}. نساعد البوتيكات على تنظيم توصيل طلباتهم لكل الإمارات، وإذا عندكم وقت بس دقيقة أسألكم كيف ترتبون التوصيل حالياً؟`,
    msa: `مرحباً أستاذة [الاسم]، لفتت انتباهنا جودة منتجات بوتيك [اسم المتجر]. أنا [اسم المندوبة] من ${NAME_AR}، ونتعاون مع متاجر الأزياء لتسهيل عمليات التوصيل داخل الإمارات. كيف تتعاملون مع التوصيل حالياً؟`,
    moroccanTip: 'مع صاحبات البوتيكات، التقدير واللطف كيفتحو الباب. قولي جملة قصيرة وطبيعية عاد دوزي للخدمة.',
    en: `Hi [Name], we admire the presentation of [Store Name]. I am [Rep Name] from ${NAME_EN} — we help boutiques coordinate UAE deliveries across all 7 emirates. May I ask how you currently manage your orders?`,
  },
  {
    id: 'script-4',
    number: 4,
    category: 'sector',
    titleAr: '4. التقديم لتاجر عطور وبخور وعود',
    titleEn: '4. Introduction to a Perfume & Oud Merchant',
    whenToUseAr: 'متاجر العطور، الدخون، البخور والعود.',
    whenToUseEn: 'Perfume, oud, and fragrance businesses.',
    emirati: `مساك الله بالخير أخوي [الاسم]، معاكم [اسم المندوبة] من ${NAME_AR}. شفت إن عندكم طلبات عطور وبخور ما شاء الله، وأعرف إن العطور تحتاج اهتمام بالتسليم ومتابعة واضحة مع الزبون. حبيت أتعرف كيف ماشي معكم التوصيل حالياً؟`,
    msa: `مرحباً أستاذ [الاسم]، معك [اسم المندوبة] من ${NAME_AR}. نعلم أهمية العناية والمتابعة في توصيل العطور ومنتجات العود، ويسرنا مناقشة احتياجات متجركم.`,
    moroccanTip: 'أصحاب العطور كيهمهم التعامل الحذر مع الزجاج والوضوح مع الزبون.',
    en: `Hello [Name], this is [Rep Name] from ${NAME_EN}. Fragrance orders benefit from careful handling and clear coordination. I would love to learn how you handle deliveries today.`,
  },
  {
    id: 'script-5',
    number: 5,
    category: 'sector',
    titleAr: '5. التقديم لمتجر ملابس إلكتروني',
    titleEn: '5. Introduction to an Online Clothing Store',
    whenToUseAr: 'المتاجر النشطة على إنستغرام وتيك توك ومواقع الملابس.',
    whenToUseEn: 'Active fashion e-commerce stores.',
    emirati: `هلا والله فريق [اسم المتجر]، معاكم [اسم المندوبة] من ${NAME_AR}. نساعد متاجر الملابس الأونلاين في التوصيل لكل الإمارات. حالياً تعتمدون على شركة وحدة ولا تفكرون تضيفون خيار ثاني للمقارنة وقت المواسم؟`,
    msa: `مرحباً بفريق [اسم المتجر]، معكم [اسم المندوبة] من ${NAME_AR}. ندعم متاجر الأزياء الإلكترونية بخدمات توصيل منظمة تغطي الإمارات السبع. هل ترغبون في استعراض خياراتنا كشريك توصيل؟`,
    moroccanTip: 'فترة المواسم والأعياد كتكون حساسة — استعملِي فكرة "خيار مساند وقت الضغط".',
    en: `Hi [Store Name] team, I am [Rep Name] with ${NAME_EN}. Many online apparel stores keep a backup delivery partner ready for busy seasons. Are you open to comparing our service options?`,
  },
  {
    id: 'script-6',
    number: 6,
    category: 'sector',
    titleAr: '6. التقديم لمتجر مستحضرات تجميل',
    titleEn: '6. Introduction to a Cosmetics Business',
    whenToUseAr: 'متاجر المكياج والعناية بالبشرة والشعر.',
    whenToUseEn: 'Beauty, skincare, and cosmetics brands.',
    emirati: `مرحباً أختي [الاسم]، يعطيك العافية. أنا [اسم المندوبة] من ${NAME_AR}. متاجر العناية والتجميل دايماً تحتاج جدول واضح للتوصيل. كيف مرتبين التوصيل الحين وهل يناسبكم نتواصل معكم بتفاصيلنا؟`,
    msa: `السلام عليكم، معك [اسم المندوبة] من ${NAME_AR}. نوفر خيارات توصيل منتظمة لمتاجر مستحضرات التجميل والعناية داخل الإمارات. هل يسركم الاطلاع على تفاصيلنا؟`,
    moroccanTip: 'خليك سريعة وواضحة، وسألي على حجم الطلبات التقريبي بلباقة.',
    en: `Hello [Name], this is [Rep Name] from ${NAME_EN}. Skincare and cosmetics stores rely on consistent scheduling across the UAE. May I share our service overview?`,
  },
  {
    id: 'script-7',
    number: 7,
    category: 'followup',
    titleAr: '7. متابعة بعد أول تواصل',
    titleEn: '7. Follow-Up After Initial Contact',
    whenToUseAr: 'بعد 48 ساعة من أول رسالة واتساب أو محادثة قصيرة.',
    whenToUseEn: '48 hours after an initial conversation or WhatsApp intro.',
    emirati: `مساك الله بالخير أستاذ/أخت [الاسم]، بس حبيت أطمن عليك بخصوص رسالتي السابقة من ${NAME_AR}. ما أبغي أزعجك أبداً، لو حاب نرتب اتصال سريع مع الإدارة يوضح لكم التفاصيل أو نأجل الموضوع لوقت أنسب، بلغني باللي يريحك.`,
    msa: `تحية طيبة أستاذ [الاسم]، أتابع معكم بلطف بشأن تواصلنا السابق حول خدمات التوصيل لدى ${NAME_AR}. يسعدنا تزويدكم بأي توضيح إضافي أو تأجيل التواصل للوقت المناسب لكم.`,
    moroccanTip: 'المتابعة خاصها تكون خفيفة ومؤدبة بزاف — ما تحسسيش التاجر بالضغط.',
    en: `Hi [Name], just following up politely on my earlier note from ${NAME_EN}. No rush at all — let me know if you would like to review our details or prefer we reconnect another time.`,
  },
  {
    id: 'script-8',
    number: 8,
    category: 'followup',
    titleAr: '8. متابعة بعد طلب التاجر تفاصيل إضافية',
    titleEn: '8. Follow-Up After Requesting Information',
    whenToUseAr: 'بعد إرسال ملخص الخدمة أو التسعيرة المؤكدة من الإدارة.',
    whenToUseEn: 'After sending the service overview or owner-approved rate.',
    emirati: 'هلا أستاذ [الاسم]، هل عندك أي استفسار بخصوص المناطق أو طريقة التسجيل عشان أرفعه لك للإدارة وتأكد لك كل التفاصيل؟',
    msa: 'مرحباً أستاذ [الاسم]، هل لديكم أي استفسار حول المناطق أو خطوات البدء لأنسق لكم الرد مباشرة مع الإدارة؟',
    moroccanTip: 'إلا سول على شي تفصيل ما عندكش فيه تأكيد، قوليلو غادي نأكد مع الإدارة ونرجع ليك.',
    en: 'Hello [Name], do you have any questions about coverage or onboarding so I can confirm with management for you?',
  },
  {
    id: 'script-9',
    number: 9,
    category: 'question',
    titleAr: '9. الرد إذا كان لديه شركة توصيل حالياً',
    titleEn: '9. Response: Already Has a Delivery Provider',
    whenToUseAr: 'أكثر جملة ستسمعينها يومياً.',
    whenToUseEn: 'The most common objection in UAE courier sales.',
    emirati: 'ما شاء الله، الله يبارك لك في شغلك. نحن ما نقول غيّر شركتك الحالية أبداً — وايد متاجر يكون عندها شركة مساندة للمقارنة أو وقت الضغط والمواسم. لو يناسبك أشاركك رقم الإدارة المباشر تخليه عندك مرجع؟',
    msa: 'ممتاز، بالتوفيق دائماً. لا نطلب تغيير مزودكم الحالي؛ بل نطرح أنفسنا كخيار إضافي أو بديل يمكنكم الاحتفاظ به عند الحاجة أو في أوقات الذروة.',
    moroccanTip: 'أهم قاعدة: عمرك ما تذمي الشركة لي خدام معاهم.',
    en: 'That is great to hear — we never suggest dropping a partner that works for you. Many merchants keep a backup courier for peak periods. May I leave our contact details for future reference?',
  },
  {
    id: 'script-10',
    number: 10,
    category: 'question',
    titleAr: '10. الرد عند السؤال عن الأسعار',
    titleEn: '10. Response: Asking About Pricing',
    whenToUseAr: 'عند سؤال التاجر عن السعر أو خصم الكميات.',
    whenToUseEn: 'When asked for rates or volume pricing.',
    emirati: `${PRICING_AR}. عطني المناطق اللي تشحن لها وحجم طلباتك التقريبي وبخلي الإدارة ترسل لك العرض المكتوب المناسب.`,
    msa: `${PRICING_AR}. يُرجى مشاركة الإمارة وحجم الطلبات التقريبي لننسق مع الإدارة إرسال التسعيرة المناسبة لكم.`,
    moroccanTip: 'ما تعطي حتى شي سعر من راسك. خلي التسعير دائماً للمالك.',
    en: `${PRICING_EN}. Share your main delivery zones and approximate volume and management will send you the exact written quote.`,
    needsConfirmationNote: 'يتم اعتماد الأسعار لكل منطقة من لوحة تحكم المالك.',
  },
  {
    id: 'script-11',
    number: 11,
    category: 'question',
    titleAr: '11. الرد إذا كان التاجر مشغولاً',
    titleEn: '11. Response: Merchant Is Too Busy',
    whenToUseAr: 'عند استشعار استعجال التاجر أو قوله «مشغول الحين».',
    whenToUseEn: 'When the merchant says they are busy right now.',
    emirati: 'حقك علي وما أبغي أعطلك أبداً. متى أنسب وقت لك اليوم أو بكرة أرجع أتواصل فيه، ولا أرسل لك رسالة مختصرة على واتساب تقراها على راحتك؟',
    msa: 'أقدّر وقتكم تماماً ولا أرغب في تعطيلكم. هل يناسبكم إرسال ملخص موجز عبر واتساب للاطلاع عليه لاحقاً، أم تفضلون تحديد موعد آخر؟',
    moroccanTip: 'احترمي وقتو غادي يحترمك.',
    en: 'I completely understand — I will not keep you. Would you prefer a quick summary on WhatsApp to check later, or should I follow up at another time?',
  },
  {
    id: 'script-12',
    number: 12,
    category: 'question',
    titleAr: '12. الرد عند السؤال عن مناطق التغطية',
    titleEn: '12. Response: Asking About Service Coverage',
    whenToUseAr: 'عند السؤال عن إمارات أو قرى محددة.',
    whenToUseEn: 'When verifying delivery areas across the UAE.',
    emirati: 'نغطي الإمارات السبع الرئيسية ومدينة العين والمناطق الخارجية بالتنسيق المعتمد. إذا عندكم منطقة محددة تبون تتأكدون منها، عطني اسمها وأؤكدها لك من الإدارة مباشرة.',
    msa: 'تشمل التغطية الإمارات السبع، مع تأكيد جداول المناطق الخارجية أو النائية مباشرة من الإدارة قبل الاعتماد.',
    moroccanTip: 'إلا ذكر التاجر منطقة بعيدة ما متأكداش منها، كتبيها وأكدي مع المالك قبل ما تجاوبِ.',
    en: 'Coverage spans all seven UAE emirates, and management confirms schedules for any specific outer or remote area.',
  },
  {
    id: 'script-13',
    number: 13,
    category: 'question',
    titleAr: '13. الرد عند السؤال عن الدفع عند الاستلام (COD)',
    titleEn: '13. Response: Asking About Cash on Delivery (COD)',
    whenToUseAr: 'عند استفسار التاجر عن التحصيل أو مدة تحويل مبالغ COD أو المرتجعات.',
    whenToUseEn: 'When asked about COD collection, remittance schedule, or returns policy.',
    emirati: 'سؤال مهم جداً أخوي. عشان أعطيك معلومة دقيقة بخصوص شروط الدفع عند الاستلام ومواعيد التحويل ورسوم المرتجعات، رح أسجّل متطلباتكم وأخلي الإدارة تؤكد لك السياسة مكتوبة قبل البدء.',
    msa: 'لضمان دقة المعلومات بشأن سياسة التحصيل عند الاستلام (COD)، مواعيد التحويل، وإجراءات المرتجعات، سأوثق استفساركم وأحصل على تأكيد مكتوب من الإدارة لكم.',
    moroccanTip: 'ممنوع نهائياً تعطي عدد أيام لتحويل الفلوس إلا إذا أكدها ليك المالك مكتوبة.',
    en: 'To give you accurate terms on COD collection, settlement timelines, and return conditions, I will note your requirement and have management confirm the policy in writing.',
    needsConfirmationNote: 'يتطلب تأكيد سياسة ومواعيد تحويل COD من المالك.',
  },
  {
    id: 'script-14',
    number: 14,
    category: 'closing',
    titleAr: '14. إغلاق المحادثة لجمع البيانات وإحالتها للمالك',
    titleEn: '14. Closing to Collect Details for Owner Handover',
    whenToUseAr: 'عند إبداء التاجر اهتماماً مبدئياً أو موافقة على المتابعة.',
    whenToUseEn: 'Once a merchant expresses interest.',
    emirati: 'يعطيك العافية أستاذ [الاسم]، يسعدنا جداً نتعاون معاكم. بس عشان أحوّل ملفكم للمسؤول المباشر ويرتب لكم كافة التفاصيل، باخذ منكم بسرعة: الاسم التجاري، الإمارة، رقم الواتساب التجاري، وتقريباً كم طلب باليوم، وموافقتكم على التواصل.',
    msa: `يسعدنا اهتمامكم بالتعاون مع ${NAME_AR}. لاستكمال إحالة طلبكم إلى المسؤول المختص، هل يمكن تأكيد: الاسم التجاري، الإمارة، رقم واتساب العمل، متوسط حجم الطلبات، وموافقتكم على التواصل؟`,
    moroccanTip: 'جمعي غير المعلومات التجارية البسيطة. ممنوع تطلبي الهوية أو الرخصة أو الحساب البنكي.',
    en: 'Thank you [Name], we would love to coordinate next steps. To pass your inquiry to our manager, could you confirm your business name, emirate, business WhatsApp, approximate order volume, and consent to contact you?',
  },
];

// ============================================================================
// 5. Complete Objection Handling Handbook (All 9 Objections)
// ============================================================================
export const OBJECTION_HANDLING_9: readonly ObjectionGuide[] = [
  {
    id: 'obj-1',
    titleAr: 'لدينا شركة توصيل بالفعل',
    titleEn: 'We already have a delivery company',
    quoteAr: '«عندنا شركة توصيل نتعامل معها»',
    quoteEn: '“We already have a delivery company.”',
    hiddenMeaningAr: 'مرتاحون مع الروتين الحالي ولا يريدون عناء الانتقال دون سبب مقنع.',
    hiddenMeaningEn: 'They are comfortable with the status quo and fear switching hassle.',
    responseStrategyAr: `احترمي شريكهم الحالي واعرضي ${NAME_AR} كخيار إضافي أو احتياطي للمقارنة.`,
    responseStrategyEn: `Respect their current partner and position ${NAME_EN} as a backup option.`,
    naturalExampleAr: '«ممتاز والله يبارك لك، وايد متاجر يكون عندها خيار ثاني وقت المواسم أو للمقارنة. أترك لك رقم التواصل يبقى عندك مرجع؟»',
    naturalExampleEn: '“That is great — many stores keep a secondary courier for busy weeks. Can I leave our contact details for reference?”',
    nextActionAr: 'إرسال بطاقة تواصل مختصرة على واتساب وتحديد متابعة اختيارية لاحقاً.',
    nextActionEn: 'Send brief contact card on WhatsApp; optional check-in later.',
    stopRuleAr: 'إذا قال «لا نحتاج حتى كخيار احتياطي»، يُغلق بلطف ولا يُعاد الاتصال به.',
    stopRuleEn: 'If they say no backup is needed, close politely and stop outreach.',
  },
  {
    id: 'obj-2',
    titleAr: 'قد يكون سعركم مرتفعاً',
    titleEn: 'Your price may be too high',
    quoteAr: '«كم السعر؟ لا يكون غالي علينا»',
    quoteEn: '“Your price may be too high.”',
    hiddenMeaningAr: 'يريد وضوحاً مالياً أو يخشى وجود رسوم خفية.',
    hiddenMeaningEn: 'They want pricing transparency or fear hidden fees.',
    responseStrategyAr: `أوضحي أن «${PRICING_AR}»، وأن المالك يؤكد العرض المناسب بناءً على المناطق وحجم الطلبات.`,
    responseStrategyEn: `Explain “${PRICING_EN}”, and route pricing quotes directly to the owner based on zones and volume.`,
    naturalExampleAr: `«${PRICING_AR} — عطني المناطق وحجم طلباتكم وأخلي الإدارة ترسل لك السعر الواضح والمناسب بدون أي التزام.»`,
    naturalExampleEn: `“${PRICING_EN}. Share your zones and approximate volume and management will provide a clear quote with no obligation.”`,
    nextActionAr: 'تسجيل حجم الطلبات اليومي والإمارة وإحالته للمالك.',
    nextActionEn: 'Log estimated daily volume and escalate to owner.',
    stopRuleAr: 'لا تدخلي في مفاوضات سعرية من طرفك.',
    stopRuleEn: 'Never negotiate unapproved discounts.',
  },
  {
    id: 'obj-3',
    titleAr: 'غير مهتمين',
    titleEn: 'We are not interested',
    quoteAr: '«شكراً، ما لنا حاجة الحين»',
    quoteEn: '“We are not interested.”',
    hiddenMeaningAr: 'إما لا يوجد احتياج فعلي أو أن التوقيت غير مناسب.',
    hiddenMeaningEn: 'Either no current need or bad timing.',
    responseStrategyAr: 'تقبّلي الرفض فوراً باحترام تام دون جدال — التزاماً بأخلاقيات البيع وقانون الإمارات.',
    responseStrategyEn: 'Accept immediately and politely — zero pressure.',
    naturalExampleAr: '«ولا يهمك، شكراً على وقتك والله يوفقكم. إذا احتجتونا بالمستقبل نحن موجودين.»',
    naturalExampleEn: '“No problem at all, thank you for your time and wishing you great success.”',
    nextActionAr: 'تحديث الحالة إلى «غير مهتم» وإضافته لقائمة عدم التواصل إن طلب ذلك.',
    nextActionEn: 'Mark Not Interested and add to suppression list if requested.',
    stopRuleAr: 'توقفي فوراً — ممنوع معاودة الاتصال بمن رفض العرض.',
    stopRuleEn: 'Stop immediately — never call back someone who declined.',
  },
  {
    id: 'obj-4',
    titleAr: 'أرسلي التفاصيل على واتساب',
    titleEn: 'Send me details on WhatsApp',
    quoteAr: '«أرسلي لي المعلومات على الواتساب»',
    quoteEn: '“Send me your details on WhatsApp.”',
    hiddenMeaningAr: 'يريد التحقق بنفسه أو إنهاء المكالمة بلطف.',
    hiddenMeaningEn: 'They want to read quietly or politely wrap up the call.',
    responseStrategyAr: 'وافقي بحماس وتأكدي من رقم الواتساب الصحيح.',
    responseStrategyEn: 'Agree warmly and verify the correct business WhatsApp number.',
    naturalExampleAr: '«أكيد، أرسل لك الحين على نفس الرقم ولا عندكم رقم واتساب مخصص للعمل؟»',
    naturalExampleEn: '“Of course! Should I send it to this number or a separate business WhatsApp?”',
    nextActionAr: 'إرسال بطاقة واتساب مختصرة + متابعة واحدة لطيفة بعد 48 ساعة.',
    nextActionEn: 'Send crisp WhatsApp summary; one polite check-in after 48h.',
    stopRuleAr: 'بعد متابعة واحدة دون رد، توقفي عن الإرسال.',
    stopRuleEn: 'Stop after one polite follow-up if unanswered.',
  },
  {
    id: 'obj-5',
    titleAr: 'ما عندنا طلبات كثيرة',
    titleEn: 'We do not have many orders',
    quoteAr: '«طلباتي قليلة حالياً»',
    quoteEn: '“We do not have many orders.”',
    hiddenMeaningAr: 'يعتقد أن خدمات التوصيل مخصصة للمتاجر الضخمة فقط.',
    hiddenMeaningEn: 'They assume couriers only work with high-volume brands.',
    responseStrategyAr: 'طمئنيه بأن الإدارة تنسّق آلية الاستلام المناسبة لحجم متجره.',
    responseStrategyEn: 'Reassure them management coordinates options suitable for their current volume.',
    naturalExampleAr: '«كل مشروع كبير بدأ بخطوة، ويشرفنا نعرف احتياجكم الحالي وأتأكد لكم من الإدارة عن أنسب ترتيب لاستلام طلباتكم.»',
    naturalExampleEn: '“Every big brand starts somewhere. I will check with management on the best setup for your current volume.”',
    nextActionAr: 'تسجيل الحجم التقريبي وتأكيد آلية الاستلام مع المالك.',
    nextActionEn: 'Log approximate volume and confirm pickup terms with the owner.',
    stopRuleAr: 'إذا لم يكن لديه طلبات إطلاقاً، جدولي متابعة لاحقة إن رحب.',
    stopRuleEn: 'If zero active shipments, schedule a gentle check-in later if welcome.',
  },
  {
    id: 'obj-6',
    titleAr: 'نحتاج وقتاً للتفكير',
    titleEn: 'We need to think about it',
    quoteAr: '«خلينا نفكر بالموضوع»',
    quoteEn: '“We need to think about it.”',
    hiddenMeaningAr: 'لا تزال لديه نقطة غير واضحة (السعر، COD، أو المناطق).',
    hiddenMeaningEn: 'There is usually an unspoken question (rate, COD, or coverage).',
    responseStrategyAr: 'اسألي بلطف عن أي تفصيل محدد يساعده على اتخاذ القرار.',
    responseStrategyEn: 'Ask calmly if a specific question would help their decision.',
    naturalExampleAr: '«خذ راحتك بالكامل، بس حتى أساعدك — هل فيه نقطة معينة ودك نأكدها لك مثل مناطق محددة أو الدفع عند الاستلام؟»',
    naturalExampleEn: '“Take all the time you need. Is there one specific point I can confirm for you — like areas or COD terms?”',
    nextActionAr: 'توثيق النقطة المعلّقة، تأكيدها مع المالك، ومتابعة لطيفة واحدة لاحقاً.',
    nextActionEn: 'Note the concern, confirm with owner, do one polite check-in.',
    stopRuleAr: 'توقفي بعد المتابعة المحددة إذا لم يبدِ اهتماماً.',
    stopRuleEn: 'Stop after the agreed follow-up if there is no interest.',
  },
  {
    id: 'obj-7',
    titleAr: 'ما سرعة التوصيل لديكم؟',
    titleEn: 'How fast is your delivery?',
    quoteAr: '«كم ياخذ الطلب لين يوصل؟»',
    quoteEn: '“How fast is your delivery?”',
    hiddenMeaningAr: 'يريد وضوحاً ألا يتأخر على عملائه.',
    hiddenMeaningEn: 'Wants reassurance they will not disappoint customers.',
    responseStrategyAr: 'لا تعدي بمدة غير مؤكدة؛ أوضحي أن الإدارة تؤكد الجدول الزمني حسب المنطقة.',
    responseStrategyEn: 'Never promise unconfirmed SLAs; confirm exact lead times per zone with management.',
    naturalExampleAr: '«المدة الدقيقة تعتمد على المنطقة وجدول الاستلام، ورح أوثق استفسارك وأخلي الإدارة تؤكدها لك مكتوبة.»',
    naturalExampleEn: '“Exact timing depends on the zone and pickup schedule; I will have management confirm it in writing.”',
    nextActionAr: 'رفع سؤال سرعة التوصيل المطلوبة مع تفاصيل المنطقة إلى المالك.',
    nextActionEn: 'Pass the merchant’s required SLA to the owner.',
    stopRuleAr: 'ممنوع اختراع وعود مثل «خلال ساعتين» أو «مضمون 100%» دون تأكيد رسمي.',
    stopRuleEn: 'Never invent guaranteed delivery times unless verified in writing.',
  },
  {
    id: 'obj-8',
    titleAr: 'هل توصلون لجميع الإمارات؟',
    titleEn: 'Can you deliver across the UAE?',
    quoteAr: '«هل عندكم توصيل لكل الإمارات والمناطق البعيدة؟»',
    quoteEn: '“Can you deliver across the UAE?”',
    hiddenMeaningAr: 'لديه زبائن خارج دبي وأبوظبي ويريد تغطية شاملة.',
    hiddenMeaningEn: 'Has customers across multiple emirates.',
    responseStrategyAr: 'وضّحي التغطية للإمارات السبع وتأكيد المناطق الخارجية مع الإدارة.',
    responseStrategyEn: 'Explain coverage across all 7 emirates and confirm remote lines with management.',
    naturalExampleAr: '«نعم، التغطية تشمل الإمارات السبع، وللمناطق الخارجية أو النائية نأكد لك الجدول والسعر مباشرة من الإدارة.»',
    naturalExampleEn: '“Yes, we cover all seven emirates, and management confirms exact schedules and pricing for outer areas.”',
    nextActionAr: 'تسجيل المناطق المطلوبة للتاجر وإحالتها للمالك.',
    nextActionEn: 'Log requested delivery areas and share with owner.',
    stopRuleAr: 'لا تؤكدي شحناً دولياً أو جزراً خاصة بدون موافقة المالك.',
    stopRuleEn: 'Do not promise offshore islands or international lanes without confirmation.',
  },
  {
    id: 'obj-9',
    titleAr: 'هل تدعمون الدفع عند الاستلام (COD)؟',
    titleEn: 'Do you support COD?',
    quoteAr: '«تستلمون كاش من الزبون؟ ومتى يتحول لي المبلغ؟»',
    quoteEn: '“Do you support COD?”',
    hiddenMeaningAr: 'مهم للتدفق النقدي للمتاجر الإلكترونية.',
    hiddenMeaningEn: 'Critical for cash flow of UAE online stores.',
    responseStrategyAr: 'سجّلي احتياج COD واطلبي تأكيداً مكتوباً من المالك حول الشروط ومواعيد التحويل.',
    responseStrategyEn: 'Log the COD requirement and route to the owner for written confirmation.',
    naturalExampleAr: '«عشان نعطيك معلومة دقيقة ومعتمدة عن شروط التحصيل ومواعيد التحويل والمرتجعات، راح أبلغ الإدارة وترد عليك مكتوباً.»',
    naturalExampleEn: '“To give you verified terms on COD collection, remittance dates, and returns, I will have management confirm in writing.”',
    nextActionAr: 'تفعيل خانة «يحتاج COD» في نموذج استقطاب التاجر.',
    nextActionEn: 'Flag “COD Required” inside the Lead Intake Form.',
    stopRuleAr: 'ممنوع ذكر نسب رسوم أو مواعيد تحويل نقدي من الذاكرة.',
    stopRuleEn: 'Never guess COD fees or payout schedules.',
  },
];

// ============================================================================
// 6. Seven-Day Remote Representative Training Program
// ============================================================================
export const SEVEN_DAY_TRAINING: readonly SevenDayItem[] = [
  {
    day: 1,
    titleAr: 'اليوم الأول: فهم الخدمة والأمان والامتثال',
    titleEn: 'Day 1: Service Basics & UAE Compliance',
    goalAr: 'فهم ما نقدمه فعلياً وما لا نعد به، وقواعد الاتصال القانونية في الإمارات.',
    goalEn: 'Understand verified offerings, what not to promise, and UAE calling rules.',
    tasksAr: [
      'قراءة قاعدة المعرفة المعتمدة (التمييز بين المؤكد وما يحتاج موافقة المالك).',
      'التأكد من عدم ذكر أي أسعار غير منشورة — والرد بـ «السعر حسب المنطقة، تواصل معنا».',
      'مراجعة قانون الاتصال التسويقي (9 ص – 6 م، عدم الاتصال بالرافضين، الأرقام المعتمدة).',
    ],
    tasksEn: [
      'Read the Verified Knowledge Base.',
      'Confirm never quoting unpublished rates — use zone-based contact copy.',
      'Review UAE Cabinet Resolution No. 56/2024 rules (9 AM–6 PM, suppression, licensed numbers).',
    ],
  },
  {
    day: 2,
    titleAr: 'اليوم الثاني: البحث عن المتاجر وتصنيفها',
    titleEn: 'Day 2: Merchant Research & Qualification',
    goalAr: 'القدرة على إيجاد وتوثيق 15 متجراً إماراتياً نشطاً يومياً.',
    goalEn: 'Research and log 15 active UAE stores accurately.',
    tasksAr: [
      'اختيار 3 قطاعات (مثل: عبايات، عطور، تجميل).',
      'إدخال 10 متاجر تجريبية مع رابط الحساب ورقم التواصل والمصدر.',
      'التأكد من عدم وجود تكرار أو أرقام شخصية غير مخصصة للأعمال.',
    ],
    tasksEn: [
      'Pick 3 target categories (e.g., abayas, perfumes, cosmetics).',
      'Log 10 public business leads with source URL and date.',
      'Verify no duplicates and exclude personal numbers.',
    ],
  },
  {
    day: 3,
    titleAr: 'اليوم الثالث: إتقان السيناريوهات واللهجة',
    titleEn: 'Day 3: Mastering Natural Scripts',
    goalAr: 'إلقاء المكالمة الأولى ورسالة الواتساب بطبيعية دون قراءة آلية.',
    goalEn: 'Deliver natural, warm openings without sounding robotic.',
    tasksAr: [
      'التدرّب بصوت مرتفع على السيناريوهات 1–6.',
      'حفظ أسئلة الاستكشاف الأربعة الأساسية.',
      'التدرب على تسجيل الملاحظات أثناء الاستماع.',
    ],
    tasksEn: [
      'Practice Scripts 1–6 aloud in Arabic and English.',
      'Memorize the 4 core discovery questions.',
      'Practice concise note-taking while listening.',
    ],
  },
  {
    day: 4,
    titleAr: 'اليوم الرابع: التعامل مع الاعتراضات',
    titleEn: 'Day 4: Objection Handling Mastery',
    goalAr: 'الرد بهدوء على الاعتراضات الـ 9 الأكثر تكراراً.',
    goalEn: 'Respond calmly to the top 9 merchant objections.',
    tasksAr: [
      'مراجعة جميع الاعتراضات الـ 9 ومعرفة المعنى الخفي لكل منها.',
      'تنفيذ 3 تمارين لعب أدوار مع المالك أو المشرف.',
      'تأكيد قاعدة: «لا وعد بخصم أو موعد COD غير مؤكد».',
    ],
    tasksEn: [
      'Review all 9 objections and underlying meanings.',
      'Complete 3 role-play exercises with the owner.',
      'Confirm mastery of “never promise unverified COD or discounts”.',
    ],
  },
  {
    day: 5,
    titleAr: 'اليوم الخامس: نموذج التاجر والتحويل للمالك',
    titleEn: 'Day 5: Lead Intake & Handover Drill',
    goalAr: 'إتقان إدخال البيانات وإرسال ملخص إحالة كامل للمالك.',
    goalEn: 'Master the intake form and clean owner handover.',
    tasksAr: [
      'تعبئة نموذج تجريبي كامل في تبويب «نموذج التاجر والتحويل».',
      'نسخ ملخص واتساب ومراجعته مع المالك.',
      'فهم حالات مسار المبيعات التسع.',
    ],
    tasksEn: [
      'Complete a practice intake form in the Lead Intake & Handover tab.',
      'Copy and verify the owner handover WhatsApp summary.',
      'Learn all 9 simplified pipeline stages.',
    ],
  },
  {
    day: 6,
    titleAr: 'اليوم السادس: تواصل أولي مُراقَب',
    titleEn: 'Day 6: Supervised Live Outreach',
    goalAr: 'إجراء أول 5–8 اتصالات/رسائل حقيقية بمراجعة المالك.',
    goalEn: 'Conduct 5–8 supervised real merchant outreach attempts.',
    tasksAr: [
      'مراجعة قائمة المتاجر مع المالك قبل البدء.',
      'التواصل ضمن الوقت القانوني (9 ص – 6 م).',
      'تحديث كل نتيجة فوراً وتقديم تقرير نهاية اليوم.',
    ],
    tasksEn: [
      'Review the lead list with the owner prior to calling.',
      'Reach out strictly within 9 AM–6 PM UAE hours.',
      'Log every outcome and send an End-of-Day report.',
    ],
  },
  {
    day: 7,
    titleAr: 'اليوم السابع: المراجعة والانطلاق الكامل',
    titleEn: 'Day 7: Review & Full Launch',
    goalAr: 'تحليل أول أسبوع، تحسين الأسلوب، واعتماد خطة الـ 30 يوماً.',
    goalEn: 'Review Week 1 metrics, polish tone, and start the 30-day routine.',
    tasksAr: [
      'مناقشة أكثر الاعتراضات تكراراً مع المالك.',
      'تحديث قائمة الاستفسارات الناقصة التي تحتاج موافقة المالك.',
      'تثبيت الروتين اليومي للأسبوع القادم.',
    ],
    tasksEn: [
      'Review the most frequent objections with the owner.',
      'Update any missing answers requiring owner approval.',
      'Lock in the daily operating rhythm for Week 2.',
    ],
  },
];

// ============================================================================
// 7. Practical Role-Play Exercises
// ============================================================================
export const ROLE_PLAY_EXERCISES: readonly RolePlayExercise[] = [
  {
    id: 'rp-1',
    titleAr: 'تمرين 1: صاحبة براند عبايات مترددة',
    titleEn: 'Exercise 1: Hesitant Abaya Brand Owner',
    personaAr: 'نورة — صاحبة بوتيك عبايات في الشارقة تتعامل حالياً مع شركة أخرى.',
    personaEn: 'Noura — Abaya boutique owner in Sharjah using an existing courier.',
    scenarioAr: 'نورة مرتاحة مع شركتها الحالية ولا تريد إضاعة وقتها.',
    scenarioEn: 'Noura is satisfied with her current provider and short on time.',
    dialogue: [
      { speaker: 'rep', ar: `السلام عليكم أخت نورة، معاكي [الاسم] من ${NAME_AR}. دقيقة وحدة من وقتك؟`, en: `Hi Noura, this is [Name] from ${NAME_EN}. Do you have one quick minute?` },
      { speaker: 'merchant', ar: 'والله عندي شركة توصيل ومرتاحة معاهم.', en: 'Honestly I already have a courier and I am happy with them.' },
      { speaker: 'rep', ar: 'ما شاء الله، الله يبارك لك. ما نقول تغيرين أبداً — كثير بوتيكات تخلينا كخيار مساند وقت المواسم. أترك لك رقمنا على واتساب يبقى عندك مرجع؟', en: 'That is wonderful. Many boutiques keep us as a backup for peak seasons. May I leave our contact details on WhatsApp for reference?' },
      { speaker: 'merchant', ar: 'تمام، أرسلي على واتساب، وإذا احتجت أرجع لك.', en: 'Sure, send it on WhatsApp and I will keep it handy.' },
    ],
    successCriteriaAr: [
      'لم تذم الشركة المنافسة.',
      'احترمت وقت التاجرة.',
      'حصلت على موافقة واضحة لإرسال التفاصيل عبر واتساب.',
    ],
    successCriteriaEn: [
      'Did not criticize the competitor.',
      'Respected the merchant’s time.',
      'Earned explicit permission to send WhatsApp details.',
    ],
  },
  {
    id: 'rp-2',
    titleAr: 'تمرين 2: تاجر عطور يسأل عن COD والسعر',
    titleEn: 'Exercise 2: Perfume Merchant Asking About COD & Pricing',
    personaAr: 'سالم — تاجر عطور وبخور في دبي، يهتم بوضوح التسعيرة ومواعيد التحصيل.',
    personaEn: 'Salem — Dubai perfume seller focused on pricing clarity and COD payouts.',
    scenarioAr: 'سالم يطرح سؤالين يتطلبان تأكيداً مكتوباً من الإدارة.',
    scenarioEn: 'Salem asks two questions that require written management confirmation.',
    dialogue: [
      { speaker: 'merchant', ar: 'كم التوصيل عندكم؟ ومتى يتحول لي الكاش (COD)؟', en: 'What is your delivery rate, and when do you pay out COD?' },
      { speaker: 'rep', ar: `أسئلتك في محلها أخوي سالم. ${PRICING_AR}، وعشان أعطيك كلام دقيق عن السعر لمنطقتك ومواعيد تحويل COD، راح أوثق طلبك وتأكد لك الإدارة السياسة مكتوبة قبل البدء.`, en: `Great questions, Salem. ${PRICING_EN}. To give you exact zone rates and COD payout schedules, I will log your inquiry and have management confirm in writing.` },
      { speaker: 'merchant', ar: 'حلو كلامك صريح. سجلي رقمي وخلي المسؤول يتواصل معي العصر.', en: 'I appreciate your honesty. Take my number and have the manager call me this afternoon.' },
    ],
    successCriteriaAr: [
      'لم تخترع أسعاراً أو مواعيد تحويل غير مؤكدة.',
      'أظهرت أمانة ومهنية زادت ثقة التاجر.',
      'جمعت البيانات وموافقة التواصل لإحالته للمالك.',
    ],
    successCriteriaEn: [
      'Did not fabricate rates or COD timelines.',
      'Built trust through honesty.',
      'Captured contact details and consent for the owner.',
    ],
  },
];

// ============================================================================
// 8. Daily Routine & 30-Day Acquisition Plan
// ============================================================================
export const DAILY_ROUTINE = [
  { timeAr: '09:00 – 09:45', titleAr: 'بحث وتجهيز 15 متجراً', titleEn: 'Research 15 qualified leads', descAr: 'التأكد من نشاط الحساب، رقم واتساب تجاري، الإمارة، عدم التكرار.', descEn: 'Verify active social presence, business phone, emirate, no duplicates.' },
  { timeAr: '09:45 – 12:00', titleAr: 'التواصل الأول (صباحاً)', titleEn: 'Morning outreach block', descAr: 'مكالمات تعريفية أو رسائل واتساب فردية مصممة لكل متجر (ضمن الساعات القانونية).', descEn: 'Personalized calls/WhatsApp messages strictly inside UAE calling hours.' },
  { timeAr: '12:00 – 13:00', titleAr: 'استراحة + توثيق فوري', titleEn: 'Break & CRM documentation', descAr: 'تحديث جميع الحالات، تدوين الاعتراضات، وحفظ نماذج المهتمين.', descEn: 'Log outcomes, objections, and complete intake forms.' },
  { timeAr: '13:00 – 15:30', titleAr: 'المتابعات وجمع البيانات', titleEn: 'Follow-ups & qualification', descAr: 'متابعة من طلبوا تفاصيل بعد 48 ساعة، وجمع متطلبات المهتمين.', descEn: 'Follow up 48h WhatsApp requests and collect details from interested leads.' },
  { timeAr: '15:30 – 17:00', titleAr: 'إحالة المؤهلين وتقرير نهاية اليوم', titleEn: 'Owner handovers & EOD report', descAr: 'إرسال ملخصات المهتمين للمالك وإغلاق تقرير اليوم المختصر.', descEn: 'Send handover summaries to the owner and complete the daily summary.' },
] as const;

export const THIRTY_DAY_PLAN = [
  { weekAr: 'الأسبوع 1 (الأيام 1–7)', weekEn: 'Week 1 (Days 1–7)', focusAr: 'التأسيس والتدريب والإطلاق المبدئي', focusEn: 'Training, setup & pilot outreach', targetsAr: 'إنهاء برنامج الـ 7 أيام، تجهيز قاعدة أولية من المتاجر الموثقة، وتأكيد جميع السياسات والأسعار مع المالك.', targetsEn: 'Complete 7-day program, build initial researched leads, confirm missing policies and zone rates.' },
  { weekAr: 'الأسبوع 2 (الأيام 8–14)', weekEn: 'Week 2 (Days 8–14)', focusAr: 'التركيز على العبايات والعطور', focusEn: 'Focus: Abayas, fashion & perfumes', targetsAr: 'توثيق متاجر جديدة، إجراء متابعات 48 ساعة بانتظام، وإحالة المؤهلين للمالك.', targetsEn: 'Research new leads, consistent 48h follow-ups, hand over qualified leads.' },
  { weekAr: 'الأسبوع 3 (الأيام 15–21)', weekEn: 'Week 3 (Days 15–21)', focusAr: 'التجميل والهدايا والمتاجر المتوسطة', focusEn: 'Focus: Cosmetics, gifts & SMEs', targetsAr: 'توسيع قاعدة المتاجر، مراجعة جودة الإحالات مع المالك، وتنقيح الرسائل.', targetsEn: 'Expand lead pipeline, review handover quality with owner, refine messaging.' },
  { weekAr: 'الأسبوع 4 (الأيام 22–30)', weekEn: 'Week 4 (Days 22–30)', focusAr: 'التحسين والتوسع', focusEn: 'Optimize & prepare to scale', targetsAr: 'تحليل نسب التحويل الفعلية (جديد ← قيد التواصل ← مفعّل)، وتحديث دليل العمل.', targetsEn: 'Analyze real conversion funnel and update team playbook.' },
] as const;

// ============================================================================
// 9. Verified Knowledge Base
// ============================================================================
export const KNOWLEDGE_BASE_ITEMS: readonly KnowledgeItem[] = [
  { id: 'kb-1', status: 'verified', topicAr: 'رقم الواتساب المباشر', topicEn: 'Primary WhatsApp Number', detailAr: `${WA_NUM} (مُدار من ملف الإعدادات الموحد src/config/brand.ts).`, detailEn: `${WA_NUM} (centralized in src/config/brand.ts).`, sourceNote: 'src/config/brand.ts' },
  { id: 'kb-2', status: 'verified', topicAr: 'رقم الاتصال المباشر', topicEn: 'Primary Call Number', detailAr: `${CALL_NUM} (مُدار من ملف الإعدادات الموحد src/config/brand.ts).`, detailEn: `${CALL_NUM} (centralized in src/config/brand.ts).`, sourceNote: 'src/config/brand.ts' },
  { id: 'kb-3', status: 'verified', topicAr: 'سياسة عرض الأسعار', topicEn: 'Pricing Policy', detailAr: `${PRICING_AR}. يمكن للمالك إضافة وتعديل أسعار المناطق مباشرةً من لوحة التحكم ← الأسعار والأتمتة.`, detailEn: `${PRICING_EN}. Owner can add/edit zone rates directly from Dashboard → Rates & Automation.`, sourceNote: 'system_settings' },
  { id: 'kb-4', status: 'verified', topicAr: 'نطاق التغطية', topicEn: 'Coverage Scope', detailAr: 'الإمارات السبع (دبي، أبوظبي، الشارقة، عجمان، أم القيوين، رأس الخيمة، الفجيرة) حسب التنسيق المعتمد.', detailEn: 'All seven UAE emirates per approved route coordination.', sourceNote: 'src/config/brand.ts' },
  { id: 'kb-5', status: 'needs_approval', topicAr: 'اعتماد الاسم التجاري النهائي', topicEn: 'Final Brand Name Approval', detailAr: `الاسم المؤقت الحالي «${NAME_AR}». يمكنك تغييره في أي وقت من سطر واحد في src/config/brand.ts.`, detailEn: `Current temporary name is "${NAME_EN}". Update anytime in src/config/brand.ts.`, sourceNote: 'src/config/brand.ts' },
  { id: 'kb-6', status: 'needs_approval', topicAr: 'أرقام الهواتف والخط المخصص للمندوبة', topicEn: 'Licensed Business Line for Remote Rep', detailAr: 'وفق القرار الوزاري 56/2024 يجب إجراء المكالمات التسويقية من رقم مسجل باسم الشركة وليس رقم شخصي.', detailEn: 'Under Cabinet Resolution No. 56/2024, telemarketing calls must come from licensed company lines.' },
  { id: 'kb-7', status: 'missing', topicAr: 'سياسة الدفع عند الاستلام (COD) ومواعيد التحويل', topicEn: 'COD Terms & Settlement Schedule', detailAr: 'تُؤكَّد كتابياً من المالك لكل تاجر قبل التفعيل.', detailEn: 'To be confirmed in writing by the owner before activation.' },
  { id: 'kb-8', status: 'missing', topicAr: 'سياسة المرتجعات ومحاولات التسليم', topicEn: 'Returns Policy & Re-attempt Rules', detailAr: 'تُؤكَّد كتابياً من المالك: عدد محاولات التوصيل وأي رسوم مرتجع.', detailEn: 'To be confirmed in writing: delivery attempts and return fees.' },
  { id: 'kb-9', status: 'missing', topicAr: 'شروط الاستلام (Pickup) والحد الأدنى للطلبات', topicEn: 'Pickup Windows & Minimum Volume', detailAr: 'تُؤكَّد كتابياً من المالك عند التواصل مع التاجر.', detailEn: 'Confirmed in writing by the owner during onboarding.' },
  { id: 'kb-10', status: 'missing', topicAr: 'مواعيد التسليم المتوقعة (SLA) لكل منطقة', topicEn: 'Delivery SLA per Zone', detailAr: 'تُؤكَّد حسب المنطقة وجدول الرحلات المعتمد.', detailEn: 'Confirmed per zone and route schedule.' },
];

// ============================================================================
// 10. Ready-to-Copy WhatsApp Promotional Copy Cards
// ============================================================================
export const WHATSAPP_PROMO_CARDS: readonly WhatsAppPromoCard[] = [
  {
    id: 'wa-1',
    titleAr: 'بطاقة تعريف سريعة للمتاجر',
    titleEn: 'Quick Store Intro Card',
    audienceAr: 'المتاجر الجديدة على إنستغرام وتيك توك',
    audienceEn: 'Instagram & TikTok online stores',
    bodyAr: `مرحباً فريق [اسم المتجر]\nنقدّم لكم خدمة ${NAME_AR} — توصيل لكل الإمارات.\n• ${PRICING_AR}\n• تغطية لجميع الإمارات السبع بالتنسيق المباشر\nللاستفسار والتسجيل: واتساب ${WA_NUM} | اتصال ${CALL_NUM}`,
    bodyEn: `Hello [Store Name] team,\nIntroducing ${NAME_EN} — delivery across all 7 UAE emirates.\n• ${PRICING_EN}\n• Direct coordination & onboarding\nWhatsApp: ${WA_NUM} | Call: ${CALL_NUM}`,
  },
  {
    id: 'wa-2',
    titleAr: 'رسالة تواصل هادئة (بدون ضغط)',
    titleEn: 'No-Pressure Introduction',
    audienceAr: 'المتاجر التي لديها شركة توصيل حالية',
    audienceEn: 'Merchants with an existing provider',
    bodyAr: `أهلاً فريق [اسم المتجر]\nلا نطلب تغيير شريككم الحالي — فقط نشارككم بيانات التواصل مع ${NAME_AR} كخيار إضافي عند الحاجة.\n${PRICING_AR}.\nواتساب: ${WA_NUM}`,
    bodyEn: `Hi [Store Name] team,\nWe never ask you to drop a partner that works for you — saving ${NAME_EN} here as a backup option anytime.\n${PRICING_EN}.\nWhatsApp: ${WA_NUM}`,
  },
  {
    id: 'wa-3',
    titleAr: 'بطاقة متابعة لطيفة لطلب الانضمام',
    titleEn: 'Warm Onboarding Follow-Up',
    audienceAr: 'التجار المهتمون بعد أول اتصال',
    audienceEn: 'Interested merchants after intro call',
    bodyAr: `شكراً لاهتمامكم بالتعاون مع ${NAME_AR}\nلاستكمال عرض التفاصيل لكم عبر الإدارة، يسعدنا تأكيد:\n• الاسم التجاري\n• الإمارة والمدينة\n• الحجم التقريبي للطلبات اليومية\n• موافقتكم على التواصل\nوسيتواصل معكم المسؤول المباشر في أقرب وقت.`,
    bodyEn: `Thank you for your interest in ${NAME_EN}.\nTo have our manager share details directly, please confirm:\n• Business name\n• Emirate & city\n• Approximate daily orders\n• Consent to contact you`,
  },
];

// ============================================================================
// 11. Official UAE Telemarketing & Privacy Compliance Data
// ============================================================================
export const UAE_COMPLIANCE_RULES = [
  {
    lawAr: 'قرار مجلس الوزراء رقم 56 لسنة 2024 (تنظيم التسويق الهاتفي)',
    lawEn: 'Cabinet Resolution No. 56 of 2024 (Telemarketing)',
    pointsAr: [
      'أوقات الاتصال المسموحة قانونياً: من الساعة 9:00 صباحاً حتى 6:00 مساءً بتوقيت الإمارات فقط.',
      'يُحظر الاتصال بأي رقم مُدرج في سجل عدم الاتصال (DNCR) المُشرف عليه من هيئة تنظيم الاتصالات (TDRA).',
      'يجب استخدام أرقام عمل مرخصة ومُسجلة باسم الشركة فقط (يُمنع الاتصال من الأرقام الشخصية).',
      'يجب الإفصاح في بداية المكالمة عن: اسم المتصل، اسم الجهة، الغرض من المكالمة، وتنبيه تسجيل المكالمة.',
      'إذا رفض العميل العرض، يجب التوقف فوراً وعدم معاودة الاتصال به.',
      'المكالمات غير المجابة: بحد أقصى محاولة واحدة يومياً ومرتين في الأسبوع فقط.',
    ],
    pointsEn: [
      'Legal calling window: 9:00 AM to 6:00 PM UAE local time only.',
      'Mandatory screening against the TDRA Do Not Call Register (DNCR).',
      'Calls must come from licensed business numbers registered under the company — no personal SIMs.',
      'Mandatory opening disclosure: rep name, company name, commercial purpose, and call recording notice.',
      'Immediate stop on rejection — never call back a declined contact.',
      'Unanswered call limit: maximum 1×/day and 2×/week.',
    ],
  },
  {
    lawAr: 'قرار مجلس الوزراء رقم 57 لسنة 2024 (المخالفات والجزاءات)',
    lawEn: 'Cabinet Resolution No. 57 of 2024 (Penalties)',
    pointsAr: [
      'تتراوح الغرامات الإدارية للمخالفات بين 10,000 و150,000 درهم إماراتي، مع احتمالية تقييد خطوط الاتصال أو إيقاف النشاط عند التكرار.',
    ],
    pointsEn: [
      'Administrative fines range from AED 10,000 to AED 150,000, with telecom restrictions or license penalties for repeat breaches.',
    ],
  },
  {
    lawAr: 'المرسوم بقانون اتحادي رقم 45 لسنة 2021 (حماية البيانات الشخصية PDPL)',
    lawEn: 'Federal Decree-Law No. 45 of 2021 (UAE PDPL)',
    pointsAr: [
      'يتطلب التسويق المباشر موافقة صريحة (Active Opt-In) وتوثيق مصدر البيانات وتاريخ الحصول عليها.',
      'إتاحة خيار سهل ومباشر لإلغاء الاشتراك (مثل: الرد بكلمة «إلغاء») وتنفيذه فوراً.',
      'عدم جمع مستندات شخصية حساسة عبر المندوبة عن بُعد؛ تُحفظ البيانات فقط لغرض التواصل التجاري المشروع.',
    ],
    pointsEn: [
      'Direct marketing requires clear opt-in consent plus documented source and timestamp.',
      'Easy, immediate opt-out mechanism (e.g., reply "Stop") must be honored and suppressed.',
      'Do not collect sensitive personal IDs via remote reps — limit data strictly to legitimate business qualification.',
    ],
  },
] as const;

export const PRE_LAUNCH_APPROVALS = [
  { ar: 'اعتماد خط هاتف أعمال رسمي باسم الجهة للمندوبة (بدل رقمها الشخصي).', en: 'Assign a licensed company phone line for the remote representative.' },
  { ar: 'التحقق من الحصول على ترخيص/موافقة التسويق الهاتفي والالتزام بسجل DNCR.', en: 'Confirm telemarketing approval/registration and DNCR screening process.' },
  { ar: 'اعتماد الاسم التجاري النهائي في src/config/brand.ts عند التثبيت.', en: 'Confirm final brand name in src/config/brand.ts.' },
  { ar: 'إضافة أسعار المناطق المعتمدة من لوحة التحكم ← الأسعار والأتمتة.', en: 'Publish approved zone rates from Dashboard → Rates & Automation.' },
  { ar: 'تأكيد سياسات COD والمرتجعات ومواعيد الاستلام كتابياً.', en: 'Confirm COD, returns, and pickup rules in writing.' },
] as const;
