import React, { useEffect, useMemo } from 'react';
import { CheckSquare, Square, ArrowRight } from 'lucide-react';
import { APPROVAL_TIERS } from '../constants';

export default function ApproverTierSelector({
  allUsers = [],
  selectedCompanyId = null,
  selectedIds = [],
  onChangeSelectedIds,
  showAllCompanies = false,
  onChangeShowAllCompanies = null,
  forceShowAll = false,
  compact = false,
}) {
  const cid = selectedCompanyId ? Number(selectedCompanyId) : null;

  // Compute all currently visible/eligible approver IDs across the 6 tiers
  const visibleUserIdSet = useMemo(() => {
    const validRoles = new Set(APPROVAL_TIERS.map((t) => t.role));
    const set = new Set();
    for (const u of allUsers) {
      if (!validRoles.has(u.role)) continue;
      const isVisible =
        forceShowAll ||
        showAllCompanies ||
        !cid ||
        u.can_all_companies ||
        u.managed_company_ids?.includes(cid);
      if (isVisible) {
        set.add(Number(u.id));
      }
    }
    return set;
  }, [allUsers, cid, showAllCompanies, forceShowAll]);

  // Auto-prune any hidden/stale approver IDs from other companies so visible checkboxes ALWAYS match total count 100%
  useEffect(() => {
    if (!allUsers.length || !selectedIds.length || !onChangeSelectedIds) return;
    const cleaned = selectedIds.filter((id) => visibleUserIdSet.has(Number(id)));
    if (cleaned.length !== selectedIds.length) {
      onChangeSelectedIds(cleaned);
    }
  }, [allUsers, selectedIds, visibleUserIdSet, onChangeSelectedIds]);

  const toggleUser = (uid) => {
    const numId = Number(uid);
    if (selectedIds.includes(numId)) {
      onChangeSelectedIds(selectedIds.filter((x) => x !== numId));
    } else {
      onChangeSelectedIds([...selectedIds, numId]);
    }
  };

  const clearTierRole = (role) => {
    const roleUserIds = new Set(
      allUsers.filter((u) => u.role === role).map((u) => Number(u.id))
    );
    onChangeSelectedIds(selectedIds.filter((id) => !roleUserIds.has(Number(id))));
  };

  // Build live summary grouped by APPROVAL_TIERS order
  const selectedSummaryStages = APPROVAL_TIERS.map((tier) => {
    const picked = allUsers.filter(
      (u) => u.role === tier.role && selectedIds.includes(Number(u.id))
    );
    return { ...tier, picked };
  }).filter((g) => g.picked.length > 0);

  return (
    <div className="space-y-3">
      {onChangeShowAllCompanies && !forceShowAll && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#64748B]">
            Nhấp chọn người nhận trình ký theo thứ tự cấp bậc từ thấp đến lớn:
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#475569] shrink-0">
            <input
              type="checkbox"
              checked={showAllCompanies}
              onChange={(e) => onChangeShowAllCompanies(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
            />
            <span>Hiện lãnh đạo toàn Tập đoàn</span>
          </label>
        </div>
      )}

      <div className="space-y-2.5">
        {APPROVAL_TIERS.map((tier) => {
          const candidates = allUsers.filter(
            (u) =>
              u.role === tier.role &&
              (forceShowAll ||
                showAllCompanies ||
                !cid ||
                u.can_all_companies ||
                u.managed_company_ids?.includes(cid))
          );

          const tierPickedCount = candidates.filter((u) =>
            selectedIds.includes(Number(u.id))
          ).length;

          return (
            <div
              key={tier.role}
              className={`rounded-lg border transition ${
                tierPickedCount > 0
                  ? 'border-[#8BC34A] bg-[#F1F8E9]/40'
                  : 'border-[#E2E8F0] bg-[#F8FAFC]'
              } ${compact ? 'p-2' : 'p-2.5'}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded font-mono text-[11px] font-bold ${
                      tierPickedCount > 0
                        ? 'bg-[#8BC34A] text-[#0F1F0E]'
                        : 'bg-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    {tier.order}
                  </span>
                  <span className="text-xs font-bold text-[#0F172A]">{tier.label}</span>
                  {tierPickedCount > 0 && (
                    <span className="rounded bg-[#2E7D32] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                      Đã chọn {tierPickedCount}
                    </span>
                  )}
                </div>

                {tierPickedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => clearTierRole(tier.role)}
                    className="text-[11px] font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>

              {candidates.length === 0 ? (
                <div className="px-1 py-1 text-[11px] text-[#94A3B8]">
                  Chưa có tài khoản cấp {tier.label} cho đơn vị này.
                </div>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {candidates.map((u) => {
                    const checked = selectedIds.includes(Number(u.id));
                    const codes = u.can_all_companies
                      ? 'ALL'
                      : (u.assigned_companies || []).map((c) => c.code).join(', ') ||
                        u.company_code ||
                        '—';
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUser(u.id)}
                        className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                          checked
                            ? 'bg-[#F1F8E9] border-[#8BC34A] text-[#0F1F0E] font-semibold'
                            : 'bg-white border-[#E2E8F0] text-[#1F2937] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="truncate">
                            <strong>{u.full_name}</strong> —{' '}
                            <span className="text-[#475569] font-normal">{u.position_title}</span>
                          </div>
                          {!compact && (
                            <div className="text-[10px] text-[#64748B] font-mono">
                              [{codes}] {u.department || ''}
                            </div>
                          )}
                        </div>
                        {checked ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-[#2E7D32]" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-[#94A3B8]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Sequential Flow Summary */}
      <div className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9]/80 p-2.5 text-xs space-y-1.5">
        <div className="font-bold text-[#0F1F0E] flex items-center justify-between">
          <span>Luồng ký duyệt tuần tự đã chọn ({selectedIds.length} người):</span>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeSelectedIds([])}
              className="text-[11px] font-semibold text-[#DC2626] hover:underline cursor-pointer"
            >
              Xóa chọn tất cả
            </button>
          )}
        </div>

        {selectedSummaryStages.length === 0 ? (
          <div className="text-[11px] text-[#B45309] font-medium">
            Chưa chọn người ký duyệt nào. Vui lòng nhấp chọn ít nhất 1 người ở các cấp phía trên.
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-[#1B5E20]">
            <span className="rounded bg-white border border-[#C5E1A5] px-2 py-0.5 text-[#0F172A]">
              Người trình
            </span>
            {selectedSummaryStages.map((st) => (
              <React.Fragment key={st.role}>
                <ArrowRight className="w-3 h-3 text-[#2E7D32] shrink-0" />
                <span className="rounded bg-white border border-[#8BC34A] px-2 py-0.5 text-[#0F1F0E]">
                  {st.label} ({st.picked.map((p) => p.full_name).join(', ')})
                </span>
              </React.Fragment>
            ))}
            <ArrowRight className="w-3 h-3 text-[#2E7D32] shrink-0" />
            <span className="rounded bg-[#8BC34A] border border-[#7CB342] px-2 py-0.5 text-[#0F1F0E] font-bold">
              Ban hành
            </span>
          </div>
        )}

        <div className="text-[11px] text-[#475569]">
          Quy tắc: Các cấp được chọn sẽ ký lần lượt từ thấp đến lớn; <strong>ký đủ hết mới Ban hành</strong>. Nếu 1 người trong luồng không ký, văn bản sẽ trả về người lập để chỉnh sửa lại.
        </div>
      </div>
    </div>
  );
}
