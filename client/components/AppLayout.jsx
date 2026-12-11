import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FilePlus2,
  FileCheck2,
  Clock,
  Building2,
  FolderTree,
  UserCheck,
  UserCog,
  LogOut,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Menu,
  X,
  Bell,
  Shield,
  Check,
  Search,
  FileSignature,
  KeyRound,
  ArrowRightLeft,
  RotateCcw,
  Cloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api';
import { ROLE_LABELS, ROLE_COLORS, STATUS_CONFIG } from '../constants';
import BrandLogo from './ui/BrandLogo';
import ModalShell from './ui/ModalShell';
import Button from './ui/Button';
import AlertBanner from './ui/AlertBanner';

export default function AppLayout({ children }) {
  const {
    user,
    metadata,
    activeCompanyId,
    setActiveCompanyId,
    changePassword,
    canSwitchUsers,
    switchUserAccount,
    logout,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('nt_eoffice_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState({});

  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [actionDocs, setActionDocs] = useState([]);
  const [counts, setCounts] = useState({
    actionRequired: 0,
    inProgress: 0,
    published: 0,
    total: 0,
  });

  // Admin Account Switcher state
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switchSearch, setSwitchSearch] = useState('');
  const [switchableUsers, setSwitchableUsers] = useState([]);
  const [switchingUserId, setSwitchingUserId] = useState(null);

  // Change Password Modal (đồng bộ Navbar của AppNhanSu)
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);

  const companyRef = useRef(null);
  const notifRef = useRef(null);
  const switcherRef = useRef(null);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('nt_eoffice_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (!user || user.role === 'VIEWER') {
      setActionDocs([]);
      return;
    }
    apiFetch('/api/documents?tab=inbox')
      .then((res) => {
        setActionDocs(res.documents || []);
        if (res.counts) setCounts(res.counts);
      })
      .catch(() => {});
  }, [user, location.pathname]);

  useEffect(() => {
    if (!canSwitchUsers) {
      setSwitchableUsers([]);
      return;
    }
    apiFetch('/api/admin/switchable-users')
      .then((res) => setSwitchableUsers(res.users || []))
      .catch(() => {});
  }, [canSwitchUsers, user?.id, switcherOpen]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (companyRef.current && !companyRef.current.contains(e.target)) {
        setCompanyDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (switcherRef.current && !switcherRef.current.contains(e.target)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleQuickSwitchUser = async (targetUserId) => {
    if (!targetUserId || Number(targetUserId) === Number(user?.id) || switchingUserId) {
      setSwitcherOpen(false);
      return;
    }
    setSwitchingUserId(targetUserId);
    try {
      const switchedUser = await switchUserAccount(targetUserId);
      setSwitcherOpen(false);
      setSwitchSearch('');
      if (location.pathname === '/profile' && switchedUser?.role === 'VIEWER') {
        navigate('/');
      } else if (
        location.pathname === '/create' &&
        switchedUser?.role !== 'HR' &&
        switchedUser?.role !== 'CORP_CLERK' &&
        switchedUser?.role !== 'ADMIN'
      ) {
        navigate('/');
      } else if (
        (location.pathname === '/users' ||
          location.pathname === '/admin/gdrive' ||
          location.pathname === '/companies' ||
          location.pathname === '/doc-types') &&
        switchedUser?.role !== 'ADMIN'
      ) {
        navigate('/');
      }
    } catch (err) {
      window.alert(err.message || 'Không thể chuyển đổi tài khoản.');
    } finally {
      setSwitchingUserId(null);
    }
  };

  const filteredSwitchUsers = switchableUsers.filter((u) => {
    const kw = switchSearch.trim().toLowerCase();
    if (!kw) return true;
    const compStr = u.can_all_companies
      ? 'all toan tap doan'
      : (u.companies || []).map((c) => `${c.code} ${c.name}`).join(' ');
    return (
      (u.full_name || '').toLowerCase().includes(kw) ||
      (u.username || '').toLowerCase().includes(kw) ||
      (u.position_title || '').toLowerCase().includes(kw) ||
      (ROLE_LABELS[u.role] || '').toLowerCase().includes(kw) ||
      compStr.toLowerCase().includes(kw)
    );
  });

  const openPasswordModal = () => {
    setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setPwdError('');
    setPwdSuccess('');
    setShowPasswordModal(true);
  };

  const handlePasswordSubmit = async (e) => {
    if (e) e.preventDefault();
    setPwdError('');
    setPwdSuccess('');
    if (!pwdForm.currentPassword || !pwdForm.newPassword) {
      setPwdError('Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.');
      return;
    }
    if (pwdForm.newPassword.length < 4) {
      setPwdError('Mật khẩu mới phải có ít nhất 4 ký tự.');
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }
    setChangingPwd(true);
    try {
      await changePassword(pwdForm.currentPassword, pwdForm.newPassword, pwdForm.confirmPassword);
      setPwdSuccess('Đổi mật khẩu thành công!');
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => {
        setShowPasswordModal(false);
        setPwdSuccess('');
      }, 1100);
    } catch (err) {
      setPwdError(err.message);
    } finally {
      setChangingPwd(false);
    }
  };

  const isViewer = user?.role === 'VIEWER';

  const navGroups = isViewer
    ? [
        {
          id: 'viewer_docs',
          label: 'Tra cứu Văn bản Ban hành',
          items: [
            {
              name: 'Văn bản đã ban hành',
              subtitle: 'Tra cứu & tải PDF văn bản chính thức',
              to: '/',
              exact: true,
              icon: FileCheck2,
            },
          ],
        },
      ]
    : [
        {
          id: 'documents',
          label: 'Tổng quan & Văn bản',
      items: [
        {
          name: 'Danh sách Văn bản',
          subtitle: 'Quản lý, tra cứu & theo dõi ban hành',
          to: '/',
          exact: true,
          icon: LayoutDashboard,
        },
        {
          name: 'Cần tôi ký / Xử lý',
          subtitle: 'Văn bản chờ ký hoặc trả về sửa',
          to: '/?tab=inbox',
          matchTab: 'inbox',
          icon: FileSignature,
          badge: counts.actionRequired > 0 ? counts.actionRequired : null,
        },
        {
          name: 'Đang luân chuyển ký',
          subtitle: 'Hồ sơ đang trình các cấp lãnh đạo',
          to: '/?tab=in_progress',
          matchTab: 'in_progress',
          icon: Clock,
        },
        {
          name: 'Văn bản đã ban hành',
          subtitle: 'Văn bản có hiệu lực chính thức',
          to: '/?tab=published',
          matchTab: 'published',
          icon: FileCheck2,
        },
      ],
    },
    ...(user?.role === 'HR' || user?.role === 'CORP_CLERK' || user?.role === 'ADMIN'
      ? [
          {
            id: 'issuance',
            label: 'Khởi tạo & Trình ký',
            items: [
              {
                name: 'Tạo & Trình Văn bản mới',
                subtitle: 'Cấp số tự động & trình lãnh đạo',
                to: '/create',
                icon: FilePlus2,
              },
            ],
          },
        ]
      : []),
    {
      id: 'system',
      label: user?.role === 'ADMIN' ? 'Tổ chức & Phân quyền' : 'Tài khoản Cá nhân',
      items: [
        ...(user?.role === 'ADMIN'
          ? [
              {
                name: 'Tài khoản & Phân quyền',
                subtitle: 'Cấp tài khoản & gán đa công ty',
                to: '/users',
                icon: UserCog,
              },
              {
                name: 'Quản lý Công ty / Chi nhánh',
                subtitle: 'Đơn vị pháp nhân & chi nhánh Tập đoàn',
                to: '/companies',
                icon: Building2,
              },
              {
                name: 'Danh mục Loại Văn bản',
                subtitle: 'Mã loại Công văn, Thông báo, Quyết định',
                to: '/doc-types',
                icon: FolderTree,
              },
              {
                name: 'Lưu trữ Google Drive',
                subtitle: 'Đồng bộ PDF & Chữ ký số lên Drive',
                to: '/admin/gdrive',
                icon: Cloud,
              },
            ]
          : []),
        {
          name: 'Hồ sơ & Chữ ký số',
          subtitle: 'Mẫu chữ ký cá nhân & bảo mật',
          to: '/profile',
          icon: UserCheck,
        },
      ],
    },
  ];

  const searchParams = new URLSearchParams(location.search);
  const currentTabParam = searchParams.get('tab');

  const isItemActive = (item) => {
    if (item.matchTab) {
      return location.pathname === '/' && currentTabParam === item.matchTab;
    }
    if (item.exact) {
      return location.pathname === '/' && !currentTabParam;
    }
    return location.pathname.startsWith(item.to);
  };

  const allNavItems = navGroups.flatMap((g) => g.items);
  const currentModule =
    allNavItems.find(isItemActive) ||
    (location.pathname.startsWith('/documents/')
      ? {
          name: 'Chi tiết & Trình ký Văn bản PDF',
          subtitle: 'Xem nội dung, kéo thả chữ ký số và phê duyệt ban hành',
        }
      : allNavItems[0]);

  // Scope company selector strictly to user's allowed companies
  const allowedCompanies = user?.can_all_companies
    ? metadata.companies || []
    : user?.managed_companies || [];

  const allowAllOption = Boolean(user?.can_all_companies || allowedCompanies.length > 1);

  const activeCompanyObj =
    activeCompanyId === 'ALL'
      ? null
      : allowedCompanies.find((c) => String(c.id) === String(activeCompanyId)) ||
        (metadata.companies || []).find((c) => String(c.id) === String(activeCompanyId));

  const filteredCompanies = allowedCompanies.filter((c) => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
  });

  const toggleGroup = (gid) => {
    setCollapsedGroups((prev) => ({ ...prev, [gid]: !prev[gid] }));
  };

  const renderSidebarContent = (isCollapsedView, isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0] select-none">
      <div
        className={`h-16 shrink-0 border-b border-[#E2E8F0] flex items-center ${
          isCollapsedView ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <BrandLogo
          appName="Ban Hành Văn Bản"
          collapsed={isCollapsedView}
          size="md"
          onClick={isMobileDrawer ? () => setMobileOpen(false) : undefined}
        />
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng menu"
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-3 px-2.5">
        <nav className={isCollapsedView ? 'space-y-1.5' : 'space-y-3'} aria-label="Điều hướng chính">
          {navGroups.map((group, groupIdx) => {
            const hasActive = group.items.some(isItemActive);
            const isGroupCollapsed =
              !isCollapsedView && Boolean(collapsedGroups[group.id]) && !hasActive;

            return (
              <div
                key={group.id}
                className={
                  groupIdx > 0
                    ? isCollapsedView
                      ? 'pt-1.5 border-t border-[#E2E8F0]'
                      : 'pt-2.5 border-t border-[#F1F5F9]'
                    : ''
                }
              >
                {!isCollapsedView && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1 mb-1 rounded-md text-[11px] font-bold text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <span className="truncate">{group.label}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
                    )}
                  </button>
                )}

                {!isGroupCollapsed && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isItemActive(item);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={isMobileDrawer ? () => setMobileOpen(false) : undefined}
                          title={isCollapsedView ? `${item.name} — ${item.subtitle}` : undefined}
                          className={`group relative flex items-center rounded-lg transition-colors ${
                            isCollapsedView
                              ? 'justify-center h-10 w-11 mx-auto px-0'
                              : 'px-3 py-2 gap-3'
                          } ${
                            active
                              ? 'bg-[#8BC34A] text-[#0F1F0E] font-semibold border border-[#7CB342] shadow-2xs'
                              : 'text-[#1F2937] hover:bg-[#F1F8E9] hover:text-[#0F1F0E] border border-transparent font-medium'
                          }`}
                        >
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                              active
                                ? 'text-[#0F1F0E]'
                                : 'text-[#475569] group-hover:text-[#2E7D32]'
                            }`}
                          />
                          {!isCollapsedView && (
                            <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                              <span className="text-[13px] leading-tight truncate">{item.name}</span>
                              {item.badge && (
                                <span className="bg-[#DC2626] text-white text-[10px] font-mono font-bold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center shrink-0">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                          )}
                          {isCollapsedView && item.badge && (
                            <span className="absolute -top-1 -right-1 bg-[#DC2626] text-white text-[9px] font-mono font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                              {item.badge}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="p-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] shrink-0 space-y-2">
        {user?.impersonated_by_admin && user?.impersonator_id && (
          <button
            type="button"
            disabled={Boolean(switchingUserId)}
            onClick={() => handleQuickSwitchUser(user.impersonator_id)}
            title="Quay trở về tài khoản Quản trị hệ thống (admin)"
            className={`w-full h-9 rounded-md border border-[#7CB342] bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-60 ${
              isCollapsedView ? 'justify-center px-0' : 'justify-center px-3'
            }`}
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            {!isCollapsedView && <span>Quay về Admin</span>}
          </button>
        )}
        {!isMobileDrawer ? (
          <button
            type="button"
            onClick={toggleSidebarCollapse}
            title={isCollapsedView ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            className={`w-full h-9 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#1F2937] text-xs font-medium flex items-center transition-colors cursor-pointer ${
              isCollapsedView ? 'justify-center px-0' : 'justify-between px-3'
            }`}
          >
            {!isCollapsedView && <span>Thu gọn menu</span>}
            {isCollapsedView ? (
              <ChevronsRight className="w-4 h-4 text-[#475569]" />
            ) : (
              <ChevronsLeft className="w-4 h-4 text-[#475569]" />
            )}
          </button>
        ) : (
          <div className="space-y-2">
            <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
              <div className="text-xs font-bold text-[#0F172A] truncate">{user?.full_name}</div>
              <div className="text-[11px] text-[#2E7D32] font-semibold truncate">
                {user?.position_title || ROLE_LABELS[user?.role]}
              </div>
            </div>
            <div className={isViewer ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-1.5'}>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    openPasswordModal();
                  }}
                  className="h-9 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#1F2937] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#2E7D32]" />
                  <span>Đổi MK</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                  navigate('/login');
                }}
                className="h-9 rounded-md border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen z-30 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] h-full">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 bg-white border-b border-[#E2E8F0] sticky top-0 z-30 shrink-0">
          <div className="w-full h-full px-2.5 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Mở menu điều hướng"
                className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h2 className="text-[14px] sm:text-base font-bold text-[#0F172A] leading-tight truncate">
                  {currentModule?.name || 'Ban Hành Văn Bản'}
                </h2>
                <p className="text-xs text-[#64748B] truncate hidden sm:block">
                  {currentModule?.subtitle ||
                    'Hệ thống Ban hành & Ký số Văn bản Đa công ty — Tập đoàn Nam Thắng'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
              {/* Active Company Selector */}
              <div className="relative" ref={companyRef}>
                <button
                  type="button"
                  onClick={() => setCompanyDropdownOpen((v) => !v)}
                  title={activeCompanyObj ? `${activeCompanyObj.name} (${activeCompanyObj.code})` : ''}
                  className={`h-9 flex items-center gap-1 sm:gap-2 bg-[#F1F8E9] border hover:bg-[#DCEDC8]/60 px-2 sm:px-3 rounded-md text-xs sm:text-sm font-semibold text-[#0F1F0E] transition cursor-pointer max-w-[130px] sm:max-w-[340px] lg:max-w-[480px] xl:max-w-none ${
                    companyDropdownOpen
                      ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30'
                      : 'border-[#C5E1A5]'
                  }`}
                >
                  <div className="w-5 h-5 rounded bg-[#2E7D32] text-white flex items-center justify-center shrink-0">
                    <Building2 className="w-3.5 h-3.5" />
                  </div>
                  <span className="sm:hidden truncate whitespace-nowrap font-bold text-[#0F172A]">
                    {activeCompanyObj
                      ? activeCompanyObj.code
                      : user?.can_all_companies
                      ? 'Toàn TĐ'
                      : `Tất cả (${allowedCompanies.length})`}
                  </span>
                  <span className="hidden sm:inline truncate whitespace-nowrap font-bold text-[#0F172A]">
                    {activeCompanyObj
                      ? activeCompanyObj.name
                      : user?.can_all_companies
                      ? 'Toàn Tập Đoàn Nam Thắng'
                      : allowedCompanies.length > 0
                      ? `Tất cả đơn vị phụ trách (${allowedCompanies.length})`
                      : 'Chưa khai báo công ty'}
                  </span>
                  {activeCompanyObj && (
                    <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shrink-0">
                      {activeCompanyObj.code}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#2E7D32] transition-transform shrink-0 ${
                      companyDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {companyDropdownOpen && (
                  <div className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[500px] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] overflow-hidden z-50">
                    <div className="h-[3px] w-full bg-[#8BC34A]" />
                    <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between bg-[#F8FAFC]">
                      <div>
                        <div className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                          Chuyển Công ty / Chi nhánh làm việc
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          Các đơn vị bạn được phân quyền quản lý
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-bold bg-[#F1F8E9] text-[#2E7D32] px-2 py-0.5 rounded-md border border-[#C5E1A5]">
                        {allowedCompanies.length} đơn vị
                      </span>
                    </div>

                    {allowedCompanies.length > 3 && (
                      <div className="p-2 bg-[#F8FAFC] border-b border-[#E2E8F0]">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#64748B]" />
                          <input
                            type="text"
                            placeholder="Tìm kiếm mã hoặc tên công ty..."
                            value={companySearch}
                            onChange={(e) => setCompanySearch(e.target.value)}
                            className="w-full h-8 pl-8 pr-3 border border-[#CBD5E1] bg-white rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#8BC34A] focus:ring-2 focus:ring-[#8BC34A]/25"
                          />
                        </div>
                      </div>
                    )}

                    <div className="max-h-80 overflow-y-auto p-2 space-y-1.5">
                      {allowAllOption && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCompanyId('ALL');
                            setCompanyDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between transition cursor-pointer ${
                            activeCompanyId === 'ALL'
                              ? 'bg-[#F1F8E9] border-[#8BC34A] font-bold text-[#0F1F0E]'
                              : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0] text-[#1F2937]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-9 h-7 rounded-md flex items-center justify-center shrink-0 font-mono text-[10px] font-bold border ${
                                activeCompanyId === 'ALL'
                                  ? 'bg-[#2E7D32] text-white border-[#1B5E20]'
                                  : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                              }`}
                            >
                              ALL
                            </div>
                            <div>
                              <div className="text-xs font-bold text-[#0F172A]">
                                {user?.can_all_companies
                                  ? 'TẤT CẢ ĐƠN VỊ — TOÀN TẬP ĐOÀN'
                                  : `TẤT CẢ ĐƠN VỊ PHỤ TRÁCH (${allowedCompanies.length})`}
                              </div>
                              <div className="text-[11px] font-mono text-[#2E7D32]">
                                Xem gộp toàn bộ văn bản các công ty được phân quyền
                              </div>
                            </div>
                          </div>
                          {activeCompanyId === 'ALL' && (
                            <Check className="w-4 h-4 text-[#2E7D32] shrink-0" />
                          )}
                        </button>
                      )}

                      {filteredCompanies.length === 0 ? (
                        <div className="p-4 text-center text-xs text-[#64748B]">
                          {user?.role === 'ADMIN'
                            ? 'Chưa có công ty nào — Hãy vào mục "Quản lý Công ty / Chi nhánh" để thêm công ty.'
                            : 'Chưa có công ty phù hợp.'}
                        </div>
                      ) : (
                        filteredCompanies.map((comp) => {
                          const selected = String(comp.id) === String(activeCompanyId);
                          return (
                            <button
                              key={comp.id}
                              type="button"
                              onClick={() => {
                                setActiveCompanyId(String(comp.id));
                                setCompanyDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between transition cursor-pointer ${
                                selected
                                  ? 'bg-[#F1F8E9]/80 border-[#8BC34A] font-bold text-[#0F1F0E]'
                                  : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0] text-[#1F2937]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                <div
                                  className={`w-9 h-7 rounded-md flex items-center justify-center shrink-0 font-mono text-[10px] font-bold border ${
                                    selected
                                      ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]'
                                      : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                                  }`}
                                >
                                  {comp.code}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs leading-snug">{comp.name}</div>
                                  {comp.address && (
                                    <div className="truncate text-[11px] text-[#64748B]">
                                      {comp.address}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {selected && <Check className="w-4 h-4 text-[#2E7D32] shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Notification Bell (hidden for read-only VIEWER) */}
              {!isViewer && (
                <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="h-9 w-9 flex items-center justify-center text-[#475569] hover:text-[#0F172A] rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] relative transition cursor-pointer"
                  title="Thông báo trình ký & nhắc việc"
                >
                  <Bell className="w-4 h-4" />
                  {counts.actionRequired > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex min-w-[18px] h-[18px] px-1 items-center justify-center rounded-full bg-[#DC2626] text-[10px] font-mono font-bold text-white shadow-xs ring-2 ring-white leading-none">
                      {counts.actionRequired > 99 ? '99+' : counts.actionRequired}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[400px] rounded-xl bg-white shadow-2xl border border-[#E2E8F0] z-50 overflow-hidden">
                    <div className="h-[3px] w-full bg-[#8BC34A]" />
                    <div className="p-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        <Bell className="w-4 h-4 text-[#2E7D32]" />
                        <span className="font-bold text-sm text-[#0F172A]">
                          Văn bản chờ bạn xử lý
                        </span>
                      </div>
                      <span className="text-[11px] font-mono bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2 py-0.5 rounded-md font-bold">
                        {counts.actionRequired} văn bản
                      </span>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-[#F1F5F9] text-xs">
                      {actionDocs.length === 0 ? (
                        <div className="p-6 text-center text-[#64748B]">
                          <Check className="w-6 h-6 text-[#2E7D32] mx-auto mb-1" />
                          <p>Không có văn bản nào tồn đọng chờ xử lý.</p>
                        </div>
                      ) : (
                        actionDocs.map((d) => {
                          const st = STATUS_CONFIG[d.status] || STATUS_CONFIG.DRAFT;
                          return (
                            <Link
                              key={d.id}
                              to={`/documents/${d.id}`}
                              onClick={() => setNotifOpen(false)}
                              className="p-3.5 block hover:bg-[#F1F8E9]/60 transition"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-[#2E7D32]">
                                  {d.doc_number}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${st.badgeClass}`}
                                >
                                  {st.label}
                                </span>
                              </div>
                              <div className="font-semibold text-[#0F172A] mt-1 truncate">
                                {d.title}
                              </div>
                              <div className="text-[11px] text-[#64748B] mt-0.5">
                                Đơn vị: {d.company_code} • Người lập: {d.creator_name}
                              </div>
                            </Link>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}

              {/* Admin Quick Account Switcher */}
              {canSwitchUsers && (
                <div className="relative" ref={switcherRef}>
                  <div className="flex items-center gap-1.5">
                    {user?.impersonated_by_admin && user?.impersonator_id && (
                      <button
                        type="button"
                        disabled={Boolean(switchingUserId)}
                        onClick={() => handleQuickSwitchUser(user.impersonator_id)}
                        title={`Quay về tài khoản Quản trị (${user.impersonator_name || 'Admin'})`}
                        className="h-9 px-2 sm:px-2.5 flex items-center gap-1 rounded-md bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border border-[#7CB342] text-xs font-bold transition cursor-pointer disabled:opacity-60"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden xs:inline sm:inline whitespace-nowrap">Admin</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSwitcherOpen((v) => !v)}
                      title="Chuyển qua lại nhanh giữa các tài khoản người dùng (Quyền Admin)"
                      className={`h-9 px-2 sm:px-2.5 flex items-center gap-1 sm:gap-1.5 rounded-md border text-xs font-semibold transition cursor-pointer ${
                        user?.impersonated_by_admin
                          ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#F59E0B] text-[#92400E]'
                          : 'bg-[#F1F8E9] hover:bg-[#DCEDC8] border-[#C5E1A5] text-[#1B5E20]'
                      }`}
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline whitespace-nowrap">Chuyển TK</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
                    </button>
                  </div>

                  {switcherOpen && (
                    <div className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[410px] rounded-xl bg-white shadow-2xl border border-[#E2E8F0] z-50 overflow-hidden">
                      <div className="h-[3px] w-full bg-[#8BC34A]" />
                      <div className="p-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <ArrowRightLeft className="w-4 h-4 text-[#2E7D32] shrink-0" />
                            <span className="font-bold text-sm text-[#0F172A] truncate">
                              Chuyển đổi tài khoản User
                            </span>
                          </div>
                          <span className="text-[11px] font-mono bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2 py-0.5 rounded-md font-bold shrink-0">
                            {switchableUsers.length} tài khoản
                          </span>
                        </div>

                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={switchSearch}
                            onChange={(e) => setSwitchSearch(e.target.value)}
                            placeholder="Tìm họ tên, username, chức danh, mã công ty..."
                            className="w-full h-8 pl-8 pr-3 text-xs rounded-md border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#2E7D32]"
                          />
                        </div>
                      </div>

                      <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                        {filteredSwitchUsers.length === 0 ? (
                          <div className="p-5 text-center text-xs text-[#64748B]">
                            Không tìm thấy tài khoản phù hợp.
                          </div>
                        ) : (
                          filteredSwitchUsers.map((u) => {
                            const isCurrent = Number(u.id) === Number(user?.id);
                            const isSwitching = Number(switchingUserId) === Number(u.id);
                            const compCodes = u.can_all_companies
                              ? 'ALL'
                              : (u.companies || []).map((c) => c.code).join(', ') || 'Chưa gán';
                            return (
                              <button
                                key={u.id}
                                type="button"
                                disabled={Boolean(switchingUserId)}
                                onClick={() => handleQuickSwitchUser(u.id)}
                                className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2.5 transition cursor-pointer disabled:opacity-60 ${
                                  isCurrent
                                    ? 'bg-[#F1F8E9] border-[#8BC34A]'
                                    : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-[#0F172A] truncate">
                                      {u.full_name}
                                    </span>
                                    <span className="font-mono text-[11px] text-[#64748B]">
                                      @{u.username}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                        ROLE_COLORS[u.role] ||
                                        'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                                      }`}
                                    >
                                      {ROLE_LABELS[u.role] || u.role}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#475569] mt-0.5 flex items-center gap-1.5 flex-wrap">
                                    <span className="truncate">
                                      {u.position_title || ROLE_LABELS[u.role]}
                                    </span>
                                    <span className="text-[#CBD5E1]">•</span>
                                    <span className="font-mono font-semibold text-[#2E7D32]">
                                      [{compCodes}]
                                    </span>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {isCurrent ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2E7D32] text-white text-[10px] font-semibold">
                                      <Check className="w-3 h-3" />
                                      Đang dùng
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#CBD5E1] bg-[#F8FAFC] text-[#1F2937] text-[11px] font-semibold">
                                      <ArrowRightLeft className="w-3 h-3 text-[#2E7D32]" />
                                      {isSwitching ? 'Đang vào...' : 'Vào'}
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* User Profile + Change Password + Logout */}
              <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2.5 border-l border-[#E2E8F0]">
                {isViewer ? (
                  <div className="hidden md:flex items-center gap-2">
                    <div className="text-right">
                      <div className="text-xs font-bold text-[#0F172A] leading-tight">
                        {user?.full_name}
                      </div>
                      <div className="text-[11px] text-[#475569] font-semibold flex items-center justify-end gap-1 mt-0.5">
                        <Shield className="w-3 h-3 text-[#64748B]" />
                        {user?.position_title || ROLE_LABELS[user?.role]}
                      </div>
                    </div>
                  </div>
                ) : (
                  <Link
                    to="/profile"
                    title="Bấm để xem hồ sơ & cập nhật chữ ký số"
                    className="hidden md:flex items-center gap-2 hover:opacity-85 transition"
                  >
                    {user?.signature_image && (
                      <img
                        src={user.signature_image}
                        alt="Chữ ký"
                        className="hidden xl:block h-8 w-14 rounded border border-[#CBD5E1] bg-white object-contain p-0.5"
                      />
                    )}
                    <div className="text-right">
                      <div className="text-xs font-bold text-[#0F172A] leading-tight">
                        {user?.full_name}
                      </div>
                      <div className="text-[11px] text-[#2E7D32] font-semibold flex items-center justify-end gap-1 mt-0.5">
                        <Shield className="w-3 h-3 text-[#2E7D32]" />
                        {user?.position_title || ROLE_LABELS[user?.role]}
                      </div>
                    </div>
                  </Link>
                )}

                {!isViewer && (
                  <button
                    type="button"
                    onClick={openPasswordModal}
                    title="Đổi mật khẩu tài khoản"
                    className="hidden sm:flex h-9 px-2 sm:px-2.5 items-center justify-center gap-1.5 text-xs font-semibold text-[#1F2937] hover:text-[#2E7D32] rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F8E9] hover:border-[#C5E1A5] transition cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                    <span className="hidden xl:inline whitespace-nowrap">Đổi mật khẩu</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/login');
                  }}
                  title="Đăng xuất"
                  className="h-9 w-9 flex items-center justify-center text-[#475569] hover:text-[#DC2626] rounded-md border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] transition cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </header>

        {user?.impersonated_by_admin && (
          <div className="bg-[#FEFCE8] border-b border-[#FDE047] px-3 sm:px-5 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#713F12] min-w-0">
              <ArrowRightLeft className="w-4 h-4 text-[#CA8A04] shrink-0" />
              <span className="truncate">
                Chế độ Admin chuyển tài khoản: Đang thao tác dưới quyền{' '}
                <strong className="text-[#0F172A]">{user.full_name}</strong>{' '}
                <span className="font-mono text-[11px]">(@{user.username})</span> —{' '}
                <span className="font-semibold">
                  {user.position_title || ROLE_LABELS[user.role]}
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSwitcherOpen(true)}
                className="px-2.5 py-1 rounded border border-[#EAB308] bg-white hover:bg-[#FEF9C3] text-[#713F12] font-semibold transition cursor-pointer"
              >
                Chọn User khác
              </button>
              {user.impersonator_id && (
                <button
                  type="button"
                  disabled={Boolean(switchingUserId)}
                  onClick={() => handleQuickSwitchUser(user.impersonator_id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border border-[#7CB342] font-bold transition cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Quay về Admin ({user.impersonator_username || 'admin'})
                </button>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0 w-full px-3 sm:px-5 lg:px-6 pt-3 sm:pt-5 pb-20 lg:pb-5 overflow-y-auto">
          {children}
        </main>

        {/* Mobile Bottom Quick-Navigation Bar */}
        <nav
          aria-label="Điều hướng nhanh trên điện thoại"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-[#E2E8F0] pb-[env(safe-area-inset-bottom,0px)]"
        >
          {isViewer ? (
            <div className="grid grid-cols-2 h-14">
              <Link
                to="/"
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                  location.pathname === '/' ? 'text-[#2E7D32] font-bold' : 'text-[#64748B]'
                }`}
              >
                <FileCheck2 className="w-4 h-4" />
                <span>Văn bản ban hành</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#64748B] hover:text-[#DC2626] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-4 h-14">
            <Link
              to="/"
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                location.pathname === '/' && !currentTabParam
                  ? 'text-[#2E7D32] font-bold'
                  : 'text-[#64748B]'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Danh sách</span>
            </Link>

            <Link
              to="/?tab=inbox"
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                location.pathname === '/' && currentTabParam === 'inbox'
                  ? 'text-[#2E7D32] font-bold'
                  : 'text-[#64748B]'
              }`}
            >
              <div className="relative">
                <FileSignature className="w-4 h-4" />
                {counts.actionRequired > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 flex min-w-[16px] h-[16px] px-1 items-center justify-center rounded-full bg-[#DC2626] text-[9px] font-mono font-bold text-white leading-none">
                    {counts.actionRequired > 99 ? '99+' : counts.actionRequired}
                  </span>
                )}
              </div>
              <span>Cần xử lý</span>
            </Link>

            {user?.role === 'HR' || user?.role === 'CORP_CLERK' || user?.role === 'ADMIN' ? (
              <Link
                to="/create"
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                  location.pathname.startsWith('/create')
                    ? 'text-[#2E7D32] font-bold'
                    : 'text-[#64748B]'
                }`}
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Tạo mới</span>
              </Link>
            ) : (
              <Link
                to="/?tab=published"
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                  location.pathname === '/' && currentTabParam === 'published'
                    ? 'text-[#2E7D32] font-bold'
                    : 'text-[#64748B]'
                }`}
              >
                <FileCheck2 className="w-4 h-4" />
                <span>Đã ban hành</span>
              </Link>
            )}

            <Link
              to="/profile"
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                location.pathname.startsWith('/profile')
                  ? 'text-[#2E7D32] font-bold'
                  : 'text-[#64748B]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Chữ ký số</span>
            </Link>
          </div>
          )}
        </nav>
      </div>

      {/* Change Password ModalShell (đồng bộ AppNhanSu) */}
      <ModalShell
        open={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        icon={KeyRound}
        title="Đổi mật khẩu tài khoản"
        subtitle={
          user
            ? `${user.full_name} (${user.username})`
            : 'Cập nhật mật khẩu bảo mật cho tài khoản của bạn'
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowPasswordModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={changingPwd} onClick={handlePasswordSubmit}>
              Lưu mật khẩu mới
            </Button>
          </>
        }
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4 text-xs">
          {pwdError && <AlertBanner variant="danger">{pwdError}</AlertBanner>}
          {pwdSuccess && <AlertBanner variant="success">{pwdSuccess}</AlertBanner>}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mật khẩu hiện tại <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              placeholder="Nhập mật khẩu đang sử dụng"
              className="nt-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mật khẩu mới <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={4}
              autoComplete="new-password"
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              placeholder="Nhập mật khẩu mới"
              className="nt-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Xác nhận mật khẩu mới <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={4}
              autoComplete="new-password"
              value={pwdForm.confirmPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
              placeholder="Nhập lại mật khẩu mới"
              className="nt-input"
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
