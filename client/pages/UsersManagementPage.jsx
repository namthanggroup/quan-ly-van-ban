import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  UserCog,
  UserPlus,
  Pencil,
  CheckSquare,
  Square,
  Globe,
  Building2,
  KeyRound,
  Lock,
  Unlock,
  ArrowRightLeft,
  Trash2,
  RefreshCw,
  IdCard,
  Search,
  X,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS, ROLE_COLORS, POSITION_SUGGESTIONS } from '../constants';
import Button from '../components/ui/Button';
import SearchBar from '../components/ui/SearchBar';
import SearchableSelect from '../components/ui/SearchableSelect';
import { SortableTh, sortRows, toggleSortState } from '../components/ui/SortableTh';
import TablePagination from '../components/ui/TablePagination';
import ModalShell from '../components/ui/ModalShell';
import AlertBanner from '../components/ui/AlertBanner';
import SignatureStudio from '../components/SignatureStudio';

const emptyUserForm = {
  username: '',
  password: '',
  new_password: '',
  full_name: '',
  employee_code: '',
  email: '',
  role: 'HR',
  department: 'Phòng Hành chính - Nhân sự',
  position_title: 'Chuyên viên Hành chính - Nhân sự',
  can_all_companies: false,
  company_ids: [],
  active: true,
};

export default function UsersManagementPage() {
  const { metadata, refreshMetadata, refreshMe, switchUserAccount, user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [empCodeFilter, setEmpCodeFilter] = useState('');
  const [sort, setSort] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(emptyUserForm);
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingUser, setDeletingUser] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [syncingNhanSu, setSyncingNhanSu] = useState(false);

  // Employee directory picker state (from [nhansu-namthang].[dbo].[nhanVien])
  const [empSearch, setEmpSearch] = useState('');
  const [empIncludeResigned, setEmpIncludeResigned] = useState(false);
  const [empOptions, setEmpOptions] = useState([]);
  const [empLoading, setEmpLoading] = useState(false);
  const [empDropdownOpen, setEmpDropdownOpen] = useState(false);
  const [selectedEmpInfo, setSelectedEmpInfo] = useState(null);
  const [nameMatchedEmps, setNameMatchedEmps] = useState([]);
  const empPickerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (empPickerRef.current && !empPickerRef.current.contains(e.target)) {
        setEmpDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setEmpLoading(true);
      try {
        const params = new URLSearchParams({
          search: empSearch.trim(),
          include_resigned: String(empIncludeResigned),
        });
        if (form.employee_code) {
          params.set('exact_code', form.employee_code);
        }
        const res = await apiFetch(`/api/admin/nhansu-employees?${params.toString()}`);
        if (cancelled) return;
        const list = res.employees || [];
        setEmpOptions(list);
        if (form.employee_code) {
          const exact = list.find(
            (x) => x.maNhanVien.toUpperCase() === form.employee_code.trim().toUpperCase()
          );
          if (exact) setSelectedEmpInfo(exact);
        }
      } catch {
        if (!cancelled) setEmpOptions([]);
      } finally {
        if (!cancelled) setEmpLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [modalOpen, empSearch, empIncludeResigned, form.employee_code]);

  const selectNhanSuEmployee = (emp) => {
    if (!emp) return;
    setSelectedEmpInfo(emp);
    setEmpDropdownOpen(false);
    setEmpSearch('');
    setForm((prev) => {
      const next = {
        ...prev,
        employee_code: emp.maNhanVien,
        full_name: emp.hoTen || prev.full_name,
      };
      if (emp.isResigned) {
        next.active = false;
      }
      if (!editingUser) {
        if (!prev.username.trim()) {
          next.username = emp.maNhanVien.toLowerCase();
        }
        if (!prev.email.trim() && emp.email) {
          next.email = emp.email;
        }
        if (emp.phongbanTen) {
          next.department = emp.phongbanTen;
        }
        if (emp.mappedCompanyId) {
          next.company_ids = [emp.mappedCompanyId];
        }
      }
      return next;
    });
  };

  const clearSelectedEmployee = () => {
    setSelectedEmpInfo(null);
    setForm((prev) => ({ ...prev, employee_code: '' }));
  };

  const handleSyncNhanSuUsers = async () => {
    setSyncingNhanSu(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch('/api/admin/users/sync-nhansu', { method: 'POST' });
      const s = res.summary || {};
      setSuccessMsg(
        `Đã đồng bộ User con từ DB Nhân Sự: thêm mới ${s.inserted || 0} tài khoản, cập nhật ${
          s.updated || 0
        } tài khoản (giữ nguyên ${s.skippedFunctional || 0} tài khoản lãnh đạo/nhân sự hiện hữu).`
      );
      await loadUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setSyncingNhanSu(false);
    }
  };
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;
    setDeleting(true);
    setError('');
    setSuccessMsg('');
    try {
      await apiFetch(`/api/admin/users/${deletingUser.id}`, { method: 'DELETE' });
      setSuccessMsg(
        `Đã xóa vĩnh viễn tài khoản "${deletingUser.username}" (${deletingUser.full_name}).`
      );
      if (editingUser?.id === deletingUser.id) {
        setModalOpen(false);
        setEditingUser(null);
      }
      setDeletingUser(null);
      await loadUsers();
      await refreshMetadata();
    } catch (err) {
      setError(err.message);
      setDeletingUser(null);
    } finally {
      setDeleting(false);
    }
  };

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/users');
      setUsers(res.users || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
    refreshMetadata();
  }, [refreshMetadata]);

  const openCreateModal = () => {
    setEditingUser(null);
    const firstCompId = metadata.companies?.[0]?.id ? [metadata.companies[0].id] : [];
    setForm({
      ...emptyUserForm,
      company_ids: firstCompId,
    });
    setEmpSearch('');
    setSelectedEmpInfo(null);
    setNameMatchedEmps([]);
    setEmpDropdownOpen(false);
    setSignatureDataUrl('');
    setError('');
    setModalOpen(true);
  };

  const openEditModal = async (u) => {
    setEditingUser(u);
    setForm({
      username: u.username,
      password: '',
      new_password: '',
      full_name: u.full_name || '',
      employee_code: u.employee_code || '',
      email: u.email || '',
      role: u.role || 'HR',
      department: u.department || '',
      position_title: u.position_title || '',
      can_all_companies: Boolean(u.can_all_companies),
      company_ids: u.assigned_company_ids || [],
      active: Boolean(u.active),
    });
    setEmpSearch('');
    setSelectedEmpInfo(null);
    setNameMatchedEmps([]);
    setEmpDropdownOpen(false);
    setSignatureDataUrl('');
    setError('');
    setModalOpen(true);

    // If existing account has no employee_code yet, pre-suggest matching employees by full_name
    if (!u.employee_code && u.full_name && u.role !== 'ADMIN') {
      try {
        const res = await apiFetch(
          `/api/admin/nhansu-employees?search=${encodeURIComponent(u.full_name.trim())}&include_resigned=true`
        );
        setNameMatchedEmps((res.employees || []).slice(0, 4));
      } catch {
        setNameMatchedEmps([]);
      }
    }
  };

  const handleRoleChange = (newRole) => {
    const firstTitle = POSITION_SUGGESTIONS[newRole]?.[0] || form.position_title;
    const defaultDept =
      newRole === 'VIEWER'
        ? 'Nhân viên / Các Phòng ban'
        : newRole === 'HR'
        ? 'Phòng Hành chính - Nhân sự'
        : newRole === 'CORP_CLERK'
        ? 'Văn phòng Tập đoàn'
        : newRole === 'DEPT_HEAD'
        ? 'Phòng Chuyên môn'
        : newRole === 'DEPUTY_DIRECTOR' || newRole === 'DIRECTOR'
        ? 'Ban Giám đốc'
        : newRole === 'DEPUTY_CEO'
        ? 'Ban Tổng Giám đốc'
        : newRole === 'CHAIRMAN_ASSISTANT'
        ? 'Văn phòng Chủ tịch HĐQT'
        : newRole === 'CHAIRMAN'
        ? 'Hội đồng Quản trị'
        : 'Ban Quản trị Hệ thống';
    const tdntComp = (metadata.companies || []).find(
      (c) => c.code === 'TĐNT' || c.code === 'TDNT' || c.is_headquarters
    );
    setForm((prev) => ({
      ...prev,
      role: newRole,
      department: editingUser ? prev.department : defaultDept,
      position_title: editingUser ? prev.position_title : firstTitle,
      can_all_companies:
        newRole === 'ADMIN' ||
        newRole === 'CHAIRMAN' ||
        newRole === 'CHAIRMAN_ASSISTANT' ||
        newRole === 'DEPUTY_CEO' ||
        newRole === 'CORP_CLERK'
          ? true
          : prev.can_all_companies,
      company_ids:
        (newRole === 'CORP_CLERK' ||
          newRole === 'DEPUTY_CEO' ||
          newRole === 'CHAIRMAN_ASSISTANT') &&
        tdntComp &&
        !prev.company_ids.includes(tdntComp.id)
          ? [tdntComp.id, ...prev.company_ids]
          : prev.company_ids,
    }));
  };

  const toggleCompany = (cid) => {
    setForm((prev) => {
      const exists = prev.company_ids.includes(cid);
      const next = exists
        ? prev.company_ids.filter((x) => x !== cid)
        : [...prev.company_ids, cid];
      return { ...prev, company_ids: next };
    });
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!form.full_name.trim() || !form.position_title.trim()) {
      setError('Vui lòng nhập đầy đủ Họ tên và Chức danh hiển thị.');
      return;
    }
    if (!editingUser && (!form.username.trim() || !form.password.trim())) {
      setError('Vui lòng nhập Tên đăng nhập và Mật khẩu khởi tạo.');
      return;
    }
    const isGlobal =
      form.role === 'ADMIN' || form.role === 'CHAIRMAN' || form.can_all_companies;
    if (!isGlobal && form.company_ids.length === 0) {
      setError('Vui lòng chọn ít nhất 1 Công ty / Chi nhánh quản lý (hoặc bật Quản lý Toàn Tập đoàn).');
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('full_name', form.full_name.trim());
      fd.append('employee_code', (form.employee_code || '').trim().toUpperCase());
      fd.append('email', form.email.trim());
      fd.append('role', form.role);
      fd.append('department', form.department.trim());
      fd.append('position_title', form.position_title.trim());
      fd.append('can_all_companies', String(isGlobal));
      fd.append('company_ids', JSON.stringify(form.company_ids));
      fd.append('active', String(form.active));

      if (signatureDataUrl) {
        fd.append('signatureDataUrl', signatureDataUrl);
      }

      if (editingUser) {
        if (form.new_password.trim()) {
          fd.append('new_password', form.new_password.trim());
        }
        await apiFetch(`/api/admin/users/${editingUser.id}`, {
          method: 'PUT',
          body: fd,
        });
        setSuccessMsg(`Đã cập nhật phân quyền tài khoản "${editingUser.username}" thành công!`);
        if (editingUser.id === currentUser?.id) {
          await refreshMe();
        }
      } else {
        fd.append('username', form.username.trim().toLowerCase());
        fd.append('password', form.password);
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: fd,
        });
        setSuccessMsg(`Đã cấp tài khoản mới "${form.username.trim().toLowerCase()}" thành công!`);
      }

      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (empCodeFilter === 'MISSING' && (u.employee_code || u.role === 'ADMIN')) return false;
      if (empCodeFilter === 'LINKED' && !u.employee_code) return false;
      if (empCodeFilter === 'RESIGNED' && !u.hr_resigned) return false;
      if (companyFilter) {
        const cid = Number(companyFilter);
        if (!u.can_all_companies && !u.managed_company_ids?.includes(cid)) return false;
      }
      if (!q) return true;
      return (
        u.username?.toLowerCase().includes(q) ||
        u.employee_code?.toLowerCase().includes(q) ||
        u.full_name?.toLowerCase().includes(q) ||
        u.position_title?.toLowerCase().includes(q) ||
        u.department?.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, companyFilter, empCodeFilter]);

  const sortedUsers = useMemo(
    () =>
      sortRows(filteredUsers, sort, {
        full_name: (u) => u.full_name,
        username: (u) => u.username,
        role: (u) => u.role,
        position_title: (u) => u.position_title,
        companies: (u) =>
          u.can_all_companies ? 'Toàn Tập đoàn' : u.assigned_companies?.length || 0,
        active: (u) => (u.active ? 1 : 0),
      }),
    [filteredUsers, sort]
  );

  const paginatedUsers = useMemo(
    () => sortedUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sortedUsers, currentPage, pageSize]
  );

  const roleOptions = [
    { value: '', label: 'Tất cả Cấp vai trò' },
    { value: 'VIEWER', label: 'User con / Nhân viên (Chỉ xem văn bản đã ban hành)' },
    { value: 'HR', label: 'Nhân sự / Văn thư Chi nhánh' },
    { value: 'CORP_CLERK', label: 'Văn thư Tổng (Tập đoàn - TĐNT)' },
    { value: 'DEPT_HEAD', label: '1. Trưởng phòng / Bộ phận' },
    { value: 'DEPUTY_DIRECTOR', label: '2. Phó Giám đốc (Chi nhánh)' },
    { value: 'DIRECTOR', label: '3. Giám đốc (Chi nhánh)' },
    { value: 'DEPUTY_CEO', label: '4. Phó Tổng Giám đốc' },
    { value: 'CHAIRMAN_ASSISTANT', label: '5. Trợ lý Chủ tịch' },
    { value: 'CHAIRMAN', label: '6. Chủ tịch Tập đoàn' },
    { value: 'ADMIN', label: 'Quản trị Hệ thống' },
  ];

  const formRoleOptions = roleOptions.slice(1);

  const companyFilterOptions = [
    { value: '', label: 'Tất cả Công ty / Chi nhánh' },
    ...(metadata.companies || []).map((c) => ({
      value: String(c.id),
      label: c.name,
      badge: c.code,
    })),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h1 className="text-[18px] sm:text-[22px] leading-[26px] sm:leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
            <UserCog className="w-5 h-5 sm:w-6 sm:h-6 text-[#2E7D32] shrink-0" />
            <span>Quản lý Tài khoản &amp; Phân quyền Đa Công ty</span>
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Cấp tài khoản người dùng, gán vai trò ký duyệt và phân quyền quản lý 1 hoặc nhiều công ty/chi nhánh.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <Button
            variant="secondary"
            className="w-full sm:w-auto"
            loading={syncingNhanSu}
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={handleSyncNhanSuUsers}
          >
            Đồng bộ User con (Nhân Sự)
          </Button>
          <Button
            variant="primary"
            className="w-full sm:w-auto"
            leftIcon={<UserPlus className="w-4 h-4" />}
            onClick={openCreateModal}
          >
            Cấp Tài khoản mới
          </Button>
        </div>
      </div>

      {successMsg && (
        <AlertBanner variant="success" onDismiss={() => setSuccessMsg('')}>
          {successMsg}
        </AlertBanner>
      )}
      {error && !modalOpen && (
        <AlertBanner variant="danger" onDismiss={() => setError('')}>
          {error}
        </AlertBanner>
      )}

      {(metadata.companies?.length || 0) === 0 && (
        <AlertBanner variant="warning" title="Chưa khai báo Công ty / Chi nhánh">
          Hệ thống chưa có công ty thành viên nào. Bạn hãy vào mục{' '}
          <strong>Quản lý Công ty / Chi nhánh</strong> trên menu bên trái để thêm các công ty (VD: NTRG, NTPQ...) trước khi gán công ty cho nhân sự.
        </AlertBanner>
      )}

      {/* Filter Bar */}
      <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0] shadow-2xs flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm theo họ tên, mã NV, tài khoản, chức vụ..."
          className="w-full lg:w-80"
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-48">
            <SearchableSelect
              size="sm"
              options={[
                { value: '', label: 'Tất cả Mã nhân viên' },
                { value: 'MISSING', label: 'Chưa gán Mã nhân viên' },
                { value: 'LINKED', label: 'Đã gán Mã nhân viên' },
                { value: 'RESIGNED', label: 'Nhân viên Đã nghỉ việc' },
              ]}
              value={empCodeFilter}
              onChange={setEmpCodeFilter}
              placeholder="Trạng thái Mã NV"
            />
          </div>
          <div className="w-full sm:w-52">
            <SearchableSelect
              size="sm"
              options={roleOptions}
              value={roleFilter}
              onChange={setRoleFilter}
              placeholder="Tất cả vai trò"
            />
          </div>
          <div className="w-full sm:w-60">
            <SearchableSelect
              size="sm"
              options={companyFilterOptions}
              value={companyFilter}
              onChange={setCompanyFilter}
              placeholder="Tất cả công ty"
            />
          </div>
        </div>
      </div>

      {/* Users DataTable */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            Đang tải danh sách tài khoản...
          </div>
        ) : sortedUsers.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            Không tìm thấy tài khoản nào phù hợp.
          </div>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-[#E2E8F0]">
              {paginatedUsers.map((u) => (
                <div key={u.id} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#0F172A]">{u.full_name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono font-semibold text-[#2E7D32] mt-0.5">
                        <span>@{u.username}</span>
                        {u.employee_code ? (
                          <span className="nt-plate-badge text-[10px] px-1.5 py-0">
                            Mã NV: {u.employee_code}
                          </span>
                        ) : u.role !== 'ADMIN' ? (
                          <span className="rounded border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0 font-sans text-[10px] font-semibold text-[#92400E]">
                            Chưa gán Mã NV
                          </span>
                        ) : null}
                      </div>
                      {u.email && <div className="text-[11px] text-[#64748B] mt-0.5">{u.email}</div>}
                    </div>
                    {u.active ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 text-[11px] font-semibold text-[#2E7D32] shrink-0">
                        <Unlock className="w-3 h-3" />
                        Hoạt động
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] border border-[#FECACA] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C] shrink-0">
                        <Lock className="w-3 h-3" />
                        {u.hr_resigned ? 'Đã nghỉ việc (Khóa)' : 'Tạm khóa'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          ROLE_COLORS[u.role] || ''
                        }`}
                      >
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                      <div className="text-xs font-semibold text-[#334155] pt-0.5">
                        {u.position_title}
                        {u.department ? ` — ${u.department}` : ''}
                      </div>
                    </div>
                    {u.signature_image && (
                      <img
                        src={u.signature_image}
                        alt="Chữ ký"
                        className="h-9 w-20 rounded border border-[#CBD5E1] sig-checkerboard object-contain p-0.5 shrink-0"
                      />
                    )}
                  </div>

                  <div>
                    {u.can_all_companies ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2 py-0.5 text-[11px] font-bold text-[#2E7D32]">
                        <Globe className="w-3 h-3" />
                        Toàn Tập đoàn Nam Thắng
                      </span>
                    ) : (u.assigned_companies || []).length > 0 ? (
                      <div className="space-y-1">
                        {u.assigned_companies.map((c) => (
                          <div key={c.id} className="flex items-start gap-1.5 text-xs">
                            <span className="nt-plate-badge text-[10px] px-1.5 py-0.5 shrink-0">
                              {c.code}
                            </span>
                            <span className="font-medium text-[#334155] leading-snug">
                              {c.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Chưa gán công ty</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {u.active && u.id !== currentUser?.id && (
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        leftIcon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                        onClick={async () => {
                          try {
                            await switchUserAccount(u.id);
                            navigate('/');
                          } catch (err) {
                            setError(err.message);
                          }
                        }}
                      >
                        Vào TK
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      leftIcon={<Pencil className="w-3.5 h-3.5" />}
                      onClick={() => openEditModal(u)}
                    >
                      Phân quyền / Sửa
                    </Button>
                    {u.username !== 'admin' && u.id !== currentUser?.id && (
                      <Button
                        variant="danger"
                        size="sm"
                        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => setDeletingUser(u)}
                      >
                        Xóa
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-[13px] text-[#1F2937] min-w-[980px]">
              <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <SortableTh label="Họ và tên" sortKey="full_name" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Tài khoản" sortKey="username" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Vai trò" sortKey="role" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Chức danh / Phòng ban" sortKey="position_title" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Công ty / Chi nhánh quản lý" sortKey="companies" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <th className="px-4 py-3">Mẫu chữ ký</th>
                  <SortableTh label="Trạng thái" sortKey="active" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginatedUsers.map((u) => (
                  <tr
                    key={u.id}
                    onDoubleClick={() => openEditModal(u)}
                    title="Nhấp đúp để chỉnh sửa phân quyền & mật khẩu"
                    className="group hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                  >
                    <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap">
                      <div>{u.full_name}</div>
                      {u.employee_code ? (
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1F2937]">
                            Mã NV: {u.employee_code}
                          </span>
                          {u.hr_resigned && (
                            <span className="rounded bg-[#FEE2E2] border border-[#FECACA] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                              Đã nghỉ việc
                            </span>
                          )}
                        </div>
                      ) : u.role !== 'ADMIN' ? (
                        <div className="mt-0.5">
                          <span className="inline-block rounded border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                            Chưa gán Mã NV
                          </span>
                        </div>
                      ) : null}
                      {u.email && (
                        <div className="text-[11px] font-normal text-[#64748B] mt-0.5">{u.email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#2E7D32] whitespace-nowrap">
                      {u.username}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          ROLE_COLORS[u.role] || ''
                        }`}
                      >
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-[#0F172A]">{u.position_title}</div>
                      <div className="text-[11px] text-[#64748B]">{u.department || '—'}</div>
                    </td>
                    <td className="px-4 py-3 min-w-[240px]">
                      {u.can_all_companies ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2 py-0.5 text-[11px] font-bold text-[#2E7D32]">
                          <Globe className="w-3 h-3" />
                          Toàn Tập đoàn Nam Thắng
                        </span>
                      ) : (u.assigned_companies || []).length > 0 ? (
                        <div className="space-y-1">
                          {u.assigned_companies.map((c) => (
                            <div key={c.id} className="flex items-center gap-1.5 text-xs">
                              <span className="nt-plate-badge text-[10px] px-1.5 py-0.5 shrink-0">
                                {c.code}
                              </span>
                              <span className="font-medium text-[#0F172A] leading-snug">
                                {c.name}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">Chưa gán</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.role === 'VIEWER' ? (
                        <span className="text-[11px] text-[#94A3B8]">Không dùng chữ ký</span>
                      ) : u.signature_image ? (
                        <img
                          src={u.signature_image}
                          alt="Chữ ký"
                          className="h-8 w-20 rounded border border-[#CBD5E1] sig-checkerboard object-contain p-0.5"
                        />
                      ) : (
                        <span className="text-[11px] text-[#64748B]">User tự cập nhật</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {u.active ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 text-[11px] font-semibold text-[#2E7D32]">
                          <Unlock className="w-3 h-3" />
                          Hoạt động
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] border border-[#FECACA] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                            <Lock className="w-3 h-3" />
                            {u.hr_resigned ? 'Tự khóa (Nghỉ việc)' : 'Tạm khóa'}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      {u.active && u.id !== currentUser?.id && (
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                          onClick={async () => {
                            try {
                              await switchUserAccount(u.id);
                              navigate('/');
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                          title={`Chuyển sang tài khoản ${u.full_name} (${u.username})`}
                        >
                          Vào tài khoản
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Pencil className="w-3.5 h-3.5" />}
                        onClick={() => openEditModal(u)}
                      >
                        Phân quyền / Sửa
                      </Button>
                      {u.username !== 'admin' && u.id !== currentUser?.id && (
                        <Button
                          variant="danger"
                          size="sm"
                          leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingUser(u);
                          }}
                          title={`Xóa tài khoản ${u.full_name} (${u.username})`}
                        >
                          Xóa
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        <TablePagination
          totalItems={sortedUsers.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="tài khoản"
        />
      </div>

      {/* Create / Edit User & Multi-Company Assignment ModalShell */}
      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        icon={editingUser ? UserCog : UserPlus}
        title={
          editingUser
            ? `Phân quyền & Cập nhật tài khoản: ${editingUser.username}`
            : 'Cấp Tài khoản mới & Phân quyền Đa Công ty'
        }
        subtitle="Gán cấp vai trò trong luồng ký văn bản và chọn 1 hoặc nhiều công ty/chi nhánh được phép quản lý"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={saving} onClick={handleSubmit}>
              {editingUser ? 'Lưu cập nhật phân quyền' : 'Tạo Tài khoản & Phân quyền'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {error && <AlertBanner variant="danger">{error}</AlertBanner>}

          {/* Employee Code Picker linked to [nhansu-namthang].[dbo].[nhanVien] */}
          {editingUser?.username !== 'admin' && (
            <div
              ref={empPickerRef}
              className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9]/55 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-[#0F172A] flex items-center gap-1.5">
                  <IdCard className="w-4 h-4 text-[#2E7D32]" />
                  <span>Mã nhân viên (Liên kết App Nhân Sự — Tự điền Họ tên &amp; Tự khóa khi nghỉ việc)</span>
                </label>

                {form.employee_code && (
                  <button
                    type="button"
                    onClick={clearSelectedEmployee}
                    className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Xóa Mã NV</span>
                  </button>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-12 items-start">
                <div className="sm:col-span-4">
                  <input
                    type="text"
                    value={form.employee_code}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setForm((prev) => ({ ...prev, employee_code: val }));
                      setSelectedEmpInfo(null);
                    }}
                    placeholder="Mã NV (VD: RGA0286)"
                    className="nt-input font-mono font-bold uppercase"
                  />
                </div>

                <div className="sm:col-span-8 relative">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={empSearch}
                      onFocus={() => setEmpDropdownOpen(true)}
                      onChange={(e) => {
                        setEmpSearch(e.target.value);
                        setEmpDropdownOpen(true);
                      }}
                      placeholder="Bấm chọn hoặc gõ tìm Mã nhân viên / Họ tên từ App Nhân Sự..."
                      className="nt-input pl-8"
                    />
                  </div>

                  {empDropdownOpen && (
                    <div className="absolute left-0 right-0 z-50 mt-1 rounded-lg border border-[#CBD5E1] bg-white shadow-xl overflow-hidden">
                      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[11px]">
                        <span className="font-semibold text-[#475569]">
                          {empLoading
                            ? 'Đang tra cứu dữ liệu Nhân sự...'
                            : `Danh sách nhân viên (${empOptions.length} kết quả)`}
                        </span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#2E7D32]">
                          <input
                            type="checkbox"
                            checked={empIncludeResigned}
                            onChange={(e) => setEmpIncludeResigned(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#2E7D32]"
                          />
                          <span>Hiện cả NV đã nghỉ việc</span>
                        </label>
                      </div>

                      <div className="max-h-60 overflow-y-auto divide-y divide-[#F1F5F9]">
                        {empOptions.length === 0 ? (
                          <div className="p-4 text-center text-xs text-[#64748B]">
                            {empLoading
                              ? 'Đang tải...'
                              : 'Không tìm thấy mã nhân viên phù hợp. Thử bật "Hiện cả NV đã nghỉ việc".'}
                          </div>
                        ) : (
                          empOptions.map((emp) => (
                            <button
                              key={emp.maNhanVien}
                              type="button"
                              onClick={() => selectNhanSuEmployee(emp)}
                              className="w-full px-3 py-2 text-left hover:bg-[#F1F8E9] flex items-center justify-between gap-2 transition cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="nt-plate-badge text-[10px] px-1.5 py-0">
                                    {emp.maNhanVien}
                                  </span>
                                  <span className="font-bold text-xs text-[#0F172A]">
                                    {emp.hoTen}
                                  </span>
                                  {emp.congtyMa && (
                                    <span className="rounded bg-[#F1F8E9] border border-[#C5E1A5] px-1.5 py-0 font-mono text-[10px] font-bold text-[#2E7D32]">
                                      {emp.congtyMa}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                                  {[emp.vitriTen || emp.chucvuTen, emp.phongbanTen, emp.chinhanhTen]
                                    .filter(Boolean)
                                    .join(' • ') || 'Nhân viên'}
                                  {emp.linkedUsername &&
                                    emp.linkedUsername !== editingUser?.username && (
                                      <span className="ml-1.5 text-[#B45309] font-semibold">
                                        (Đã gán TK: {emp.linkedUsername})
                                      </span>
                                    )}
                                </div>
                              </div>

                              <span
                                className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold border ${
                                  emp.isResigned
                                    ? 'bg-[#FEE2E2] border-[#FECACA] text-[#B91C1C]'
                                    : 'bg-[#F1F8E9] border-[#C5E1A5] text-[#2E7D32]'
                                }`}
                              >
                                {emp.isResigned ? 'Đã nghỉ việc' : 'Đang làm việc'}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 1-click suggestion pills when editing an existing account without employee_code */}
              {!form.employee_code && nameMatchedEmps.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] font-semibold text-[#2E7D32]">
                    Gợi ý khớp họ tên "{editingUser?.full_name}":
                  </span>
                  {nameMatchedEmps.map((emp) => (
                    <button
                      key={emp.maNhanVien}
                      type="button"
                      onClick={() => selectNhanSuEmployee(emp)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#8BC34A] bg-white hover:bg-[#DCEDC8] px-2 py-0.5 text-[11px] font-semibold text-[#0F1F0E] cursor-pointer shadow-2xs"
                    >
                      <span className="font-mono font-bold text-[#2E7D32]">{emp.maNhanVien}</span>
                      <span>— {emp.hoTen}</span>
                      {emp.congtyMa && <span className="text-[#64748B]">({emp.congtyMa})</span>}
                      {emp.isResigned && (
                        <span className="text-[#DC2626] font-bold">[Đã nghỉ việc]</span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Selected Employee Status Callout */}
              {selectedEmpInfo && (
                <div
                  className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[11px] ${
                    selectedEmpInfo.isResigned
                      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      : 'border-[#C5E1A5] bg-white text-[#1F2937]'
                  }`}
                >
                  {selectedEmpInfo.isResigned ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#2E7D32]" />
                  )}
                  <div>
                    <div>
                      Đã liên kết: <strong>{selectedEmpInfo.maNhanVien}</strong> —{' '}
                      <strong>{selectedEmpInfo.hoTen}</strong>
                      {selectedEmpInfo.congtyMa ? ` (${selectedEmpInfo.congtyMa})` : ''} • Trạng thái Nhân sự:{' '}
                      <strong>
                        {selectedEmpInfo.isResigned ? 'ĐÃ NGHỈ VIỆC' : selectedEmpInfo.trangThai}
                      </strong>
                    </div>
                    {selectedEmpInfo.isResigned && (
                      <div className="font-semibold mt-0.5">
                        Nhân viên này có trạng thái Đã nghỉ việc nên tài khoản sẽ tự động khóa đăng nhập.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Họ và tên người dùng <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="VD: Nguyễn Văn An"
                className="nt-input"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Tên đăng nhập <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editingUser)}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="VD: tp.nhansu.rg"
                className="nt-input font-mono"
              />
            </div>

            {!editingUser ? (
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">
                  Mật khẩu khởi tạo <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Nhập mật khẩu ban đầu (user có thể tự đổi sau)"
                  className="nt-input"
                />
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1 flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#2E7D32]" />
                  <span>Cấp lại mật khẩu mới (để trống nếu giữ nguyên)</span>
                </label>
                <input
                  type="password"
                  value={form.new_password}
                  onChange={(e) => setForm({ ...form, new_password: e.target.value })}
                  placeholder="Nhập mật khẩu mới nếu cần reset..."
                  className="nt-input"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Email công vụ</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="ten@namthanggroup.vn"
                className="nt-input"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Vai trò trong luồng văn bản <span className="text-[#DC2626]">*</span>
              </label>
              <SearchableSelect
                options={formRoleOptions}
                value={form.role}
                onChange={handleRoleChange}
                placeholder="Chọn cấp vai trò..."
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Phòng / Ban</label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="VD: Phòng Công nghệ thông tin"
                className="nt-input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#1F2937] mb-1">
                Chức danh / Chức vụ <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={form.position_title}
                onChange={(e) => setForm({ ...form, position_title: e.target.value })}
                placeholder="VD: Trưởng phòng Công nghệ thông tin"
                className="nt-input"
              />
              {POSITION_SUGGESTIONS[form.role] && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {POSITION_SUGGESTIONS[form.role].map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setForm({ ...form, position_title: sug })}
                      className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569] hover:border-[#8BC34A] hover:bg-[#F1F8E9] hover:text-[#0F1F0E] cursor-pointer"
                    >
                      + {sug}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Multi-Company Assignment Panel */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                <Building2 className="w-4 h-4 text-[#2E7D32]" />
                <span>Phân quyền Công ty / Chi nhánh được phép quản lý</span>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#2E7D32]">
                <input
                  type="checkbox"
                  checked={
                    form.role === 'ADMIN' ||
                    form.role === 'CHAIRMAN' ||
                    form.can_all_companies
                  }
                  disabled={form.role === 'ADMIN' || form.role === 'CHAIRMAN'}
                  onChange={(e) =>
                    setForm({ ...form, can_all_companies: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
                />
                <span>Quản lý Toàn Tập đoàn (Tất cả công ty)</span>
              </label>
            </div>

            {form.role === 'ADMIN' || form.role === 'CHAIRMAN' || form.can_all_companies ? (
              <div className="rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-3 py-2 text-xs text-[#0F1F0E]">
                Tài khoản này có quyền truy cập và xử lý văn bản trên <strong>toàn bộ các công ty thành viên</strong> thuộc Tập đoàn Nam Thắng.
              </div>
            ) : (metadata.companies || []).length === 0 ? (
              <div className="text-xs text-[#B91C1C]">
                Chưa có công ty nào được khai báo. Vui lòng thêm công ty ở mục &ldquo;Quản lý Công ty / Chi nhánh&rdquo; trước.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>Tích chọn 1 hoặc nhiều công ty/chi nhánh (đã chọn: {form.company_ids.length}):</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          company_ids: (metadata.companies || []).map((c) => c.id),
                        })
                      }
                      className="font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                    >
                      Chọn tất cả
                    </button>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, company_ids: [] })}
                      className="font-semibold text-[#64748B] hover:underline cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 max-h-48 overflow-y-auto pr-1">
                  {(metadata.companies || []).map((c) => {
                    const checked = form.company_ids.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCompany(c.id)}
                        className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition cursor-pointer ${
                          checked
                            ? 'bg-[#F1F8E9] border-[#8BC34A] text-[#0F1F0E] font-semibold'
                            : 'bg-white border-[#CBD5E1] text-[#1F2937] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-[#C5E1A5] text-[#2E7D32]">
                              {c.code}
                            </span>
                            <span className="truncate">{c.name}</span>
                          </div>
                        </div>
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-[#2E7D32] shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-[#94A3B8] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {editingUser && editingUser.username !== 'admin' && (
            <label
              className={`inline-flex items-center gap-2 font-semibold ${
                selectedEmpInfo?.isResigned
                  ? 'cursor-not-allowed text-[#B91C1C]'
                  : 'cursor-pointer text-[#1F2937]'
              }`}
            >
              <input
                type="checkbox"
                checked={selectedEmpInfo?.isResigned ? false : form.active}
                disabled={Boolean(selectedEmpInfo?.isResigned)}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
                className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
              />
              <span>
                {selectedEmpInfo?.isResigned
                  ? 'Tài khoản tự động khóa do nhân sự có trạng thái Đã nghỉ việc'
                  : 'Cho phép tài khoản đăng nhập hoạt động'}
              </span>
            </label>
          )}

          {form.role === 'VIEWER' ? (
            <div className="rounded-lg border border-[#BAE6FD] bg-[#E0F2FE]/60 p-3 text-xs text-[#0369A1]">
              <strong>Chế độ User con (Chỉ xem):</strong> Tài khoản này chỉ được phép xem và tải PDF các{' '}
              <strong>văn bản đã ban hành chính thức</strong> thuộc công ty được phân quyền ở trên; không thể tạo, ký, chỉnh sửa, đổi mật khẩu hay thao tác bất kỳ dữ liệu nào trên hệ thống.
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block font-bold text-[#0F172A]">
                Mẫu hình chữ ký cá nhân (Tuỳ chọn — User cũng có thể tự cập nhật sau khi đăng nhập):
              </label>
              <SignatureStudio
                initialUrl={editingUser?.signature_image || ''}
                onChange={setSignatureDataUrl}
              />
            </div>
          )}
        </form>
      </ModalShell>

      {/* Confirm Delete User ModalShell */}
      <ModalShell
        open={Boolean(deletingUser)}
        onClose={() => !deleting && setDeletingUser(null)}
        variant="danger"
        icon={Trash2}
        title="Xác nhận xóa tài khoản người dùng"
        subtitle={
          deletingUser
            ? `${deletingUser.full_name} (@${deletingUser.username}) — ${
                ROLE_LABELS[deletingUser.role] || deletingUser.role
              }`
            : ''
        }
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeletingUser(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger-solid"
              isLoading={deleting}
              leftIcon={<Trash2 className="w-4 h-4" />}
              onClick={handleConfirmDeleteUser}
            >
              Xóa vĩnh viễn tài khoản
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-[#1F2937]">
          <p>
            Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản{' '}
            <strong className="text-[#0F172A]">{deletingUser?.full_name}</strong> (
            <span className="font-mono font-bold text-[#DC2626]">@{deletingUser?.username}</span>)?
          </p>
          <p className="text-[#64748B]">
            Người dùng này sẽ không thể đăng nhập được nữa. Các văn bản đã ban hành trước đó trên hệ thống vẫn được giữ nguyên an toàn.
          </p>
        </div>
      </ModalShell>
    </div>
  );
}
