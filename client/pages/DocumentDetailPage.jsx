import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  PenTool,
  RotateCcw,
  Send,
  ShieldCheck,
  History,
  FileUp,
  Trash2,
  Calendar,
  CalendarOff,
  Infinity as InfinityIcon,
  Stamp,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  STATUS_CONFIG,
  APPROVAL_TIERS,
  PENDING_STATUSES,
  ROLE_LABELS,
  VALIDITY_CONFIG,
  getLocalTodayIso,
  formatDocumentPeriodText,
} from '../constants';
import PdfSignatureCanvas from '../components/PdfSignatureCanvas';
import ApproverTierSelector from '../components/ApproverTierSelector';
import Button from '../components/ui/Button';
import AlertBanner from '../components/ui/AlertBanner';
import ModalShell from '../components/ui/ModalShell';

function computeDefaultSealPlacement(d) {
  const signedLeaders = (d?.approvers || [])
    .filter((a) => a.stage !== 'HR' && a.status === 'SIGNED' && a.sig_page != null)
    .sort((a, b) => (b.step_order || 0) - (a.step_order || 0));
  const lastSig = signedLeaders[0];
  const wPct = 0.165;
  const hPct = 0.118;
  return {
    page: lastSig?.sig_page || 1,
    xPct:
      lastSig?.sig_x_pct != null
        ? Math.min(Math.max(Number((lastSig.sig_x_pct - 0.055).toFixed(4)), 0.02), 1 - wPct)
        : 0.58,
    yPct:
      lastSig?.sig_y_pct != null
        ? Math.min(Math.max(Number((lastSig.sig_y_pct - 0.035).toFixed(4)), 0.02), 1 - hPct)
        : 0.72,
    wPct,
    hPct,
  };
}

export default function DocumentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isViewer = user?.role === 'VIEWER';

  const [doc, setDoc] = useState(null);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const [placement, setPlacement] = useState({
    page: 1,
    xPct: 0.30,
    yPct: 0.68,
    wPct: 0.12,
    hPct: 0.052,
  });
  const [signNote, setSignNote] = useState('');

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [showRecallModal, setShowRecallModal] = useState(false);
  const [recallNote, setRecallNote] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelNote, setCancelNote] = useState('');
  const [showDeleteDocModal, setShowDeleteDocModal] = useState(false);

  const [showValidityModal, setShowValidityModal] = useState(false);
  const [validityMode, setValidityMode] = useState('EXPIRE');
  const [manualExpireDate, setManualExpireDate] = useState(() => getLocalTodayIso());
  const [manualExpireNote, setManualExpireNote] = useState('');
  const [updStartDate, setUpdStartDate] = useState('');
  const [updEndDate, setUpdEndDate] = useState('');
  const [updIndefinite, setUpdIndefinite] = useState(false);

  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editIsIndefinite, setEditIsIndefinite] = useState(false);
  const [fileUpdateMode, setFileUpdateMode] = useState('keep');
  const [newPdfFile, setNewPdfFile] = useState(null);
  const [newPdfPreviewUrl, setNewPdfPreviewUrl] = useState('');
  const [editApproverIds, setEditApproverIds] = useState([]);
  const [editShowAllCompanies, setEditShowAllCompanies] = useState(false);
  const [editCreatorSigns, setEditCreatorSigns] = useState(true);
  const [editDocNumberStamp, setEditDocNumberStamp] = useState({
    enabled: false,
    xPct: 0.11,
    yPct: 0.118,
    docNumber: '',
  });
  const [resubmitNote, setResubmitNote] = useState('');
  const signPanelRef = useRef(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [docRes, usersRes] = await Promise.all([
        apiFetch(`/api/documents/${id}`),
        user?.role === 'VIEWER' ? Promise.resolve({ users: [] }) : apiFetch('/api/users'),
      ]);
      const d = docRes.document;
      setDoc(d);
      setAllUsers(usersRes.users || []);

      const stage = d.permissions?.signStage;
      const sameStageSigned = (d.approvers || []).filter(
        (a) => a.stage === stage && a.status === 'SIGNED'
      ).length;

      if (stage === 'DEPT_HEAD') {
        setPlacement({
          page: 1,
          xPct: Math.min(0.28 + sameStageSigned * 0.16, 0.72),
          yPct: 0.64,
          wPct: 0.12,
          hPct: 0.052,
        });
      } else if (stage === 'DEPUTY_DIRECTOR') {
        setPlacement({
          page: 1,
          xPct: Math.min(0.12 + sameStageSigned * 0.16, 0.68),
          yPct: 0.78,
          wPct: 0.12,
          hPct: 0.052,
        });
      } else if (stage === 'DIRECTOR') {
        setPlacement({
          page: 1,
          xPct: Math.min(0.44 + sameStageSigned * 0.14, 0.72),
          yPct: 0.78,
          wPct: 0.12,
          hPct: 0.052,
        });
      } else if (stage === 'DEPUTY_CEO') {
        setPlacement({ page: 1, xPct: 0.56, yPct: 0.72, wPct: 0.12, hPct: 0.052 });
      } else if (stage === 'CHAIRMAN_ASSISTANT') {
        setPlacement({ page: 1, xPct: 0.64, yPct: 0.72, wPct: 0.12, hPct: 0.052 });
      } else if (stage === 'CHAIRMAN') {
        setPlacement({ page: 1, xPct: 0.72, yPct: 0.78, wPct: 0.13, hPct: 0.056 });
      } else if (d.permissions?.canPublish) {
        setPlacement(computeDefaultSealPlacement(d));
      } else if (d.permissions?.canEditAndResubmit) {
        const savedHr = (d.approvers || []).find((a) => a.stage === 'HR');
        if (savedHr && savedHr.sig_page != null && savedHr.sig_x_pct != null) {
          setPlacement({
            page: savedHr.sig_page || 1,
            xPct: savedHr.sig_x_pct,
            yPct: savedHr.sig_y_pct,
            wPct: savedHr.sig_w_pct || 0.12,
            hPct: savedHr.sig_h_pct || 0.052,
          });
        } else {
          setPlacement({ page: 1, xPct: 0.10, yPct: 0.64, wPct: 0.12, hPct: 0.052 });
        }
      }

      setEditTitle(d.title || '');
      setEditSummary(d.summary || '');
      setEditStartDate(d.effective_start_date || getLocalTodayIso());
      setEditEndDate(d.effective_end_date || '');
      setEditIsIndefinite(Boolean(d.is_indefinite));
      setEditDocNumberStamp({
        enabled: Boolean(d.stamp_enabled),
        xPct: d.stamp_x_pct ?? 0.11,
        yPct: d.stamp_y_pct ?? 0.118,
        docNumber: d.doc_number || '',
      });
      const prevApproverIds = (d.approvers || [])
        .filter((a) => a.stage !== 'HR')
        .map((a) => Number(a.user_id));
      setEditApproverIds([...new Set(prevApproverIds)]);

      const prevHr = (d.approvers || []).find((a) => a.stage === 'HR');
      setEditCreatorSigns(prevHr ? Boolean(prevHr.sig_page != null) : true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail, user?.id]);

  const handleSign = async () => {
    setBusy(true);
    setError('');
    setActionSuccess('');
    try {
      const res = await apiFetch(`/api/documents/${doc.id}/sign`, {
        method: 'POST',
        body: {
          placement,
          note: signNote,
        },
      });
      setDoc(res.document);
      if (res.document?.permissions?.canPublish) {
        setPlacement(computeDefaultSealPlacement(res.document));
      }
      setSignNote('');
      setActionSuccess(
        res.document.status === 'PENDING_PUBLISH'
          ? 'Đã ký phê duyệt hoàn tất — Văn bản đã được chuyển về Nhân sự / Văn thư để kiểm tra và ban hành chính thức!'
          : res.document.status === 'PUBLISHED'
          ? 'Đã ký phê duyệt hoàn tất — Văn bản chính thức được BAN HÀNH!'
          : 'Đã ký duyệt thành công và chuyển tiếp đến cấp tiếp theo trong luồng!'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!rejectNote.trim()) {
      setError('Vui lòng nhập ghi chú lý do không ký để Nhân sự / Văn thư chỉnh sửa.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch(`/api/documents/${doc.id}/reject`, {
        method: 'POST',
        body: { note: rejectNote.trim() },
      });
      setDoc(res.document);
      setShowRejectModal(false);
      setRejectNote('');
      setActionSuccess('Đã từ chối ký và trả văn bản kèm ghi chú về cho Nhân sự / Văn thư chỉnh sửa.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRecall = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch(`/api/documents/${doc.id}/recall`, {
        method: 'POST',
        body: {
          note:
            recallNote.trim() ||
            'Người lập thu hồi văn bản khi người nhận chưa ký để chỉnh sửa bổ sung.',
        },
      });
      const recalled = res.document;
      setDoc(recalled);
      setEditDocNumberStamp({
        enabled: Boolean(recalled.stamp_enabled),
        xPct: recalled.stamp_x_pct ?? 0.11,
        yPct: recalled.stamp_y_pct ?? 0.118,
        docNumber: recalled.doc_number || '',
      });
      const savedHr = (recalled.approvers || []).find((a) => a.stage === 'HR');
      if (savedHr && savedHr.sig_page != null && savedHr.sig_x_pct != null) {
        setPlacement({
          page: savedHr.sig_page || 1,
          xPct: savedHr.sig_x_pct,
          yPct: savedHr.sig_y_pct,
          wPct: savedHr.sig_w_pct || 0.12,
          hPct: savedHr.sig_h_pct || 0.052,
        });
      }
      setShowRecallModal(false);
      setRecallNote('');
      setActionSuccess('Đã thu hồi văn bản thành công! Bạn có thể chỉnh sửa và gửi trình lại.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!doc.company_seal_image) {
      setError(
        `Đơn vị "${doc.company_name}" (${doc.company_code}) chưa được khai báo mẫu Mộc tròn pháp nhân. Vui lòng báo Quản trị viên tải mẫu Mộc tròn tại mục Quản lý Công ty / Chi nhánh trước khi ban hành.`
      );
      return;
    }
    setBusy(true);
    setError('');
    setActionSuccess('');
    try {
      const res = await apiFetch(`/api/documents/${doc.id}/publish`, {
        method: 'POST',
        body: {
          placement,
          note: publishNote.trim(),
        },
      });
      setDoc(res.document);
      setPublishNote('');
      setActionSuccess(
        `Đã đóng Mộc tròn pháp nhân [${doc.company_code}] và BAN HÀNH CHÍNH THỨC văn bản thành công!`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPublished = async () => {
    if (!cancelNote.trim()) {
      setError('Vui lòng nhập lý do hủy văn bản đã ban hành.');
      return;
    }
    setBusy(true);
    setError('');
    setActionSuccess('');
    try {
      const res = await apiFetch(`/api/documents/${doc.id}/cancel`, {
        method: 'POST',
        body: { note: cancelNote.trim() },
      });
      setDoc(res.document);
      setShowCancelModal(false);
      setCancelNote('');
      setActionSuccess(`Đã hủy văn bản đã ban hành số ${res.document.doc_number}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAdminDeleteDoc = async () => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
      setShowDeleteDocModal(false);
      navigate('/');
    } catch (err) {
      setError(err.message);
      setShowDeleteDocModal(false);
    } finally {
      setBusy(false);
    }
  };

  const openValidityModal = (defaultMode = 'EXPIRE') => {
    setValidityMode(defaultMode);
    setManualExpireDate(doc?.effective_end_date || getLocalTodayIso());
    setManualExpireNote(doc?.expired_note || '');
    setUpdStartDate(doc?.effective_start_date || getLocalTodayIso());
    setUpdEndDate(doc?.manually_expired ? '' : doc?.effective_end_date || '');
    setUpdIndefinite(Boolean(doc?.is_indefinite));
    setShowValidityModal(true);
  };

  const handleSaveValidity = async () => {
    if (validityMode === 'EXPIRE' && !manualExpireDate) {
      setError('Vui lòng chọn Ngày hết hiệu lực của văn bản.');
      return;
    }
    if (validityMode === 'UPDATE' && !updIndefinite && !updEndDate) {
      setError('Vui lòng chọn Ngày kết thúc hiệu lực hoặc tích chọn Không thời hạn.');
      return;
    }

    setBusy(true);
    setError('');
    setActionSuccess('');
    try {
      const payload =
        validityMode === 'EXPIRE'
          ? {
              mode: 'EXPIRE',
              effective_end_date: manualExpireDate,
              note: manualExpireNote.trim(),
            }
          : {
              mode: 'UPDATE',
              effective_start_date: updStartDate,
              effective_end_date: updIndefinite ? '' : updEndDate,
              is_indefinite: updIndefinite,
              note: manualExpireNote.trim(),
            };

      const res = await apiFetch(`/api/documents/${doc.id}/validity`, {
        method: 'PUT',
        body: payload,
      });
      setDoc(res.document);
      setShowValidityModal(false);
      setActionSuccess(
        validityMode === 'EXPIRE'
          ? 'Đã chuyển trạng thái văn bản sang HẾT HIỆU LỰC thành công!'
          : 'Đã cập nhật thời hạn hiệu lực văn bản thành công!'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResubmit = async () => {
    if (fileUpdateMode === 'upload' && !newPdfFile) {
      setError('Vui lòng chọn tệp PDF mới tải lên hoặc chọn Dùng bản gốc sạch.');
      return;
    }
    if (!editIsIndefinite && !editEndDate) {
      setError('Vui lòng nhập Ngày kết thúc hiệu lực hoặc tích chọn "Không thời hạn".');
      return;
    }
    if (!editIsIndefinite && editStartDate && editEndDate && editEndDate < editStartDate) {
      setError('Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu hiệu lực.');
      return;
    }
    if (editApproverIds.length === 0) {
      setError('Vui lòng nhấp chọn ít nhất 1 người trong các cấp ký duyệt để trình lại văn bản.');
      return;
    }

    const isCorpDoc =
      user?.role === 'CORP_CLERK' ||
      doc?.creator_role === 'CORP_CLERK' ||
      doc?.company_code === 'TĐNT' ||
      doc?.company_code === 'TDNT';

    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('title', editTitle.trim());
      fd.append('summary', editSummary.trim());
      fd.append('file_update_mode', fileUpdateMode);
      if (fileUpdateMode === 'upload' && newPdfFile) {
        fd.append('pdfFile', newPdfFile);
      }
      fd.append('creator_signs', String(editCreatorSigns));
      fd.append('approver_ids', JSON.stringify(editApproverIds));
      fd.append('effective_start_date', editStartDate);
      fd.append('effective_end_date', editIsIndefinite ? '' : editEndDate);
      fd.append('is_indefinite', String(editIsIndefinite));
      fd.append('placement', JSON.stringify(placement));
      fd.append('doc_number_stamp', JSON.stringify(editDocNumberStamp));
      fd.append('resubmit_note', resubmitNote.trim());

      const res = await apiFetch(`/api/documents/${doc.id}/resubmit`, {
        method: 'POST',
        body: fd,
      });
      setDoc(res.document);
      setResubmitNote('');
      setNewPdfFile(null);
      setNewPdfPreviewUrl('');
      setFileUpdateMode('keep');
      setActionSuccess('Đã cập nhật và gửi trình lại luồng ký duyệt thành công!');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-xs text-[#64748B]">Đang tải hồ sơ văn bản...</div>;
  }

  if (!doc) {
    return (
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-8 text-center">
        <p className="text-sm font-bold text-[#DC2626]">{error || 'Không tìm thấy văn bản.'}</p>
        <Link to="/" className="mt-4 inline-block text-xs font-semibold text-[#2E7D32] underline">
          Quay về danh sách văn bản
        </Link>
      </div>
    );
  }

  const st = STATUS_CONFIG[doc.status] || STATUS_CONFIG.DRAFT;
  const isEditingResubmit = doc.permissions?.canEditAndResubmit;
  const activePdfUrl = isEditingResubmit
    ? fileUpdateMode === 'upload' && newPdfPreviewUrl
      ? newPdfPreviewUrl
      : `${doc.original_file_path}?rev=${doc.revision}`
    : `${doc.current_file_path}?u=${encodeURIComponent(doc.updated_at || '')}`;

  const hrApprover = (doc.approvers || []).find((a) => a.stage === 'HR');
  const isCorpDoc =
    user?.role === 'CORP_CLERK' ||
    doc.creator_role === 'CORP_CLERK' ||
    doc.company_code === 'TĐNT' ||
    doc.company_code === 'TDNT';

  // Group selected approvers strictly in ascending order from APPROVAL_TIERS
  const activeDocStages = APPROVAL_TIERS.map((tier) => ({
    ...tier,
    approvers: (doc.approvers || []).filter((a) => a.stage === tier.role),
  })).filter((g) => g.approvers.length > 0);

  return (
    <div className="space-y-4">
      {/* Header Summary Card */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5 sm:p-5 shadow-2xs space-y-3.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-start justify-between gap-3 sm:gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/"
                className="h-8 inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#1F2937] hover:bg-[#F1F5F9]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Danh sách</span>
              </Link>
              <span className="nt-plate-badge text-sm">{doc.doc_number}</span>
              <span className="rounded-md bg-[#F8FAFC] border border-[#CBD5E1] px-2.5 py-0.5 text-xs font-semibold text-[#1F2937]">
                {doc.doc_type_name}
              </span>
              <span className="rounded-md bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-0.5 text-xs font-medium text-[#475569]">
                {doc.company_name}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${st.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`} />
                {st.label}
              </span>
              {(() => {
                const vCfg = VALIDITY_CONFIG[doc.validity_status] || VALIDITY_CONFIG.ACTIVE;
                return (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${vCfg.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${vCfg.dotClass}`} />
                    <span>{vCfg.label}</span>
                    <span className="font-mono font-normal opacity-90">
                      ({formatDocumentPeriodText(doc)})
                    </span>
                  </span>
                );
              })()}
              {doc.revision > 1 && (
                <span className="rounded-md bg-[#E0F2FE] border border-[#BAE6FD] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0369A1]">
                  Lần trình {doc.revision}
                </span>
              )}
              {doc.drive_web_link && user?.role === 'ADMIN' && (
                <a
                  href={doc.drive_web_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] px-2.5 py-0.5 text-xs font-semibold text-[#2E7D32] hover:bg-[#DCEDC8]"
                  title="Mở tệp PDF này trực tiếp trên Google Drive"
                >
                  <span>Đã lưu Drive</span>
                </a>
              )}
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A]">{doc.title}</h1>
            {doc.summary && <p className="text-xs text-[#475569]">{doc.summary}</p>}
            {doc.expired_note && doc.manually_expired && (
              <p className="text-xs font-medium text-[#B91C1C]">
                Ghi chú hết hiệu lực: {doc.expired_note}
              </p>
            )}
          </div>

          {/* Validity Action + Recall Button for Creator + Delete Button for Admin */}
          <div className="flex flex-wrap items-center gap-2">
            {doc.permissions?.canManageValidity && doc.is_indefinite && !doc.manually_expired && (
              <Button
                variant="secondary"
                leftIcon={<CalendarOff className="w-4 h-4 text-[#DC2626]" />}
                onClick={() => openValidityModal('EXPIRE')}
              >
                Chuyển Hết hiệu lực
              </Button>
            )}

            {doc.permissions?.canManageValidity && (!doc.is_indefinite || doc.manually_expired) && (
              <Button
                variant="secondary"
                leftIcon={<Calendar className="w-4 h-4 text-[#2E7D32]" />}
                onClick={() => openValidityModal(doc.manually_expired ? 'EXPIRE' : 'UPDATE')}
              >
                Cập nhật Hiệu lực
              </Button>
            )}
            {doc.permissions?.canCancelPublished && (
              <Button
                variant="danger"
                leftIcon={<XCircle className="w-4 h-4" />}
                onClick={() => setShowCancelModal(true)}
              >
                Hủy văn bản đã ban hành
              </Button>
            )}

            {doc.creator_id === user?.id && PENDING_STATUSES.includes(doc.status) && (
              <div>
                {doc.permissions?.canRecall ? (
                  <Button
                    variant="danger"
                    leftIcon={<RotateCcw className="w-4 h-4" />}
                    onClick={() => setShowRecallModal(true)}
                  >
                    Thu hồi văn bản để sửa
                  </Button>
                ) : (
                  <span
                    className="h-9 inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F1F5F9] px-3 text-xs font-medium text-[#64748B]"
                    title="Đã có cấp duyệt ký lên văn bản nên không thể tự thu hồi"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Không thể thu hồi (Đã có người ký)</span>
                  </span>
                )}
              </div>
            )}

            {user?.role === 'ADMIN' && (
              <Button
                variant="danger"
                leftIcon={<Trash2 className="w-4 h-4" />}
                onClick={() => setShowDeleteDocModal(true)}
              >
                Xóa văn bản
              </Button>
            )}
          </div>
        </div>

        {/* Dynamic Ascending Workflow Pipeline (hidden for read-only VIEWER) */}
        {!isViewer && (
        <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3 pt-3 border-t border-[#E2E8F0]">
          {/* Step 1: Creator */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 sm:p-3">
            <div className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
              <span>
                {doc.creator_role === 'CORP_CLERK'
                  ? '1. Văn thư Tổng trình'
                  : hrApprover && hrApprover.sig_page == null
                  ? '1. Nhân sự lập & trình'
                  : '1. Nhân sự lập & ký'}
              </span>
              {hrApprover?.status === 'SIGNED' ? (
                <CheckCircle2 className="h-4 w-4 text-[#2E7D32]" />
              ) : (
                <Clock className="h-4 w-4 text-[#64748B]" />
              )}
            </div>
            <div className="mt-1 text-xs font-semibold text-[#1F2937]">{doc.creator_name}</div>
            <div className="text-[11px] text-[#64748B]">{doc.creator_title}</div>
          </div>

          {/* Selected Approval Stages (Lowest -> Highest) */}
          {activeDocStages.map((stageGroup, idx) => {
            const isActiveStage = doc.status === stageGroup.status;
            const signedCount = stageGroup.approvers.filter((a) => a.status === 'SIGNED').length;
            const totalCount = stageGroup.approvers.length;
            return (
              <div
                key={stageGroup.role}
                className={`rounded-lg border p-3 ${
                  isActiveStage
                    ? 'border-[#8BC34A] bg-[#F1F8E9]/60'
                    : 'border-[#E2E8F0] bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                  <span>
                    {idx + 2}. {stageGroup.label}{' '}
                    {totalCount > 1 ? `(${signedCount}/${totalCount})` : ''}
                  </span>
                  {totalCount === 1 &&
                    (stageGroup.approvers[0].status === 'SIGNED' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2E7D32]" />
                    ) : stageGroup.approvers[0].status === 'REJECTED' ? (
                      <XCircle className="h-4 w-4 text-[#DC2626]" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#64748B]" />
                    ))}
                </div>

                <div className="mt-1.5 space-y-1">
                  {stageGroup.approvers.map((ap) => (
                    <div key={ap.id} className="flex items-center justify-between gap-1 text-[11px]">
                      <span
                        className="truncate text-[#1F2937]"
                        title={`${ap.position_title} - ${ap.full_name}`}
                      >
                        {totalCount > 1 ? '• ' : ''}
                        <strong>{ap.full_name}</strong>
                        <span className="text-[#64748B]"> ({ap.position_title})</span>
                      </span>
                      {totalCount > 1 &&
                        (ap.status === 'SIGNED' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2E7D32]" />
                        ) : ap.status === 'REJECTED' ? (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                        ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Final Step: HR Publishes */}
          <div
            className={`rounded-lg border p-2.5 sm:p-3 ${
              doc.status === 'PUBLISHED'
                ? 'border-[#C5E1A5] bg-[#F1F8E9]'
                : doc.status === 'PENDING_PUBLISH'
                ? 'border-[#8BC34A] bg-[#F1F8E9]/70'
                : doc.status === 'CANCELLED'
                ? 'border-[#FECACA] bg-[#FEF2F2]'
                : 'border-[#E2E8F0] bg-[#F8FAFC]'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
              <span>{activeDocStages.length + 2}. Nhân sự ban hành</span>
              {doc.status === 'PUBLISHED' ? (
                <ShieldCheck className="h-4 w-4 text-[#2E7D32]" />
              ) : doc.status === 'CANCELLED' ? (
                <XCircle className="h-4 w-4 text-[#DC2626]" />
              ) : (
                <Clock className="h-4 w-4 text-[#64748B]" />
              )}
            </div>
            <div
              className={`mt-1 text-xs font-semibold ${
                doc.status === 'CANCELLED' ? 'text-[#991B1B]' : 'text-[#0F1F0E]'
              }`}
            >
              {doc.status === 'PUBLISHED'
                ? 'ĐÃ BAN HÀNH CHÍNH THỨC'
                : doc.status === 'PENDING_PUBLISH'
                ? 'CHỜ NHÂN SỰ BAN HÀNH'
                : doc.status === 'CANCELLED'
                ? 'ĐÃ HỦY BAN HÀNH'
                : 'Chờ ký đủ các cấp lãnh đạo'}
            </div>
            {doc.status === 'CANCELLED' ? (
              <div className="text-[11px] font-mono font-semibold text-[#B91C1C]">
                {doc.cancelled_at || ''}
                {doc.cancelled_by_name ? ` • ${doc.cancelled_by_name}` : ''}
              </div>
            ) : doc.published_at ? (
              <div className="text-[11px] font-mono font-semibold text-[#2E7D32]">
                {doc.published_at}
                {doc.published_by_name ? ` • ${doc.published_by_name}` : ''}
              </div>
            ) : doc.status === 'PENDING_PUBLISH' ? (
              <div className="text-[11px] text-[#2E7D32] font-medium">
                Các cấp đã ký đủ — Chờ Nhân sự phát hành
              </div>
            ) : (
              <div className="text-[11px] text-[#64748B]">
                Ký đủ các cấp sẽ chuyển về Nhân sự ban hành
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {error && (
        <AlertBanner variant="danger" onDismiss={() => setError('')}>
          {error}
        </AlertBanner>
      )}

      {actionSuccess && (
        <AlertBanner variant="success" onDismiss={() => setActionSuccess('')}>
          {actionSuccess}
        </AlertBanner>
      )}

      {doc.status === 'CANCELLED' && (
        <AlertBanner
          variant="danger"
          title={`Văn bản đã bị hủy ban hành${
            doc.cancelled_by_name
              ? ` bởi ${doc.cancelled_by_name} (${doc.cancelled_by_title || ''})`
              : ''
          }${doc.cancelled_at ? ` lúc ${doc.cancelled_at}` : ''}`}
        >
          <div>
            <strong>Lý do hủy ban hành:</strong> &ldquo;{doc.cancel_note || 'Không có ghi chú'}&rdquo;
          </div>
        </AlertBanner>
      )}

      {['RETURNED', 'RECALLED'].includes(doc.status) && (
        <AlertBanner
          variant="danger"
          title={
            doc.status === 'RETURNED'
              ? `Văn bản bị trả về chỉnh sửa bởi ${doc.returned_by_name || ''} (${doc.returned_by_title || ''})`
              : 'Văn bản đã được thu hồi để chỉnh sửa'
          }
        >
          <div>
            <strong>Nội dung ghi chú:</strong> &ldquo;{doc.return_note}&rdquo;
          </div>
          {doc.creator_id === user?.id && (
            <div className="mt-1">
              Bạn hãy cập nhật thông tin hoặc tệp PDF ở cột bên phải, kiểm tra lại danh sách người ký và bấm{' '}
              <strong>Gửi trình lại luồng ký</strong> (giữ nguyên số hiệu{' '}
              <strong className="font-mono">{doc.doc_number}</strong>).
            </div>
          )}
        </AlertBanner>
      )}

      {/* Mobile Quick Signing / Publishing Guide Banner (< lg) */}
      {(doc.permissions?.canSign || doc.permissions?.canPublish) && (
        <div className="lg:hidden rounded-lg border-2 border-[#8BC34A] bg-[#F1F8E9] p-3 flex items-center justify-between gap-2.5 shadow-2xs">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#0F1F0E] flex items-center gap-1.5">
              {doc.permissions?.canPublish ? (
                <>
                  <Stamp className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                  <span>Các cấp đã ký đủ — Chờ đóng Mộc tròn &amp; Ban hành</span>
                </>
              ) : (
                <>
                  <PenTool className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                  <span>Đến lượt bạn ký duyệt văn bản</span>
                </>
              )}
            </div>
            <div className="text-[11px] text-[#334155] mt-0.5 leading-snug">
              {doc.permissions?.canPublish
                ? 'Kéo Mộc tròn công ty vào vị trí chữ ký trên trang PDF bên dưới rồi bấm Đóng mộc & Ban hành.'
                : 'Chạm kéo chữ ký trên trang PDF bên dưới, sau đó bấm xác nhận Ký duyệt.'}
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            className="shrink-0"
            onClick={() => signPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          >
            {doc.permissions?.canPublish ? 'Tới Ban hành' : 'Tới khung Ký'}
          </Button>
        </div>
      )}

      {/* Workspace Grid */}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-12">
        <div className={`${isViewer ? 'lg:col-span-12' : 'lg:col-span-8'} min-w-0`}>
          <PdfSignatureCanvas
            pdfUrl={activePdfUrl}
            interactive={Boolean(
              doc.permissions?.canSign ||
                doc.permissions?.canPublish ||
                (isEditingResubmit && editCreatorSigns)
            )}
            overlayMode={doc.permissions?.canPublish ? 'seal' : 'signature'}
            signatureImage={
              doc.permissions?.canPublish ? doc.company_seal_image : user?.signature_image
            }
            signerName={user?.full_name}
            signerTitle={user?.position_title}
            placement={placement}
            onPlacementChange={setPlacement}
            docNumberStamp={isEditingResubmit ? editDocNumberStamp : null}
            onDocNumberStampChange={isEditingResubmit ? setEditDocNumberStamp : null}
          />
        </div>

        {!isViewer && (
        <div className="space-y-4 lg:col-span-4 min-w-0">
          {/* Approver Signing Panel */}
          {doc.permissions?.canSign && (
            <div
              ref={signPanelRef}
              className="rounded-lg border-2 border-[#8BC34A] bg-white p-4 shadow-2xs space-y-3.5 sm:space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <PenTool className="h-4 w-4 text-[#2E7D32]" />
                <span>Phê duyệt &amp; Ký trên Văn bản</span>
              </div>

              <p className="text-xs text-[#475569]">
                Người ký:{' '}
                <strong className="text-[#0F172A]">
                  {user?.full_name} ({user?.position_title})
                </strong>
                . Kéo thả căn chỉnh vị trí chữ ký trên trang PDF trước khi xác nhận.
              </p>

              {doc.permissions.isFinalSigner ? (
                <div className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] p-3 text-xs text-[#1B5E20]">
                  Bạn là <strong>người ký cuối cùng</strong> trong luồng lãnh đạo của văn bản này. Sau khi bạn ký xác nhận, văn bản sẽ được <strong>chuyển về Nhân sự / Văn thư để kiểm tra và ban hành chính thức</strong>.
                </div>
              ) : (
                <div className="rounded-lg border border-[#BAE6FD] bg-[#E0F2FE]/70 p-3 text-xs text-[#0369A1]">
                  Trong luồng duyệt hiện còn{' '}
                  <strong>{doc.permissions.totalPendingApprovers - 1} người</strong> chờ ký tiếp theo. Sau khi bạn ký, hệ thống sẽ tự động chuyển đến cấp tiếp theo.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Ý kiến phê duyệt (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={signNote}
                  onChange={(e) => setSignNote(e.target.value)}
                  placeholder="VD: Thống nhất nội dung trình..."
                  className="nt-input"
                />
              </div>

              <div className="space-y-2 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  isLoading={busy}
                  leftIcon={<CheckCircle2 className="w-4 h-4" />}
                  onClick={handleSign}
                  className="w-full"
                >
                  {doc.permissions.isFinalSigner
                    ? `Ký phê duyệt hoàn tất (${ROLE_LABELS[doc.permissions.signStage] || 'Cấp cuối'})`
                    : `Ký duyệt (${ROLE_LABELS[doc.permissions.signStage] || 'Cấp hiện tại'})`}
                </Button>

                <Button
                  variant="danger"
                  size="md"
                  disabled={busy}
                  leftIcon={<XCircle className="w-4 h-4" />}
                  onClick={() => setShowRejectModal(true)}
                  className="w-full"
                >
                  Không ký &amp; Ghi chú trả về Nhân sự
                </Button>
              </div>
            </div>
          )}

          {/* HR / Clerk Stamp Seal & Publish Panel (after all leaders have signed) */}
          {doc.permissions?.canPublish && (
            <div
              ref={signPanelRef}
              className="rounded-lg border-2 border-[#8BC34A] bg-white p-4 shadow-2xs space-y-3.5 sm:space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Stamp className="h-4 w-4 text-[#DC2626]" />
                <span>Đóng Mộc Tròn &amp; Ban hành Chính thức</span>
              </div>

              <div className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] p-3 text-xs text-[#1B5E20] space-y-1">
                <div>
                  Toàn bộ các cấp lãnh đạo trong luồng đã <strong>ký duyệt đầy đủ</strong>.
                </div>
                <div>
                  Kéo thả căn chỉnh vị trí <strong>Mộc tròn [{doc.company_code}]</strong> trên trang PDF (chuẩn thể thức: đóng trùm khoảng 1/3 về phía bên trái chữ ký lãnh đạo cao nhất).
                </div>
              </div>

              {doc.company_seal_image ? (
                <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                  <img
                    src={doc.company_seal_image}
                    alt={`Mộc tròn ${doc.company_code}`}
                    className="h-14 w-14 rounded-md border border-[#CBD5E1] bg-white sig-checkerboard object-contain p-1 shrink-0"
                  />
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-[#0F172A] truncate">
                      Mộc tròn [{doc.company_code}]
                    </div>
                    <div className="text-[11px] text-[#475569] leading-snug">
                      {doc.company_name}
                    </div>
                    <div className="text-[11px] font-mono text-[#2E7D32] mt-0.5">
                      Đang đặt tại Trang {placement.page || 1}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] space-y-2">
                  <div className="flex items-start gap-1.5 font-semibold">
                    <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>
                      Đơn vị [{doc.company_code}] {doc.company_name} chưa được khai báo mẫu Mộc tròn pháp nhân!
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7F1D1D]">
                    {user?.role === 'ADMIN'
                      ? 'Vui lòng vào mục Quản lý Công ty / Chi nhánh để tải ảnh Mộc tròn cho đơn vị này trước khi ban hành văn bản.'
                      : 'Vui lòng báo Quản trị viên hệ thống khai báo mẫu Mộc tròn cho công ty trước khi bấm ban hành.'}
                  </p>
                  {user?.role === 'ADMIN' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Stamp className="w-3.5 h-3.5 text-[#DC2626]" />}
                      onClick={() => navigate('/companies')}
                      className="w-full"
                    >
                      Đi tới Khai báo Mộc tròn Công ty
                    </Button>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Ghi chú ban hành (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={publishNote}
                  onChange={(e) => setPublishNote(e.target.value)}
                  placeholder="VD: Đã đóng mộc tròn pháp nhân và phát hành toàn đơn vị..."
                  className="nt-input"
                />
              </div>

              <div className="space-y-2 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  isLoading={busy}
                  disabled={!doc.company_seal_image}
                  leftIcon={<Stamp className="w-4 h-4" />}
                  onClick={handlePublish}
                  className="w-full"
                >
                  Đóng Mộc Tròn &amp; Ban hành Chính thức
                </Button>

                {doc.permissions?.canRecall && (
                  <Button
                    variant="danger"
                    size="md"
                    disabled={busy}
                    leftIcon={<RotateCcw className="w-4 h-4" />}
                    onClick={() => setShowRecallModal(true)}
                    className="w-full"
                  >
                    Thu hồi để chỉnh sửa &amp; trình lại
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Creator Edit & Resubmit Panel */}
          {isEditingResubmit && (
            <div className="rounded-lg border-2 border-[#8BC34A] bg-white p-4 shadow-2xs space-y-3.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Send className="h-4 w-4 text-[#2E7D32]" />
                <span>Chỉnh sửa &amp; Trình lại ({doc.doc_number})</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Tiêu đề văn bản
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="nt-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Tóm tắt / Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5E1] bg-white p-2 text-xs text-[#0F172A] focus:border-[#8BC34A] focus:outline-none"
                />
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F172A]">
                    <Calendar className="w-3.5 h-3.5 text-[#2E7D32]" />
                    <span>Thời hạn hiệu lực</span>
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#2E7D32]">
                    <input
                      type="checkbox"
                      checked={editIsIndefinite}
                      onChange={(e) => {
                        setEditIsIndefinite(e.target.checked);
                        if (e.target.checked) setEditEndDate('');
                      }}
                      className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
                    />
                    <span>Không thời hạn</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-0.5">
                      Ngày bắt đầu
                    </label>
                    <input
                      type="date"
                      value={editStartDate}
                      onChange={(e) => setEditStartDate(e.target.value)}
                      className="nt-input font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-0.5">
                      Ngày kết thúc
                    </label>
                    {editIsIndefinite ? (
                      <div className="h-9 flex items-center gap-1 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2.5 text-[11px] font-semibold text-[#2E7D32]">
                        <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Không thời hạn</span>
                      </div>
                    ) : (
                      <input
                        type="date"
                        min={editStartDate || undefined}
                        value={editEndDate}
                        onChange={(e) => setEditEndDate(e.target.value)}
                        className="nt-input font-mono text-xs"
                      />
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#1F2937]">
                  Tệp PDF sử dụng để trình lại:
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFileUpdateMode('keep')}
                    className={`flex-1 h-8 rounded-md border px-2.5 text-xs font-semibold cursor-pointer ${
                      fileUpdateMode === 'keep'
                        ? 'border-[#7CB342] bg-[#8BC34A] text-[#0F1F0E]'
                        : 'border-[#CBD5E1] bg-white text-[#475569]'
                    }`}
                  >
                    Dùng bản gốc sạch
                  </button>
                  <button
                    type="button"
                    onClick={() => setFileUpdateMode('upload')}
                    className={`flex-1 h-8 rounded-md border px-2.5 text-xs font-semibold cursor-pointer ${
                      fileUpdateMode === 'upload'
                        ? 'border-[#7CB342] bg-[#8BC34A] text-[#0F1F0E]'
                        : 'border-[#CBD5E1] bg-white text-[#475569]'
                    }`}
                  >
                    Tải tệp PDF mới
                  </button>
                </div>

                {fileUpdateMode === 'upload' && (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#C5E1A5] bg-[#F8FAFC] p-3 text-xs font-semibold text-[#2E7D32]">
                    <FileUp className="h-4 w-4" />
                    <span className="truncate">
                      {newPdfFile ? newPdfFile.name : 'Chọn tệp PDF mới đã chỉnh sửa'}
                    </span>
                    <input
                      type="file"
                      accept="application/pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setNewPdfFile(f);
                          setNewPdfPreviewUrl(URL.createObjectURL(f));
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] px-3 py-2 text-xs font-medium text-[#0F1F0E]">
                <input
                  type="checkbox"
                  checked={editDocNumberStamp.enabled}
                  onChange={(e) =>
                    setEditDocNumberStamp((prev) => ({
                      ...prev,
                      enabled: e.target.checked,
                      docNumber: doc.doc_number || '',
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
                />
                <span>
                  Đóng nhãn <strong className="font-mono">{doc.doc_number}</strong> lên Trang 1 (kéo thả được)
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={editCreatorSigns}
                  onChange={(e) => setEditCreatorSigns(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
                />
                <span>Chèn chữ ký của bạn ({user?.full_name}) lên PDF khi trình lại</span>
              </label>

              <div>
                <div className="text-xs font-semibold text-[#1F2937] mb-1.5">
                  Chọn lại các cấp ký duyệt (từ thấp đến lớn):
                </div>
                <ApproverTierSelector
                  allUsers={allUsers}
                  selectedCompanyId={doc.company_id}
                  selectedIds={editApproverIds}
                  onChangeSelectedIds={setEditApproverIds}
                  showAllCompanies={editShowAllCompanies}
                  onChangeShowAllCompanies={setEditShowAllCompanies}
                  forceShowAll={isCorpDoc}
                  compact
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Ghi chú giải trình chỉnh sửa
                </label>
                <input
                  type="text"
                  value={resubmitNote}
                  onChange={(e) => setResubmitNote(e.target.value)}
                  placeholder="VD: Đã điều chỉnh nội dung theo yêu cầu..."
                  className="nt-input"
                />
              </div>

              <Button
                variant="primary"
                size="lg"
                isLoading={busy}
                leftIcon={<Send className="w-4 h-4" />}
                onClick={handleResubmit}
                className="w-full"
              >
                {!editCreatorSigns
                  ? `Gửi trình lại luồng ký (${editApproverIds.length} người)`
                  : `Ký lại & Trình luồng ký (${editApproverIds.length} người)`}
              </Button>
            </div>
          )}

          {/* Audit Log Timeline */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              <History className="h-4 w-4 text-[#2E7D32]" />
              <span>Nhật ký Luân chuyển &amp; Ký số</span>
            </div>

            <div className="mt-3.5 space-y-3">
              {(doc.logs || []).map((lg) => (
                <div
                  key={lg.id}
                  className="relative border-l-2 border-[#C5E1A5] pl-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0F172A]">{lg.actor_name}</span>
                    <span className="font-mono text-[10px] text-[#64748B]">{lg.created_at}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-[#2E7D32]">{lg.actor_title}</div>
                  {lg.note && (
                    <p className="mt-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] p-2 text-[11px] text-[#1F2937]">
                      {lg.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Modal: Không ký & Trả về Nhân sự */}
      <ModalShell
        open={showRejectModal}
        onClose={() => setShowRejectModal(false)}
        variant="danger"
        icon={XCircle}
        title="Không ký & Trả văn bản về Nhân sự"
        subtitle={`Số văn bản: ${doc.doc_number} — Vui lòng ghi rõ nội dung cần chỉnh sửa`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowRejectModal(false)}>
              Hủy
            </Button>
            <Button
              variant="danger-solid"
              isLoading={busy}
              leftIcon={<XCircle className="w-4 h-4" />}
              onClick={handleReject}
            >
              Xác nhận Trả về Nhân sự
            </Button>
          </>
        }
      >
        <div>
          <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
            Ghi chú yêu cầu chỉnh sửa <span className="text-[#DC2626]">*</span>
          </label>
          <textarea
            rows={4}
            required
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Nhập lý do không ký và các mục cần chỉnh sửa lại..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white p-3 text-sm text-[#0F172A] focus:border-[#DC2626] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/20"
          />
        </div>
      </ModalShell>

      {/* Modal: Nhân sự Hủy văn bản đã ban hành */}
      <ModalShell
        open={showCancelModal}
        onClose={() => !busy && setShowCancelModal(false)}
        variant="danger"
        icon={XCircle}
        title="Hủy văn bản đã ban hành"
        subtitle={`Số hiệu: ${doc.doc_number} — ${doc.title}`}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setShowCancelModal(false)}
            >
              Đóng
            </Button>
            <Button
              variant="danger-solid"
              isLoading={busy}
              leftIcon={<XCircle className="w-4 h-4" />}
              onClick={handleCancelPublished}
            >
              Xác nhận Hủy văn bản
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-[#1F2937]">
          <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[#991B1B]">
            Văn bản <strong className="font-mono">{doc.doc_number}</strong> sẽ được chuyển sang trạng thái{' '}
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

      {/* Modal: Thu hồi văn bản khi người nhận chưa ký */}
      <ModalShell
        open={showRecallModal}
        onClose={() => setShowRecallModal(false)}
        variant="warning"
        icon={RotateCcw}
        title="Thu hồi văn bản để chỉnh sửa"
        subtitle={`Văn bản ${doc.doc_number} chưa có người nhận ký duyệt — Bạn có thể rút về để sửa nội dung hoặc đổi người nhận`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowRecallModal(false)}>
              Đóng
            </Button>
            <Button
              variant="danger-solid"
              isLoading={busy}
              leftIcon={<RotateCcw className="w-4 h-4" />}
              onClick={handleRecall}
            >
              Xác nhận Thu hồi ngay
            </Button>
          </>
        }
      >
        <div>
          <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
            Lý do thu hồi văn bản
          </label>
          <textarea
            rows={3}
            value={recallNote}
            onChange={(e) => setRecallNote(e.target.value)}
            placeholder="VD: Thu hồi để bổ sung số liệu phụ lục trước khi cấp duyệt ký..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white p-3 text-sm text-[#0F172A] focus:border-[#8BC34A] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/30"
          />
        </div>
      </ModalShell>

      {/* Modal: Admin Xóa vĩnh viễn văn bản */}
      <ModalShell
        open={showDeleteDocModal}
        onClose={() => !busy && setShowDeleteDocModal(false)}
        variant="danger"
        icon={Trash2}
        title="Xác nhận xóa vĩnh viễn văn bản"
        subtitle={`Số hiệu: ${doc.doc_number} • ${st.label}`}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setShowDeleteDocModal(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger-solid"
              isLoading={busy}
              leftIcon={<Trash2 className="w-4 h-4" />}
              onClick={handleAdminDeleteDoc}
            >
              Xóa vĩnh viễn văn bản
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-[#1F2937]">
          <p>
            Bạn có chắc chắn muốn xóa vĩnh viễn văn bản{' '}
            <strong className="font-mono text-[#DC2626]">{doc.doc_number}</strong> —{' '}
            <strong className="text-[#0F172A]">{doc.title}</strong>?
          </p>
          <p className="text-[#64748B]">
            Toàn bộ tệp PDF và lịch sử ký của văn bản này sẽ bị xóa khỏi hệ thống (nếu đây là văn bản mới nhất của loại này, bộ đếm số hiệu tự động sẽ được lùi lại tương ứng).
          </p>
        </div>
      </ModalShell>

      {/* Modal: Chuyển Hết hiệu lực / Cập nhật thời hạn hiệu lực */}
      <ModalShell
        open={showValidityModal}
        onClose={() => !busy && setShowValidityModal(false)}
        variant={validityMode === 'EXPIRE' ? 'danger' : 'default'}
        icon={validityMode === 'EXPIRE' ? CalendarOff : Calendar}
        title={
          validityMode === 'EXPIRE'
            ? 'Chuyển trạng thái sang Hết hiệu lực'
            : 'Cập nhật Thời hạn hiệu lực văn bản'
        }
        subtitle={`Số hiệu: ${doc.doc_number} — ${doc.title}`}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setShowValidityModal(false)}
            >
              Hủy
            </Button>
            <Button
              variant={validityMode === 'EXPIRE' ? 'danger-solid' : 'primary'}
              isLoading={busy}
              leftIcon={
                validityMode === 'EXPIRE' ? (
                  <CalendarOff className="w-4 h-4" />
                ) : (
                  <Calendar className="w-4 h-4" />
                )
              }
              onClick={handleSaveValidity}
            >
              {validityMode === 'EXPIRE'
                ? 'Xác nhận Hết hiệu lực'
                : 'Lưu Thời hạn hiệu lực'}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setValidityMode('EXPIRE')}
              className={`flex-1 h-8 rounded-md border px-2.5 text-xs font-semibold cursor-pointer ${
                validityMode === 'EXPIRE'
                  ? 'border-[#DC2626] bg-[#FEE2E2] text-[#B91C1C]'
                  : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              Chuyển thành Hết hiệu lực
            </button>
            <button
              type="button"
              onClick={() => setValidityMode('UPDATE')}
              className={`flex-1 h-8 rounded-md border px-2.5 text-xs font-semibold cursor-pointer ${
                validityMode === 'UPDATE'
                  ? 'border-[#7CB342] bg-[#8BC34A] text-[#0F1F0E]'
                  : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              Đặt lại Thời hạn / Không thời hạn
            </button>
          </div>

          {validityMode === 'EXPIRE' ? (
            <div className="space-y-3">
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[#991B1B]">
                Văn bản sẽ được chuyển sang trạng thái <strong>Hết hiệu lực</strong> kèm theo ngày hết hiệu lực bạn nhập bên dưới.
              </div>
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">
                  Ngày hết hiệu lực <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="date"
                  min={doc.effective_start_date || undefined}
                  value={manualExpireDate}
                  onChange={(e) => setManualExpireDate(e.target.value)}
                  className="nt-input font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">
                  Ghi chú / Lý do hết hiệu lực (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={manualExpireNote}
                  onChange={(e) => setManualExpireNote(e.target.value)}
                  placeholder="VD: Hết hiệu lực do có thông báo / quyết định mới thay thế..."
                  className="nt-input"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1F2937]">Cấu hình khoảng thời gian hiệu lực:</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2.5 py-1 font-semibold text-[#2E7D32]">
                  <input
                    type="checkbox"
                    checked={updIndefinite}
                    onChange={(e) => {
                      setUpdIndefinite(e.target.checked);
                      if (e.target.checked) setUpdEndDate('');
                    }}
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
                  />
                  <InfinityIcon className="w-3.5 h-3.5" />
                  <span>Không thời hạn</span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#1F2937] mb-1">
                    Ngày bắt đầu hiệu lực <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="date"
                    value={updStartDate}
                    onChange={(e) => setUpdStartDate(e.target.value)}
                    className="nt-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1F2937] mb-1">
                    Ngày kết thúc hiệu lực {!updIndefinite && <span className="text-[#DC2626]">*</span>}
                  </label>
                  {updIndefinite ? (
                    <div className="h-9 flex items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-3 font-semibold text-[#2E7D32]">
                      <InfinityIcon className="w-3.5 h-3.5" />
                      <span>Không thời hạn</span>
                    </div>
                  ) : (
                    <input
                      type="date"
                      min={updStartDate || undefined}
                      value={updEndDate}
                      onChange={(e) => setUpdEndDate(e.target.value)}
                      className="nt-input font-mono text-xs"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </ModalShell>
    </div>
  );
}
