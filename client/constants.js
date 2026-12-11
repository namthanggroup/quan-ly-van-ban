export const ROLE_LABELS = {
  VIEWER: 'User con (Chỉ xem VB ban hành)',
  HR: 'Nhân sự / Văn thư',
  CORP_CLERK: 'Văn thư Tổng (TĐNT)',
  DEPT_HEAD: 'Trưởng phòng',
  DEPUTY_DIRECTOR: 'Phó Giám đốc',
  DIRECTOR: 'Giám đốc',
  DEPUTY_CEO: 'Phó Tổng Giám đốc',
  CHAIRMAN_ASSISTANT: 'Trợ lý Chủ tịch',
  CHAIRMAN: 'Chủ tịch',
  ADMIN: 'Quản trị Hệ thống',
};

// Thứ tự các cấp ký duyệt từ thấp đến lớn
export const APPROVAL_TIERS = [
  { role: 'DEPT_HEAD', order: 1, stepOrder: 2, label: 'Trưởng phòng', status: 'PENDING_DEPT' },
  {
    role: 'DEPUTY_DIRECTOR',
    order: 2,
    stepOrder: 3,
    label: 'Phó Giám đốc',
    status: 'PENDING_DEPUTY_DIRECTOR',
  },
  { role: 'DIRECTOR', order: 3, stepOrder: 4, label: 'Giám đốc', status: 'PENDING_DIRECTOR' },
  {
    role: 'DEPUTY_CEO',
    order: 4,
    stepOrder: 5,
    label: 'Phó Tổng Giám đốc',
    status: 'PENDING_DEPUTY_CEO',
  },
  {
    role: 'CHAIRMAN_ASSISTANT',
    order: 5,
    stepOrder: 6,
    label: 'Trợ lý Chủ tịch',
    status: 'PENDING_CHAIRMAN_ASSISTANT',
  },
  { role: 'CHAIRMAN', order: 6, stepOrder: 7, label: 'Chủ tịch', status: 'PENDING_CHAIRMAN' },
];

export const PENDING_STATUSES = APPROVAL_TIERS.map((t) => t.status);

// Tuân thủ hệ màu tối giản Nam Thắng (Eco-Lime / Forest Green / EV Cyan / Slate)
export const ROLE_COLORS = {
  VIEWER: 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1]',
  HR: 'bg-[#F1F5F9] text-[#1F2937] border-[#CBD5E1]',
  CORP_CLERK: 'bg-[#F1F8E9] text-[#1B5E20] border-[#8BC34A]',
  DEPT_HEAD: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
  DEPUTY_DIRECTOR: 'bg-[#E0F2FE] text-[#075985] border-[#7DD3FC]',
  DIRECTOR: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
  DEPUTY_CEO: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  CHAIRMAN_ASSISTANT: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  CHAIRMAN: 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]',
  ADMIN: 'bg-[#0F172A] text-white border-[#0F172A]',
};

// 5-Tier Semantic Status chuẩn Tập đoàn Nam Thắng
export const STATUS_CONFIG = {
  DRAFT: {
    label: 'Bản nháp',
    tier: 'neutral',
    badgeClass: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
    dotClass: 'bg-[#64748B]',
  },
  PENDING_DEPT: {
    label: 'Chờ Trưởng phòng ký',
    tier: 'ev',
    badgeClass: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    dotClass: 'bg-[#0288D1]',
  },
  PENDING_DEPUTY_DIRECTOR: {
    label: 'Chờ Phó Giám đốc ký',
    tier: 'ev',
    badgeClass: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    dotClass: 'bg-[#0288D1]',
  },
  PENDING_DIRECTOR: {
    label: 'Chờ Giám đốc ký',
    tier: 'ev',
    badgeClass: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    dotClass: 'bg-[#0288D1]',
  },
  PENDING_DEPUTY_CEO: {
    label: 'Chờ Phó Tổng Giám đốc ký',
    tier: 'ev',
    badgeClass: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    dotClass: 'bg-[#0288D1]',
  },
  PENDING_CHAIRMAN_ASSISTANT: {
    label: 'Chờ Trợ lý Chủ tịch ký',
    tier: 'warning',
    badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    dotClass: 'bg-[#D97706]',
  },
  PENDING_CHAIRMAN: {
    label: 'Chờ Chủ tịch ký',
    tier: 'warning',
    badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    dotClass: 'bg-[#D97706]',
  },
  PENDING_PUBLISH: {
    label: 'Chờ Nhân sự ban hành',
    tier: 'brand',
    badgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]',
    dotClass: 'bg-[#10B981]',
  },
  PUBLISHED: {
    label: 'Đã ban hành',
    tier: 'success',
    badgeClass: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
    dotClass: 'bg-[#2E7D32]',
  },
  CANCELLED: {
    label: 'Đã hủy ban hành',
    tier: 'danger',
    badgeClass: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    dotClass: 'bg-[#DC2626]',
  },
  RETURNED: {
    label: 'Trả về chỉnh sửa',
    tier: 'danger',
    badgeClass: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
    dotClass: 'bg-[#DC2626]',
  },
  RECALLED: {
    label: 'Đã thu hồi để sửa',
    tier: 'warning',
    badgeClass: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
    dotClass: 'bg-[#DC2626]',
  },
};

export const POSITION_SUGGESTIONS = {
  VIEWER: [
    'Nhân viên (Chỉ xem văn bản ban hành)',
    'Chuyên viên / Nhân viên Bộ phận',
    'Tài khoản tra cứu văn bản nội bộ',
  ],
  HR: [
    'Chuyên viên Hành chính - Nhân sự',
    'Chuyên viên Nhân sự - Văn thư',
    'Nhân viên Hành chính tổng hợp',
  ],
  CORP_CLERK: [
    'Văn Thư Tổng',
    'Chuyên viên Văn thư Tập đoàn',
    'Thư ký Hội đồng Quản trị / Ban Giám đốc',
  ],
  DEPT_HEAD: [
    'Trưởng phòng Nhân sự',
    'Trưởng phòng Công nghệ thông tin',
    'Trưởng phòng Tài chính - Kế toán',
    'Trưởng phòng Điều hành Vận tải',
    'Trưởng phòng Pháp chế & Kiểm soát',
    'Trưởng phòng Kỹ thuật - Xưởng',
  ],
  DEPUTY_DIRECTOR: [
    'Phó Giám đốc Chi nhánh',
    'Phó Giám đốc Công ty thành viên',
    'Phó Giám đốc Phụ trách',
  ],
  DIRECTOR: [
    'Giám đốc Chi nhánh',
    'Giám đốc Công ty thành viên',
  ],
  DEPUTY_CEO: [
    'Phó Tổng Giám đốc Tập đoàn',
    'Phó Tổng Giám đốc Phụ trách Điều hành',
    'Phó Tổng Giám đốc Tài chính - Đầu tư',
  ],
  CHAIRMAN_ASSISTANT: [
    'Trợ lý Chủ tịch Tập đoàn',
    'Trợ lý Chủ tịch HĐQT',
    'Chánh Văn phòng HĐQT',
  ],
  CHAIRMAN: [
    'Chủ tịch HĐQT Tập đoàn',
    'Chủ tịch Tập đoàn Nam Thắng Group',
  ],
  ADMIN: ['Quản trị viên Hệ thống'],
};

export const VALIDITY_CONFIG = {
  ACTIVE: {
    label: 'Còn hiệu lực',
    badgeClass: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
    dotClass: 'bg-[#2E7D32]',
  },
  UPCOMING: {
    label: 'Chưa đến hiệu lực',
    badgeClass: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    dotClass: 'bg-[#0288D1]',
  },
  EXPIRED: {
    label: 'Hết hiệu lực',
    badgeClass: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
    dotClass: 'bg-[#DC2626]',
  },
  CANCELLED: {
    label: 'Đã hủy hiệu lực',
    badgeClass: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    dotClass: 'bg-[#DC2626]',
  },
};

export function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDateVN(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

export function evaluateValidityStatus({
  effective_start_date,
  effective_end_date,
  is_indefinite,
  manually_expired,
  todayIso = getLocalTodayIso(),
}) {
  if (manually_expired) return 'EXPIRED';
  if (!is_indefinite && effective_end_date) {
    if (todayIso > effective_end_date) return 'EXPIRED';
    if (effective_start_date && todayIso < effective_start_date) return 'UPCOMING';
    return 'ACTIVE';
  }
  if (effective_start_date && todayIso < effective_start_date) return 'UPCOMING';
  return 'ACTIVE';
}

export function formatDocumentPeriodText(doc) {
  if (!doc) return '—';
  const startVN = doc.effective_start_vn || formatIsoDateVN(doc.effective_start_date);
  const endVN = doc.effective_end_vn || formatIsoDateVN(doc.effective_end_date);

  if (doc.manually_expired) {
    return `${startVN ? `${startVN} → ` : ''}${endVN || 'Đã hết HL'}`;
  }
  if (doc.is_indefinite) {
    return startVN ? `Từ ${startVN} • Không thời hạn` : 'Không thời hạn';
  }
  if (startVN && endVN) {
    return `${startVN} → ${endVN}`;
  }
  if (endVN) return `Đến ${endVN}`;
  if (startVN) return `Từ ${startVN}`;
  return '—';
}
