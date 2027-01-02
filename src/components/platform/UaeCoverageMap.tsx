import { useState } from 'react';
import { Clock, MapPin } from 'lucide-react';
import type { Lang } from '../../i18n';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../../config/brand';

interface HubNode {
  id: string;
  labelAr: string;
  labelEn: string;
  zoneId: string;
  x: number;
  y: number;
  major?: boolean;
}

const UAE_HUBS: HubNode[] = [
  { id: 'western', labelAr: 'الرويس / الغربية', labelEn: 'Ruwais / Western', zoneId: 'western-region', x: 155, y: 270 },
  { id: 'liwa', labelAr: 'ليوة / بدع زايد', labelEn: 'Liwa / Beda Zayed', zoneId: 'western-region', x: 245, y: 315 },
  { id: 'abudhabi', labelAr: 'أبوظبي', labelEn: 'Abu Dhabi', zoneId: 'main-cities', x: 300, y: 220, major: true },
  { id: 'alain', labelAr: 'العين', labelEn: 'Al Ain', zoneId: 'main-cities', x: 430, y: 265, major: true },
  { id: 'alainline', labelAr: 'سويحان / خط العين', labelEn: 'Sweihan / Al-Ain Line', zoneId: 'al-ain-line', x: 385, y: 242 },
  { id: 'dubai', labelAr: 'دبي', labelEn: 'Dubai', zoneId: 'main-cities', x: 412, y: 145, major: true },
  { id: 'sharjah', labelAr: 'الشارقة', labelEn: 'Sharjah', zoneId: 'main-cities', x: 444, y: 120, major: true },
  { id: 'ajman', labelAr: 'عجمان', labelEn: 'Ajman', zoneId: 'main-cities', x: 458, y: 103 },
  { id: 'uaq', labelAr: 'أم القيوين', labelEn: 'Umm Al Quwain', zoneId: 'main-cities', x: 478, y: 84 },
  { id: 'rak', labelAr: 'رأس الخيمة', labelEn: 'Ras Al Khaimah', zoneId: 'main-cities', x: 515, y: 60, major: true },
  { id: 'fujairah', labelAr: 'الفجيرة', labelEn: 'Fujairah', zoneId: 'main-cities', x: 530, y: 132, major: true },
  { id: 'hatta', labelAr: 'حتا / الذيد / المدام', labelEn: 'Hatta / Dhaid / Madam', zoneId: 'east-mountain-central', x: 486, y: 158 },
];

const ROUTE_SEGMENTS: Array<[string, string]> = [
  ['western', 'abudhabi'],
  ['liwa', 'abudhabi'],
  ['abudhabi', 'dubai'],
  ['abudhabi', 'alainline'],
  ['alainline', 'alain'],
  ['dubai', 'alain'],
  ['dubai', 'sharjah'],
  ['sharjah', 'ajman'],
  ['ajman', 'uaq'],
  ['uaq', 'rak'],
  ['sharjah', 'hatta'],
  ['hatta', 'fujairah'],
  ['rak', 'fujairah'],
];

interface UaeCoverageMapProps {
  lang: Lang;
  customRates?: DeliveryZoneRate[];
}

export function UaeCoverageMap({ lang, customRates }: UaeCoverageMapProps) {
  const zones: DeliveryZoneRate[] =
    customRates && customRates.length > 0
      ? customRates
      : DEFAULT_DELIVERY_ZONES.map((z) => ({
          ...z,
          baseAed: null,
          vatPct: 5,
          totalAed: null,
        }));

  const [selectedZoneId, setSelectedZoneId] = useState<string>(zones[0]?.id ?? 'main-cities');
  const selectedZone = zones.find((z) => z.id === selectedZoneId) ?? zones[0];
  const byId = new Map(UAE_HUBS.map((h) => [h.id, h]));

  return (
    <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
      {/* Animated Charcoal & Gold UAE Map */}
      <div className="relative overflow-hidden rounded-3xl border border-[#E6E3DC] bg-[#0B2A5B] p-4 text-white shadow-sm dark:border-[#2A2F3A] sm:p-6 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white/75">
          <span className="font-bold text-white">
            {lang === 'ar' ? 'خريطة تغطية الإمارات السبع' : 'Animated 7-Emirates Coverage Map'}
          </span>
          <span>
            {lang === 'ar' ? 'اضغط على أي مدينة لعرض التفاصيل' : 'Tap any city to inspect zone details'}
          </span>
        </div>

        <svg
          viewBox="0 0 640 380"
          className="h-auto w-full select-none"
          role="img"
          aria-label={lang === 'ar' ? 'خريطة تغطية توصيل سريع في الإمارات السبع' : 'Fast Delivery UAE Coverage Map'}
        >
          {/* Stylized UAE silhouette */}
          <path
            d="M78,286 L112,262 L162,248 L224,234 L276,214 L322,190 L376,162 L416,132 L456,96 L496,52 L526,38 L544,62 L542,102 L552,138 L536,168 L498,176 L468,196 L462,250 L452,298 L402,318 L322,338 L212,336 L112,324 Z"
            fill="#181C24"
            stroke="#1677FF"
            strokeOpacity="0.4"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          {/* Subtle Gulf shoreline curve */}
          <path
            d="M66,262 Q160,218 265,192 T425,104 T502,24"
            fill="none"
            stroke="#1677FF"
            strokeOpacity="0.2"
            strokeWidth="1"
            strokeDasharray="4 6"
          />

          {/* Animated gold delivery route arcs */}
          {ROUTE_SEGMENTS.map(([aId, bId]) => {
            const a = byId.get(aId);
            const b = byId.get(bId);
            if (!a || !b) return null;
            const isHighlighted = a.zoneId === selectedZoneId || b.zoneId === selectedZoneId;
            return (
              <line
                key={`${aId}-${bId}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={isHighlighted ? 2.4 : 1.2}
                stroke={isHighlighted ? '#4DA3FF' : '#667085'}
                strokeOpacity={isHighlighted ? 0.95 : 0.45}
                className={isHighlighted ? 'fdl-map-route-active' : undefined}
                strokeDasharray={isHighlighted ? '7 6' : '4 5'}
              />
            );
          })}

          {/* Interactive City Nodes */}
          {UAE_HUBS.map((hub) => {
            const active = hub.zoneId === selectedZoneId;
            const labelOffsetY =
              hub.id === 'ajman' || hub.id === 'uaq' || hub.id === 'alainline' ? -13 : hub.id === 'hatta' ? 18 : 19;
            return (
              <g
                key={hub.id}
                onClick={() => setSelectedZoneId(hub.zoneId)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedZoneId(hub.zoneId);
                  }
                }}
              >
                {active && (
                  <circle
                    cx={hub.x}
                    cy={hub.y}
                    r={hub.major ? 14 : 11}
                    className="fdl-map-pulse"
                    fill="#1677FF"
                    fillOpacity="0.22"
                  />
                )}
                <circle
                  cx={hub.x}
                  cy={hub.y}
                  r={hub.major ? 6.2 : 4.8}
                  fill={active ? '#4DA3FF' : '#98A2B3'}
                  stroke="#0B2A5B"
                  strokeWidth="2"
                />
                <text
                  x={hub.x}
                  y={hub.y + labelOffsetY}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={active ? '700' : '500'}
                  fill={active ? '#FFFFFF' : '#CBD5E1'}
                >
                  {lang === 'ar' ? hub.labelAr : hub.labelEn}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Zone filter buttons */}
        <div className="mt-4 flex flex-wrap gap-2">
          {zones.map((z) => {
            const active = z.id === selectedZoneId;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => setSelectedZoneId(z.id)}
                className={`min-h-[38px] whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#1677FF] text-[#0B2A5B]'
                    : 'border border-white/15 bg-white/5 text-white/85 hover:border-[#1677FF]'
                }`}
              >
                {lang === 'ar' ? z.titleAr.split(' ').slice(0, 3).join(' ') : z.titleEn.split(' ').slice(0, 2).join(' ')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Zone Details Card */}
      <div className="flex flex-col justify-between rounded-3xl border border-[#E6E3DC] bg-white p-6 dark:border-[#2A2F3A] dark:bg-[#161920] sm:p-7 lg:col-span-5">
        <div className="space-y-5">
          <div className="space-y-2 border-b border-[#E8E5DE] pb-5 dark:border-[#2A2F3A]">
            <div className="text-xs font-semibold text-[#0B2A5B] dark:text-[#4DA3FF]">
              {lang === 'ar' ? 'تسعيرة المنطقة المختارة' : 'Selected Zone Rate'}
            </div>
            <h3 className="text-xl font-bold text-[#0B2A5B] dark:text-white">
              {lang === 'ar' ? selectedZone.titleAr : selectedZone.titleEn}
            </h3>
            <div className="pt-1">
              {selectedZone.totalAed != null ? (
                <div className="font-num text-2xl font-extrabold text-[#0B2A5B] dark:text-[#4DA3FF]">
                  {formatZoneRateDisplay(selectedZone, lang)}
                </div>
              ) : (
                <div className="text-base font-bold text-[#0B2A5B] dark:text-[#4DA3FF]">
                  {lang === 'ar' ? BRAND_CONFIG.pricingContactAr : BRAND_CONFIG.pricingContactEn}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-[#474D59] dark:text-[#CBD5E1]">
            <Clock className="h-4 w-4 text-[#1677FF]" />
            <span>
              {lang === 'ar' ? `الجدول: ${selectedZone.scheduleAr}` : `Schedule: ${selectedZone.scheduleEn}`}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-white">
              <MapPin className="h-4 w-4 text-[#1677FF]" />
              <span>
                {lang === 'ar'
                  ? `المناطق المشمولة (${selectedZone.areasAr.length})`
                  : `Covered Areas (${selectedZone.areasEn.length})`}
              </span>
            </div>
            <p className="text-xs leading-loose text-[#565D6A] dark:text-[#A9B1C0]">
              {(lang === 'ar' ? selectedZone.areasAr : selectedZone.areasEn).join(' · ')}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 border-t border-[#E8E5DE] pt-5 dark:border-[#2A2F3A] sm:flex-row">
          <a
            href="#register"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#0B2A5B] px-5 text-xs font-bold text-white transition-colors hover:bg-[#1677FF] hover:text-[#0B2A5B] dark:bg-[#1677FF] dark:text-[#0B2A5B] dark:hover:bg-[#4DA3FF]"
          >
            {lang === 'ar' ? 'سجّل متجرك' : 'Register Your Store'}
          </a>
        </div>
      </div>
    </div>
  );
}
