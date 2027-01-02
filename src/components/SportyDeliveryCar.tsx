import { MAKANK_CAR_IMG } from '../assets/makankAssets';

/**
 * Animated MAKANK delivery scene: the real branded company car drives in
 * over a moving road with navy/blue/red speed streaks and a UAE skyline.
 * Pure CSS motion (GPU transforms), respects prefers-reduced-motion.
 */
export function SportyDeliveryCar({ lang }: { lang: 'ar' | 'en' }) {
  const isAr = lang === 'ar';
  return (
    <div
      className="relative w-full overflow-hidden rounded-[2rem] border border-white/15 bg-gradient-to-b from-[#0A1F45] via-[#0B2A5B] to-[#061633] px-3 pb-5 pt-8 shadow-[0_30px_70px_rgba(3,16,43,0.45)] sm:px-6 sm:pt-10"
      dir="ltr"
      role="img"
      aria-label={
        isAr
          ? 'سيارة مكانك لخدمات التوصيل متحركة على الطريق'
          : 'MAKANK Delivery Services car driving on the road'
      }
    >
      {/* Horizon glow in brand blue/red */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-10 h-32 opacity-60"
        style={{
          background:
            'radial-gradient(ellipse 70% 62% at 52% 100%, rgba(22,119,255,0.45), rgba(227,30,36,0.18) 55%, transparent 80%)',
        }}
      />

      {/* Skyline silhouette */}
      <svg
        aria-hidden="true"
        viewBox="0 0 760 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-14 h-24 w-full opacity-25 sm:h-28"
      >
        <path
          d="M0 120 V78 h34 V52 h22 v26 h26 V38 h18 l8-22 8 22 h16 v40 h30 V60 h24 v18 h28 V30 h14 l6-30 6 30 h14 v48 h32 V56 h22 v22 h30 V44 h18 v34 h28 V64 h24 v14 h30 V36 h16 l7-24 7 24 h16 v42 h30 V58 h22 v20 h28 V48 h18 v30 h26 V66 h24 v12 h30 V40 h16 v38 h28 V62 h22 v16 h34 V120 Z"
          fill="#4DA3FF"
        />
      </svg>

      {/* Speed streaks */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-20 top-5 overflow-hidden">
        <span className="fdl-speed-line left-[6%] top-[16%] w-28" style={{ animationDelay: '0s', animationDuration: '1.6s' }} />
        <span className="fdl-speed-line left-[44%] top-[30%] w-36" style={{ animationDelay: '-0.5s', animationDuration: '1.3s' }} />
        <span className="fdl-speed-line left-[16%] top-[48%] w-24" style={{ animationDelay: '-0.9s', animationDuration: '1.5s' }} />
        <span className="fdl-speed-line left-[64%] top-[62%] w-32" style={{ animationDelay: '-0.3s', animationDuration: '1.2s' }} />
        <span className="fdl-speed-line left-[30%] top-[78%] w-20" style={{ animationDelay: '-1.1s', animationDuration: '1.75s' }} />
      </div>

      {/* Floating price / COD badges */}
      <div aria-hidden="true" className="makank-float absolute left-4 top-4 z-20 rounded-2xl bg-white/95 px-3.5 py-2 text-center shadow-lg sm:left-6 sm:top-6">
        <div className="font-num text-lg font-black leading-none text-[#0B2A5B]">25</div>
        <div className="mt-0.5 text-[10px] font-bold text-[#E31E24]">{isAr ? 'درهم داخل الإمارات' : 'AED within UAE'}</div>
      </div>
      <div
        aria-hidden="true"
        className="makank-float absolute right-4 top-4 z-20 rounded-2xl bg-[#E31E24] px-3.5 py-2 text-center text-white shadow-lg sm:right-6 sm:top-6"
        style={{ animationDelay: '-2.4s' }}
      >
        <div className="text-sm font-black leading-none">{isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery'}</div>
        <div className="mt-0.5 text-[10px] font-bold text-white/85">{isAr ? 'فلوسك توصلك ثاني يوم' : 'Paid to you next day'}</div>
      </div>

      {/* The real MAKANK car, driving in then cruising */}
      <div className="fdl-car-enter relative z-10 mx-auto max-w-[680px]">
        <div className="fdl-car-cruise">
          <img
            src={MAKANK_CAR_IMG}
            alt=""
            width={742}
            height={334}
            className="h-auto w-full select-none rounded-[1.4rem] shadow-[0_18px_44px_rgba(0,0,0,0.35)]"
            draggable={false}
          />
        </div>
      </div>

      {/* Moving road */}
      <div aria-hidden="true" className="relative z-0 mx-auto -mt-3 h-9 max-w-[720px] overflow-hidden rounded-xl bg-gradient-to-b from-[#14264A] to-[#081A3A]">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-[#1677FF]/70" />
        <div className="fdl-road-dashes absolute left-0 top-1/2 flex -translate-y-1/2 gap-11">
          {Array.from({ length: 22 }).map((_, i) => (
            <span
              key={i}
              className={`h-1 w-12 shrink-0 rounded-full ${i % 2 === 0 ? 'bg-[#4DA3FF]/80' : 'bg-white/35'}`}
            />
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#E31E24] via-[#1677FF] to-[#E31E24]" />
      </div>

      <p className="relative z-10 mt-4 text-center text-sm font-extrabold tracking-wide text-white">
        {isAr ? 'مكانك.. توصيلك بأمان' : 'MAKANK.. Your Delivery, Safely'}
        <span className="mx-2 text-[#E31E24]">•</span>
        <span className="font-num text-[#9CC8FF]">MAKANK DELIVERY SERVICES</span>
      </p>
    </div>
  );
}
