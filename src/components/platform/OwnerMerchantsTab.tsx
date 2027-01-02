import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Lock, MessageCircle, Phone, Search, Upload } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import type { Lang } from '../../i18n';

interface PrivateMerchant {
  id: string;
  name: string;
  phone: string;
  area: string;
  business?: string;
  contacted: boolean;
}

function parseImportText(text: string): Array<{ name: string; phone: string; area: string; business: string }> {
  const trimmed = text.trim();
  // Original HTML file: const D=[{"n":..,"p":..,"a":..}]
  const htmlMatch = trimmed.match(/const D=(\[[\s\S]*?\]);/);
  const jsonText = htmlMatch ? htmlMatch[1] : trimmed.startsWith('[') ? trimmed : null;
  if (jsonText) {
    const arr = JSON.parse(jsonText) as Array<Record<string, unknown>>;
    return arr.map((r) => ({
      name: String(r.name ?? r.n ?? ''),
      phone: String(r.phone ?? r.p ?? ''),
      area: String(r.area ?? r.a ?? 'ما محددة'),
      business: String(r.business ?? r.b ?? ''),
    }));
  }
  // CSV: name,phone,area,business
  return trimmed
    .split(/\r?\n/)
    .slice(1)
    .filter(Boolean)
    .map((line) => {
      const [name = '', phone = '', area = 'ما محددة', business = ''] = line.split(',');
      return { name: name.trim(), phone: phone.trim(), area: area.trim(), business: business.trim() };
    });
}

export function OwnerMerchantsTab({ lang }: { lang: Lang }) {
  const ar = lang === 'ar';
  const [merchants, setMerchants] = useState<PrivateMerchant[]>([]);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('all');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch('/api/owner/merchants', { lang });
      const data = await parseJsonSafe<{ merchants: PrivateMerchant[] }>(res);
      setMerchants(data?.merchants ?? []);
    } catch {
      setStatus(ar ? 'تعذر تحميل القائمة.' : 'Failed to load list.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const areas = useMemo(
    () => Array.from(new Set(merchants.map((m) => m.area))).sort(),
    [merchants],
  );
  const filtered = merchants.filter((m) => {
    if (area !== 'all' && m.area !== area) return false;
    const q = query.trim();
    return !q || m.name.includes(q) || (m.business ?? '').includes(q) || m.phone.includes(q.replace(/\D/g, '') || q);
  });
  const contactedCount = merchants.filter((m) => m.contacted).length;

  async function onImport(file: File) {
    try {
      const list = parseImportText(await file.text());
      const res = await apiFetch('/api/owner/merchants/import', {
        method: 'POST',
        lang,
        body: JSON.stringify({ merchants: list }),
      });
      const data = await parseJsonSafe<{
        received: number; unique: number; duplicatesRemoved: number; invalid: number; total: number;
      }>(res);
      setStatus(
        ar
          ? `تم الاستيراد: ${data?.unique ?? 0} تاجر فريد من ${data?.received ?? 0}، حُذف ${data?.duplicatesRemoved ?? 0} مكرر، وغير صالح ${data?.invalid ?? 0}. الإجمالي الآن ${data?.total ?? 0}.`
          : `Imported ${data?.unique ?? 0} unique of ${data?.received ?? 0}; duplicates removed ${data?.duplicatesRemoved ?? 0}.`,
      );
      await load();
    } catch {
      setStatus(ar ? 'فشل الاستيراد، تأكد من الملف.' : 'Import failed.');
    }
  }

  async function toggleContacted(m: PrivateMerchant) {
    const next = !m.contacted;
    setMerchants((prev) => prev.map((x) => (x.id === m.id ? { ...x, contacted: next } : x)));
    try {
      await apiFetch(`/api/owner/merchants/${m.id}/contacted`, {
        method: 'PATCH',
        lang,
        body: JSON.stringify({ contacted: next }),
      });
    } catch {
      setMerchants((prev) => prev.map((x) => (x.id === m.id ? { ...x, contacted: m.contacted } : x)));
    }
  }

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="space-y-4">
      <div className="rounded-2xl bg-[#0B2A5B] p-5 text-white shadow">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <Lock className="h-5 w-5 text-[#4DA3FF]" />
              {ar ? 'صفحتي الشخصية — تجار التسويق' : 'My Private Page — Marketing Merchants'}
            </h2>
            <p className="mt-1 text-sm text-blue-100">
              {ar
                ? 'قائمة خاصة بالمالك فقط، لا تظهر لأي حساب آخر.'
                : 'Owner-only list, invisible to every other account.'}
            </p>
          </div>
          <div className="flex gap-2 text-center">
            <div className="rounded-xl bg-white/10 px-4 py-2">
              <div className="text-2xl font-bold">{merchants.length}</div>
              <div className="text-xs">{ar ? 'تاجر' : 'merchants'}</div>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-2">
              <div className="text-2xl font-bold text-emerald-300">{contactedCount}</div>
              <div className="text-xs">{ar ? 'تم التواصل' : 'contacted'}</div>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <label className="relative flex-1 min-w-[220px]">
            <Search className="absolute top-2.5 h-4 w-4 text-slate-400 ltr:left-3 rtl:right-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={ar ? 'ابحث بالاسم أو الرقم' : 'Search name or phone'}
              className="w-full rounded-xl border-0 bg-white py-2.5 text-sm text-slate-900 ltr:pl-9 rtl:pr-9"
            />
          </label>
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="rounded-xl border-0 bg-white px-3 py-2.5 text-sm text-slate-900"
          >
            <option value="all">{ar ? 'كل المناطق' : 'All areas'}</option>
            {areas.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E31E24] px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700"
          >
            <Upload className="h-4 w-4" />
            {ar ? 'استيراد البيانات' : 'Import data'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".html,.json,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImport(f);
              e.target.value = '';
            }}
          />
        </div>
        {status && <p className="mt-3 text-sm text-amber-200">{status}</p>}
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">{ar ? 'جاري التحميل…' : 'Loading…'}</p>
      ) : merchants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#1677FF] bg-blue-50 p-6 text-center text-sm text-[#0B2A5B]">
          {ar
            ? 'القائمة فارغة. اضغط «استيراد البيانات» واختر ملف التجار، وسيتم حذف الأرقام المكررة تلقائياً.'
            : 'Empty list. Import the merchants file; duplicates are removed automatically.'}
        </div>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            {ar ? `عرض ${filtered.length} من ${merchants.length}` : `Showing ${filtered.length} of ${merchants.length}`}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((m) => (
              <div
                key={m.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm ${m.contacted ? 'border-emerald-300' : 'border-slate-200'}`}
              >
                <div className="font-bold text-[#0B2A5B]">{m.name}</div>
                <div className="mt-1 text-sm text-slate-600" dir="ltr">{m.phone}</div>
                <div className="mt-1 inline-block rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-[#1677FF]">
                  {m.area}
                </div>
                {m.business && <div className="mt-1 text-sm text-slate-600">{m.business}</div>}
                <div className="mt-3 flex gap-2">
                  <a
                    href={`https://wa.me/971${m.phone.slice(1)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-2 text-xs font-bold text-white"
                  >
                    <MessageCircle className="h-4 w-4" /> واتساب
                  </a>
                  <a
                    href={`tel:+971${m.phone.slice(1)}`}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#1677FF] px-2 py-2 text-xs font-bold text-white"
                  >
                    <Phone className="h-4 w-4" /> اتصال
                  </a>
                  <button
                    type="button"
                    onClick={() => void toggleContacted(m)}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-bold ${
                      m.contacted ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {m.contacted ? (ar ? 'تم التواصل' : 'Contacted') : (ar ? 'علّم تواصل' : 'Mark contacted')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
