import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';

export function SearchBar({
  value,
  onSearch,
  placeholder = 'Nhập từ khóa tìm kiếm...',
  className = '',
  inputClassName = '',
  buttonLabel = 'Tìm kiếm',
  size = 'sm',
  disabled = false,
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleSubmit = () => {
    onSearch(draft.trim());
  };

  const handleClear = () => {
    setDraft('');
    if (value !== '') {
      onSearch('');
    }
  };

  const isSmall = size === 'sm';

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="relative flex-1 min-w-0">
        <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={draft}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            onSearch(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={placeholder}
          className={`w-full pl-9 ${draft || value ? 'pr-8' : 'pr-3'} ${
            isSmall ? 'h-9 text-xs' : 'h-9 text-sm'
          } border border-[#CBD5E1] rounded-md bg-white text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/30 focus:border-[#8BC34A] transition ${inputClassName}`}
        />
        {(draft || value) && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            title="Xóa từ khóa tìm kiếm"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={handleSubmit}
        className={`shrink-0 inline-flex items-center justify-center gap-1.5 h-9 ${
          isSmall ? 'px-3 text-xs' : 'px-3.5 text-sm'
        } rounded-md bg-[#8BC34A] hover:bg-[#7CB342] active:bg-[#689F38] text-[#0F1F0E] font-semibold border border-[#7CB342] shadow-2xs transition whitespace-nowrap cursor-pointer disabled:opacity-50`}
      >
        <Search className="w-3.5 h-3.5" />
        <span>{buttonLabel}</span>
      </button>
    </div>
  );
}

export default SearchBar;
