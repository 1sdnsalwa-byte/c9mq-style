/**
 * Original sporty red delivery vehicle vector illustration & animation.
 * Zero logos, zero text, zero watermarks. Pure SVG + GPU-composited CSS motion.
 */
export function SportyDeliveryCar({ lang }: { lang: 'ar' | 'en' }) {
  return (
    <div
      className="relative w-full overflow-hidden rounded-3xl border border-[#C8A24A]/25 bg-gradient-to-b from-[#171A22] via-[#111318] to-[#0B0D12] px-3 pb-4 pt-8 shadow-[0_24px_60px_rgba(0,0,0,0.28)] sm:px-6 sm:pt-10"
      dir="ltr"
      aria-label={
        lang === 'ar'
          ? 'سيارة توصيل حمراء رياضية متحركة على طريق سريع'
          : 'Animated sporty red delivery vehicle driving on a highway'
      }
    >
      {/* Ambient gold horizon glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-12 h-24 opacity-45"
        style={{
          background:
            'radial-gradient(ellipse 68% 60% at 52% 100%, rgba(200,162,74,0.34), rgba(200,29,37,0.14) 50%, transparent 78%)',
        }}
      />

      {/* Animated speed streaks */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-6 bottom-16 overflow-hidden">
        <span className="fdl-speed-line left-[8%] top-[18%] w-24" style={{ animationDelay: '0s', animationDuration: '1.7s' }} />
        <span className="fdl-speed-line left-[42%] top-[30%] w-32" style={{ animationDelay: '-0.5s', animationDuration: '1.35s' }} />
        <span className="fdl-speed-line left-[18%] top-[48%] w-20" style={{ animationDelay: '-0.9s', animationDuration: '1.55s' }} />
        <span className="fdl-speed-line left-[62%] top-[62%] w-28" style={{ animationDelay: '-0.3s', animationDuration: '1.25s' }} />
        <span className="fdl-speed-line left-[30%] top-[76%] w-16" style={{ animationDelay: '-1.1s', animationDuration: '1.8s' }} />
      </div>

      {/* Vehicle + Highway SVG */}
      <svg
        viewBox="0 0 760 270"
        className="relative z-10 mx-auto h-auto w-full max-w-[760px] overflow-visible"
        role="img"
        aria-hidden="true"
      >
        <defs>
          {/* Metallic sporty crimson paint */}
          <linearGradient id="fdlBodyRed" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F03E48" />
            <stop offset="38%" stopColor="#CF1E28" />
            <stop offset="76%" stopColor="#9B1219" />
            <stop offset="100%" stopColor="#650A0F" />
          </linearGradient>

          <linearGradient id="fdlBodyHighlight" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FF888F" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#CF1E28" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="fdlWindowGlass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3B4559" />
            <stop offset="45%" stopColor="#171C26" />
            <stop offset="100%" stopColor="#090B10" />
          </linearGradient>

          <linearGradient id="fdlHeadlightBeam" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#FFF6D6" stopOpacity="0.58" />
            <stop offset="50%" stopColor="#DFBE70" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#DFBE70" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="fdlTaillightGlow" x1="100%" y1="50%" x2="0%" y2="50%">
            <stop offset="0%" stopColor="#FF3B47" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#FF3B47" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="fdlGoldAccent" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9A7828" />
            <stop offset="50%" stopColor="#E6C97A" />
            <stop offset="100%" stopColor="#C8A24A" />
          </linearGradient>

          <linearGradient id="fdlRimMetal" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E8EAF0" />
            <stop offset="50%" stopColor="#8E96A4" />
            <stop offset="100%" stopColor="#2A2F3A" />
          </linearGradient>

          <radialGradient id="fdlTireRubber" cx="50%" cy="50%" r="50%">
            <stop offset="68%" stopColor="#151820" />
            <stop offset="92%" stopColor="#0C0E13" />
            <stop offset="100%" stopColor="#222631" />
          </radialGradient>

          <linearGradient id="fdlRoadSurface" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1D212B" />
            <stop offset="100%" stopColor="#0E1016" />
          </linearGradient>
        </defs>

        {/* Moving Asphalt Road & Golden Lane Lines */}
        <rect x="0" y="218" width="760" height="44" rx="8" fill="url(#fdlRoadSurface)" />
        <line x1="0" y1="219" x2="760" y2="219" stroke="#C8A24A" strokeOpacity="0.4" strokeWidth="1.5" />
        <g className="fdl-road-dashes">
          {Array.from({ length: 18 }).map((_, i) => (
            <rect
              key={i}
              x={i * 92}
              y={238}
              width="48"
              height="4"
              rx="2"
              fill={i % 2 === 0 ? '#DFBE70' : '#FFFFFF'}
              fillOpacity={i % 2 === 0 ? '0.68' : '0.28'}
            />
          ))}
        </g>

        {/* Vehicle Group: enters smoothly, then subtly cruises */}
        <g className="fdl-car-enter">
          <g className="fdl-car-cruise">
            {/* Soft contact shadow on road */}
            <ellipse cx="378" cy="221" rx="228" ry="11" fill="#000000" fillOpacity="0.62" />

            {/* Forward LED headlight cone */}
            <polygon points="602,158 760,136 760,214 598,176" fill="url(#fdlHeadlightBeam)" />

            {/* Rear ruby taillight streak */}
            <polygon points="154,142 36,136 36,162 154,158" fill="url(#fdlTaillightGlow)" />

            {/* Sporty Rear Roof Spoiler */}
            <path
              d="M158 84 L196 76 L206 88 L170 92 Z"
              fill="#8D1118"
              stroke="#FF6B74"
              strokeOpacity="0.4"
              strokeWidth="0.8"
            />

            {/* Main Aerodynamic Sporty Delivery Body (Zero logos / Zero text) */}
            <path
              d="M152 178
                 C147 166 146 146 154 128
                 L178 90
                 C186 78 198 73 216 72
                 L404 71
                 C426 71 446 78 468 94
                 L514 124
                 C545 129 576 138 594 148
                 C607 155 612 167 608 182
                 L598 196
                 C593 201 584 203 572 203
                 L544 203
                 C542 170 518 148 488 148
                 C458 148 434 170 432 203
                 L318 203
                 C316 170 292 148 262 148
                 C232 148 208 170 206 203
                 L174 203
                 C160 203 154 192 152 178 Z"
              fill="url(#fdlBodyRed)"
            />

            {/* Lower Dark Aero Splitter & Side Skirt */}
            <path
              d="M156 186 L206 186 L206 203 L172 203 C160 203 156 196 156 186 Z"
              fill="#111318"
            />
            <rect x="316" y="191" width="118" height="12" rx="3" fill="#111318" />
            <path
              d="M544 190 L608 182 C606 194 596 203 580 203 L544 203 Z"
              fill="#111318"
            />

            {/* Glossy Upper Roofline & Hood Specular Reflection */}
            <path
              d="M198 81 C212 75 230 74 252 74 L402 73 C424 73 444 80 463 94 L496 117 C452 104 420 87 386 85 L210 86 Z"
              fill="url(#fdlBodyHighlight)"
            />

            {/* Sleek Metallic Gold Pinstripe Trim (charcoal + white + gold cohesion) */}
            <path
              d="M168 158 C242 152 356 142 544 146 C568 147 586 151 598 156"
              fill="none"
              stroke="url(#fdlGoldAccent)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeOpacity="0.92"
            />

            {/* Crisp Sculpted Shoulder Crease */}
            <path
              d="M188 128 C258 124 364 123 488 129"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.32"
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            {/* Panoramic Tinted Window Greenhouse (driver cabin + sleek cargo window panel) */}
            <path
              d="M212 89
                 L394 88
                 C416 88 434 95 454 109
                 L485 128
                 L202 124
                 C195 110 200 94 212 89 Z"
              fill="url(#fdlWindowGlass)"
              stroke="#0B0D12"
              strokeWidth="2"
            />
            {/* Cabin B-pillar divider */}
            <line x1="364" y1="88" x2="354" y2="126" stroke="#111318" strokeWidth="5" />
            {/* C-pillar clean sporty accent */}
            <line x1="258" y1="89" x2="246" y2="125" stroke="#8C1017" strokeWidth="4" strokeOpacity="0.85" />
            {/* Window Diagonal Reflection */}
            <polygon points="382,91 404,91 384,125 366,125" fill="#FFFFFF" fillOpacity="0.14" />
            <polygon points="274,92 292,92 276,123 262,123" fill="#FFFFFF" fillOpacity="0.09" />

            {/* Side Mirror */}
            <path
              d="M446 118 L462 114 C467 113 470 116 470 120 C470 124 466 126 460 126 L446 124 Z"
              fill="#B3161E"
              stroke="#FF7E85"
              strokeOpacity="0.4"
              strokeWidth="0.8"
            />

            {/* Flush Door Handle */}
            <rect x="336" y="138" width="22" height="4.5" rx="2.2" fill="#181B22" />
            <rect x="242" y="139" width="18" height="4" rx="2" fill="#181B22" />

            {/* Wheel Arch Shadows */}
            <path d="M206 203 C206 169 231 146 262 146 C293 146 318 169 318 203" fill="#0B0D12" />
            <path d="M432 203 C432 169 457 146 488 146 C519 146 544 169 544 203" fill="#0B0D12" />

            {/* Front Sharp LED Headlight */}
            <path
              d="M558 152 L598 156 C603 160 603 167 596 170 L562 165 C556 162 555 156 558 152 Z"
              fill="#FFF9E6"
            />
            <line x1="560" y1="158" x2="594" y2="162" stroke="#DFBE70" strokeWidth="1.5" />

            {/* Front Grille Intake */}
            <path
              d="M582 174 L608 173 L606 186 L584 186 Z"
              fill="#111318"
            />

            {/* Rear Sleek LED Taillight */}
            <path
              d="M153 136 L174 138 L170 152 L149 149 Z"
              fill="#FF3B47"
            />

            {/* Front & Rear Spinning Multi-Spoke Alloy Wheels */}
            {[262, 488].map((cx) => (
              <g key={cx} className="fdl-wheel-spin">
                {/* Rubber Tire */}
                <circle cx={cx} cy={196} r={34} fill="url(#fdlTireRubber)" stroke="#2A2F3A" strokeWidth="1.5" />
                {/* Alloy Rim Ring */}
                <circle cx={cx} cy={196} r={22} fill="#181C24" stroke="url(#fdlRimMetal)" strokeWidth="2.8" />
                {/* Brake Disc Glow */}
                <circle cx={cx} cy={196} r={14} fill="none" stroke="#C8A24A" strokeOpacity="0.45" strokeWidth="1.5" />
                {/* Sporty Red Brake Caliper Accent */}
                <path d={`M${cx + 8} ${188} A11 11 0 0 1 ${cx + 10} ${202}`} fill="none" stroke="#E0313A" strokeWidth="3.5" strokeLinecap="round" />
                {/* 5 Sporty Twin Spokes */}
                {[0, 72, 144, 216, 288].map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  const x2 = cx + Math.cos(rad) * 20;
                  const y2 = 196 + Math.sin(rad) * 20;
                  return (
                    <line
                      key={deg}
                      x1={cx}
                      y1={196}
                      x2={x2}
                      y2={y2}
                      stroke="#E5E7EB"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  );
                })}
                {/* Gold Center Cap */}
                <circle cx={cx} cy={196} r={5.2} fill="#C8A24A" stroke="#111318" strokeWidth="1.2" />
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}
