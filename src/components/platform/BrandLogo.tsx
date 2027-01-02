import { BRAND_CONFIG } from '../../config/brand';
import { MAKANK_MARK_IMG } from '../../assets/makankAssets';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * Official MAKANK emblem (red diamond + navy M) from the company artwork.
 */
export function BrandLogo({ className = '', size = 34 }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-[#1677FF]/40 ${className}`}
      style={{ width: size, height: size }}
      aria-label={BRAND_CONFIG.nameAr}
    >
      <img
        src={MAKANK_MARK_IMG}
        alt=""
        width={size}
        height={size}
        className="h-full w-full object-contain p-[2px]"
        draggable={false}
      />
    </span>
  );
}
