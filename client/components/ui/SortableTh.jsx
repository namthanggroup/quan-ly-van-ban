import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export function toggleSortState(prev, key, defaultDir = 'asc') {
  if (!prev || prev.key !== key) return { key, dir: defaultDir };
  if (prev.dir === 'asc') return { key, dir: 'desc' };
  return null;
}

export function sortRows(rows, sort, getters) {
  if (!sort || !sort.key || !getters[sort.key]) return rows;
  const getter = getters[sort.key];
  const factor = sort.dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const va = getter(a) ?? '';
    const vb = getter(b) ?? '';
    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * factor;
    }
    return String(va).localeCompare(String(vb), 'vi') * factor;
  });
}

export function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  className = 'px-4 py-3',
  align = 'left',
}) {
  const isActive = sort?.key === sortKey;
  const dir = isActive ? sort?.dir : null;

  const justifyClass =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
      ? 'justify-center'
      : 'justify-start';

  return (
    <th className={`${className} whitespace-nowrap select-none`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`group inline-flex items-center gap-1.5 w-full ${justifyClass} whitespace-nowrap uppercase tracking-wider font-inherit text-inherit hover:text-[#2E7D32] transition-colors cursor-pointer`}
      >
        <span className={isActive ? 'text-[#2E7D32]' : undefined}>{label}</span>
        {isActive && dir === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[#2E7D32]" />
        ) : isActive && dir === 'desc' ? (
          <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[#2E7D32]" />
        ) : (
          <ArrowUpDown className="w-3.5 h-3.5 shrink-0 text-[#94A3B8] opacity-65 group-hover:opacity-100 group-hover:text-[#2E7D32] transition-opacity" />
        )}
      </button>
    </th>
  );
}

export default SortableTh;
