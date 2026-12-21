export interface LAWordmarkProps {
  variant?: 'light' | 'dark' | 'gold' | 'cocoa';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const WORDMARK_HEIGHTS: Record<NonNullable<LAWordmarkProps['size']>, string> = {
  sm: 'h-8 sm:h-9',
  md: 'h-10 sm:h-11',
  lg: 'h-12 sm:h-14',
};

/**
 * Renders the authentic Louis-Aline Chocolatier wordmark at its natural
 * 3.89:1 aspect ratio without stretching, recoloring, or cropping.
 */
export function LAWordmark({ variant = 'light', size = 'md', className = '' }: LAWordmarkProps) {
  const isDarkSurface = variant === 'dark' || variant === 'gold';
  const src = isDarkSurface ? '/assets/logo-gold.png' : '/assets/logo.png';

  return (
    <img
      src={src}
      alt="Louis-Aline Chocolatier"
      width={350}
      height={90}
      className={`${WORDMARK_HEIGHTS[size]} w-auto max-w-none object-contain select-none ${className}`}
      draggable={false}
    />
  );
}
