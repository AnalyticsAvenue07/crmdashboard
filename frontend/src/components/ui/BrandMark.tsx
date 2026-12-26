import React from 'react';
import { cn } from '../../lib/utils';

interface BrandMarkProps {
  variant?: 'default' | 'organic';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'default',
  size = 'md',
  className,
}) => {
  const sizeClass =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';

  const startColor = variant === 'organic' ? '#34D399' : '#5B8DEF';
  const endColor = variant === 'organic' ? '#2DD4BF' : '#7C83FD';
  const dotColor = variant === 'organic' ? '#A7F3D0' : '#34D399';
  const strokeColor = variant === 'organic' ? 'rgba(52, 211, 153, 0.38)' : 'rgba(91, 141, 239, 0.38)';
  const gradId = `tc-mark-${variant}-${size}`;

  return (
    <div
      className={cn(
        'relative rounded-[9px] flex items-center justify-center shrink-0 select-none overflow-hidden',
        sizeClass,
        className,
      )}
      style={{
        background: 'linear-gradient(135deg, #162036 0%, #0B101D 100%)',
        border: `1px solid ${strokeColor}`,
        boxShadow: `0 1px 0 rgba(255,255,255,0.08) inset, 0 6px 18px -6px ${
          variant === 'organic' ? 'rgba(52,211,153,0.35)' : 'rgba(91,141,239,0.4)'
        }`,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 36" fill="none" className="w-full h-full">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={startColor} />
            <stop offset="100%" stopColor={endColor} />
          </linearGradient>
        </defs>
        <path
          d="M9.5 12.5H19.5M14.5 12.5V24"
          stroke="#F1F5F9"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M26.5 15.2C25.6 13.6 24 12.5 22.1 12.5C19.3 12.5 17.5 14.9 17.5 18.25C17.5 21.6 19.3 24 22.1 24C24 24 25.6 22.9 26.5 21.3"
          stroke={`url(#${gradId})`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="26.8" cy="11.4" r="2.2" fill={dotColor} />
      </svg>
    </div>
  );
};
