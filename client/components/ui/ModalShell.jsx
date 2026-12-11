import React, { useEffect, useRef } from 'react';

const TOP_ACCENT_BAR = {
  brand: 'bg-[#8BC34A]',
  danger: 'bg-[#DC2626]',
  warning: 'bg-[#DC2626]',
  ev: 'bg-[#2E7D32]',
  neutral: 'bg-[#64748B]',
};

const SIZE_CLASSES = {
  sm: 'max-w-[440px]',
  md: 'max-w-[640px]',
  lg: 'max-w-[800px]',
  xl: 'max-w-[1040px]',
};

function renderModalIcon(icon) {
  if (!icon) return null;
  if (React.isValidElement(icon)) return icon;
  if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && '$$typeof' in icon)) {
    const IconComponent = icon;
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F1F8E9] text-[#2E7D32]">
        <IconComponent className="h-5 w-5" />
      </span>
    );
  }
  return icon;
}

export function ModalShell({
  open = false,
  onClose,
  title,
  subtitle,
  headerBadges,
  icon,
  variant = 'brand',
  size = 'lg',
  maxWidth,
  children,
  footer,
  closeOnBackdropClick = true,
  bodyClassName,
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-hidden">
      <div
        className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] transition-opacity"
        onClick={closeOnBackdropClick ? onClose : undefined}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full bg-white rounded-t-2xl sm:rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col max-h-[92dvh] sm:max-h-[90vh] overflow-hidden ${
          maxWidth || SIZE_CLASSES[size] || SIZE_CLASSES.lg
        }`}
      >
        {/* 1. Top Accent Bar 3px chuẩn Nam Thắng */}
        <div className={`h-[3px] w-full shrink-0 ${TOP_ACCENT_BAR[variant] || TOP_ACCENT_BAR.brand}`} />

        {/* 2. Sticky Header */}
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] bg-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            {icon && <div className="shrink-0 mt-0.5">{renderModalIcon(icon)}</div>}
            <div className="min-w-0">
              {headerBadges && (
                <div className="flex flex-wrap items-center gap-1.5 mb-1">{headerBadges}</div>
              )}
              {title && (
                <h3 className="text-[16px] sm:text-[18px] leading-[24px] sm:leading-[26px] font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{subtitle}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            title="Đóng (Esc)"
            className="p-2 sm:p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* 3. Scrollable Body */}
        <div className={`flex-1 overflow-y-auto overscroll-contain ${bodyClassName ?? 'p-4 sm:p-5 space-y-4'}`}>
          {children}
        </div>

        {/* 4. Sticky Footer */}
        {footer && (
          <div className="px-4 py-3 sm:px-5 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export default ModalShell;
