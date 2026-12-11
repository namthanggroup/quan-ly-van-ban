import React, { useEffect, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Cloud,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  FolderTree,
  FileText,
  PenTool,
  HardDrive,
  Link2,
  Unlink,
} from 'lucide-react';
import { apiFetch } from '../api';
import Button from '../components/ui/Button';
import AlertBanner from '../components/ui/AlertBanner';

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '0 KB';
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function GoogleDriveStoragePage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/gdrive/status');
      setStatus(data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    if (sp.get('connected') === '1') {
      setMsg(
        'Đã kết nối tài khoản Google Drive thành công! Hệ thống đang tự động đồng bộ toàn bộ tệp PDF và chữ ký lên Google Drive.'
      );
      navigate('/admin/gdrive', { replace: true });
    } else if (sp.get('error')) {
      setErr(`Không thể kết nối Google Drive: ${sp.get('error')}`);
      navigate('/admin/gdrive', { replace: true });
    }
  }, [location.search, navigate]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleConnect = async () => {
    setConnecting(true);
    setErr('');
    try {
      const res = await apiFetch('/api/admin/gdrive/auth-url');
      if (res.authUrl) {
        window.location.href = res.authUrl;
      }
    } catch (e) {
      setErr(e.message);
      setConnecting(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiFetch('/api/admin/gdrive/sync-all', { method: 'POST' });
      if (res.status) setStatus(res.status);
      if (res.errors?.length > 0) {
        setErr(
          `Đã đồng bộ ${res.syncedCount} tệp, có ${res.errors.length} tệp lỗi: ${res.errors[0].error}`
        );
      } else {
        setMsg(`Đã đồng bộ thành công toàn bộ ${res.syncedCount} tệp lên Google Drive!`);
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Bạn có muốn ngắt kết nối tài khoản Google hiện tại để đổi tài khoản khác?')) {
      return;
    }
    setDisconnecting(true);
    setErr('');
    try {
      const res = await apiFetch('/api/admin/gdrive/disconnect', { method: 'POST' });
      setStatus(res.status);
      setMsg('Đã ngắt kết nối tài khoản Google Drive.');
    } catch (e) {
      setErr(e.message);
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
            <Cloud className="w-6 h-6 text-[#2E7D32] shrink-0" />
            <span>Lưu trữ Đám mây Google Drive (PDF &amp; Chữ ký số)</span>
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tự động đẩy toàn bộ tệp PDF văn bản &amp; ảnh chữ ký lên thư mục Google Drive và tự phục hồi khi triển khai lên server mới.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status?.rootFolderUrl && (
            <a
              href={status.rootFolderUrl}
              target="_blank"
              rel="noreferrer"
              className="h-9 inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] px-3 text-xs font-semibold text-[#1F2937]"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#2E7D32]" />
              <span>Mở Thư mục Google Drive</span>
            </a>
          )}
          <Button
            variant="secondary"
            leftIcon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
            onClick={loadStatus}
          >
            Làm mới
          </Button>
        </div>
      </div>

      {msg && (
        <AlertBanner variant="success" onDismiss={() => setMsg('')}>
          {msg}
        </AlertBanner>
      )}
      {err && (
        <AlertBanner variant="danger" onDismiss={() => setErr('')}>
          {err}
        </AlertBanner>
      )}
      {status?.liveError && (
        <AlertBanner variant="warning" title="Cảnh báo quyền truy cập thư mục Google Drive">
          {status.liveError} — Hãy đảm bảo bạn đăng nhập đúng tài khoản Google sở hữu (hoặc được chia sẻ quyền Chỉnh sửa) thư mục{' '}
          <code className="font-mono font-bold">{status.rootFolderId}</code>.
        </AlertBanner>
      )}

      {/* Connection Action Card */}
      <div className="rounded-lg border-2 border-[#8BC34A] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {status?.connected ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2.5 py-1 text-xs font-bold text-[#2E7D32]">
                  <CheckCircle2 className="w-4 h-4" />
                  ĐÃ KẾT NỐI GOOGLE DRIVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-xs font-bold text-[#B45309]">
                  <AlertCircle className="w-4 h-4" />
                  CHỜ CẤP QUYỀN KẾT NỐI LẦN ĐẦU (1 CLICK)
                </span>
              )}

              {status?.folderCheckOk && status?.folderName && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0F172A]">
                  Thư mục gốc: <strong>{status.folderName}</strong>
                </span>
              )}
            </div>

            {status?.connected ? (
              <p className="text-xs text-[#1F2937]">
                Tài khoản lưu trữ:{' '}
                <strong className="text-[#0F172A]">
                  {status.displayName ? `${status.displayName} ` : ''}
                  {status.email ? `(${status.email})` : ''}
                </strong>{' '}
                • Mọi văn bản PDF mới tạo, ký duyệt hoặc chữ ký mới đều được đồng bộ tự động lên Google Drive.
              </p>
            ) : (
              <p className="text-xs text-[#475569]">
                Thông tin <strong className="font-mono">Client ID</strong>,{' '}
                <strong className="font-mono">Client Secret</strong> và{' '}
                <strong className="font-mono">Folder ID ({status?.rootFolderId})</strong> đã được cấu hình sẵn. Bạn chỉ cần bấm nút{' '}
                <strong>Kết nối Tài khoản Google Drive</strong> bên phải và chọn tài khoản Google sở hữu thư mục để kích hoạt vĩnh viễn.
              </p>
            )}

            {status?.redirectUri && !status?.connected && (
              <div className="text-[11px] text-[#64748B]">
                Redirect URI cần có trong OAuth Client:{' '}
                <code className="rounded bg-[#F1F5F9] border border-[#E2E8F0] px-1.5 py-0.5 font-mono text-[#0F172A]">
                  {status.redirectUri}
                </code>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!status?.connected ? (
              <Button
                variant="primary"
                size="lg"
                isLoading={connecting}
                leftIcon={<Link2 className="w-4 h-4" />}
                onClick={handleConnect}
              >
                Kết nối Tài khoản Google Drive
              </Button>
            ) : (
              <>
                <Button
                  variant="primary"
                  isLoading={syncing}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                  onClick={handleSyncAll}
                >
                  Đồng bộ tất cả tệp hiện có lên Drive
                </Button>
                <Button
                  variant="secondary"
                  isLoading={disconnecting}
                  leftIcon={<Unlink className="w-4 h-4 text-[#DC2626]" />}
                  onClick={handleDisconnect}
                >
                  Đổi tài khoản
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Văn bản PDF trên Drive</div>
            <div className="text-[26px] leading-[34px] font-extrabold font-mono text-[#2E7D32] mt-1">
              {status?.stats?.syncedDocs ?? 0}
              <span className="text-sm font-normal text-[#64748B]">
                {' '}
                / {status?.stats?.localDocsCount ?? 0}
              </span>
            </div>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Ảnh chữ ký số trên Drive</div>
            <div className="text-[26px] leading-[34px] font-extrabold font-mono text-[#0369A1] mt-1">
              {status?.stats?.syncedSigs ?? 0}
              <span className="text-sm font-normal text-[#64748B]">
                {' '}
                / {status?.stats?.localSigsCount ?? 0}
              </span>
            </div>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#E0F2FE] text-[#0288D1] flex items-center justify-center">
            <PenTool className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Dung lượng tệp đã đồng bộ</div>
            <div className="text-[24px] leading-[34px] font-extrabold font-mono text-[#0F172A] mt-1">
              {formatBytes(status?.stats?.totalSyncedBytes)}
            </div>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#F1F5F9] text-[#475569] flex items-center justify-center">
            <HardDrive className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Bộ nhớ Google Drive</div>
            <div className="text-[18px] leading-[34px] font-extrabold font-mono text-[#0F172A] mt-1">
              {status?.quota?.usage
                ? `${formatBytes(status.quota.usage)} / ${
                    status.quota.limit ? formatBytes(status.quota.limit) : 'Unlimited'
                  }`
                : '—'}
            </div>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#F1F8E9] text-[#2E7D32] flex items-center justify-center">
            <Cloud className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Folder Tree Architecture Explanation + Recent Synced Files */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2E7D32]">
            <FolderTree className="w-4 h-4" />
            <span>Cấu trúc Thư mục Tự động trên Google Drive</span>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 font-mono text-xs text-[#1F2937] space-y-1.5">
            <div className="font-bold text-[#0F172A]">
              [{status?.folderName || 'Thư mục gốc'}] ({status?.rootFolderId})
            </div>
            <div className="pl-4 text-[#2E7D32] font-semibold">├── Chu_Ky_So/</div>
            <div className="pl-8 text-[#64748B] text-[11px]">
              └── Tên_Nhân_Sự__sig_....png
            </div>
            <div className="pl-4 text-[#0369A1] font-semibold">├── Van_Ban_PDF/</div>
            <div className="pl-8 text-[#0F172A]">└── 2026/</div>
            <div className="pl-12 text-[#2E7D32]">├── TĐNT/</div>
            <div className="pl-12 text-[#2E7D32]">├── NTRG/</div>
            <div className="pl-12 text-[#2E7D32]">└── NTAG / NTVL / ...</div>
            <div className="pl-16 text-[#64748B] text-[11px]">
              └── 01_2026_NTRG_CV__doc_....pdf
            </div>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">
            <strong>Cơ chế Tự phục hồi khi Publish:</strong> Toàn bộ mã định danh tệp Drive được lưu trong SQL Server (<code className="font-mono">dbo.cloud_files</code>). Khi bạn triển khai dự án lên bất kỳ máy chủ mới nào, nếu ổ cứng máy chủ chưa có sẵn file, hệ thống sẽ tự động tải ngầm từ Google Drive về phục vụ hiển thị &amp; ký số không gián đoạn.
          </p>
        </div>

        <div className="lg:col-span-7 rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            Các tệp đồng bộ lên Google Drive gần nhất
          </div>

          {!status?.recentFiles?.length ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              {status?.connected
                ? 'Chưa có tệp nào trong danh sách — Hãy bấm "Đồng bộ tất cả tệp hiện có lên Drive".'
                : 'Bấm "Kết nối Tài khoản Google Drive" ở phía trên để tự động đẩy toàn bộ PDF và chữ ký lên Drive.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Tên tệp trên Drive</th>
                    <th className="px-3 py-2">Dung lượng</th>
                    <th className="px-3 py-2">Thời gian</th>
                    <th className="px-3 py-2 text-right">Mở Drive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {status.recentFiles.map((f) => (
                    <tr key={f.rel_path} className="hover:bg-[#F1F8E9]/50">
                      <td className="px-3 py-2 font-medium text-[#0F172A] max-w-[260px] truncate">
                        {f.drive_name || f.rel_path}
                      </td>
                      <td className="px-3 py-2 font-mono text-[#64748B] whitespace-nowrap">
                        {formatBytes(f.file_size)}
                      </td>
                      <td className="px-3 py-2 font-mono text-[#64748B] whitespace-nowrap">
                        {f.synced_at}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {f.drive_web_link && (
                          <a
                            href={f.drive_web_link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-[#C5E1A5] bg-[#F1F8E9] px-2 py-0.5 text-[11px] font-semibold text-[#2E7D32] hover:bg-[#DCEDC8]"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Xem</span>
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
