import { BRAND_CONFIG } from '../../config/brand';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * Original geometric brand emblem (charcoal rounded square with gold speed-line & delivery mark).
 */
export function BrandLogo({ className = '', size = 34 }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-[#111318] text-[#DFBE70] ring-1 ring-[#C8A24A]/45 ${className}`}
      style={{ width: size, height: size }}
      aria-label={BRAND_CONFIG.nameAr}
    >
      <svg
        width={Math.round(size * 0.68)}
        height={Math.round(size * 0.68)}
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M3 10.5H8.5M2 14.5H6.5"
          stroke="#DFBE70"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M8.5 18.5L11.5 9.5H20L24.5 15L23.5 18.5H8.5Z"
          stroke="#C8A24A"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="12.5" cy="19.5" r="2.2" fill="#DFBE70" />
        <circle cx="20.5" cy="19.5" r="2.2" fill="#DFBE70" />
      </svg>
    </span>
  );
}
