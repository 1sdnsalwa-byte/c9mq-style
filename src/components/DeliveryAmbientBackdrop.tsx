import { useEffect, useState } from 'react';

interface DeliveryAmbientBackdropProps {
  /** Reduces backdrop contrast on data-heavy authenticated operational views. */
  subtle?: boolean;
}

/**
 * Restrained ambient logistics backdrop for C9MQ.
 * Decorative vector motorcycles, compact courier vehicles, floating parcels,
 * ribbon gift boxes, and translucent bubbles rendered purely via CSS transforms.
 */
export function DeliveryAmbientBackdrop({ subtle = false }: DeliveryAmbientBackdropProps) {
  const [pageHidden, setPageHidden] = useState(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncVisibility = () => setPageHidden(document.visibilityState === 'hidden');
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="c9mq-ambient-backdrop"
      data-paused={pageHidden ? 'true' : 'false'}
      className={`c9mq-ambient-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden select-none transition-opacity duration-300 print:hidden ${
        pageHidden ? 'c9mq-paused' : ''
      } ${subtle ? 'opacity-35' : 'opacity-100'}`}
    >
      {/* Subtle architectural horizon route tracks near bottom */}
      <div className="c9mq-route-line bottom-16" />
      <div className="c9mq-route-line c9mq-route-line-dashed bottom-8" />

      {/* Translucent drifting delivery bubbles */}
      <div className="c9mq-bubble left-[7%] top-[78%] h-14 w-14" style={{ animationDuration: '32s', animationDelay: '0s' }} />
      <div className="c9mq-bubble left-[22%] top-[86%] h-9 w-9" style={{ animationDuration: '26s', animationDelay: '-6s' }} />
      <div className="c9mq-bubble left-[46%] top-[82%] h-16 w-16" style={{ animationDuration: '36s', animationDelay: '-14s' }} />
      <div className="c9mq-bubble left-[68%] top-[88%] h-10 w-10" style={{ animationDuration: '28s', animationDelay: '-4s' }} />
      <div className="c9mq-bubble left-[85%] top-[80%] h-12 w-12" style={{ animationDuration: '34s', animationDelay: '-18s' }} />
      <div className="c9mq-bubble left-[92%] top-[72%] h-7 w-7" style={{ animationDuration: '24s', animationDelay: '-10s' }} />

      {/* Floating Delivery Package 1 (Upper Start Corner) */}
      <div
        className="c9mq-float-item left-[4%] top-[18%] text-[#A87D28]/18 dark:text-[#D6B36A]/15"
        style={{ animationDuration: '16s', animationDelay: '0s' }}
      >
        <svg width="40" height="40" viewBox="0 0 48 48" fill="none">
          <path d="M8 15L24 7L40 15V33L24 41L8 33V15Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M8 15L24 23L40 15" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M24 23V41" stroke="currentColor" strokeWidth="1.6" />
          <path d="M16 11L32 19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>

      {/* Floating Ribbon Gift Box 1 (Upper End Corner) */}
      <div
        className="c9mq-float-item right-[5%] top-[22%] text-[#A87D28]/18 dark:text-[#D6B36A]/16"
        style={{ animationDuration: '19s', animationDelay: '-5s' }}
      >
        <svg width="42" height="42" viewBox="0 0 48 48" fill="none">
          <rect x="9" y="20" width="30" height="21" rx="3" stroke="currentColor" strokeWidth="1.7" />
          <rect x="7" y="14" width="34" height="6" rx="2" stroke="currentColor" strokeWidth="1.7" />
          <path d="M24 14V41" stroke="currentColor" strokeWidth="1.7" />
          <path d="M24 14C24 14 17 13.5 17 9.5C17 7.5 18.8 6 20.8 6.5C22.8 7 24 11 24 14Z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M24 14C24 14 31 13.5 31 9.5C31 7.5 29.2 6 27.2 6.5C25.2 7 24 11 24 14Z" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </div>

      {/* Floating Delivery Package 2 (Mid-Left) */}
      <div
        className="c9mq-float-item left-[12%] top-[52%] text-[#475467]/15 dark:text-[#9BA9BA]/14"
        style={{ animationDuration: '22s', animationDelay: '-8s' }}
      >
        <svg width="34" height="34" viewBox="0 0 48 48" fill="none">
          <rect x="9" y="11" width="30" height="26" rx="4" stroke="currentColor" strokeWidth="1.7" />
          <path d="M19 11V21H29V11" stroke="currentColor" strokeWidth="1.6" />
          <path d="M14 30H22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>

      {/* Floating Gift Box 2 (Mid-Right) */}
      <div
        className="c9mq-float-item right-[11%] top-[58%] text-[#A87D28]/16 dark:text-[#D6B36A]/14"
        style={{ animationDuration: '18s', animationDelay: '-10s' }}
      >
        <svg width="36" height="36" viewBox="0 0 48 48" fill="none">
          <rect x="10" y="20" width="28" height="20" rx="3" stroke="currentColor" strokeWidth="1.7" />
          <rect x="8" y="14" width="32" height="6" rx="2" stroke="currentColor" strokeWidth="1.7" />
          <path d="M24 14V40" stroke="currentColor" strokeWidth="1.7" />
          <path d="M18 14C16.5 9.5 20.5 7 24 11.5C27.5 7 31.5 9.5 30 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>

      {/* Animated Compact Delivery Car 1 (Cruising Left-to-Right, restrained pace) */}
      <div
        className="c9mq-vehicle-ltr bottom-[60px] text-[#1D3554]/20 dark:text-[#D6B36A]/20"
        style={{ animationDuration: '38s', animationDelay: '-6s' }}
      >
        <svg width="82" height="38" viewBox="0 0 96 44" fill="none">
          <path d="M2 22H11M5 27H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
          <path
            d="M16 29V15C16 12.8 17.8 11 20 11H55L66 19H76C79.3 19 82 21.7 82 25V29C82 30.7 80.7 32 79 32H74M56 32H34M22 32H18C16.9 32 16 31.1 16 30Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M55 13.5V19H64" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="24" y="16" width="16" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M32 16V26" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="28" cy="32" r="5.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="28" cy="32" r="1.8" fill="currentColor" />
          <circle cx="68" cy="32" r="5.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="68" cy="32" r="1.8" fill="currentColor" />
        </svg>
      </div>

      {/* Animated Delivery Motorcycle 1 (Cruising Left-to-Right) */}
      <div
        className="c9mq-vehicle-ltr bottom-[26px] text-[#A87D28]/24 dark:text-[#E2C587]/22"
        style={{ animationDuration: '28s', animationDelay: '-2s' }}
      >
        <svg width="64" height="36" viewBox="0 0 76 42" fill="none">
          <path d="M2 21H9M4 26H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
          <rect x="14" y="13" width="15" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M14 18H29" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M22 29L30 22H44L52 13H57M45 22L55 29M30 22L36 29H48"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M60 15L66 13M60 17L67 17" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
          <circle cx="22" cy="31" r="6" stroke="currentColor" strokeWidth="2" />
          <circle cx="22" cy="31" r="2" fill="currentColor" />
          <circle cx="56" cy="31" r="6" stroke="currentColor" strokeWidth="2" />
          <circle cx="56" cy="31" r="2" fill="currentColor" />
        </svg>
      </div>

      {/* Animated Compact Delivery Car 2 (Cruising Right-to-Left) */}
      <div
        className="c9mq-vehicle-rtl bottom-[60px] text-[#475467]/18 dark:text-[#9BA9BA]/18"
        style={{ animationDuration: '44s', animationDelay: '-20s' }}
      >
        <svg width="74" height="34" viewBox="0 0 96 44" fill="none">
          <path d="M2 22H11M5 27H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
          <path
            d="M16 29V19C16 17.5 17 16.2 18.5 15.8L29 12H54L65 18.5H77C80 18.5 82 21 82 24V29C82 30.7 80.7 32 79 32H74M56 32H34M22 32H18C16.9 32 16 31.1 16 30Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M35 12V19H62" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="28" cy="32" r="5.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="68" cy="32" r="5.5" stroke="currentColor" strokeWidth="2" />
        </svg>
      </div>

      {/* Animated Delivery Motorcycle 2 (Cruising Right-to-Left) */}
      <div
        className="c9mq-vehicle-rtl bottom-[26px] text-[#A87D28]/20 dark:text-[#D6B36A]/18"
        style={{ animationDuration: '34s', animationDelay: '-14s' }}
      >
        <svg width="60" height="32" viewBox="0 0 76 42" fill="none">
          <path d="M2 21H9M4 26H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
          <rect x="14" y="13" width="15" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M22 29L30 22H44L52 13H57M45 22L55 29M30 22L36 29H48"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="22" cy="31" r="6" stroke="currentColor" strokeWidth="2" />
          <circle cx="56" cy="31" r="6" stroke="currentColor" strokeWidth="2" />
        </svg>
      </div>
    </div>
  );
}
