import React from 'react';
import { Link } from 'react-router-dom';

const SIZE_MAP = {
  // Tỉ lệ chuẩn Ngang 9X : Cao 5.8X (aspect-[90/58]) đồng bộ AppNhanSu
  sm: { box: 'w-[45px] h-[29px]', title: 'text-xs', sub: 'text-[10px]' },
  md: { box: 'w-[54px] h-[35px]', title: 'text-[13px]', sub: 'text-[11px]' },
  lg: { box: 'w-[72px] h-[46px]', title: 'text-base', sub: 'text-xs' },
};

export function BrandLogo({
  appName = 'Ban Hành Văn Bản',
  collapsed = false,
  to = '/',
  onClick,
  size = 'md',
}) {
  const s = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <Link
      to={to}
      onClick={onClick}
      className="inline-flex items-center gap-2.5 group select-none focus:outline-none"
      title={`NAM THẮNG GROUP - ${appName}`}
    >
      <div
        className={`${s.box} aspect-[90/58] shrink-0 relative flex items-center justify-center rounded-md bg-white p-0.5 border border-slate-200/80 shadow-2xs group-hover:border-[#8BC34A] transition-colors overflow-hidden`}
      >
        <img
          src="/images/logo-nam-thang.png"
          alt="Nam Thắng Group Logo"
          className="w-full h-full object-contain"
        />
      </div>

      {!collapsed && (
        <div className="flex flex-col min-w-0 text-left">
          <span
            className={`font-heading font-extrabold text-[#0F172A] ${s.title} tracking-tight leading-tight uppercase group-hover:text-[#2E7D32] transition-colors truncate`}
          >
            NAM THẮNG GROUP
          </span>
          <span
            className={`${s.sub} font-semibold text-[#2E7D32] leading-tight truncate mt-0.5`}
          >
            {appName}
          </span>
        </div>
      )}
    </Link>
  );
}

export default BrandLogo;
