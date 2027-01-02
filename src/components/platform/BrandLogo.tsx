import { BRAND_CONFIG } from '../../config/brand';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * MAKANK geometric M emblem in company navy, blue and red.
 */
export function BrandLogo({ className = '', size = 34 }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-[#0B2A5B] ring-1 ring-[#1677FF]/50 ${className}`}
      style={{ width: size, height: size }}
      aria-label={BRAND_CONFIG.nameAr}
    >
      <svg width={Math.round(size * 0.72)} height={Math.round(size * 0.72)} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M4 24V8l8 9 4-5 4 5 8-9v16" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 24h10" stroke="#1677FF" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M18 24h10" stroke="#E31E24" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}
