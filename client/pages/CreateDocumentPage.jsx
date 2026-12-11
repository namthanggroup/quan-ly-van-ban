import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileUp,
  FileEdit,
  Send,
  Save,
  Hash,
  Users,
  CheckSquare,
  Square,
  RefreshCw,
  FilePlus2,
  Plus,
  Building2,
  FileText,
  Calendar,
  Infinity as InfinityIcon,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  VALIDITY_CONFIG,
  getLocalTodayIso,
  formatIsoDateVN,
  evaluateValidityStatus,
} from '../constants';
import PdfSignatureCanvas from '../components/PdfSignatureCanvas';
import ApproverTierSelector from '../components/ApproverTierSelector';
import SearchableSelect from '../components/ui/SearchableSelect';
import Button from '../components/ui/Button';
import AlertBanner from '../components/ui/AlertBanner';
import ModalShell from '../components/ui/ModalShell';

const DOC_TYPE_PRESETS = [
  { code: 'CV', name: 'Công văn', description: 'Công văn hành chính đối nội & đối ngoại' },
  { code: 'TB', name: 'Thông báo', description: 'Thông báo ban hành nội bộ hoặc liên công ty' },
  { code: 'QD', name: 'Quyết định', description: 'Quyết định nhân sự, điều hành, ban hành quy chế' },
  { code: 'TTR', name: 'Tờ trình', description: 'Tờ trình xin phê duyệt chủ trương, kế hoạch' },
  { code: 'BC', name: 'Báo cáo', description: 'Báo cáo hoạt động định kỳ / đột xuất' },
];

export default function CreateDocumentPage() {
  const { user, metadata, activeCompanyId, refreshMetadata, refreshMe } = useAuth();
  const navigate = useNavigate();

  const isAdmin = user?.role === 'ADMIN';
  const isCorpClerk = user?.role === 'CORP_CLERK';
  const allowedCompanies = useMemo(
    () => (user?.can_all_companies ? metadata.companies || [] : user?.managed_companies || []),
    [user, metadata.companies]
  );

  const [companyId, setCompanyId] = useState('');
  const [docTypeId, setDocTypeId] = useState('');
  const [nextDocInfo, setNextDocInfo] = useState(null);
  const [customSeqInput, setCustomSeqInput] = useState('');
  const [isCustomSeqEdited, setIsCustomSeqEdited] = useState(false);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [effectiveStartDate, setEffectiveStartDate] = useState(() => getLocalTodayIso());
  const [effectiveEndDate, setEffectiveEndDate] = useState('');
  const [isIndefinite, setIsIndefinite] = useState(false);
  const [mode, setMode] = useState('upload');
  const [pdfFile, setPdfFile] = useState(null);
  const [localPdfUrl, setLocalPdfUrl] = useState('');

  const [locationDateText, setLocationDateText] = useState('');
  const [composedContent, setComposedContent] = useState(
    'Kính gửi: Các Đơn vị, Phòng, Ban trực thuộc Tập đoàn.\n\nCăn cứ nhu cầu điều hành và phối hợp hoạt động chuyên môn:\n\n1. Nội dung triển khai thứ nhất...\n2. Tổ chức thực hiện và phân công trách nhiệm giữa các đơn vị liên quan...\n\nĐề nghị các Đơn vị, Phòng, Ban nghiêm túc phối hợp thực hiện./.'
  );
  const [includeChairmanSlot, setIncludeChairmanSlot] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [allUsers, setAllUsers] = useState([]);
  const [showAllCompanyDepts, setShowAllCompanyDepts] = useState(false);
  const [selectedApproverIds, setSelectedApproverIds] = useState([]);
  const [creatorSigns, setCreatorSigns] = useState(user?.role !== 'CORP_CLERK');

  const [placement, setPlacement] = useState({
    page: 1,
    xPct: 0.10,
    yPct: 0.68,
    wPct: 0.12,
    hPct: 0.052,
  });

  const [docNumberStamp, setDocNumberStamp] = useState({
    enabled: false,
    xPct: 0.09,
    yPct: 0.12,
    docNumber: '',
  });

  const [showCompModal, setShowCompModal] = useState(false);
  const [newComp, setNewComp] = useState({ code: '', name: '', address: '' });
  const [showTypeModal, setShowTypeModal] = useState(false);
  const [newType, setNewType] = useState({ code: '', name: '', description: '' });
  const [modalSaving, setModalSaving] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const pdfPreviewRef = useRef(null);

  // Sync defaults when user switches account (e.g. Admin Chuyển TK to Nhân sự / Văn thư Tổng)
  useEffect(() => {
    setSelectedApproverIds([]);
    setShowAllCompanyDepts(false);
    if (user?.role === 'CORP_CLERK') {
      setCreatorSigns(false);
    } else {
      setCreatorSigns(true);
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (allowedCompanies.length === 0) return;
    const isCurrentValid =
      companyId && allowedCompanies.some((c) => String(c.id) === String(companyId));
    if (!isCurrentValid) {
      const tdnt =
        user?.role === 'CORP_CLERK'
          ? allowedCompanies.find(
              (c) => c.code === 'TĐNT' || c.code === 'TDNT' || c.is_headquarters
            )
          : null;
      const fromTopbar =
        activeCompanyId && activeCompanyId !== 'ALL'
          ? allowedCompanies.find((c) => String(c.id) === String(activeCompanyId))
          : null;
      const target = tdnt || fromTopbar || allowedCompanies[0];
      if (target) setCompanyId(String(target.id));
    }
    if (!docTypeId && metadata.docTypes?.length > 0) {
      const cv = metadata.docTypes.find((d) => d.code === 'CV') || metadata.docTypes[0];
      if (cv) setDocTypeId(String(cv.id));
    }
  }, [allowedCompanies, metadata.docTypes, activeCompanyId, companyId, docTypeId, user?.role]);

  useEffect(() => {
    apiFetch('/api/users')
      .then((res) => {
        setAllUsers(res.users || []);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (!companyId || !docTypeId) {
      setNextDocInfo(null);
      setCustomSeqInput('');
      setIsCustomSeqEdited(false);
      return;
    }
    apiFetch(`/api/documents/next-number?company_id=${companyId}&doc_type_id=${docTypeId}`)
      .then((res) => {
        setNextDocInfo(res);
        setCustomSeqInput(String(res.seq));
        setIsCustomSeqEdited(false);
        setDocNumberStamp((prev) => ({ ...prev, docNumber: res.docNumber }));
      })
      .catch(console.error);
  }, [companyId, docTypeId]);

  const effectiveSeq = useMemo(() => {
    if (!nextDocInfo) return null;
    const clean = String(customSeqInput || '').trim();
    if (!clean) return nextDocInfo.seq;
    const n = Number(clean);
    if (!Number.isInteger(n) || n < 1) return nextDocInfo.seq;
    return n;
  }, [nextDocInfo, customSeqInput]);

  const effectiveDocNumber = useMemo(() => {
    if (!nextDocInfo || !effectiveSeq) return '';
    const padded = String(effectiveSeq).padStart(2, '0');
    return `${padded}/${nextDocInfo.year}/${nextDocInfo.companyCode}/${nextDocInfo.docTypeCode}`;
  }, [nextDocInfo, effectiveSeq]);

  useEffect(() => {
    if (effectiveDocNumber) {
      setDocNumberStamp((prev) => ({ ...prev, docNumber: effectiveDocNumber }));
    }
  }, [effectiveDocNumber]);

  const handleQuickAddCompany = async (e) => {
    e.preventDefault();
    setError('');
    setModalSaving(true);
    try {
      const res = await apiFetch('/api/companies', { method: 'POST', body: newComp });
      await refreshMetadata();
      await refreshMe();
      setCompanyId(String(res.company.id));
      setNewComp({ code: '', name: '', address: '' });
      setShowCompModal(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setModalSaving(false);
    }
  };

  const handleQuickAddDocType = async (e) => {
    e.preventDefault();
    setError('');
    setModalSaving(true);
    try {
      const res = await apiFetch('/api/doc-types', { method: 'POST', body: newType });
      await refreshMetadata();
      setDocTypeId(String(res.docType.id));
      setNewType({ code: '', name: '', description: '' });
      setShowTypeModal(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setModalSaving(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfFile(file);
    const blobUrl = URL.createObjectURL(file);
    setLocalPdfUrl(blobUrl);
  };

  const generateComposePreview = useCallback(async () => {
    if (!companyId || !docTypeId) {
      setError('Vui lòng chọn Công ty phát hành và Loại văn bản trước khi xem trước.');
      return;
    }
    setPreviewLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/documents/preview-compose', {
        method: 'POST',
        body: {
          company_id: Number(companyId),
          doc_type_id: Number(docTypeId),
          doc_number: effectiveDocNumber || nextDocInfo?.docNumber,
          title: title || 'V/v Ban hành văn bản điều hành nội bộ',
          content: composedContent,
          location_date_text: locationDateText,
          include_chairman_slot: includeChairmanSlot,
        },
      });
      setLocalPdfUrl(`${res.previewUrl}?t=${Date.now()}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setPreviewLoading(false);
    }
  }, [
    companyId,
    docTypeId,
    effectiveDocNumber,
    nextDocInfo?.docNumber,
    title,
    composedContent,
    locationDateText,
    includeChairmanSlot,
  ]);

  useEffect(() => {
    if (mode === 'compose' && companyId && docTypeId && nextDocInfo?.docNumber && !localPdfUrl) {
      generateComposePreview();
    }
  }, [mode, companyId, docTypeId, nextDocInfo?.docNumber, localPdfUrl, generateComposePreview]);

  const selectedCompObj = allowedCompanies.find((c) => String(c.id) === String(companyId));
  const isCorpWorkflow =
    isCorpClerk ||
    (isAdmin &&
      (selectedCompObj?.code === 'TĐNT' ||
        selectedCompObj?.code === 'TDNT' ||
        selectedCompObj?.is_headquarters));

  const handleSubmit = async (saveAsDraft = false) => {
    setError('');
    if (!companyId || !docTypeId) {
      setError('Vui lòng chọn Công ty phát hành và Loại văn bản.');
      return;
    }
    if (isCustomSeqEdited) {
      const cleanSeq = String(customSeqInput || '').trim();
      if (!cleanSeq || !/^\d+$/.test(cleanSeq) || Number(cleanSeq) < 1) {
        setError('Vui lòng nhập Số thứ tự văn bản hợp lệ (số nguyên từ 1 trở lên, hoặc bấm Đặt lại tự động).');
        return;
      }
    }
    if (!title.trim()) {
      setError('Vui lòng nhập Tiêu đề / Trích yếu văn bản.');
      return;
    }
    if (!effectiveStartDate) {
      setError('Vui lòng chọn Ngày bắt đầu hiệu lực của văn bản.');
      return;
    }
    if (!saveAsDraft && !isIndefinite && !effectiveEndDate) {
      setError('Vui lòng chọn Ngày kết thúc hiệu lực hoặc tích chọn "Không thời hạn".');
      return;
    }
    if (!isIndefinite && effectiveStartDate && effectiveEndDate && effectiveEndDate < effectiveStartDate) {
      setError('Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu hiệu lực.');
      return;
    }
    if (mode === 'upload' && !pdfFile) {
      setError('Vui lòng chọn tệp văn bản PDF tải lên (hoặc chuyển sang tab Soạn nhanh chuẩn thể thức).');
      return;
    }
    if (!saveAsDraft && selectedApproverIds.length === 0) {
      setError('Vui lòng nhấp chọn ít nhất 1 người trong các cấp ký duyệt để gửi trình văn bản.');
      return;
    }

    const hasChairmanSelected = allUsers.some(
      (u) => u.role === 'CHAIRMAN' && selectedApproverIds.includes(Number(u.id))
    );

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('company_id', companyId);
      fd.append('doc_type_id', docTypeId);
      if (isCustomSeqEdited && String(customSeqInput || '').trim()) {
        fd.append('custom_seq', String(Number(customSeqInput)));
      }
      fd.append('title', title.trim());
      fd.append('summary', summary.trim());
      fd.append('mode', mode);
      if (mode === 'upload' && pdfFile) {
        fd.append('pdfFile', pdfFile);
      } else {
        fd.append('composed_content', composedContent);
        fd.append('location_date_text', locationDateText);
        fd.append('include_chairman_slot', String(hasChairmanSelected || includeChairmanSlot));
      }
      fd.append('creator_signs', String(creatorSigns));
      fd.append('approver_ids', JSON.stringify(selectedApproverIds));
      fd.append('save_as_draft', String(saveAsDraft));
      fd.append('effective_start_date', effectiveStartDate);
      fd.append('effective_end_date', isIndefinite ? '' : effectiveEndDate);
      fd.append('is_indefinite', String(isIndefinite));
      fd.append('placement', JSON.stringify(placement));
      fd.append(
        'doc_number_stamp',
        JSON.stringify(mode === 'upload' ? docNumberStamp : { enabled: false })
      );

      const res = await apiFetch('/api/documents', {
        method: 'POST',
        body: fd,
      });
      navigate(`/documents/${res.document.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const companyOptions = allowedCompanies.map((c) => ({
    value: String(c.id),
    label: c.name,
    badge: c.code,
  }));

  const docTypeOptions = (metadata.docTypes || []).map((dt) => ({
    value: String(dt.id),
    label: dt.name,
    badge: dt.code,
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[18px] sm:text-[22px] leading-[26px] sm:leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
          <FilePlus2 className="w-5 h-5 sm:w-6 sm:h-6 text-[#2E7D32] shrink-0" />
          <span>Tạo Văn bản Mới, Ký trước &amp; Trình Các Cấp Lãnh Đạo</span>
        </h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Số văn bản tự động tăng dần theo quy tắc{' '}
          <code className="font-mono font-bold text-[#2E7D32]">01/2026/NTRG/CV</code> (Số tự tăng / Năm / Mã công ty / Loại văn bản).
        </p>
      </div>

      {!user?.signature_image && creatorSigns && (
        <AlertBanner variant="warning" title="Tài khoản của bạn chưa có mẫu chữ ký số">
          Bạn có thể tạo bản nháp trước, hoặc vào mục <strong>Hồ sơ &amp; Chữ ký số</strong> trên menu bên trái để tải ảnh chữ ký / ký tay trước khi bấm Ký &amp; Trình chuyển.
        </AlertBanner>
      )}

      {error && (
        <AlertBanner variant="danger" title="Kiểm tra thông tin trình ký" onDismiss={() => setError('')}>
          {error}
        </AlertBanner>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {/* Section 1 */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2E7D32]">
              <Hash className="h-4 w-4" />
              <span>1. Đơn vị phát hành &amp; Số văn bản tự động</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#1F2937]">
                  Công ty phát hành (thuộc quyền quản lý) <span className="text-[#DC2626]">*</span>
                </label>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowCompModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm công ty</span>
                  </button>
                )}
              </div>
              <SearchableSelect
                options={companyOptions}
                value={companyId}
                wrapText
                onChange={(val) => {
                  setCompanyId(val);
                  if (mode === 'compose') setLocalPdfUrl('');
                }}
                placeholder={
                  companyOptions.length === 0
                    ? 'Chưa có công ty được phân quyền'
                    : 'Chọn công ty phát hành...'
                }
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#1F2937]">
                  Loại văn bản <span className="text-[#DC2626]">*</span>
                </label>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowTypeModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm loại VB</span>
                  </button>
                )}
              </div>
              <SearchableSelect
                options={docTypeOptions}
                value={docTypeId}
                onChange={(val) => {
                  setDocTypeId(val);
                  if (mode === 'compose') setLocalPdfUrl('');
                }}
                placeholder={
                  docTypeOptions.length === 0
                    ? 'Chưa có loại VB — Bấm "+ Thêm loại VB" (CV, TB, QD...)'
                    : 'Chọn loại văn bản...'
                }
              />
            </div>

            {nextDocInfo && (
              <div className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-[#2E7D32]">
                    Số văn bản cấp phát (có thể chỉnh sửa STT):
                  </div>
                  {isCustomSeqEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomSeqInput(String(nextDocInfo.seq));
                        setIsCustomSeqEdited(false);
                      }}
                      className="text-[11px] font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                    >
                      Đặt lại tự động ({String(nextDocInfo.seq).padStart(2, '0')})
                    </button>
                  )}
                </div>

                <div className="font-mono text-xl font-bold tracking-wider text-[#0F1F0E]">
                  {effectiveDocNumber}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <label className="text-xs font-semibold text-[#1F2937]">STT:</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={customSeqInput}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 7);
                      setCustomSeqInput(digits);
                      setIsCustomSeqEdited(true);
                      if (mode === 'compose') setLocalPdfUrl('');
                    }}
                    placeholder={String(nextDocInfo.seq).padStart(2, '0')}
                    aria-label="Số thứ tự văn bản"
                    className="h-8 w-24 rounded-md border border-[#8BC34A] bg-white px-2.5 font-mono text-sm font-bold text-[#0F1F0E] focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/35"
                  />
                  <span className="font-mono text-sm font-semibold text-[#334155]">
                    / {nextDocInfo.year} / {nextDocInfo.companyCode} / {nextDocInfo.docTypeCode}
                  </span>
                </div>

                <div className="text-[11px] text-[#475569] leading-snug">
                  Văn bản kế tiếp trong năm <strong className="font-mono">{nextDocInfo.year}</strong> sẽ hiển thị sẵn{' '}
                  <strong className="font-mono text-[#2E7D32]">
                    {String(Math.max(effectiveSeq || 1, (nextDocInfo.seq || 1) - 1) + 1).padStart(2, '0')}/
                    {nextDocInfo.year}/{nextDocInfo.companyCode}/{nextDocInfo.docTypeCode}
                  </strong>{' '}
                  (sang năm <strong className="font-mono">{nextDocInfo.year + 1}</strong> tự reset về <strong className="font-mono">01</strong>).
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                Tiêu đề / Trích yếu văn bản <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: V/v Ban hành quy định phối hợp công tác năm 2026"
                className="nt-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                Tóm tắt / Ghi chú trình ký
              </label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Ghi chú ngắn cho các Trưởng phòng & Giám đốc..."
                className="w-full rounded-md border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#8BC34A] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/30"
              />
            </div>

            {/* Validity Period Section */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Calendar className="w-3.5 h-3.5 text-[#2E7D32]" />
                  <span>Thời hạn hiệu lực văn bản</span>
                </span>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-white px-2.5 py-1 text-xs font-semibold text-[#2E7D32] hover:bg-[#F1F8E9]">
                  <input
                    type="checkbox"
                    checked={isIndefinite}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsIndefinite(checked);
                      if (checked) setEffectiveEndDate('');
                    }}
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
                  />
                  <InfinityIcon className="w-3.5 h-3.5" />
                  <span>Không thời hạn</span>
                </label>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Ngày bắt đầu hiệu lực <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="date"
                    value={effectiveStartDate}
                    onChange={(e) => setEffectiveStartDate(e.target.value)}
                    className="nt-input font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Ngày kết thúc hiệu lực {!isIndefinite && <span className="text-[#DC2626]">*</span>}
                  </label>
                  {isIndefinite ? (
                    <div className="h-9 flex items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-3 text-xs font-semibold text-[#2E7D32]">
                      <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Không thời hạn</span>
                    </div>
                  ) : (
                    <input
                      type="date"
                      min={effectiveStartDate || undefined}
                      value={effectiveEndDate}
                      onChange={(e) => setEffectiveEndDate(e.target.value)}
                      className="nt-input font-mono text-xs"
                    />
                  )}
                </div>
              </div>

              {(isIndefinite || effectiveEndDate) && effectiveStartDate && (() => {
                const previewVal = evaluateValidityStatus({
                  effective_start_date: effectiveStartDate,
                  effective_end_date: effectiveEndDate,
                  is_indefinite: isIndefinite,
                  manually_expired: false,
                });
                const vCfg = VALIDITY_CONFIG[previewVal] || VALIDITY_CONFIG.ACTIVE;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#475569]">
                    <span>Đối chiếu với hôm nay ({formatIsoDateVN(getLocalTodayIso())}):</span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold ${vCfg.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${vCfg.dotClass}`} />
                      {vCfg.label}
                      {isIndefinite ? ' (Không thời hạn)' : ''}
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Section 2 */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3.5">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('upload')}
                className={`flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition cursor-pointer ${
                  mode === 'upload'
                    ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                    : 'bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
                }`}
              >
                <FileUp className="h-4 w-4" />
                <span>Đăng tệp PDF có sẵn</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('compose');
                  setLocalPdfUrl('');
                }}
                className={`flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition cursor-pointer ${
                  mode === 'compose'
                    ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                    : 'bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
                }`}
              >
                <FileEdit className="h-4 w-4" />
                <span>Soạn nhanh chuẩn thể thức</span>
              </button>
            </div>

            {mode === 'upload' ? (
              <div className="space-y-3">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#C5E1A5] bg-[#F8FAFC] px-4 py-6 text-center transition hover:border-[#8BC34A] hover:bg-[#F1F8E9]/40">
                  <FileUp className="mb-2 h-6 w-6 text-[#2E7D32]" />
                  <span className="text-xs font-semibold text-[#0F172A]">
                    {pdfFile ? pdfFile.name : 'Nhấn để chọn tệp văn bản PDF từ máy tính'}
                  </span>
                  <span className="mt-1 text-[11px] text-[#64748B]">
                    Sau khi chọn tệp, kéo thả khung chữ ký trực tiếp trên trang PDF bên phải
                  </span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                {pdfFile && nextDocInfo && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] px-3 py-2 text-xs font-medium text-[#0F1F0E]">
                    <input
                      type="checkbox"
                      checked={docNumberStamp.enabled}
                      onChange={(e) =>
                        setDocNumberStamp((prev) => ({
                          ...prev,
                          enabled: e.target.checked,
                          docNumber: effectiveDocNumber || nextDocInfo?.docNumber || '',
                        }))
                      }
                      className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
                    />
                    <span>
                      Đóng nhãn <strong className="font-mono">{effectiveDocNumber || nextDocInfo?.docNumber}</strong> lên Trang 1 (kéo thả được)
                    </span>
                  </label>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                    Địa danh &amp; Ngày tháng trên văn bản
                  </label>
                  <input
                    type="text"
                    value={locationDateText}
                    onChange={(e) => setLocationDateText(e.target.value)}
                    placeholder="VD: Rạch Giá, ngày 03 tháng 12 năm 2026"
                    className="nt-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                    Nội dung chi tiết văn bản
                  </label>
                  <textarea
                    rows={6}
                    value={composedContent}
                    onChange={(e) => setComposedContent(e.target.value)}
                    className="w-full rounded-md border border-[#CBD5E1] bg-white p-3 text-xs leading-relaxed text-[#0F172A] focus:border-[#8BC34A] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/30"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#1F2937] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeChairmanSlot}
                    onChange={(e) => setIncludeChairmanSlot(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
                  />
                  <span>Tạo sẵn 4 cột chữ ký (Người lập - Trưởng phòng - Giám đốc - Chủ tịch)</span>
                </label>

                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={previewLoading}
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                  onClick={generateComposePreview}
                  className="w-full"
                >
                  Cập nhật Xem trước PDF
                </Button>
              </div>
            )}
            {localPdfUrl && (
              <button
                type="button"
                onClick={() => pdfPreviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="lg:hidden w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#8BC34A] bg-[#F1F8E9] px-3 text-xs font-bold text-[#0F1F0E] cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#2E7D32]" />
                <span>Cuộn xuống Xem PDF &amp; Đặt vị trí chữ ký</span>
              </button>
            )}
          </div>

          {/* Section 3: Select Approvers (5-Tier Ascending Order) */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2E7D32]">
              <Users className="h-4 w-4" />
              <span>2. Chọn các cấp ký duyệt (Từ thấp đến lớn)</span>
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A]">
              <input
                type="checkbox"
                checked={creatorSigns}
                onChange={(e) => setCreatorSigns(e.target.checked)}
                className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
              />
              <span>
                Chèn chữ ký của bạn ({user?.full_name}) lên trang PDF{' '}
                <span className="font-normal text-[#64748B]">
                  (Bỏ chọn nếu không chèn chữ ký người lập)
                </span>
              </span>
            </label>

            <ApproverTierSelector
              allUsers={allUsers}
              selectedCompanyId={companyId}
              selectedIds={selectedApproverIds}
              onChangeSelectedIds={setSelectedApproverIds}
              showAllCompanies={showAllCompanyDepts}
              onChangeShowAllCompanies={setShowAllCompanyDepts}
              forceShowAll={isCorpWorkflow}
            />

            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#E2E8F0]">
              <Button
                variant="primary"
                size="lg"
                isLoading={submitting}
                leftIcon={<Send className="w-4 h-4" />}
                onClick={() => handleSubmit(false)}
                className="flex-1"
              >
                {!creatorSigns
                  ? `Gửi trình luồng ký (${selectedApproverIds.length} người)`
                  : `Ký trước & Gửi trình luồng ký (${selectedApproverIds.length} người)`}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                disabled={submitting}
                leftIcon={<Save className="w-4 h-4" />}
                onClick={() => handleSubmit(true)}
              >
                Lưu nháp
              </Button>
            </div>
          </div>
        </div>

        {/* Right Interactive PDF Preview */}
        <div ref={pdfPreviewRef} className="space-y-3 lg:col-span-7">
          <div className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] px-3.5 sm:px-4 py-2.5 text-xs font-semibold text-[#0F1F0E]">
            {!creatorSigns
              ? '3. Xem trước văn bản PDF (Không chèn chữ ký người lập — Vẫn có thể kéo thả nhãn mã số văn bản nếu bật)'
              : `3. Xem trước văn bản PDF & Kéo thả đặt chữ ký của bạn (${user?.full_name}) trước khi trình chuyển`}
          </div>

          <PdfSignatureCanvas
            pdfUrl={localPdfUrl}
            interactive={Boolean(localPdfUrl && creatorSigns)}
            signatureImage={user?.signature_image}
            signerName={user?.full_name}
            signerTitle={user?.position_title}
            placement={placement}
            onPlacementChange={setPlacement}
            docNumberStamp={mode === 'upload' ? docNumberStamp : null}
            onDocNumberStampChange={setDocNumberStamp}
          />

          {/* Mobile Bottom Submit Bar right below PDF preview */}
          {localPdfUrl && (
            <div className="lg:hidden rounded-lg border border-[#E2E8F0] bg-white p-3.5 shadow-2xs flex flex-col gap-2">
              <Button
                variant="primary"
                size="lg"
                isLoading={submitting}
                leftIcon={<Send className="w-4 h-4" />}
                onClick={() => handleSubmit(false)}
                className="w-full"
              >
                {!creatorSigns
                  ? `Gửi trình luồng ký (${selectedApproverIds.length} người)`
                  : `Ký trước & Gửi trình luồng ký (${selectedApproverIds.length} người)`}
              </Button>
              <Button
                variant="secondary"
                size="md"
                disabled={submitting}
                leftIcon={<Save className="w-4 h-4" />}
                onClick={() => handleSubmit(true)}
                className="w-full"
              >
                Lưu nháp
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Modal thêm nhanh Công ty (Admin) */}
      <ModalShell
        open={showCompModal}
        onClose={() => setShowCompModal(false)}
        icon={Building2}
        title="Khai báo Công ty phát hành"
        subtitle="Khai báo mã định danh công ty để đánh số tự động (VD: NTRG)"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCompModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={modalSaving} onClick={handleQuickAddCompany}>
              Lưu Công ty
            </Button>
          </>
        }
      >
        <form onSubmit={handleQuickAddCompany} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mã công ty <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: NTRG"
              value={newComp.code}
              onChange={(e) => setNewComp({ ...newComp, code: e.target.value.toUpperCase() })}
              className="nt-input font-mono uppercase"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Tên đầy đủ công ty <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: CÔNG TY CỔ PHẦN NAM THẮNG RẠCH GIÁ"
              value={newComp.name}
              onChange={(e) => setNewComp({ ...newComp, name: e.target.value })}
              className="nt-input"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Địa chỉ</label>
            <input
              type="text"
              placeholder="Địa chỉ trụ sở / chi nhánh..."
              value={newComp.address}
              onChange={(e) => setNewComp({ ...newComp, address: e.target.value })}
              className="nt-input"
            />
          </div>
        </form>
      </ModalShell>

      {/* Modal thêm nhanh Loại văn bản */}
      <ModalShell
        open={showTypeModal}
        onClose={() => setShowTypeModal(false)}
        icon={FileText}
        title="Thêm Loại Văn bản"
        subtitle="Chọn gợi ý nhanh bên dưới hoặc tự nhập mã loại văn bản mới"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowTypeModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={modalSaving} onClick={handleQuickAddDocType}>
              Lưu Loại Văn bản
            </Button>
          </>
        }
      >
        <form onSubmit={handleQuickAddDocType} className="space-y-4 text-xs">
          <div>
            <div className="text-[11px] font-semibold text-[#64748B] mb-1.5">
              Điền nhanh loại văn bản thông dụng:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DOC_TYPE_PRESETS.map((p) => (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => setNewType(p)}
                  className="rounded-md border border-[#C5E1A5] bg-[#F1F8E9] hover:bg-[#DCEDC8]/80 px-2.5 py-1 text-xs font-semibold text-[#0F1F0E] cursor-pointer"
                >
                  + {p.name} (<span className="font-mono">{p.code}</span>)
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mã loại văn bản <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: CV, TB, QD..."
              value={newType.code}
              onChange={(e) => setNewType({ ...newType, code: e.target.value.toUpperCase() })}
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
              value={newType.name}
              onChange={(e) => setNewType({ ...newType, name: e.target.value })}
              className="nt-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Mô tả</label>
            <input
              type="text"
              placeholder="Mô tả mục đích sử dụng..."
              value={newType.description}
              onChange={(e) => setNewType({ ...newType, description: e.target.value })}
              className="nt-input"
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
