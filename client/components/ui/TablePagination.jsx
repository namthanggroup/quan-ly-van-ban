import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';

export default function TablePagination({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [20, 50, 100],
  itemLabel = 'văn bản',
}) {
  if (totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, totalItems);

  const getPageNumbers = () => {
    const pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push('...');
      const start = Math.max(2, safePage - 1);
      const end = Math.min(totalPages - 1, safePage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-xs text-[#475569]">
      <div className="flex items-center justify-between sm:justify-start gap-2 flex-wrap min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline">Hiển thị</span>
          <div className="w-36 sm:w-44">
            <SearchableSelect
              size="sm"
              value={pageSize}
              options={pageSizeOptions.map((size) => ({
                value: size,
                label: `${size} ${itemLabel} / trang`,
              }))}
              onChange={(val) => {
                const nextSize = Number(val) || 20;
                onPageSizeChange(nextSize);
                onPageChange(1);
              }}
            />
          </div>
        </div>

        <span className="text-[11px] sm:text-xs truncate">
          (Từ <strong className="text-[#0F172A] font-mono">{startIdx}</strong> –{' '}
          <strong className="text-[#0F172A] font-mono">{endIdx}</strong> trên tổng số{' '}
          <strong className="text-[#2E7D32] font-mono">{totalItems}</strong> {itemLabel})
        </span>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="h-8 px-2.5 rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] disabled:opacity-40 disabled:cursor-not-allowed transition inline-flex items-center gap-1 font-medium cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> <span className="text-xs">Trước</span>
        </button>

        <span className="sm:hidden font-mono text-xs font-semibold text-[#0F172A]">
          Trang {safePage} / {totalPages}
        </span>

        <div className="hidden sm:flex items-center gap-1">
          {getPageNumbers().map((p, idx) =>
            p === '...' ? (
              <span key={`ellipsis-${idx}`} className="px-2 py-1 text-[#64748B] font-mono">
                ...
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`min-w-[32px] h-8 px-2.5 rounded-md text-xs font-mono font-bold transition cursor-pointer ${
                  p === safePage
                    ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                    : 'border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9]'
                }`}
              >
                {p}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="h-8 px-2.5 rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] disabled:opacity-40 disabled:cursor-not-allowed transition inline-flex items-center gap-1 font-medium cursor-pointer"
        >
          <span className="text-xs">Sau</span> <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
