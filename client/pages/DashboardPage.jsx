import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  FileText,
  Plus,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileSignature,
  Building2,
  Eye,
  Download,
  RotateCcw,
  Calendar,
  CalendarOff,
  Trash2,
  XCircle,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  STATUS_CONFIG,
  VALIDITY_CONFIG,
  getLocalTodayIso,
  formatDocumentPeriodText,
} from '../constants';
import Button from '../components/ui/Button';
import SearchBar from '../components/ui/SearchBar';
import SearchableSelect from '../components/ui/SearchableSelect';
import { SortableTh, sortRows, toggleSortState } from '../components/ui/SortableTh';
import TablePagination from '../components/ui/TablePagination';
import ModalShell from '../components/ui/ModalShell';
import AlertBanner from '../components/ui/AlertBanner';

export default function DashboardPage() {
  const { user, metadata, activeCompanyId } = useAuth();
  const isViewer = user?.role === 'VIEWER';
  const navigate = useNavigate();
  const location = useLocation();

  const [documents, setDocuments] = useState([]);
  const [counts, setCounts] = useState({
    actionRequired: 0,
    inProgress: 0,
    published: 0,
    myCreated: 0,
    activeValidity: 0,
    expiredValidity: 0,
    total: 0,
  });

  const urlTab = useMemo(() => {
    const sp = new URLSearchParams(location.search);
    return sp.get('tab') || 'all';
  }, [location.search]);

  const [tab, setTab] = useState(urlTab);
  const [docTypeId, setDocTypeId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [validityFilter, setValidityFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [sort, setSort] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [quickDetailDoc, setQuickDetailDoc] = useState(null);
  const [deletingDoc, setDeletingDoc] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [expiringDoc, setExpiringDoc] = useState(null);
  const [expireDate, setExpireDate] = useState(() => getLocalTodayIso());
  const [expireNote, setExpireNote] = useState('');
  const [expiringBusy, setExpiringBusy] = useState(false);
  const [cancellingDoc, setCancellingDoc] = useState(null);
  const [cancelNote, setCancelNote] = useState('');
  const [cancellingBusy, setCancellingBusy] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [bannerErr, setBannerErr] = useState('');

  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (tab && tab !== 'all') qs.set('tab', tab);
      if (activeCompanyId && activeCompanyId !== 'ALL') {
        qs.set('company_id', String(activeCompanyId));
      }
      if (docTypeId) qs.set('doc_type_id', docTypeId);
      if (statusFilter) qs.set('status', statusFilter);
      if (validityFilter) qs.set('validity', validityFilter);
      if (search.trim()) qs.set('search', search.trim());
      const data = await apiFetch(`/api/documents?${qs.toString()}`);
      setDocuments(data.documents || []);
      if (data.counts) setCounts(data.counts);
    } catch (err) {
      console.error('Load documents error:', err);
    } finally {
      setLoading(false);
    }
  }, [tab, activeCompanyId, docTypeId, statusFilter, validityFilter, search]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments, user?.id]);

  useEffect(() => {
    setCurrentPage(1);
  }, [tab, activeCompanyId, docTypeId, statusFilter, validityFilter, search]);

  const handleSort = (key) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedDocs = useMemo(
    () =>
      sortRows(documents, sort, {
        doc_number: (d) => d.doc_number,
        doc_type_name: (d) => d.doc_type_name,
        company_name: (d) => d.company_name,
        title: (d) => d.title,
        creator_name: (d) => d.creator_name,
        status: (d) => d.status,
        validity_status: (d) => d.validity_status,
        updated_at: (d) => d.updated_at,
      }),
    [documents, sort]
  );

  const paginatedDocs = useMemo(
    () => sortedDocs.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sortedDocs, currentPage, pageSize]
  );

  const docTypeOptions = [
    { value: '', label: 'Tất cả Loại văn bản' },
    ...(metadata.docTypes || []).map((dt) => ({
      value: String(dt.id),
      label: dt.name,
      badge: dt.code,
    })),
  ];

  const statusOptions = [
    { value: '', label: 'Tất cả Trạng thái' },
    { value: 'PENDING_DEPT', label: 'Chờ Trưởng phòng ký' },
    { value: 'PENDING_DEPUTY_DIRECTOR', label: 'Chờ Phó Giám đốc ký' },
    { value: 'PENDING_DIRECTOR', label: 'Chờ Giám đốc ký' },
    { value: 'PENDING_DEPUTY_CEO', label: 'Chờ Phó Tổng Giám đốc ký' },
    { value: 'PENDING_CHAIRMAN_ASSISTANT', label: 'Chờ Trợ lý Chủ tịch ký' },
    { value: 'PENDING_CHAIRMAN', label: 'Chờ Chủ tịch ký' },
    { value: 'PENDING_PUBLISH', label: 'Chờ Nhân sự ban hành' },
    { value: 'PUBLISHED', label: 'Đã ban hành chính thức' },
    { value: 'CANCELLED', label: 'Đã hủy ban hành' },
    { value: 'RETURNED', label: 'Trả về chỉnh sửa' },
    { value: 'RECALLED', label: 'Đã thu hồi để sửa' },
    { value: 'DRAFT', label: 'Bản nháp' },
  ];

  const validityOptions = [
    { value: '', label: 'Tất cả Hiệu lực' },
    { value: 'ACTIVE', label: 'Còn hiệu lực' },
    { value: 'EXPIRED', label: 'Hết hiệu lực' },
    ...(!isViewer ? [{ value: 'CANCELLED', label: 'Đã hủy hiệu lực' }] : []),
    { value: 'INDEFINITE', label: 'Không thời hạn' },
    { value: 'UPCOMING', label: 'Chưa đến ngày hiệu lực' },
  ];

  const selectTab = (nextTab) => {
    setTab(nextTab);
    navigate(nextTab === 'all' ? '/' : `/?tab=${nextTab}`, { replace: true });
  };

  const openExpireModal = (doc) => {
    setExpiringDoc(doc);
    setExpireDate(doc.effective_end_date || getLocalTodayIso());
    setExpireNote(doc.expired_note || '');
  };

  const handleConfirmExpireDoc = async () => {
    if (!expiringDoc || !expireDate) return;
    setExpiringBusy(true);
    setBannerErr('');
    setBannerMsg('');
    try {
      const res = await apiFetch(`/api/documents/${expiringDoc.id}/validity`, {
        method: 'PUT',
        body: {
          mode: 'EXPIRE',
          effective_end_date: expireDate,
          note: expireNote.trim(),
        },
      });
      setBannerMsg(
        `Đã chuyển văn bản ${expiringDoc.doc_number} sang trạng thái HẾT HIỆU LỰC (${res.document.effective_end_vn}).`
      );
      if (quickDetailDoc?.id === expiringDoc.id) {
        setQuickDetailDoc(res.document);
      }
      setExpiringDoc(null);
      await loadDocuments();
    } catch (err) {
      setBannerErr(err.message);
    } finally {
      setExpiringBusy(false);
    }
  };

  const handleConfirmCancelDoc = async () => {
    if (!cancellingDoc) return;
    if (!cancelNote.trim()) {
      setBannerErr('Vui lòng nhập lý do hủy văn bản đã ban hành.');
      return;
    }
    setCancellingBusy(true);
    setBannerErr('');
    setBannerMsg('');
    try {
      const res = await apiFetch(`/api/documents/${cancellingDoc.id}/cancel`, {
        method: 'POST',
        body: { note: cancelNote.trim() },
      });
      setBannerMsg(`Đã hủy văn bản đã ban hành số ${cancellingDoc.doc_number}.`);
      if (quickDetailDoc?.id === cancellingDoc.id) {
        setQuickDetailDoc(res.document);
      }
      setCancellingDoc(null);
      setCancelNote('');
      await loadDocuments();
    } catch (err) {
      setBannerErr(err.message);
    } finally {
      setCancellingBusy(false);
    }
  };

  const handleConfirmDeleteDoc = async () => {
    if (!deletingDoc) return;
    setDeletingBusy(true);
    setBannerErr('');
    setBannerMsg('');
    try {
      await apiFetch(`/api/documents/${deletingDoc.id}`, { method: 'DELETE' });
      setBannerMsg(`Đã xóa vĩnh viễn văn bản số ${deletingDoc.doc_number} (${deletingDoc.title}).`);
      if (quickDetailDoc?.id === deletingDoc.id) {
        setQuickDetailDoc(null);
      }
      setDeletingDoc(null);
      await loadDocuments();
    } catch (err) {
      setBannerErr(err.message);
      setDeletingDoc(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {bannerMsg && (
        <AlertBanner variant="success" onDismiss={() => setBannerMsg('')}>
          {bannerMsg}
        </AlertBanner>
      )}
      {bannerErr && (
        <AlertBanner variant="danger" onDismiss={() => setBannerErr('')}>
          {bannerErr}
        </AlertBanner>
      )}
      {/* Page Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h1 className="text-[18px] sm:text-[22px] leading-[26px] sm:leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
            <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-[#2E7D32] shrink-0" />
            <span>
              {isViewer
                ? 'Tra cứu Văn bản Đã Ban Hành'
                : 'Văn bản Ban hành & Trình ký Số Đa Công ty'}
            </span>
          </h1>
          <p className="hidden md:block text-xs text-[#64748B] mt-0.5">
            {isViewer
              ? 'Chế độ Chỉ xem — Nhấp đúp dòng văn bản để xem tóm tắt nhanh hoặc bấm mở xem & tải PDF chính thức.'
              : 'Nhấp đúp (Double-click) vào dòng văn bản để xem nhanh chi tiết & thao tác nghiệp vụ, hoặc bấm mở trình ký PDF.'}
          </p>
          <p className="md:hidden text-xs text-[#64748B] mt-0.5">
            {isViewer
              ? 'Chế độ Chỉ xem — Chạm vào thẻ văn bản để đọc và tải PDF chính thức.'
              : 'Chạm vào thẻ văn bản để mở xem / ký PDF ngay trên điện thoại.'}
          </p>
        </div>

        {(user?.role === 'HR' || user?.role === 'CORP_CLERK' || user?.role === 'ADMIN') && (
          <Button
            variant="primary"
            className="w-full sm:w-auto"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => navigate('/create')}
          >
            Tạo &amp; Trình Văn bản mới
          </Button>
        )}
      </div>

      {/* KPI Metric Cards */}
      {isViewer ? (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
          <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-2 shadow-2xs">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
                Đã ban hành
              </div>
              <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#0F172A] mt-1">
                {counts.published}
              </div>
            </div>
            <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-2 shadow-2xs">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
                Còn hiệu lực
              </div>
              <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#2E7D32] mt-1">
                {counts.activeValidity || 0}
              </div>
            </div>
            <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-3 sm:p-4 rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-2 shadow-2xs">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
                Hết hiệu lực
              </div>
              <div className="text-[20px] sm:text-[26px] leading-[26px] sm:leading-[34px] font-extrabold font-mono text-[#DC2626] mt-1">
                {counts.expiredValidity || 0}
              </div>
            </div>
            <div className="hidden sm:flex w-11 h-11 rounded-lg bg-[#FEE2E2] text-[#DC2626] items-center justify-center shrink-0">
              <CalendarOff className="w-5 h-5" />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
        <button
          type="button"
          onClick={() => selectTab('inbox')}
          className={`bg-white p-3 sm:p-4 rounded-lg border text-left flex items-center justify-between gap-2 transition cursor-pointer shadow-2xs ${
            tab === 'inbox'
              ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20'
              : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
              Cần tôi ký / Xử lý
            </div>
            <div className="text-[22px] sm:text-[28px] leading-[28px] sm:leading-[36px] font-extrabold font-mono text-[#DC2626] mt-1">
              {counts.actionRequired}
            </div>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectTab('in_progress')}
          className={`bg-white p-3 sm:p-4 rounded-lg border text-left flex items-center justify-between gap-2 transition cursor-pointer shadow-2xs ${
            tab === 'in_progress'
              ? 'border-[#0288D1] ring-2 ring-[#0288D1]/20'
              : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
              Đang luân chuyển
            </div>
            <div className="text-[22px] sm:text-[28px] leading-[28px] sm:leading-[36px] font-extrabold font-mono text-[#0369A1] mt-1">
              {counts.inProgress}
            </div>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-[#E0F2FE] text-[#0288D1] flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectTab('published')}
          className={`bg-white p-3 sm:p-4 rounded-lg border text-left flex items-center justify-between gap-2 transition cursor-pointer shadow-2xs ${
            tab === 'published'
              ? 'border-[#2E7D32] ring-2 ring-[#8BC34A]/35'
              : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
              Đã ban hành
            </div>
            <div className="text-[22px] sm:text-[28px] leading-[28px] sm:leading-[36px] font-extrabold font-mono text-[#2E7D32] mt-1">
              {counts.published}
            </div>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectTab('all')}
          className={`bg-white p-3 sm:p-4 rounded-lg border text-left flex items-center justify-between gap-2 transition cursor-pointer shadow-2xs ${
            tab === 'all'
              ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30'
              : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-tight">
              Tổng số văn bản
            </div>
            <div className="text-[22px] sm:text-[28px] leading-[28px] sm:leading-[36px] font-extrabold font-mono text-[#0F172A] mt-1">
              {counts.total}
            </div>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-[#F1F5F9] text-[#475569] flex items-center justify-center shrink-0">
            <FileSignature className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>
        </div>
      )}

      {/* Filter & Tabs Bar */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] shadow-2xs">
        {!isViewer && (
          <div className="px-3 sm:px-4 pt-2 border-b border-[#E2E8F0] flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: 'Tất cả văn bản', count: counts.total },
            { id: 'inbox', label: 'Cần tôi xử lý', count: counts.actionRequired },
            { id: 'in_progress', label: 'Đang trình ký', count: counts.inProgress },
            { id: 'published', label: 'Đã ban hành', count: counts.published },
            { id: 'my_created', label: 'Do tôi tạo', count: counts.myCreated },
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                className={`px-3 py-2 text-xs whitespace-nowrap border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'border-[#2E7D32] text-[#2E7D32] font-bold'
                    : 'border-transparent text-[#475569] hover:text-[#0F172A] font-medium'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[11px] font-semibold ${
                    active
                      ? 'bg-[#F1F8E9] text-[#2E7D32]'
                      : 'bg-[#F1F5F9] text-[#64748B]'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
          </div>
        )}

        <div className="p-3.5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <SearchBar
            value={search}
            onSearch={setSearch}
            size="sm"
            placeholder="Tìm theo số 01/2026/NTRG/CV, tiêu đề, trích yếu..."
            className="w-full lg:w-96"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <span className="text-xs font-semibold text-[#64748B] shrink-0">Loại VB:</span>
              <div className="flex-1 sm:w-52">
                <SearchableSelect
                  size="sm"
                  value={docTypeId}
                  onChange={setDocTypeId}
                  options={docTypeOptions}
                  placeholder="Tất cả loại văn bản"
                />
              </div>
            </div>

            {!isViewer && (
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <span className="text-xs font-semibold text-[#64748B] shrink-0">Trạng thái:</span>
                <div className="flex-1 sm:w-52">
                  <SearchableSelect
                    size="sm"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={statusOptions}
                    placeholder="Tất cả trạng thái"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <span className="text-xs font-semibold text-[#64748B] shrink-0">Hiệu lực:</span>
              <div className="flex-1 sm:w-48">
                <SearchableSelect
                  size="sm"
                  value={validityFilter}
                  onChange={setValidityFilter}
                  options={validityOptions}
                  placeholder="Tất cả hiệu lực"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Enterprise DataTable */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            Đang tải danh sách văn bản...
          </div>
        ) : sortedDocs.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileText className="w-10 h-10 mx-auto text-[#CBD5E1]" />
            <div className="font-semibold text-[#0F172A] text-sm">
              Không có văn bản nào khớp với bộ lọc hiện tại
            </div>
            <p className="text-xs text-[#64748B]">
              Hãy đổi bộ lọc hoặc tạo mới văn bản trình ký đầu tiên.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-[#E2E8F0]">
              {paginatedDocs.map((doc) => {
                const st = STATUS_CONFIG[doc.status] || STATUS_CONFIG.DRAFT;
                const vCfg = VALIDITY_CONFIG[doc.validity_status] || VALIDITY_CONFIG.ACTIVE;
                const nonHrApprovers = (doc.approvers || []).filter((a) => a.stage !== 'HR');
                const signedApprovers = nonHrApprovers.filter((a) => a.status === 'SIGNED').length;

                return (
                  <div
                    key={doc.id}
                    className={`p-3.5 space-y-2.5 ${
                      doc.permissions?.canSign || doc.permissions?.canPublish
                        ? 'bg-[#F1F8E9]/45'
                        : 'bg-white'
                    }`}
                  >
                    {/* Row 1: Doc Number + Doc Type + Status */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/documents/${doc.id}`}
                          className="nt-plate-badge hover:border-[#8BC34A]"
                        >
                          {doc.doc_number}
                        </Link>
                        <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#CBD5E1] text-[11px] font-semibold text-[#1F2937]">
                          {doc.doc_type_name}
                        </span>
                      </div>

                      {doc.permissions?.canSign ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#DC2626] text-white text-[11px] font-bold">
                          Chờ bạn ký
                        </span>
                      ) : doc.permissions?.canPublish ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#2E7D32] text-white text-[11px] font-bold">
                          Chờ bạn ban hành
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${st.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                          {st.label}
                        </span>
                      )}
                    </div>

                    {/* Row 2: Title */}
                    <div>
                      <Link
                        to={`/documents/${doc.id}`}
                        className="font-bold text-[14px] leading-snug text-[#0F172A] hover:text-[#2E7D32] block"
                      >
                        {doc.title}
                      </Link>
                      {doc.return_note && ['RETURNED', 'RECALLED'].includes(doc.status) && (
                        <div className="mt-1 rounded bg-[#FEF2F2] border border-[#FECACA] px-2 py-1 text-[11px] text-[#B91C1C]">
                          Ghi chú: {doc.return_note}
                        </div>
                      )}
                      {doc.cancel_note && doc.status === 'CANCELLED' && (
                        <div className="mt-1 rounded bg-[#FEF2F2] border border-[#FECACA] px-2 py-1 text-[11px] text-[#991B1B]">
                          Lý do hủy: {doc.cancel_note}
                        </div>
                      )}
                    </div>

                    {/* Row 3: Company full name */}
                    <div className="flex items-start gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded bg-[#F1F8E9] border border-[#C5E1A5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#2E7D32] shrink-0 mt-0.5">
                        <Building2 className="w-3 h-3 shrink-0" />
                        {doc.company_code}
                      </span>
                      <span className="text-xs font-semibold text-[#334155] leading-snug">
                        {doc.company_name}
                      </span>
                    </div>

                    {/* Row 4: Progress, Validity & Date */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] pt-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {doc.permissions?.canSign && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold border ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                        )}
                        {nonHrApprovers.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[#1F2937]">
                            Ký: <strong>{signedApprovers}/{nonHrApprovers.length}</strong>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold border ${vCfg.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${vCfg.dotClass}`} />
                          {vCfg.label}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {doc.updated_at}
                      </span>
                    </div>

                    {/* Row 5: Touch-friendly Action Buttons */}
                    <div className="flex items-center gap-2 pt-1">
                      <Link
                        to={`/documents/${doc.id}`}
                        className={`flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-md text-xs font-bold border transition ${
                          doc.permissions?.canSign || doc.permissions?.canPublish
                            ? 'bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border-[#7CB342]'
                            : 'bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                        }`}
                      >
                        {doc.permissions?.canPublish ? (
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <FileSignature className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {doc.permissions?.canSign
                            ? 'Ký duyệt ngay'
                            : doc.permissions?.canPublish
                            ? 'Ban hành ngay'
                            : doc.permissions?.canEditAndResubmit
                            ? 'Sửa & Trình lại'
                            : 'Xem & Mở PDF'}
                        </span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => setQuickDetailDoc(doc)}
                        className="h-9 inline-flex items-center justify-center gap-1 px-3 rounded-md text-xs font-semibold border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#334155] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Tóm tắt</span>
                      </button>

                      {doc.permissions?.canCancelPublished && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancellingDoc(doc);
                            setCancelNote('');
                          }}
                          className="h-9 inline-flex items-center justify-center px-2.5 rounded-md text-xs font-semibold border border-[#FECACA] bg-white hover:bg-[#FEE2E2] text-[#B91C1C] cursor-pointer"
                          title="Hủy văn bản đã ban hành"
                        >
                          Hủy VB
                        </button>
                      )}

                      {doc.permissions?.canManageValidity &&
                        doc.is_indefinite &&
                        !doc.manually_expired && (
                          <button
                            type="button"
                            onClick={() => openExpireModal(doc)}
                            className="h-9 inline-flex items-center justify-center px-2.5 rounded-md text-xs font-semibold border border-[#FECACA] bg-white text-[#B91C1C] cursor-pointer"
                            title="Chuyển Hết hiệu lực"
                          >
                            Hết HL
                          </button>
                        )}

                      {user?.role === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => setDeletingDoc(doc)}
                          title={`Xóa văn bản ${doc.doc_number}`}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#B91C1C] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop DataTable (md+) */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-[13px] text-[#1F2937] min-w-[1180px]">
              <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <SortableTh label="Số văn bản" sortKey="doc_number" sort={sort} onSort={handleSort} />
                  <SortableTh label="Loại VB" sortKey="doc_type_name" sort={sort} onSort={handleSort} />
                  <SortableTh label="Tiêu đề / Trích yếu" sortKey="title" sort={sort} onSort={handleSort} />
                  <SortableTh label="Đơn vị phát hành" sortKey="company_name" sort={sort} onSort={handleSort} />
                  <SortableTh label="Người lập" sortKey="creator_name" sort={sort} onSort={handleSort} />
                  <th className="px-4 py-3 whitespace-nowrap">Tiến độ ký các cấp</th>
                  <SortableTh label="Trạng thái" sortKey="status" sort={sort} onSort={handleSort} />
                  <SortableTh label="Hiệu lực văn bản" sortKey="validity_status" sort={sort} onSort={handleSort} />
                  <SortableTh label="Cập nhật" sortKey="updated_at" sort={sort} onSort={handleSort} />
                  <th className="px-4 py-3 text-right sticky right-0 bg-[#F8FAFC] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.05)]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginatedDocs.map((doc) => {
                  const st = STATUS_CONFIG[doc.status] || STATUS_CONFIG.DRAFT;
                  const nonHrApprovers = (doc.approvers || []).filter((a) => a.stage !== 'HR');
                  const signedApprovers = nonHrApprovers.filter((a) => a.status === 'SIGNED').length;

                  return (
                    <tr
                      key={doc.id}
                      onDoubleClick={() => setQuickDetailDoc(doc)}
                      title="Nhấp đúp để xem nhanh thông tin & thao tác văn bản"
                      className="group hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link
                          to={`/documents/${doc.id}`}
                          className="nt-plate-badge hover:border-[#8BC34A]"
                        >
                          {doc.doc_number}
                        </Link>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#CBD5E1] text-xs font-semibold text-[#1F2937]">
                          {doc.doc_type_name}
                        </span>
                      </td>

                      <td className="px-4 py-3 max-w-xs">
                        <Link
                          to={`/documents/${doc.id}`}
                          className="font-semibold text-[#0F172A] hover:text-[#2E7D32] block truncate"
                        >
                          {doc.title}
                        </Link>
                        {doc.return_note && ['RETURNED', 'RECALLED'].includes(doc.status) && (
                          <div className="text-[11px] text-[#B91C1C] truncate mt-0.5">
                            Ghi chú: {doc.return_note}
                          </div>
                        )}
                        {doc.cancel_note && doc.status === 'CANCELLED' && (
                          <div className="text-[11px] text-[#991B1B] truncate mt-0.5">
                            Lý do hủy: {doc.cancel_note}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 min-w-[260px]">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded bg-[#F1F8E9] border border-[#C5E1A5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#2E7D32] shrink-0">
                            <Building2 className="w-3 h-3 shrink-0" />
                            {doc.company_code}
                          </span>
                          <span className="text-xs font-semibold text-[#0F172A] leading-snug">
                            {doc.company_name}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-[#0F172A] text-xs">{doc.creator_name}</div>
                        <div className="text-[11px] text-[#64748B]">{doc.creator_title}</div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                        {nonHrApprovers.length > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#1F2937]">
                            Đã ký: <strong>{signedApprovers}/{nonHrApprovers.length}</strong>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-sans text-[11px] font-medium text-[#64748B]">
                            Chưa gán
                          </span>
                        )}
                        {doc.revision > 1 && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD] text-[10px] font-bold">
                            Lần {doc.revision}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${st.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                          {st.label}
                        </span>
                        {doc.permissions?.canSign && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[10px] font-bold">
                            Chờ bạn ký
                          </span>
                        )}
                        {doc.permissions?.canPublish && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-[#2E7D32] text-white text-[10px] font-bold">
                            Chờ ban hành
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {(() => {
                          const vCfg = VALIDITY_CONFIG[doc.validity_status] || VALIDITY_CONFIG.ACTIVE;
                          return (
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${vCfg.badgeClass}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${vCfg.dotClass}`} />
                                  {vCfg.label}
                                </span>
                                {doc.permissions?.canManageValidity &&
                                  doc.is_indefinite &&
                                  !doc.manually_expired && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openExpireModal(doc);
                                      }}
                                      title="Chuyển văn bản không thời hạn này sang Hết hiệu lực"
                                      className="rounded border border-[#FECACA] bg-white hover:bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C] transition cursor-pointer"
                                    >
                                      Hết HL
                                    </button>
                                  )}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                                {formatDocumentPeriodText(doc)}
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-[#64748B]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#94A3B8]" />
                          {doc.updated_at}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.05)] space-x-1.5">
                        <Link
                          to={`/documents/${doc.id}`}
                          className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md text-xs font-semibold border transition ${
                            doc.permissions?.canSign || doc.permissions?.canPublish
                              ? 'bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border-[#7CB342]'
                              : 'bg-white hover:bg-[#F1F5F9] text-[#1F2937] border-[#CBD5E1]'
                          }`}
                        >
                          {doc.permissions?.canPublish ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {doc.permissions?.canSign
                              ? 'Ký duyệt'
                              : doc.permissions?.canPublish
                              ? 'Ban hành'
                              : doc.permissions?.canEditAndResubmit
                              ? 'Sửa & Trình lại'
                              : 'Chi tiết'}
                          </span>
                        </Link>
                        {doc.permissions?.canCancelPublished && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCancellingDoc(doc);
                              setCancelNote('');
                            }}
                            title={`Hủy văn bản đã ban hành ${doc.doc_number}`}
                            className="h-8 inline-flex items-center gap-1 px-2.5 rounded-md text-xs font-semibold border border-[#FECACA] bg-white hover:bg-[#FEE2E2] text-[#B91C1C] transition cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Hủy VB</span>
                          </button>
                        )}
                        {user?.role === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingDoc(doc);
                            }}
                            title={`Xóa văn bản ${doc.doc_number}`}
                            className="h-8 inline-flex items-center gap-1 px-2.5 rounded-md text-xs font-semibold border border-[#FECACA] bg-white hover:bg-[#FEE2E2] text-[#B91C1C] transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}

        <TablePagination
          totalItems={sortedDocs.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="văn bản"
        />
      </div>

      {/* Double-Click Quick View Detail ModalShell (chuẩn Progressive Disclosure của AppNhanSu) */}
      <ModalShell
        open={Boolean(quickDetailDoc)}
        onClose={() => setQuickDetailDoc(null)}
        icon={FileSignature}
        headerBadges={
          quickDetailDoc && (
            <>
              <span className="nt-plate-badge">{quickDetailDoc.doc_number}</span>
              <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#CBD5E1] text-xs font-semibold text-[#1F2937]">
                {quickDetailDoc.doc_type_name}
              </span>
            </>
          )
        }
        title={quickDetailDoc?.title}
        subtitle={
          quickDetailDoc
            ? `${quickDetailDoc.company_name} • Người tạo: ${quickDetailDoc.creator_name} (${quickDetailDoc.creator_title})`
            : ''
        }
        size="lg"
        footer={
          quickDetailDoc && (
            <>
              {quickDetailDoc.permissions?.canCancelPublished && (
                <Button
                  variant="danger"
                  leftIcon={<XCircle className="w-4 h-4" />}
                  onClick={() => {
                    setCancellingDoc(quickDetailDoc);
                    setCancelNote('');
                  }}
                >
                  Hủy văn bản đã ban hành
                </Button>
              )}
              {user?.role === 'ADMIN' && (
                <Button
                  variant="danger"
                  leftIcon={<Trash2 className="w-4 h-4" />}
                  onClick={() => setDeletingDoc(quickDetailDoc)}
                >
                  Xóa văn bản
                </Button>
              )}
              <Button variant="secondary" onClick={() => setQuickDetailDoc(null)}>
                Đóng
              </Button>
              <a
                href={quickDetailDoc.current_file_path}
                download
                className="h-9 inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] px-3.5 text-sm font-medium text-[#1F2937]"
              >
                <Download className="w-4 h-4" />
                Tải PDF
              </a>
              <Button
                variant="primary"
                leftIcon={
                  quickDetailDoc.permissions?.canRecall ? (
                    <RotateCcw className="w-4 h-4" />
                  ) : (
                    <FileSignature className="w-4 h-4" />
                  )
                }
                onClick={() => {
                  const id = quickDetailDoc.id;
                  setQuickDetailDoc(null);
                  navigate(`/documents/${id}`);
                }}
              >
                {quickDetailDoc.permissions?.canSign
                  ? 'Mở Trình ký PDF & Ký ngay'
                  : quickDetailDoc.permissions?.canPublish
                  ? 'Mở Kiểm tra & Ban hành ngay'
                  : quickDetailDoc.permissions?.canEditAndResubmit
                  ? 'Mở Chỉnh sửa & Trình lại'
                  : isViewer
                  ? 'Mở Xem Văn bản PDF'
                  : 'Mở Trình xem & Luồng ký PDF'}
              </Button>
            </>
          )
        }
      >
        {quickDetailDoc && (
          <div className="space-y-4 text-xs">
            {quickDetailDoc.status === 'CANCELLED' && (
              <AlertBanner variant="danger" title="Văn bản đã bị hủy ban hành">
                {quickDetailDoc.cancel_note || 'Không có ghi chú'}
                {quickDetailDoc.cancelled_by_name
                  ? ` — Thực hiện bởi: ${quickDetailDoc.cancelled_by_name} (${quickDetailDoc.cancelled_at || ''})`
                  : ''}
              </AlertBanner>
            )}
            {quickDetailDoc.return_note &&
              ['RETURNED', 'RECALLED'].includes(quickDetailDoc.status) && (
                <AlertBanner variant="danger" title="Ghi chú yêu cầu chỉnh sửa / thu hồi">
                  {quickDetailDoc.return_note}
                </AlertBanner>
              )}

            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4 grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-[#64748B]">Số hiệu văn bản:</div>
                <div className="font-mono font-bold text-sm text-[#2E7D32] mt-0.5">
                  {quickDetailDoc.doc_number}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Đơn vị phát hành:</div>
                <div className="font-semibold text-[#0F172A] mt-0.5">
                  [{quickDetailDoc.company_code}] {quickDetailDoc.company_name}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Giám đốc Chi nhánh:</div>
                <div className="font-semibold text-[#0F172A] mt-0.5">
                  {quickDetailDoc.director_name || '—'}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Chủ tịch Tập đoàn:</div>
                <div className="font-semibold text-[#0F172A] mt-0.5">
                  {quickDetailDoc.chairman_name || '—'}
                </div>
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[#64748B]">Hiệu lực văn bản:</span>
                  {(() => {
                    const vCfg =
                      VALIDITY_CONFIG[quickDetailDoc.validity_status] || VALIDITY_CONFIG.ACTIVE;
                    return (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${vCfg.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${vCfg.dotClass}`} />
                        <span>{vCfg.label}</span>
                        <span className="font-mono font-normal">
                          ({formatDocumentPeriodText(quickDetailDoc)})
                        </span>
                      </span>
                    );
                  })()}
                </div>
                {quickDetailDoc.permissions?.canManageValidity &&
                  quickDetailDoc.is_indefinite &&
                  !quickDetailDoc.manually_expired && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<CalendarOff className="w-3.5 h-3.5 text-[#DC2626]" />}
                      onClick={() => openExpireModal(quickDetailDoc)}
                    >
                      Chuyển Hết hiệu lực
                    </Button>
                  )}
              </div>
            </div>

            {!isViewer && (
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4 space-y-2">
              <div className="font-bold text-[#0F172A] uppercase tracking-wider text-[11px]">
                Danh sách các cấp tham gia ký (Lần trình {quickDetailDoc.revision})
              </div>
              <div className="divide-y divide-[#E2E8F0]">
                {(quickDetailDoc.approvers || []).map((ap) => (
                  <div key={ap.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#0F172A]">{ap.full_name}</span>
                      <span className="text-[#64748B] ml-1.5">— {ap.position_title}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        ap.status === 'SIGNED'
                          ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                          : ap.status === 'REJECTED'
                          ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                          : 'bg-white text-[#64748B] border-[#CBD5E1]'
                      }`}
                    >
                      {ap.status === 'SIGNED'
                        ? 'Đã ký'
                        : ap.status === 'REJECTED'
                        ? 'Trả về'
                        : 'Chờ ký'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* Confirm Delete Document ModalShell (Admin) */}
      <ModalShell
        open={Boolean(deletingDoc)}
        onClose={() => !deletingBusy && setDeletingDoc(null)}
        variant="danger"
        icon={Trash2}
        title="Xác nhận xóa vĩnh viễn văn bản"
        subtitle={
          deletingDoc
            ? `Số hiệu: ${deletingDoc.doc_number} • ${
                (STATUS_CONFIG[deletingDoc.status] || STATUS_CONFIG.DRAFT).label
              }`
            : ''
        }
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deletingBusy}
              onClick={() => setDeletingDoc(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger-solid"
              isLoading={deletingBusy}
              leftIcon={<Trash2 className="w-4 h-4" />}
              onClick={handleConfirmDeleteDoc}
            >
              Xóa vĩnh viễn văn bản
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-[#1F2937]">
          <p>
            Bạn có chắc chắn muốn xóa vĩnh viễn văn bản{' '}
            <strong className="font-mono text-[#DC2626]">{deletingDoc?.doc_number}</strong> —{' '}
            <strong className="text-[#0F172A]">{deletingDoc?.title}</strong>?
          </p>
          <p className="text-[#64748B]">
            Toàn bộ tệp PDF và lịch sử ký của văn bản này sẽ bị xóa khỏi hệ thống (nếu đây là văn bản mới nhất của loại này, bộ đếm số hiệu tự động sẽ được lùi lại tương ứng).
          </p>
        </div>
      </ModalShell>

      {/* Modal: Nhân sự Hủy văn bản đã ban hành */}
      <ModalShell
        open={Boolean(cancellingDoc)}
        onClose={() => !cancellingBusy && setCancellingDoc(null)}
        variant="danger"
        icon={XCircle}
        title="Hủy văn bản đã ban hành"
        subtitle={cancellingDoc ? `Số hiệu: ${cancellingDoc.doc_number} — ${cancellingDoc.title}` : ''}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={cancellingBusy}
              onClick={() => setCancellingDoc(null)}
            >
              Đóng
            </Button>
            <Button
              variant="danger-solid"
              isLoading={cancellingBusy}
              leftIcon={<XCircle className="w-4 h-4" />}
              onClick={handleConfirmCancelDoc}
            >
              Xác nhận Hủy văn bản
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-[#1F2937]">
          <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[#991B1B]">
            Văn bản <strong className="font-mono">{cancellingDoc?.doc_number}</strong> sẽ được chuyển sang trạng thái{' '}
            <strong>Đã hủy ban hành (Đã hủy hiệu lực)</strong>. Tệp PDF và nhật ký ký số vẫn được lưu trữ để đối soát lịch sử.
          </div>
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1.5">
              Lý do hủy văn bản đã ban hành <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={cancelNote}
              onChange={(e) => setCancelNote(e.target.value)}
              placeholder="VD: Hủy văn bản do thay đổi quyết định điều hành / phát hành văn bản mới thay thế..."
              className="w-full rounded-md border border-[#CBD5E1] bg-white p-3 text-sm text-[#0F172A] focus:border-[#DC2626] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/20"
            />
          </div>
        </div>
      </ModalShell>

      {/* Modal: Chuyển văn bản Không thời hạn sang Hết hiệu lực */}
      <ModalShell
        open={Boolean(expiringDoc)}
        onClose={() => !expiringBusy && setExpiringDoc(null)}
        variant="danger"
        icon={CalendarOff}
        title="Chuyển văn bản sang Hết hiệu lực"
        subtitle={expiringDoc ? `Số hiệu: ${expiringDoc.doc_number} — ${expiringDoc.title}` : ''}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={expiringBusy}
              onClick={() => setExpiringDoc(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger-solid"
              isLoading={expiringBusy}
              leftIcon={<CalendarOff className="w-4 h-4" />}
              onClick={handleConfirmExpireDoc}
            >
              Xác nhận Hết hiệu lực
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-[#1F2937]">
          <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[#991B1B]">
            Văn bản <strong>Không thời hạn</strong> này sẽ được chuyển thành <strong>Hết hiệu lực</strong> kèm theo ngày hết hiệu lực bạn nhập bên dưới.
          </div>
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Ngày hết hiệu lực <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="date"
              min={expiringDoc?.effective_start_date || undefined}
              value={expireDate}
              onChange={(e) => setExpireDate(e.target.value)}
              className="nt-input font-mono text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Ghi chú / Lý do hết hiệu lực (tuỳ chọn)
            </label>
            <input
              type="text"
              value={expireNote}
              onChange={(e) => setExpireNote(e.target.value)}
              placeholder="VD: Hết hiệu lực theo văn bản thay thế mới..."
              className="nt-input"
            />
          </div>
        </div>
      </ModalShell>
    </div>
  );
}
