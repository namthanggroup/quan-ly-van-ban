import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandLogo from '../components/ui/BrandLogo';
import Button from '../components/ui/Button';
import AlertBanner from '../components/ui/AlertBanner';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[#F8FAFC] px-4 py-6 sm:py-12">
      <div className="max-w-md w-full bg-white rounded-xl shadow-xl border border-[#E2E8F0] overflow-hidden">
        <div className="h-[3px] w-full bg-[#8BC34A]" />

        <div className="p-5 sm:p-7 space-y-5 sm:space-y-6">
          <div className="flex flex-col items-center text-center">
            <BrandLogo appName="Ban Hành Văn Bản" size="lg" to="/login" />
            <h1 className="mt-3.5 sm:mt-4 text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight">
              Đăng nhập Hệ thống Văn bản
            </h1>
            <p className="mt-1 text-xs text-[#64748B]">
              Hệ thống Quản lý, Trình ký số &amp; Ban hành Văn bản Đa công ty Tập đoàn Nam Thắng
            </p>
          </div>

          {error && (
            <AlertBanner variant="danger" title="Không thể đăng nhập">
              {error}
            </AlertBanner>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                Tên tài khoản / Email <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="nt-input pl-9"
                  placeholder="Nhập tên tài khoản hoặc email..."
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                Mật khẩu <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="nt-input pl-9"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={submitting}
              className="w-full"
            >
              {submitting ? 'Đang xác thực tài khoản...' : 'Đăng nhập hệ thống'}
            </Button>
          </form>

          <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
            <span>Tài khoản được cấp phát &amp; phân quyền bởi Quản trị viên Tập đoàn</span>
          </div>
        </div>
      </div>
    </div>
  );
}
