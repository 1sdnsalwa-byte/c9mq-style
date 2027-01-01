import { useEffect, useState } from 'react';
import { ArrowRightCircle, Compass, ExternalLink, Plus, Search } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import type { Lang } from '../../i18n';

interface KeywordItem {
  id: string;
  keyword: string;
  category: string;
  target_emirate: string;
  is_active: boolean;
}

interface OpportunityItem {
  id: string;
  business_name: string;
  category: string;
  emirate: string;
  city: string | null;
  verified_facts: string;
  estimated_opportunity: string;
  source_url: string | null;
  source_label: string;
  public_phone: string | null;
  instagram_handle: string | null;
  confidence_level: 'verified' | 'estimated' | 'research_needed';
  promoted_merchant_id: string | null;
  discovered_at: string;
}

export function DiscoveryTab({ lang, onChanged }: { lang: Lang; onChanged?: () => void }) {
  const [keywords, setKeywords] = useState<KeywordItem[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [kwText, setKwText] = useState('');
  const [kwCategory, setKwCategory] = useState('Perfumes & Oud');
  const [kwEmirate, setKwEmirate] = useState('Dubai');

  const [oppName, setOppName] = useState('');
  const [oppCat, setOppCat] = useState('Perfumes & Oud');
  const [oppEmirate, setOppEmirate] = useState('Dubai');
  const [oppSource, setOppSource] = useState('Instagram Public Profile');
  const [oppUrl, setOppUrl] = useState('');
  const [oppPhone, setOppPhone] = useState('');
  const [oppVerified, setOppVerified] = useState('');
  const [oppEst, setOppEst] = useState('');

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/discovery', { lang });
      const json = await parseJsonSafe<{ keywords: KeywordItem[]; opportunities: OpportunityItem[] }>(res, lang);
      setKeywords(json.keywords ?? []);
      setOpportunities(json.opportunities ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load discovery data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  async function handleAddKeyword(e: React.FormEvent) {
    e.preventDefault();
    if (!kwText.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/discovery/keywords', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: kwText, category: kwCategory, targetEmirate: kwEmirate }),
      });
      await parseJsonSafe(res, lang);
      setKwText('');
      setNotice(lang === 'ar' ? 'تمت إضافة كلمة المراقبة.' : 'Keyword monitor added.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add keyword');
    }
  }

  async function handleAddOpportunity(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/discovery/opportunities', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: oppName,
          category: oppCat,
          emirate: oppEmirate,
          sourceLabel: oppSource,
          sourceUrl: oppUrl || undefined,
          publicPhone: oppPhone || undefined,
          verifiedFacts: oppVerified || undefined,
          estimatedOpportunity: oppEst || undefined,
          confidenceLevel: oppUrl && oppVerified ? 'verified' : 'research_needed',
        }),
      });
      await parseJsonSafe(res, lang);
      setOppName('');
      setOppUrl('');
      setOppPhone('');
      setOppVerified('');
      setOppEst('');
      setNotice(lang === 'ar' ? 'تمت إضافة الفرصة إلى قائمة البحث والتحقق.' : 'Opportunity added to research queue.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add opportunity');
    }
  }

  async function handlePromote(id: string) {
    setError(null);
    try {
      const res = await apiFetch(`/api/discovery/opportunities/${id}/promote`, { method: 'POST', lang });
      const json = await parseJsonSafe<{ alreadyPromoted: boolean }>(res, lang);
      setNotice(
        json.alreadyPromoted
          ? lang === 'ar' ? 'تم تحويل هذه الفرصة مسبقاً إلى تاجر.' : 'Opportunity already promoted.'
          : lang === 'ar' ? 'تمت ترقية الفرصة وإضافتها إلى قاعدة التجار ومبيعات CRM!' : 'Opportunity promoted to Merchants & CRM!',
      );
      await loadData();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promote failed');
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div className="flex items-start gap-3">
          <Compass className="mt-0.5 h-5 w-5 shrink-0 text-[#D4202A]" />
          <div>
            <h2 className="text-base font-bold text-[#231F20] dark:text-[#F4F1EF]">
              {lang === 'ar' ? 'توسيع شبكة التجار وفرص السوق الإماراتي' : 'UAE Market Opportunities & Partner Discovery'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6B5F5C] dark:text-[#A49B98]">
              {lang === 'ar'
                ? 'يفصل هذا القسم بوضوح بين الحقائق الموثقة (مع رابط المصدر وتاريخ الرصد) وبين التقديرات البحثية. لا يتم اختلاق أي أرقام هواتف أو متاجر وهمية — كل فرصة خارجية تمر عبر قائمة التحقق قبل الترقية إلى CRM.'
                : 'Strictly separates verified facts (with source URL and timestamp) from estimates. Zero fabricated businesses or phone numbers — every lead goes through verification before promoting to CRM.'}
            </p>
          </div>
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">{error}</div>}
      {notice && <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">{notice}</div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Keyword Monitors */}
        <section className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-5">
          <h3 className="text-sm font-bold">{lang === 'ar' ? 'كلمات البحث والمراقبة القابلة للتهيئة' : 'Configurable Keyword Monitors'}</h3>
          <form onSubmit={handleAddKeyword} className="space-y-2.5">
            <input
              required
              value={kwText}
              onChange={(e) => setKwText(e.target.value)}
              placeholder={lang === 'ar' ? 'مثال: متجر عطور دبي مارينا' : 'e.g., abaya boutique Sharjah'}
              className="min-h-[38px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input value={kwCategory} onChange={(e) => setKwCategory(e.target.value)} className="min-h-[36px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
              <select value={kwEmirate} onChange={(e) => setKwEmirate(e.target.value)} className="min-h-[36px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
                {['All UAE', 'Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain'].map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>
            <button type="submit" className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#231F20] text-xs font-semibold text-white hover:bg-[#3A3436] dark:bg-[#D4202A]">
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'إضافة كلمة مراقبة' : 'Add Keyword Monitor'}</span>
            </button>
          </form>

          <div className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
            {loading ? (
              <p className="py-4 text-center text-xs text-[#8E8683]">...</p>
            ) : keywords.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#8E8683]">{lang === 'ar' ? 'لا توجد كلمات مراقبة بعد.' : 'No keyword monitors yet.'}</p>
            ) : (
              keywords.map((kw) => {
                const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${kw.keyword} ${kw.target_emirate === 'All UAE' ? 'UAE' : kw.target_emirate}`)}`;
                return (
                  <div key={kw.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-[#231F20] dark:text-[#F4F1EF]">{kw.keyword}</div>
                      <div className="text-[11px] text-[#7A6F6B] dark:text-[#8E8683]">{kw.category} · {kw.target_emirate}</div>
                    </div>
                    <a
                      href={searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-[#DCD2CE] px-2 py-1 text-[11px] font-semibold hover:border-[#D4202A] dark:border-[#343846]"
                    >
                      <Search className="h-3 w-3" />
                      <span>{lang === 'ar' ? 'بحث' : 'Search'}</span>
                    </a>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Add Public Research Opportunity */}
        <section className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-7">
          <h3 className="text-sm font-bold">{lang === 'ar' ? 'تسجيل فرصة تجارية موثقة من البحث العام' : 'Log Public Research Opportunity'}</h3>
          <form onSubmit={handleAddOpportunity} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input required value={oppName} onChange={(e) => setOppName(e.target.value)} placeholder={lang === 'ar' ? 'اسم المتجر / العلامة التجارية *' : 'Business / Store Name *'} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <input required value={oppCat} onChange={(e) => setOppCat(e.target.value)} placeholder={lang === 'ar' ? 'القطاع (عطور، حلويات...)' : 'Category'} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <select value={oppEmirate} onChange={(e) => setOppEmirate(e.target.value)} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
              {['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain'].map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
            <input required value={oppSource} onChange={(e) => setOppSource(e.target.value)} placeholder={lang === 'ar' ? 'المصدر (انستغرام، موقع رسمي...)' : 'Source label'} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <input value={oppUrl} onChange={(e) => setOppUrl(e.target.value)} dir="ltr" placeholder="https://... (source URL)" className="font-code min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <input value={oppPhone} onChange={(e) => setOppPhone(e.target.value)} dir="ltr" placeholder={lang === 'ar' ? 'رقم عام منشور (إن وُجد)' : 'Public phone (if verified)'} className="font-code min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <textarea rows={2} value={oppVerified} onChange={(e) => setOppVerified(e.target.value)} placeholder={lang === 'ar' ? 'حقائق موثقة فقط (مثال: يقبل COD ويشحن يومياً)' : 'Verified facts only (e.g., advertises COD & daily UAE delivery)'} className="rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] p-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <textarea rows={2} value={oppEst} onChange={(e) => setOppEst(e.target.value)} placeholder={lang === 'ar' ? 'فرصة تقديرية (مثال: قد يحتاج شريك توصيل أرخص)' : 'Estimated opportunity (explicitly labeled as estimate)'} className="rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] p-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" className="min-h-[38px] rounded-lg bg-[#D4202A] px-5 text-xs font-bold text-white hover:bg-[#B81922]">
                {lang === 'ar' ? 'إضافة لقائمة البحث' : 'Save Opportunity'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Opportunities Queue Table */}
      <section className="overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div className="border-b border-[#E5DCD9] px-5 py-3 text-sm font-bold dark:border-[#2A2D37]">
          {lang === 'ar' ? `فرص السوق المرصودة (${opportunities.length})` : `Observed Market Opportunities (${opportunities.length})`}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8F6F5] text-[#5A4F4B] dark:bg-[#0D0E12] dark:text-[#BDB4B0]">
              <tr>
                <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'المتجر' : 'Business'}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'الإمارة / القطاع' : 'Location / Sector'}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'حقائق موثقة vs تقدير' : 'Verified Facts vs Estimate'}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'المصدر' : 'Source'}</th>
                <th className="px-4 py-2.5 text-end font-semibold">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
              {opportunities.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#8E8683]">
                    {lang === 'ar'
                      ? 'لا توجد فرص مضافة بعد. استخدم النموذج أعلاه لتوثيق متاجر عامة حقيقية ثم ترقيتها مباشرة إلى CRM.'
                      : 'No research opportunities logged yet. Add verified public businesses above and promote them directly into CRM.'}
                  </td>
                </tr>
              ) : (
                opportunities.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-semibold">
                      <div>{o.business_name}</div>
                      <div className="font-code text-[11px] font-normal text-[#7A6F6B]" dir="ltr">{o.public_phone ?? '—'}</div>
                    </td>
                    <td className="px-4 py-2.5">{o.emirate} · {o.category}</td>
                    <td className="max-w-sm px-4 py-2.5">
                      {o.verified_facts && <div className="text-[#146B37] dark:text-[#6EE7A0]">✓ {o.verified_facts}</div>}
                      {o.estimated_opportunity && <div className="text-[#A96A0A] dark:text-[#F6C85F]">~ {o.estimated_opportunity}</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <div>{o.source_label}</div>
                      {o.source_url && /^https?:\/\//i.test(o.source_url.trim()) && (
                        <a href={o.source_url.trim()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#D4202A] hover:underline">
                          <span>{lang === 'ar' ? 'رابط' : 'Link'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-end">
                      {o.promoted_merchant_id ? (
                        <span className="font-semibold text-[#1FA855]">{lang === 'ar' ? 'تمت الترقية' : 'Promoted'}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handlePromote(o.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#D4202A] px-3 py-1.5 font-semibold text-white hover:bg-[#B81922]"
                        >
                          <ArrowRightCircle className="h-3.5 w-3.5" />
                          <span>{lang === 'ar' ? 'ترقية لـ CRM' : 'Promote'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
