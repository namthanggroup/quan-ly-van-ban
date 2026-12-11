import React, { useState } from 'react';
import { Save, UserCheck, KeyRound, Building2, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import SignatureStudio from '../components/SignatureStudio';
import Button from '../components/ui/Button';
import AlertBanner from '../components/ui/AlertBanner';
import { ROLE_LABELS } from '../constants';

export default function ProfilePage() {
  const { user, updateProfile, changePassword } = useAuth();
  const [form, setForm] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    department: user?.department || '',
    position_title: user?.position_title || '',
  });
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMessage, setPwdMessage] = useState('');
  const [pwdError, setPwdError] = useState('');

  const handleSubmitProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (signatureDataUrl) {
        fd.append('signatureDataUrl', signatureDataUrl);
      }
      await updateProfile(fd);
      setMessage('Đã cập nhật hồ sơ và mẫu chữ ký số cá nhân thành công!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    setPwdMessage('');
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }
    setPwdSaving(true);
    try {
      await changePassword(pwdForm.currentPassword, pwdForm.newPassword, pwdForm.confirmPassword);
      setPwdMessage('Đã đổi mật khẩu tài khoản thành công!');
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwdError(err.message);
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2 font-heading">
          <UserCheck className="w-6 h-6 text-[#2E7D32]" />
          <span>Hồ sơ Cá nhân, Chữ ký Số &amp; Đổi Mật khẩu</span>
        </h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Tài khoản: <strong className="font-mono text-[#0F172A]">{user?.username}</strong> • Vai trò:{' '}
          <strong>{ROLE_LABELS[user?.role]}</strong>
        </p>
      </div>

      {/* Assigned Multi-Company Summary */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2E7D32] mb-2">
          <Building2 className="w-4 h-4" />
          <span>Phạm vi Công ty / Chi nhánh bạn được phân quyền quản lý</span>
        </div>
        {user?.can_all_companies ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-3 py-1 text-xs font-bold text-[#2E7D32]">
            <Globe className="w-3.5 h-3.5" />
            Quản lý Toàn Tập đoàn Nam Thắng (Tất cả công ty thành viên)
          </span>
        ) : (user?.managed_companies || []).length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {user.managed_companies.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C5E1A5] bg-[#F1F8E9] px-2.5 py-1 text-xs font-semibold text-[#0F1F0E]"
              >
                <span className="font-mono font-bold text-[#2E7D32]">{c.code}</span>
                <span>— {c.name}</span>
              </span>
            ))}
          </div>
        ) : (
          <span className="text-xs text-[#64748B]">Chưa được gán công ty.</span>
        )}
      </div>

      {/* Card 1: Profile & Signature */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-2xs space-y-4">
        <div className="text-sm font-bold text-[#0F172A] border-b border-[#E2E8F0] pb-2.5">
          1. Thông tin người ký &amp; Mẫu chữ ký điện tử
        </div>

        {message && (
          <AlertBanner variant="success" onDismiss={() => setMessage('')}>
            {message}
          </AlertBanner>
        )}
        {error && (
          <AlertBanner variant="danger" onDismiss={() => setError('')}>
            {error}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmitProfile} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                Họ và tên <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="nt-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                Email công vụ
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="nt-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                Phòng / Ban
              </label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="nt-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                Chức danh / Chức vụ <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={form.position_title}
                onChange={(e) => setForm({ ...form, position_title: e.target.value })}
                className="nt-input"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#0F172A]">
              Mẫu chữ ký cá nhân (Dùng chèn trực tiếp lên văn bản PDF):
            </label>
            <SignatureStudio
              initialUrl={user?.signature_image || ''}
              onChange={setSignatureDataUrl}
            />
          </div>

          <div className="pt-2 border-t border-[#E2E8F0] flex justify-end">
            <Button
              type="submit"
              variant="primary"
              className="w-full sm:w-auto"
              isLoading={saving}
              leftIcon={<Save className="w-4 h-4" />}
            >
              Lưu Hồ sơ &amp; Mẫu Chữ ký
            </Button>
          </div>
        </form>
      </div>

      {/* Card 2: Change Password */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] border-b border-[#E2E8F0] pb-2.5">
          <KeyRound className="w-4 h-4 text-[#2E7D32]" />
          <span>2. Đổi mật khẩu đăng nhập</span>
        </div>

        {pwdMessage && (
          <AlertBanner variant="success" onDismiss={() => setPwdMessage('')}>
            {pwdMessage}
          </AlertBanner>
        )}
        {pwdError && (
          <AlertBanner variant="danger" onDismiss={() => setPwdError('')}>
            {pwdError}
          </AlertBanner>
        )}

        <form onSubmit={handleChangePassword} className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-[#1F2937] mb-1">
              Mật khẩu hiện tại <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              placeholder="••••••••"
              className="nt-input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1F2937] mb-1">
              Mật khẩu mới <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              placeholder="Tối thiểu 4 ký tự"
              className="nt-input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1F2937] mb-1">
              Xác nhận mật khẩu mới <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={pwdForm.confirmPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
              placeholder="Nhập lại mật khẩu mới"
              className="nt-input"
            />
          </div>

          <div className="sm:col-span-3 flex justify-end pt-1">
            <Button
              type="submit"
              variant="primary"
              className="w-full sm:w-auto"
              isLoading={pwdSaving}
              leftIcon={<KeyRound className="w-4 h-4" />}
            >
              Đổi mật khẩu
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
