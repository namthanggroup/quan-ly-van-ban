import React from 'react';

const VARIANT_CLASSES = {
  // Primary Nam Thắng: Nền #8BC34A + Chữ tối #0F1F0E (Carbon-On-Lime Rule - WCAG AAA)
  primary:
    'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] hover:bg-[#7CB342] active:bg-[#689F38] shadow-2xs font-semibold',
  // Secondary Enterprise: Nền trắng + Viền #CBD5E1
  secondary:
    'bg-white text-[#1F2937] border border-[#CBD5E1] hover:bg-[#F1F5F9] active:bg-slate-200 shadow-2xs font-medium',
  // EV Technical Outline/Tint
  ev: 'bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD] hover:bg-[#BAE6FD]/60 font-semibold',
  // Deep Forest Solid
  'ev-solid':
    'bg-[#2E7D32] text-white border border-[#1B5E20] hover:bg-[#1B5E20] active:bg-[#0F1F0E] shadow-2xs font-semibold',
  // Danger Outline
  danger:
    'bg-white text-[#DC2626] border border-[#FECACA] hover:bg-[#FEF2F2] hover:border-[#DC2626]/40 active:bg-red-100 font-medium',
  // Danger Solid
  'danger-solid':
    'bg-[#DC2626] text-white border border-[#B91C1C] hover:bg-[#B91C1C] active:bg-red-800 shadow-2xs font-semibold',
  // Ghost
  ghost:
    'bg-transparent text-[#475569] border border-transparent hover:bg-[#F1F5F9] hover:text-[#0F172A] font-medium',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-md',
  lg: 'h-10 px-4 text-sm gap-2 rounded-md',
};

export const Button = React.forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    isLoading = false,
    leftIcon,
    rightIcon,
    className = '',
    disabled,
    children,
    type = 'button',
    ...props
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      className={[
        'inline-flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8BC34A]/50 disabled:opacity-50 disabled:pointer-events-none',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {isLoading ? (
        <svg
          className="animate-spin h-4 w-4 shrink-0 text-current"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
      ) : (
        leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>
      )}
      <span className="inline-flex items-center gap-1.5 truncate">{children}</span>
      {!isLoading && rightIcon && (
        <span className="shrink-0 inline-flex items-center">{rightIcon}</span>
      )}
    </button>
  );
});

export default Button;
