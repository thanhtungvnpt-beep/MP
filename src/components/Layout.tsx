import React, { useState } from 'react';
import {
  LayoutDashboard,
  CalendarRange,
  ArrowLeftRight,
  ClipboardEdit,
  CheckSquare,
  BarChart3,
  FolderCog,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Bell,
  HelpCircle,
  Menu,
  X,
  LogIn,
  CheckCircle2,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import type {
  DemoAccount,
  PublicUser,
  ReportingCycle,
  ScreenId,
  Vendor,
  WorkforceWeekly,
} from '../types/workforce';

interface LayoutProps {
  currentScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  currentUser: PublicUser;
  demoAccounts: DemoAccount[];
  onSwitchAccount: (userId: string) => Promise<void>;
  onLoginWithPassword: (username: string, password: string) => Promise<void>;
  vendors: Vendor[];
  cycles: ReportingCycle[];
  selectedWeek: string;
  onSelectWeek: (week: string) => void;
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  selectedVendorId: string;
  onSelectVendorId: (vendorId: string) => void;
  workforceWeekly: WorkforceWeekly[];
  children: React.ReactNode;
}

export function Layout({
  currentScreen,
  onNavigate,
  currentUser,
  demoAccounts,
  onSwitchAccount,
  onLoginWithPassword,
  vendors,
  cycles,
  selectedWeek,
  onSelectWeek,
  selectedMonth,
  onSelectMonth,
  selectedVendorId,
  onSelectVendorId,
  workforceWeekly,
  children,
}: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  const isVendorRole = currentUser.roleCode === 'VENDOR';
  const activeVendors = vendors.filter((v) => v.status === 'active');

  const pendingApprovals = workforceWeekly.filter((w) => w.status === 'submitted');
  const rejectedItems = workforceWeekly.filter((w) => w.status === 'rejected');
  const currentCycle = cycles.find((c) => c.weekCode === selectedWeek) ?? cycles[cycles.length - 1];

  const weekWeeklyRows = workforceWeekly.filter((w) => w.weekCode === selectedWeek);
  const submittedCount = weekWeeklyRows.filter((w) => w.status === 'submitted' || w.status === 'approved').length;
  const approvedCount = weekWeeklyRows.filter((w) => w.status === 'approved').length;

  const months = Array.from(new Set(cycles.map((c) => c.month))).sort();

  const handleCyclePrev = () => {
    const idx = cycles.findIndex((c) => c.weekCode === selectedWeek);
    if (idx > 0) onSelectWeek(cycles[idx - 1].weekCode);
  };
  const handleCycleNext = () => {
    const idx = cycles.findIndex((c) => c.weekCode === selectedWeek);
    if (idx >= 0 && idx < cycles.length - 1) onSelectWeek(cycles[idx + 1].weekCode);
  };

  const canAccessScreen = (screen: ScreenId): boolean => {
    if (currentUser.roleCode === 'ADMIN') return true;
    if (currentUser.roleCode === 'PLANNER') {
      return !['master_vendors', 'master_positions', 'master_teams', 'master_cycles', 'settings_rbac'].includes(screen);
    }
    if (currentUser.roleCode === 'VENDOR') {
      return ['dashboard', 'planning', 'changes', 'declaration'].includes(screen);
    }
    if (currentUser.roleCode === 'VIEWER') {
      return ['dashboard', 'reports'].includes(screen);
    }
    return false;
  };

  const navItems: Array<{
    id: ScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Trang chủ', icon: LayoutDashboard },
    { id: 'planning', label: 'Kế hoạch nhân lực', icon: CalendarRange },
    { id: 'changes', label: 'Biến động nhân sự', icon: ArrowLeftRight },
    { id: 'declaration', label: 'Khai báo nhân lực', icon: ClipboardEdit },
    {
      id: 'approval',
      label: 'Xác nhận (Planner)',
      icon: CheckSquare,
      badge: pendingApprovals.length > 0 ? pendingApprovals.length : undefined,
    },
    { id: 'reports', label: 'Báo cáo & Phân tích', icon: BarChart3 },
  ];

  const masterSubItems: Array<{ id: ScreenId; label: string }> = [
    { id: 'master_vendors', label: 'Vendor' },
    { id: 'master_positions', label: 'Chức danh' },
    { id: 'master_teams', label: 'Nhóm / Team' },
    { id: 'master_cycles', label: 'Quy định & Chu kỳ' },
  ];

  const isMasterActive = masterSubItems.some((m) => m.id === currentScreen);

  const screenTitles: Record<ScreenId, string> = {
    dashboard: 'Trang chủ — Tổng quan nhân lực Vendor',
    planning: 'Kế hoạch nhân lực (4 tuần)',
    changes: 'Biến động nhân sự chi tiết',
    declaration: 'Khai báo nhân lực hàng tuần',
    approval: 'Xác nhận dữ liệu nhân lực (Planner)',
    reports: 'Trung tâm Báo cáo & Phân tích',
    master_vendors: 'Danh mục Admin — Quản lý Vendor',
    master_positions: 'Danh mục Admin — Chức danh',
    master_teams: 'Danh mục Admin — Nhóm / Team',
    master_cycles: 'Danh mục Admin — Quy định & Chu kỳ',
    settings_rbac: 'Cài đặt, Phân quyền & Nhật ký hệ thống',
  };

  const notifications = [
    ...pendingApprovals.map((w) => {
      const v = vendors.find((x) => x.id === w.vendorId);
      return {
        id: `n_${w.id}`,
        title: `${v?.name ?? w.vendorId} chờ Planner xác nhận (${w.weekCode})`,
        detail: `${w.closingHeadcount.toLocaleString('vi-VN')} nhân sự · Gửi bởi ${w.submittedBy || 'Vendor'}`,
        type: 'pending' as const,
        target: 'approval' as ScreenId,
      };
    }),
    ...rejectedItems.map((w) => {
      const v = vendors.find((x) => x.id === w.vendorId);
      return {
        id: `r_${w.id}`,
        title: `${v?.name ?? w.vendorId} cần khai báo lại (${w.weekCode})`,
        detail: w.rejectionReason || 'Planner yêu cầu rà soát lại số liệu',
        type: 'rejected' as const,
        target: 'declaration' as ScreenId,
      };
    }),
  ];

  const handlePasswordLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      await onLoginWithPassword(loginUsername, loginPassword);
      setLoginModalOpen(false);
      setLoginPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setLoginBusy(false);
    }
  };

  const workflowSteps = [
    { step: 'B1', label: 'Admin Setup', done: activeVendors.length >= 7, screen: 'master_vendors' as ScreenId },
    { step: 'B2', label: 'Vendor khai báo', done: submittedCount > 0, screen: 'declaration' as ScreenId },
    { step: 'B3', label: 'Gửi xác nhận', done: submittedCount >= activeVendors.length, screen: 'declaration' as ScreenId },
    { step: 'B4', label: 'Planner Review', done: approvedCount > 0, screen: 'approval' as ScreenId },
    { step: 'B5', label: 'Cập nhật CSDL', done: approvedCount === activeVendors.length, screen: 'approval' as ScreenId },
    { step: 'B6', label: 'Phân tích biến động', done: true, screen: 'dashboard' as ScreenId },
    { step: 'B7', label: 'Báo cáo tổng hợp', done: true, screen: 'reports' as ScreenId },
  ];

  return (
    <div className="min-h-screen bg-[#050b1a] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Fixed Left Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-64 bg-gradient-to-b from-[#07112a] via-[#060e24] to-[#040817] border-r border-cyan-500/25 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Block */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-cyan-500/20 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-3 text-left focus:outline-none"
          >
            <div className="w-9 h-9 rounded-full bg-cyan-500/10 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_14px_rgba(34,211,238,0.35)] shrink-0">
              <svg viewBox="0 0 36 36" className="w-6 h-6">
                <circle cx="18" cy="18" r="13" fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeDasharray="58 22" />
                <circle cx="18" cy="18" r="7" fill="none" stroke="#3b82f6" strokeWidth="2.2" />
                <circle cx="18" cy="18" r="2.5" fill="#67e8f9" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm tracking-wide text-white whitespace-nowrap">
                OOS / ETMS <span className="text-cyan-400">PRO</span>
              </div>
              <div className="text-[11px] text-cyan-200/70 truncate">Outsourcing Operation System</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            aria-label="Đóng menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const allowed = canAccessScreen(item.id);
            if (!allowed) return null;
            const Icon = item.icon;
            const active = currentScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent text-white border border-cyan-400/45 enterprise-glow-active'
                    : 'text-slate-300 hover:text-white hover:bg-cyan-500/10 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* Danh mục (Admin) Collapsible Group */}
          {canAccessScreen('master_vendors') && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setAdminOpen((v) => !v)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  isMasterActive
                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/35'
                    : 'text-slate-300 hover:text-white hover:bg-cyan-500/10 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <FolderCog className={`w-4 h-4 shrink-0 ${isMasterActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                  <span className="whitespace-nowrap">Danh mục (Admin)</span>
                </span>
                {adminOpen ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
              </button>
              {adminOpen && (
                <div className="mt-1 ml-4 pl-3 border-l border-cyan-500/25 space-y-1">
                  {masterSubItems.map((sub) => {
                    const active = currentScreen === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          onNavigate(sub.id);
                          setSidebarOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Cài đặt & Phân quyền */}
          {canAccessScreen('settings_rbac') && (
            <button
              type="button"
              onClick={() => {
                onNavigate('settings_rbac');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                currentScreen === 'settings_rbac'
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent text-white border border-cyan-400/45 enterprise-glow-active'
                  : 'text-slate-300 hover:text-white hover:bg-cyan-500/10 border border-transparent'
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${currentScreen === 'settings_rbac' ? 'text-cyan-300' : 'text-slate-400'}`}
              />
              <span className="truncate whitespace-nowrap">Cài đặt & Phân quyền</span>
            </button>
          )}
        </nav>

        {/* Subtle Factory Skyline Backdrop + Role Indicator */}
        <div className="relative p-3 border-t border-cyan-500/20 overflow-hidden shrink-0">
          <svg
            viewBox="0 0 240 64"
            className="absolute inset-x-0 bottom-0 w-full h-16 opacity-25 pointer-events-none"
            preserveAspectRatio="none"
          >
            <path
              d="M0 64 L0 42 L18 42 L18 28 L34 28 L34 45 L50 45 L50 18 L72 18 L72 38 L92 38 L92 22 L114 22 L114 48 L138 48 L138 14 L162 14 L162 34 L188 34 L188 26 L212 26 L212 40 L240 40 L240 64 Z"
              fill="url(#skylineGrad)"
            />
            <defs>
              <linearGradient id="skylineGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#050b1a" stopOpacity="0.1" />
              </linearGradient>
            </defs>
          </svg>
          <div className="relative z-10 text-xs">
            <div className="text-slate-400">Vai trò hiện tại</div>
            <div className="font-semibold text-cyan-300 truncate">{currentUser.roleName}</div>
            {currentUser.vendorName && (
              <div className="text-[11px] text-slate-300 mt-0.5 truncate">Đơn vị: {currentUser.vendorName}</div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Fixed Top Header */}
        <header className="no-print sticky top-0 z-30 h-16 bg-[#07122d]/95 backdrop-blur-md border-b border-cyan-500/25 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10"
              aria-label="Mở menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-display font-semibold text-white truncate">
                <span className="truncate">Hệ thống quản lý nhân lực Vendor</span>
                <span className="hidden xl:inline text-cyan-400/60">›</span>
                <span className="hidden xl:inline text-xs font-normal text-cyan-200/80 truncate">
                  {screenTitles[currentScreen]}
                </span>
              </div>
            </div>
          </div>

          {/* Right Global Filters & Actions */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Month Filter */}
            <select
              aria-label="Chọn tháng"
              value={selectedMonth}
              onChange={(e) => {
                const m = e.target.value;
                onSelectMonth(m);
                if (m !== 'ALL') {
                  const firstInMonth = cycles.find((c) => c.month === m);
                  if (firstInMonth) onSelectWeek(firstInMonth.weekCode);
                }
              }}
              className="hidden md:block bg-[#0b1b3f] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value="ALL">Tất cả tháng</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  Tháng {m.slice(5, 7)}/{m.slice(0, 4)}
                </option>
              ))}
            </select>

            {/* Week Selector with Prev/Next */}
            <div className="flex items-center bg-[#0b1b3f] border border-cyan-500/35 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={handleCyclePrev}
                className="px-1.5 py-1.5 text-cyan-300 hover:bg-cyan-500/15 transition-colors"
                title="Tuần trước"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                aria-label="Chọn tuần báo cáo"
                value={selectedWeek}
                onChange={(e) => onSelectWeek(e.target.value)}
                className="bg-transparent px-1.5 py-1.5 text-xs font-medium text-cyan-100 focus:outline-none cursor-pointer"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.weekCode} className="bg-[#081330] text-slate-100">
                    Tuần: {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCycleNext}
                className="px-1.5 py-1.5 text-cyan-300 hover:bg-cyan-500/15 transition-colors"
                title="Tuần kế tiếp"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Vendor Filter */}
            <select
              aria-label="Chọn Vendor"
              value={isVendorRole && currentUser.vendorId ? currentUser.vendorId : selectedVendorId}
              disabled={isVendorRole}
              onChange={(e) => onSelectVendorId(e.target.value)}
              className="hidden sm:block bg-[#0b1b3f] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 disabled:opacity-60"
            >
              {!isVendorRole && <option value="ALL">Tất cả 7 Vendor</option>}
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setAccountOpen(false);
                }}
                className="relative p-2 rounded-lg bg-[#0b1b3f] border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/15 transition-colors"
                aria-label="Thông báo"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="font-mono-num absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#081533] border border-cyan-400/35 rounded-xl shadow-2xl p-3 z-50">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-cyan-500/20">
                    <span className="text-xs font-semibold text-white">Thông báo hệ thống</span>
                    <span className="text-[11px] text-cyan-300 font-mono-num">{notifications.length} mục</span>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400">Tất cả dữ liệu tuần đã đồng bộ.</div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (canAccessScreen(n.target)) onNavigate(n.target);
                            setNotifOpen(false);
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#0d1f47]/80 hover:bg-cyan-500/15 border border-cyan-500/20 transition-colors"
                        >
                          <div className="text-xs font-medium text-white flex items-center gap-1.5">
                            {n.type === 'pending' ? (
                              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            )}
                            <span className="truncate">{n.title}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">{n.detail}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Guide / Workflow Status Modal Trigger */}
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="p-2 rounded-lg bg-[#0b1b3f] border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/15 transition-colors"
              title="Quy trình vận hành End-to-End"
              aria-label="Hướng dẫn quy trình"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {/* Account / Role Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0b1b3f] border border-cyan-500/35 hover:border-cyan-400 transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 text-[#050b1a] font-bold text-xs flex items-center justify-center shrink-0">
                  {currentUser.roleCode[0]}
                </span>
                <span className="hidden sm:inline text-xs font-medium text-white max-w-[110px] truncate">
                  {currentUser.roleCode === 'ADMIN'
                    ? 'Admin'
                    : currentUser.roleCode === 'PLANNER'
                      ? 'Planner'
                      : currentUser.vendorName || currentUser.fullName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-cyan-300" />
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-[#081533] border border-cyan-400/35 rounded-xl shadow-2xl p-3 z-50">
                  <div className="pb-2 mb-2 border-b border-cyan-500/20">
                    <div className="text-xs font-semibold text-white">{currentUser.fullName}</div>
                    <div className="text-[11px] text-cyan-300">
                      {currentUser.roleCode} · {currentUser.email}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 mb-1.5">Chuyển nhanh vai trò trải nghiệm (RBAC):</div>
                  <div className="space-y-1 max-h-56 overflow-y-auto">
                    {demoAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={async () => {
                          await onSwitchAccount(acc.id);
                          setAccountOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-center justify-between ${
                          acc.id === currentUser.id
                            ? 'bg-cyan-500/20 text-white border border-cyan-400/40'
                            : 'text-slate-300 hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{acc.fullName}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {acc.roleCode}
                            {acc.vendorName ? ` · ${acc.vendorName}` : ''}
                          </div>
                        </div>
                        {acc.id === currentUser.id && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 mt-2 border-t border-cyan-500/20">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setLoginModalOpen(true);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-medium text-cyan-200 transition-colors"
                    >
                      <LogIn className="w-3.5 h-3.5" /> Đăng nhập bằng mật khẩu
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Compact End-to-End 7-Step Operational Workflow Bar */}
        <div className="no-print bg-[#061028]/90 border-b border-cyan-500/15 px-4 lg:px-6 py-2 flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            <span className="text-[11px] font-medium text-cyan-300/80 mr-1 whitespace-nowrap">
              Quy trình {selectedWeek}:
            </span>
            {workflowSteps.map((st, idx) => (
              <React.Fragment key={st.step}>
                <button
                  type="button"
                  onClick={() => canAccessScreen(st.screen) && onNavigate(st.screen)}
                  className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] whitespace-nowrap transition-colors ${
                    st.done
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-300 border border-amber-500/25 hover:bg-amber-500/20'
                  }`}
                >
                  <span className="font-mono-num font-semibold">{st.step}</span>
                  <span>{st.label}</span>
                </button>
                {idx < workflowSteps.length - 1 && <span className="text-slate-600 text-xs">→</span>}
              </React.Fragment>
            ))}
          </div>
          <div className="hidden xl:flex items-center gap-3 text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            <span>
              Đã duyệt {selectedWeek}: <strong className="font-mono-num text-cyan-300">{approvedCount}/{activeVendors.length}</strong> Vendor
            </span>
            {currentCycle && (
              <span>
                Hạn khai báo: <strong className="font-mono-num text-slate-200">{currentCycle.declareDeadline}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Screen Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {/* Password Login Modal */}
      {loginModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">Đăng nhập tài khoản hệ thống</h3>
              <button type="button" onClick={() => setLoginModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePasswordLoginSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Tên đăng nhập</label>
                <input
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="admin / planner / vendor_khv / viewer"
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Mật khẩu (Demo mặc định: OosEtms@2026)</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              {loginError && (
                <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg px-3 py-2">
                  {loginError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/5"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={loginBusy}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-[#041024] transition-colors disabled:opacity-50"
                >
                  {loginBusy ? 'Đang xác thực...' : 'Đăng nhập'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Operational Workflow Guide Modal */}
      {guideOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-2xl w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">
                Quy trình vận hành End-to-End (OOS / ETMS PRO)
              </h3>
              <button type="button" onClick={() => setGuideOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-xs text-slate-300">
              <p className="text-cyan-200">
                Công thức chuẩn hệ thống: Tổng nhân sự cuối tuần = Đầu tuần + Tuyển mới - Nghỉ việc. Các Vendor hoạt động độc lập, không giao/điều chuyển nhân sự giữa các Vendor (chỉ ghi nhận điều chuyển nội bộ trong từng Vendor).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {workflowSteps.map((s) => (
                  <div key={s.step} className="enterprise-panel-subtle rounded-lg p-3 flex items-start gap-2.5">
                    <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                      {s.step}
                    </span>
                    <div>
                      <div className="font-semibold text-white">{s.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {s.done ? 'Đã hoàn thành hoặc đang hoạt động' : 'Đang chờ xử lý trong chu kỳ hiện tại'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
