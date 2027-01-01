import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import type { Lang } from '../../i18n';
import type { MerchantRow } from './types';

// Verified UAE major hub coordinates for crisp zero-API-key SVG projection
const UAE_HUBS = [
  { name: 'Abu Dhabi', labelAr: 'أبوظبي', lat: 24.4539, lng: 54.3773 },
  { name: 'Al Ain', labelAr: 'العين', lat: 24.2075, lng: 55.7447 },
  { name: 'Dubai', labelAr: 'دبي', lat: 25.2048, lng: 55.2708 },
  { name: 'Sharjah', labelAr: 'الشارقة', lat: 25.3463, lng: 55.4209 },
  { name: 'Ajman', labelAr: 'عجمان', lat: 25.4052, lng: 55.5136 },
  { name: 'Umm Al Quwain', labelAr: 'أم القيوين', lat: 25.5647, lng: 55.5552 },
  { name: 'Ras Al Khaimah', labelAr: 'رأس الخيمة', lat: 25.7895, lng: 55.9432 },
  { name: 'Fujairah', labelAr: 'الفجيرة', lat: 25.1288, lng: 56.3265 },
];

const LAT_MIN = 22.8;
const LAT_MAX = 26.2;
const LNG_MIN = 51.5;
const LNG_MAX = 56.6;

function project(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng - LNG_MIN) / (LNG_MAX - LNG_MIN)) * 760 + 20;
  const y = (1 - (lat - LAT_MIN) / (LAT_MAX - LAT_MIN)) * 420 + 20;
  return { x, y };
}

export function UaeMapTab({ lang }: { lang: Lang }) {
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [emirateFilter, setEmirateFilter] = useState('all');
  const [selected, setSelected] = useState<MerchantRow | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch('/api/merchants', { lang });
        const json = await parseJsonSafe<{ merchants: MerchantRow[] }>(res, lang);
        setMerchants(json.merchants ?? []);
      } catch {
        // handled silently
      }
    })();
  }, [lang]);

  const mappedMerchants = useMemo(
    () =>
      merchants.filter(
        (m) =>
          m.latitude != null &&
          m.longitude != null &&
          (emirateFilter === 'all' || m.emirate === emirateFilter),
      ),
    [merchants, emirateFilter],
  );

  const unmappedCount = merchants.filter((m) => m.latitude == null || m.longitude == null).length;

  const emirateCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of merchants) {
      map.set(m.emirate, (map.get(m.emirate) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [merchants]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DCD9] bg-white p-4 dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div className="flex items-center gap-2.5">
          <MapPin className="h-5 w-5 text-[#D4202A]" />
          <div>
            <h2 className="text-sm font-bold">{lang === 'ar' ? 'خريطة انتشار التجار في الإمارات' : 'UAE Partner Coverage Map'}</h2>
            <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
              {lang === 'ar'
                ? `${mappedMerchants.length} تاجر بإحداثيات موثقة · ${unmappedCount} تاجر بدون إحداثيات (لا نختلق مواقع وهمية).`
                : `${mappedMerchants.length} merchants with verified coordinates · ${unmappedCount} pending location verification (zero fabricated pins).`}
            </p>
          </div>
        </div>
        <select
          value={emirateFilter}
          onChange={(e) => setEmirateFilter(e.target.value)}
          className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
        >
          <option value="all">{lang === 'ar' ? 'كل الإمارات' : 'All Emirates'}</option>
          {UAE_HUBS.map((h) => (
            <option key={h.name} value={h.name}>{lang === 'ar' ? h.labelAr : h.name}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E5DCD9] bg-white p-4 dark:border-[#2A2D37] dark:bg-[#15171E] lg:col-span-8">
          <div className="overflow-hidden rounded-lg border border-[#EFE8E5] bg-[#F3EFEF] dark:border-[#232630] dark:bg-[#0D0F15]" dir="ltr">
            <svg viewBox="0 0 800 460" className="h-[420px] w-full">
              {/* Stylized UAE Landmass Silhouette */}
              <path
                d="M 40 315 L 155 295 L 335 280 L 490 220 L 560 155 L 620 110 L 668 90 L 700 135 L 718 220 L 680 280 L 635 300 L 605 335 L 545 340 L 420 385 L 220 390 L 65 370 Z"
                fill="currentColor"
                className="text-[#E6DDDA] dark:text-[#1D202A]"
                stroke="#D4202A"
                strokeOpacity="0.3"
                strokeWidth="1.5"
              />
              {/* Reference Hub Labels */}
              {UAE_HUBS.map((hub) => {
                const pt = project(hub.lat, hub.lng);
                return (
                  <g key={hub.name} transform={`translate(${pt.x}, ${pt.y})`}>
                    <circle r="4" fill="#64748B" opacity="0.55" />
                    <text
                      y="-9"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      className="fill-[#4A413E] dark:fill-[#B0A8A5]"
                    >
                      {lang === 'ar' ? hub.labelAr : hub.name}
                    </text>
                  </g>
                );
              })}
              {/* Actual Verified Merchant Pins */}
              {mappedMerchants.map((m, i) => {
                const pt = project(m.latitude!, m.longitude!);
                const jitterX = ((i % 7) - 3) * 3;
                const jitterY = ((Math.floor(i / 7) % 5) - 2) * 3;
                const active = selected?.id === m.id;
                return (
                  <circle
                    key={m.id}
                    cx={pt.x + jitterX}
                    cy={pt.y + jitterY}
                    r={active ? 8 : 5.5}
                    fill={m.pipeline_stage === 'active_merchant' ? '#1FA855' : '#D4202A'}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    className="cursor-pointer transition-all hover:opacity-100"
                    opacity={active ? 1 : 0.85}
                    onClick={() => setSelected(m)}
                  >
                    <title>{`${m.name} (${m.neighborhood ?? m.emirate})`}</title>
                  </circle>
                );
              })}
            </svg>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-[#6B5F5C] dark:text-[#A49B98]">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#1FA855]" /> {lang === 'ar' ? 'تاجر نشط' : 'Active Merchant'}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#D4202A]" /> {lang === 'ar' ? 'عميل محتمل / متابعة' : 'Lead / Follow-up'}</span>
          </div>
        </section>

        <section className="space-y-4 lg:col-span-4">
          {selected ? (
            <div className="space-y-3 rounded-xl border border-[#D4202A]/40 bg-white p-5 dark:bg-[#15171E]">
              <h3 className="text-base font-bold">{selected.name}</h3>
              <p className="text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                {selected.emirate}{selected.city ? ` · ${selected.city}` : ''}{selected.neighborhood ? ` · ${selected.neighborhood}` : ''}
              </p>
              <div className="font-code text-xs" dir="ltr">{selected.phone_e164 ?? '—'}</div>
              <div className="text-xs">{selected.category} · {selected.pipeline_stage}</div>
              <a
                href={`https://www.google.com/maps?q=${selected.latitude},${selected.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4202A] text-xs font-bold text-white"
              >
                <span>{lang === 'ar' ? 'فتح الموقع في خرائط Google' : 'Open in Google Maps'}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCD2CE] p-6 text-center text-xs text-[#8E8683] dark:border-[#343846]">
              {lang === 'ar' ? 'اضغط على أي نقطة على الخريطة لعرض تفاصيل التاجر ورابط الاتجاهات.' : 'Click any map pin to view merchant details and Google Maps directions.'}
            </div>
          )}

          <div className="rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
            <h3 className="mb-3 text-sm font-bold">{lang === 'ar' ? 'كثافة التجار حسب الإمارة' : 'Merchant Density by Emirate'}</h3>
            <div className="divide-y divide-[#EFE8E5] text-xs dark:divide-[#232630]">
              {emirateCounts.map(([name, count]) => (
                <div key={name} className="flex items-center justify-between py-2">
                  <span>{name}</span>
                  <span className="font-num font-bold">{count}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
