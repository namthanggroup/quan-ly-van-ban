import React, { useEffect, useState, useMemo } from 'react';
import {
  Building2,
  Plus,
  Pencil,
  Trash2,
  MapPin,
  Phone,
  Users,
  FileText,
  Stamp,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import Button from '../components/ui/Button';
import SearchBar from '../components/ui/SearchBar';
import { SortableTh, sortRows, toggleSortState } from '../components/ui/SortableTh';
import TablePagination from '../components/ui/TablePagination';
import ModalShell from '../components/ui/ModalShell';
import AlertBanner from '../components/ui/AlertBanner';
import SealStudio from '../components/SealStudio';

const emptyComp = {
  code: '',
  name: '',
  tax_code: '',
  phone: '',
  address: '',
  is_headquarters: false,
  active: true,
};

export default function CompaniesPage() {
  const { user, refreshMetadata, refreshMe } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [showModal, setShowModal] = useState(false);
  const [editingComp, setEditingComp] = useState(null);
  const [compForm, setCompForm] = useState(emptyComp);
  const [sealDataUrl, setSealDataUrl] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadCompanies = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/companies');
      setCompanies(res.companies || []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  const openCreate = () => {
    setEditingComp(null);
    setCompForm(emptyComp);
    setSealDataUrl('');
    setErr('');
    setShowModal(true);
  };

  const openEdit = (c) => {
    if (!isAdmin) return;
    setEditingComp(c);
    setCompForm({
      code: c.code || '',
      name: c.name || '',
      tax_code: c.tax_code || '',
      phone: c.phone || '',
      address: c.address || '',
      is_headquarters: Boolean(c.is_headquarters),
      active: c.active !== false && c.active !== 0,
    });
    setSealDataUrl('');
    setErr('');
    setShowModal(true);
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setErr('');
    setMsg('');
    setSaving(true);
    try {
      const payload = { ...compForm };
      if (sealDataUrl === '__REMOVE__') {
        payload.remove_seal = true;
      } else if (sealDataUrl) {
        payload.sealDataUrl = sealDataUrl;
      }

      if (editingComp) {
        await apiFetch(`/api/companies/${editingComp.id}`, {
          method: 'PUT',
          body: payload,
        });
        setMsg(`Đã cập nhật thông tin & mộc tròn công ty [${compForm.code}] thành công!`);
      } else {
        await apiFetch('/api/companies', {
          method: 'POST',
          body: payload,
        });
        setMsg(`Đã khai báo công ty mới [${compForm.code}] thành công!`);
      }
      setShowModal(false);
      await loadCompanies();
      await refreshMetadata();
      await refreshMe();
    } catch (error) {
      setErr(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setErr('');
    try {
      await apiFetch(`/api/companies/${deleteTarget.id}`, { method: 'DELETE' });
      setMsg(`Đã xóa công ty [${deleteTarget.code}] thành công.`);
      setDeleteTarget(null);
      await loadCompanies();
      await refreshMetadata();
      await refreshMe();
    } catch (error) {
      setErr(error.message);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.code?.toLowerCase().includes(q) ||
        c.name?.toLowerCase().includes(q) ||
        c.tax_code?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.address?.toLowerCase().includes(q)
    );
  }, [companies, search]);

  const sorted = useMemo(
    () =>
      sortRows(filtered, sort, {
        code: (c) => c.code,
        name: (c) => c.name,
        tax_code: (c) => c.tax_code || '',
        address: (c) => c.address || '',
        user_count: (c) => Number(c.user_count || 0),
        doc_count: (c) => Number(c.doc_count || 0),
      }),
    [filtered, sort]
  );

  const paginated = useMemo(
    () => sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sorted, currentPage, pageSize]
  );

  const totalDocs = companies.reduce((sum, c) => sum + Number(c.doc_count || 0), 0);
  const hqCount = companies.filter((c) => c.is_headquarters).length;
  const sealCount = companies.filter((c) => Boolean(c.seal_image)).length;

  return (
    <div className="space-y-4">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h1 className="text-[18px] sm:text-[22px] leading-[26px] sm:leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
            <Building2 className="w-5 h-5 sm:w-6 sm:h-6 text-[#2E7D32] shrink-0" />
            <span>Quản lý Công ty &amp; Chi nhánh Tập đoàn</span>
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Khai báo mã định danh pháp nhân / chi nhánh (VD:{' '}
            <code className="font-mono font-bold text-[#2E7D32]">NTRG</code>,{' '}
            <code className="font-mono font-bold text-[#2E7D32]">NTPQ</code>) dùng cho cấp số văn bản và phân quyền người dùng.
          </p>
        </div>

        {isAdmin && (
          <Button
            variant="primary"
            className="w-full sm:w-auto"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={openCreate}
          >
            Khai báo Công ty / Chi nhánh mới
          </Button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">Công ty / CN</div>
            <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#0F172A] mt-1">
              {companies.length}
            </div>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">Đã khai báo Mộc tròn</div>
            <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#DC2626] mt-1">
              {sealCount}/{companies.length}
            </div>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#FEF2F2] text-[#DC2626] items-center justify-center shrink-0">
            <Stamp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">Trụ sở Tập đoàn</div>
            <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#2E7D32] mt-1">
              {hqCount}
            </div>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">Văn bản phát hành</div>
            <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#0369A1] mt-1">
              {totalDocs}
            </div>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#E0F2FE] text-[#0288D1] items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
        </div>
      </div>

      {err && !showModal && (
        <AlertBanner variant="danger" onDismiss={() => setErr('')}>
          {err}
        </AlertBanner>
      )}
      {msg && (
        <AlertBanner variant="success" onDismiss={() => setMsg('')}>
          {msg}
        </AlertBanner>
      )}

      {/* Search Bar */}
      <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0] shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm theo mã công ty (NTRG), tên pháp nhân, MST, địa chỉ..."
          className="w-full sm:w-[440px]"
        />
        <div className="text-xs text-[#64748B]">
          {isAdmin ? 'Nhấp đúp dòng để chỉnh sửa thông tin công ty' : 'Danh sách các đơn vị trực thuộc Tập đoàn'}
        </div>
      </div>

      {/* Full-width Companies DataTable */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            Đang tải danh sách công ty...
          </div>
        ) : sorted.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Building2 className="w-10 h-10 mx-auto text-[#CBD5E1]" />
            <div className="font-semibold text-[#0F172A] text-sm">
              Chưa có Công ty / Chi nhánh nào phù hợp
            </div>
            {isAdmin && (
              <p className="text-xs text-[#64748B]">
                Bấm &ldquo;Khai báo Công ty / Chi nhánh mới&rdquo; ở góc trên bên phải để khởi tạo đơn vị đầu tiên.
              </p>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-[#E2E8F0]">
              {paginated.map((c) => (
                <div key={c.id} className="p-3.5 space-y-2 bg-white">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="nt-plate-badge">{c.code}</span>
                      {Boolean(c.is_headquarters) && (
                        <span className="rounded bg-[#8BC34A] border border-[#7CB342] px-1.5 py-0.5 text-[10px] font-bold text-[#0F1F0E]">
                          Trụ sở Tập đoàn
                        </span>
                      )}
                      {(c.active === false || c.active === 0) && (
                        <span className="rounded bg-[#FEE2E2] border border-[#FECACA] px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                          Tạm ngưng
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-semibold text-[#0F172A]">
                        {c.user_count} TK
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#F1F8E9] border border-[#C5E1A5] font-bold text-[#2E7D32]">
                        {c.doc_count} VB
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm text-[#0F172A] leading-snug">{c.name}</div>
                    {c.seal_image ? (
                      <img
                        src={c.seal_image}
                        alt={`Mộc ${c.code}`}
                        className="h-10 w-10 rounded border border-[#CBD5E1] sig-checkerboard object-contain p-0.5 shrink-0"
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 text-[11px] font-semibold text-[#B45309] shrink-0">
                        <AlertCircle className="w-3 h-3" />
                        Chưa có mộc
                      </span>
                    )}
                  </div>

                  {(c.tax_code || c.phone || c.address) && (
                    <div className="text-xs text-[#475569] space-y-0.5">
                      {(c.tax_code || c.phone) && (
                        <div className="font-mono text-[11px]">
                          {c.tax_code ? `MST: ${c.tax_code}` : ''}
                          {c.tax_code && c.phone ? ' • ' : ''}
                          {c.phone ? `ĐT: ${c.phone}` : ''}
                        </div>
                      )}
                      {c.address && (
                        <div className="flex items-start gap-1 text-[11px] text-[#64748B]">
                          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{c.address}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        leftIcon={<Pencil className="w-3.5 h-3.5" />}
                        onClick={() => openEdit(c)}
                      >
                        Chỉnh sửa
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => setDeleteTarget(c)}
                      >
                        Xóa
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-[13px] text-[#1F2937] min-w-[960px]">
              <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <SortableTh label="Mã đơn vị" sortKey="code" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Tên đầy đủ Công ty / Chi nhánh" sortKey="name" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <th className="px-4 py-3 whitespace-nowrap">Mộc tròn pháp nhân</th>
                  <SortableTh label="MST & Liên hệ" sortKey="tax_code" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Địa chỉ trụ sở" sortKey="address" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Nhân sự quản lý" sortKey="user_count" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Văn bản" sortKey="doc_count" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <th className="px-4 py-3">Ví dụ số hiệu</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginated.map((c) => (
                  <tr
                    key={c.id}
                    onDoubleClick={() => openEdit(c)}
                    className="group hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="nt-plate-badge">{c.code}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#0F172A]">{c.name}</span>
                        {Boolean(c.is_headquarters) && (
                          <span className="rounded bg-[#8BC34A] border border-[#7CB342] px-1.5 py-0.5 text-[10px] font-bold text-[#0F1F0E]">
                            Trụ sở Tập đoàn
                          </span>
                        )}
                        {c.active === false || c.active === 0 ? (
                          <span className="rounded bg-[#FEE2E2] border border-[#FECACA] px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                            Tạm ngưng
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {c.seal_image ? (
                        <div className="flex items-center gap-2">
                          <img
                            src={c.seal_image}
                            alt={`Mộc tròn ${c.code}`}
                            className="h-10 w-10 rounded-md border border-[#CBD5E1] sig-checkerboard object-contain p-0.5 shrink-0"
                          />
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 text-[11px] font-semibold text-[#2E7D32]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Đã có mộc</span>
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(c);
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] px-2.5 py-1 text-[11px] font-semibold text-[#B45309] transition cursor-pointer"
                        >
                          <Stamp className="w-3.5 h-3.5" />
                          <span>+ Khai báo mộc</span>
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {c.tax_code ? (
                        <div className="font-mono font-semibold text-[#0F172A]">MST: {c.tax_code}</div>
                      ) : (
                        <div className="text-[#94A3B8]">—</div>
                      )}
                      {c.phone && (
                        <div className="text-[11px] font-mono text-[#64748B] inline-flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" />
                          {c.phone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569] max-w-xs">
                      {c.address ? (
                        <span className="inline-flex items-start gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{c.address}</span>
                        </span>
                      ) : (
                        <span className="text-[#94A3B8]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-semibold text-[#0F172A]">
                        {c.user_count} tài khoản
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#F1F8E9] border border-[#C5E1A5] font-bold text-[#2E7D32]">
                        {c.doc_count} văn bản
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#64748B] whitespace-nowrap">
                      01/{new Date().getFullYear()}/{c.code}/CV
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="p-1.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#1F2937] cursor-pointer"
                          title="Chỉnh sửa công ty"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="p-1.5 rounded-md border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] cursor-pointer"
                          title="Xóa công ty"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        <TablePagination
          totalItems={sorted.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="công ty"
        />
      </div>

      {/* Create / Edit Company Modal */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={Building2}
        title={editingComp ? `Cập nhật Công ty & Mộc tròn: ${editingComp.code}` : 'Khai báo Công ty / Chi nhánh mới'}
        subtitle="Khai báo mã đơn vị để cấp số văn bản tự động và tải mẫu Mộc tròn pháp nhân dùng khi Nhân sự ban hành văn bản"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={saving} onClick={handleSave}>
              {editingComp ? 'Lưu cập nhật' : 'Lưu Công ty'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {err && <AlertBanner variant="danger">{err}</AlertBanner>}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Mã công ty / Chi nhánh <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="VD: NTRG, NTPQ..."
                value={compForm.code}
                onChange={(e) => setCompForm({ ...compForm, code: e.target.value.toUpperCase() })}
                className="nt-input font-mono uppercase"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Mã số thuế</label>
              <input
                type="text"
                placeholder="VD: 1702..."
                value={compForm.tax_code}
                onChange={(e) => setCompForm({ ...compForm, tax_code: e.target.value })}
                className="nt-input font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#1F2937] mb-1">
                Tên đầy đủ pháp nhân / Chi nhánh <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="VD: CÔNG TY CỔ PHẦN NAM THẮNG RẠCH GIÁ"
                value={compForm.name}
                onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
                className="nt-input"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Số điện thoại</label>
              <input
                type="text"
                placeholder="Nhập SĐT liên hệ..."
                value={compForm.phone}
                onChange={(e) => setCompForm({ ...compForm, phone: e.target.value })}
                className="nt-input font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Địa chỉ trụ sở</label>
              <input
                type="text"
                placeholder="TP. Rạch Giá, Kiên Giang..."
                value={compForm.address}
                onChange={(e) => setCompForm({ ...compForm, address: e.target.value })}
                className="nt-input"
              />
            </div>
          </div>

          <SealStudio
            initialUrl={editingComp?.seal_image || ''}
            onChange={setSealDataUrl}
          />

          <div className="flex flex-col gap-2 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#1F2937]">
              <input
                type="checkbox"
                checked={compForm.is_headquarters}
                onChange={(e) => setCompForm({ ...compForm, is_headquarters: e.target.checked })}
                className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
              />
              <span>Đánh dấu là Trụ sở chính Tập đoàn (Hội sở)</span>
            </label>

            {editingComp && (
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#1F2937]">
                <input
                  type="checkbox"
                  checked={compForm.active}
                  onChange={(e) => setCompForm({ ...compForm, active: e.target.checked })}
                  className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
                />
                <span>Đang hoạt động (cho phép phát hành văn bản)</span>
              </label>
            )}
          </div>
        </form>
      </ModalShell>

      {/* Delete Confirm Modal */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
        title="Xác nhận xóa Công ty"
        subtitle={deleteTarget ? `[${deleteTarget.code}] ${deleteTarget.name}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button variant="danger-solid" isLoading={saving} onClick={handleDelete}>
              Xóa Công ty
            </Button>
          </>
        }
      >
        <p className="text-xs text-[#1F2937]">
          Bạn có chắc chắn muốn xóa công ty <strong>{deleteTarget?.name}</strong> khỏi hệ thống không? (Chỉ xóa được khi chưa phát sinh văn bản).
        </p>
      </ModalShell>
    </div>
  );
}
