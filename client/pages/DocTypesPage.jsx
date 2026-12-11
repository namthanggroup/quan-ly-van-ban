import React, { useEffect, useState, useMemo } from 'react';
import {
  FolderTree,
  FileText,
  Plus,
  Pencil,
  Trash2,
  Hash,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import Button from '../components/ui/Button';
import SearchBar from '../components/ui/SearchBar';
import { SortableTh, sortRows, toggleSortState } from '../components/ui/SortableTh';
import TablePagination from '../components/ui/TablePagination';
import ModalShell from '../components/ui/ModalShell';
import AlertBanner from '../components/ui/AlertBanner';

const DOC_TYPE_PRESETS = [
  { code: 'CV', name: 'Công văn', description: 'Công văn hành chính đối nội & đối ngoại', skip_dept_head: false },
  { code: 'TB', name: 'Thông báo', description: 'Thông báo ban hành nội bộ hoặc liên công ty', skip_dept_head: false },
  { code: 'QD', name: 'Quyết định', description: 'Quyết định nhân sự, điều hành, bổ nhiệm, ban hành quy chế', skip_dept_head: false },
  { code: 'TTR', name: 'Tờ trình', description: 'Tờ trình xin phê duyệt chủ trương, kế hoạch, ngân sách', skip_dept_head: false },
  { code: 'BC', name: 'Báo cáo', description: 'Báo cáo hoạt động định kỳ / đột xuất', skip_dept_head: false },
  { code: 'QC', name: 'Quy chế / Quy định', description: 'Quy chế, quy định vận hành chuẩn Tập đoàn', skip_dept_head: false },
];

const emptyType = {
  code: '',
  name: '',
  description: '',
  skip_dept_head: false,
  active: true,
};

export default function DocTypesPage() {
  const { user, metadata, refreshMetadata } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canCreate = user?.role === 'ADMIN' || user?.role === 'HR';

  const [docTypes, setDocTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [showModal, setShowModal] = useState(false);
  const [editingType, setEditingType] = useState(null);
  const [typeForm, setTypeForm] = useState(emptyType);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadDocTypes = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/doc-types');
      setDocTypes(res.docTypes || []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocTypes();
  }, []);

  const openCreate = () => {
    setEditingType(null);
    setTypeForm(emptyType);
    setErr('');
    setShowModal(true);
  };

  const openEdit = (dt) => {
    if (!isAdmin) return;
    setEditingType(dt);
    setTypeForm({
      code: dt.code || '',
      name: dt.name || '',
      description: dt.description || '',
      skip_dept_head: Boolean(dt.skip_dept_head),
      active: dt.active !== false && dt.active !== 0,
    });
    setErr('');
    setShowModal(true);
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setErr('');
    setMsg('');
    setSaving(true);
    try {
      if (editingType) {
        await apiFetch(`/api/doc-types/${editingType.id}`, {
          method: 'PUT',
          body: typeForm,
        });
        setMsg(`Đã cập nhật loại văn bản [${typeForm.code}] thành công!`);
      } else {
        await apiFetch('/api/doc-types', {
          method: 'POST',
          body: typeForm,
        });
        setMsg(`Đã thêm loại văn bản [${typeForm.code}] thành công!`);
      }
      setShowModal(false);
      await loadDocTypes();
      await refreshMetadata();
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
      await apiFetch(`/api/doc-types/${deleteTarget.id}`, { method: 'DELETE' });
      setMsg(`Đã xóa loại văn bản [${deleteTarget.code}] thành công.`);
      setDeleteTarget(null);
      await loadDocTypes();
      await refreshMetadata();
    } catch (error) {
      setErr(error.message);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return docTypes;
    return docTypes.filter(
      (dt) =>
        dt.code?.toLowerCase().includes(q) ||
        dt.name?.toLowerCase().includes(q) ||
        dt.description?.toLowerCase().includes(q)
    );
  }, [docTypes, search]);

  const sorted = useMemo(
    () =>
      sortRows(filtered, sort, {
        code: (dt) => dt.code,
        name: (dt) => dt.name,
        description: (dt) => dt.description || '',
        doc_count: (dt) => Number(dt.doc_count || 0),
      }),
    [filtered, sort]
  );

  const paginated = useMemo(
    () => sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sorted, currentPage, pageSize]
  );

  const sampleCompanyCode = metadata.companies?.[0]?.code || 'NTRG';
  const curYear = new Date().getFullYear();

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h1 className="text-[18px] sm:text-[22px] leading-[26px] sm:leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
            <FolderTree className="w-5 h-5 sm:w-6 sm:h-6 text-[#2E7D32] shrink-0" />
            <span>Danh mục Loại Văn bản</span>
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Quản lý mã loại văn bản (<code className="font-mono font-bold text-[#2E7D32]">CV</code>,{' '}
            <code className="font-mono font-bold text-[#2E7D32]">TB</code>,{' '}
            <code className="font-mono font-bold text-[#2E7D32]">QD</code>...) và cấu hình luồng trình ký mặc định.
          </p>
        </div>

        {canCreate && (
          <Button
            variant="primary"
            className="w-full sm:w-auto"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={openCreate}
          >
            Thêm Loại Văn bản mới
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Tổng số Loại Văn bản</div>
            <div className="text-[26px] leading-[34px] font-extrabold font-mono text-[#0F172A] mt-1">
              {docTypes.length}
            </div>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] flex items-center justify-center shrink-0">
            <FolderTree className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Quy tắc cấp số tự động</div>
            <div className="text-base font-bold font-mono text-[#2E7D32] mt-1.5">
              STT / {curYear} / MÃ_CÔNG_TY / MÃ_LOẠI_VB
            </div>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] flex items-center justify-center shrink-0">
            <Hash className="w-5 h-5" />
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

      <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0] shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm theo mã loại (CV, TB, QD) hoặc tên loại văn bản..."
          className="w-full sm:w-[440px]"
        />
        <div className="text-xs text-[#64748B]">
          {isAdmin ? 'Nhấp đúp dòng để chỉnh sửa loại văn bản & luồng trình ký' : 'Danh mục loại văn bản áp dụng toàn hệ thống'}
        </div>
      </div>

      <div className="bg-white rounded-lg border border-[#E2E8F0] shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            Đang tải danh mục loại văn bản...
          </div>
        ) : sorted.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileText className="w-10 h-10 mx-auto text-[#CBD5E1]" />
            <div className="font-semibold text-[#0F172A] text-sm">
              Chưa có Loại Văn bản nào trong danh mục
            </div>
            {canCreate && (
              <p className="text-xs text-[#64748B]">
                Bấm &ldquo;Thêm Loại Văn bản mới&rdquo; ở góc trên để thêm nhanh Công văn (CV), Thông báo (TB), Quyết định (QD)...
              </p>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-[#E2E8F0]">
              {paginated.map((dt) => (
                <div key={dt.id} className="p-3.5 space-y-2 bg-white">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="nt-plate-badge">{dt.code}</span>
                      <span className="font-bold text-sm text-[#0F172A]">{dt.name}</span>
                      {(dt.active === false || dt.active === 0) && (
                        <span className="rounded bg-[#FEE2E2] border border-[#FECACA] px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                          Tạm ngưng
                        </span>
                      )}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[11px] font-semibold text-[#0F172A]">
                      {dt.doc_count || 0} VB
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    {Boolean(dt.skip_dept_head) ? (
                      <span className="inline-flex items-center rounded-md border border-[#BAE6FD] bg-[#E0F2FE] px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                        Trình thẳng Giám đốc
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2 py-0.5 text-[11px] font-semibold text-[#2E7D32]">
                        Có chọn Trưởng phòng
                      </span>
                    )}
                    <span className="font-mono text-xs font-semibold text-[#2E7D32]">
                      01/{curYear}/{sampleCompanyCode}/{dt.code}
                    </span>
                  </div>

                  {dt.description && (
                    <div className="text-xs text-[#475569]">{dt.description}</div>
                  )}

                  {isAdmin && (
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        leftIcon={<Pencil className="w-3.5 h-3.5" />}
                        onClick={() => openEdit(dt)}
                      >
                        Chỉnh sửa
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => setDeleteTarget(dt)}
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
            <table className="w-full text-left text-[13px] text-[#1F2937] min-w-[880px]">
              <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <SortableTh label="Mã loại VB" sortKey="code" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <SortableTh label="Tên Loại Văn bản" sortKey="name" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <th className="px-4 py-3 whitespace-nowrap">Luồng trình ký mặc định</th>
                  <SortableTh label="Mô tả / Phạm vi sử dụng" sortKey="description" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  <th className="px-4 py-3">Mẫu số hiệu tự động</th>
                  <SortableTh label="Số văn bản đã cấp" sortKey="doc_count" sort={sort} onSort={(k) => setSort((p) => toggleSortState(p, k))} />
                  {isAdmin && <th className="px-4 py-3 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginated.map((dt) => (
                  <tr
                    key={dt.id}
                    onDoubleClick={() => openEdit(dt)}
                    className="group hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="nt-plate-badge">{dt.code}</span>
                    </td>
                    <td className="px-4 py-3 font-bold text-[#0F172A] whitespace-nowrap">
                      {dt.name}
                      {dt.active === false || dt.active === 0 ? (
                        <span className="ml-2 rounded bg-[#FEE2E2] border border-[#FECACA] px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                          Tạm ngưng
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {Boolean(dt.skip_dept_head) ? (
                        <span className="inline-flex items-center rounded-md border border-[#BAE6FD] bg-[#E0F2FE] px-2 py-0.5 text-xs font-semibold text-[#0369A1]">
                          Trình thẳng Giám đốc
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2 py-0.5 text-xs font-semibold text-[#2E7D32]">
                          Có chọn Trưởng phòng
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569]">
                      {dt.description || <span className="text-[#94A3B8]">—</span>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#2E7D32] whitespace-nowrap">
                      01/{curYear}/{sampleCompanyCode}/{dt.code}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-semibold text-[#0F172A]">
                        {dt.doc_count || 0} văn bản
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(dt)}
                          className="p-1.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#1F2937] cursor-pointer"
                          title="Chỉnh sửa loại văn bản"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(dt)}
                          className="p-1.5 rounded-md border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] cursor-pointer"
                          title="Xóa loại văn bản"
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
          itemLabel="loại văn bản"
        />
      </div>

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={FileText}
        title={editingType ? `Cập nhật Loại Văn bản: ${editingType.code}` : 'Thêm Loại Văn bản mới'}
        subtitle="Chọn gợi ý nhanh bên dưới hoặc tự nhập mã loại văn bản"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={saving} onClick={handleSave}>
              {editingType ? 'Lưu cập nhật' : 'Lưu Loại Văn bản'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {err && <AlertBanner variant="danger">{err}</AlertBanner>}

          {!editingType && (
            <div>
              <div className="text-[11px] font-semibold text-[#64748B] mb-1.5">
                Điền nhanh mẫu thông dụng:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DOC_TYPE_PRESETS.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => setTypeForm({ ...p, active: true })}
                    className="rounded-md border border-[#C5E1A5] bg-[#F1F8E9] hover:bg-[#DCEDC8]/80 px-2.5 py-1 text-xs font-semibold text-[#0F1F0E] cursor-pointer"
                  >
                    + {p.name} (<span className="font-mono">{p.code}</span>)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mã loại văn bản <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: CV, TB, QD..."
              value={typeForm.code}
              onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value.toUpperCase() })}
              className="nt-input font-mono uppercase"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Tên loại văn bản <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: Công văn"
              value={typeForm.name}
              onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })}
              className="nt-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Mô tả áp dụng</label>
            <input
              type="text"
              placeholder="Mô tả mục đích sử dụng..."
              value={typeForm.description}
              onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })}
              className="nt-input"
            />
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={typeForm.skip_dept_head}
              onChange={(e) => setTypeForm({ ...typeForm, skip_dept_head: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
            />
            <div>
              <div className="font-semibold text-[#0F172A]">
                Mặc định trình thẳng Giám đốc (không cần chọn Trưởng phòng)
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                Khi Nhân sự chọn loại văn bản này, hệ thống mặc định bỏ trống cấp Trưởng phòng để trình trực tiếp lên Giám đốc Chi nhánh.
              </div>
            </div>
          </label>

          {editingType && (
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#1F2937]">
              <input
                type="checkbox"
                checked={typeForm.active}
                onChange={(e) => setTypeForm({ ...typeForm, active: e.target.checked })}
                className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
              />
              <span>Đang kích hoạt sử dụng</span>
            </label>
          )}
        </form>
      </ModalShell>

      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
        title="Xác nhận xóa Loại Văn bản"
        subtitle={deleteTarget ? `[${deleteTarget.code}] ${deleteTarget.name}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button variant="danger-solid" isLoading={saving} onClick={handleDelete}>
              Xóa Loại Văn bản
            </Button>
          </>
        }
      >
        <p className="text-xs text-[#1F2937]">
          Bạn có chắc chắn muốn xóa loại văn bản <strong>{deleteTarget?.name}</strong> không?
        </p>
      </ModalShell>
    </div>
  );
}
