import React, { useState } from 'react';
import { ShieldCheck, UserPlus, RotateCcw, Lock, Unlock, X } from 'lucide-react';
import { api } from '../services/api';
import type { AuditLog, PublicUser, Role, Vendor } from '../types/workforce';

interface SettingsRbacScreenProps {
  currentUser: PublicUser;
  roles: Role[];
  users: PublicUser[];
  vendors: Vendor[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
}

const ALL_PERMISSIONS: Array<{ key: string; label: string }> = [
  { key: 'dashboard:view', label: 'Xem Dashboard toàn hệ thống' },
  { key: 'dashboard:view_own', label: 'Xem Dashboard Vendor của mình' },
  { key: 'planning:view', label: 'Xem kế hoạch 7 Vendor' },
  { key: 'planning:edit', label: 'Tạo & sửa kế hoạch nhân lực' },
  { key: 'declaration:view', label: 'Xem màn hình khai báo' },
  { key: 'declaration:edit', label: 'Nhập & gửi khai báo tuần' },
  { key: 'approval:view', label: 'Xem danh sách chờ duyệt' },
  { key: 'approval:decide', label: 'Xác nhận / Từ chối khai báo' },
  { key: 'changes:view', label: 'Xem lịch sử biến động' },
  { key: 'changes:edit', label: 'Ghi nhận biến động nhân sự' },
  { key: 'reports:view', label: 'Xem trung tâm báo cáo' },
  { key: 'reports:export', label: 'Xuất Excel / PDF báo cáo' },
  { key: 'masterdata:manage', label: 'Quản trị Danh mục gốc (Admin)' },
  { key: 'rbac:manage', label: 'Quản lý Người dùng & Phân quyền' },
];

export function SettingsRbacScreen({
  currentUser,
  roles,
  users,
  vendors,
  auditLogs,
  onRefresh,
}: SettingsRbacScreenProps) {
  const [tab, setTab] = useState<'roles' | 'users' | 'permissions' | 'audit'>('roles');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newUser, setNewUser] = useState({
    username: '',
    fullName: '',
    email: '',
    roleId: roles[2]?.id || 'role_vendor',
    vendorId: vendors[0]?.id || '',
    password: '',
  });

  const handleTogglePermission = async (role: Role, permKey: string) => {
    const exists = role.permissions.includes(permKey);
    const updated = exists ? role.permissions.filter((p) => p !== permKey) : [...role.permissions, permKey];
    await api.updateRole(role.id, { permissions: updated });
    await onRefresh();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.createUser(newUser);
      await onRefresh();
      setUserModalOpen(false);
      setNewUser({
        username: '',
        fullName: '',
        email: '',
        roleId: roles[2]?.id || 'role_vendor',
        vendorId: vendors[0]?.id || '',
        password: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tạo người dùng thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserStatus = async (u: PublicUser) => {
    await api.updateUser(u.id, { status: u.status === 'active' ? 'locked' : 'active' });
    await onRefresh();
  };

  const handleResetDemo = async () => {
    setBusy(true);
    try {
      await api.resetDemo();
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const filteredLogs = auditLogs.filter(
    (l) =>
      !logSearch.trim() ||
      l.details.toLowerCase().includes(logSearch.toLowerCase()) ||
      l.actorName.toLowerCase().includes(logSearch.toLowerCase()) ||
      l.action.toLowerCase().includes(logSearch.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="enterprise-panel rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-base text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            Cài đặt, Phân quyền (RBAC) & Nhật ký hệ thống
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Quản lý vai trò Admin · Planner · Vendor User · Viewer và theo dõi toàn bộ Audit Log
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060f24] border border-cyan-500/25 text-xs">
            {[
              { id: 'roles', label: 'Vai trò (Role)' },
              { id: 'users', label: 'Người dùng' },
              { id: 'permissions', label: 'Phân quyền' },
              { id: 'audit', label: `Audit Log (${auditLogs.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? 'bg-cyan-500 text-[#041024] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {currentUser.roleCode === 'ADMIN' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b1b3f] hover:bg-cyan-500/15 border border-cyan-500/30 text-xs text-cyan-200"
              title="Khôi phục dữ liệu mẫu ban đầu"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Khôi phục Demo
            </button>
          )}
        </div>
      </div>

      {/* Roles Tab */}
      {tab === 'roles' && (
        <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-cyan-500/20">
                <th className="py-2 text-left">Mã Vai trò</th>
                <th className="py-2 px-2 text-left">Tên Vai trò</th>
                <th className="py-2 px-2 text-left">Mô tả phạm vi</th>
                <th className="py-2 px-2 text-right">Số tài khoản</th>
                <th className="py-2 pl-2 text-right">Số quyền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {roles.map((r) => {
                const count = users.filter((u) => u.roleId === r.id).length;
                return (
                  <tr key={r.id} className="hover:bg-cyan-500/5">
                    <td className="py-3 font-mono-num font-bold text-cyan-300">{r.code}</td>
                    <td className="py-3 px-2 text-white font-medium">{r.name}</td>
                    <td className="py-3 px-2 text-slate-300">{r.description}</td>
                    <td className="py-3 px-2 text-right font-mono-num text-white">{count}</td>
                    <td className="py-3 pl-2 text-right font-mono-num text-emerald-300">{r.permissions.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Users Tab */}
      {tab === 'users' && (
        <div className="enterprise-panel rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-white">Danh sách tài khoản ({users.length})</h2>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setUserModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
            >
              <UserPlus className="w-3.5 h-3.5" /> Thêm người dùng
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Username</th>
                  <th className="py-2 px-2 text-left">Họ tên</th>
                  <th className="py-2 px-2 text-left">Email</th>
                  <th className="py-2 px-2 text-left">Vai trò</th>
                  <th className="py-2 px-2 text-left">Vendor gắn kết</th>
                  <th className="py-2 px-2 text-left">Trạng thái</th>
                  <th className="py-2 pl-2 text-right">Khóa/Mở</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-cyan-500/5">
                    <td className="py-2.5 font-mono-num text-cyan-300 font-semibold">{u.username}</td>
                    <td className="py-2.5 px-2 text-white font-medium">{u.fullName}</td>
                    <td className="py-2.5 px-2 text-slate-300">{u.email}</td>
                    <td className="py-2.5 px-2 text-cyan-200">{u.roleCode}</td>
                    <td className="py-2.5 px-2 text-slate-300">{u.vendorName || 'Toàn hệ thống'}</td>
                    <td className="py-2.5 px-2">
                      <span className={u.status === 'active' ? 'text-emerald-300' : 'text-rose-300'}>
                        {u.status === 'active' ? 'Đang hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        disabled={u.id === currentUser.id}
                        onClick={() => handleToggleUserStatus(u)}
                        className="p-1.5 rounded text-amber-300 hover:bg-amber-500/15 disabled:opacity-30"
                      >
                        {u.status === 'active' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Permissions Matrix Tab */}
      {tab === 'permissions' && (
        <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-cyan-500/20">
                <th className="py-2.5 text-left">Quyền hạn chức năng</th>
                {roles.map((r) => (
                  <th key={r.id} className="py-2.5 px-3 text-center font-semibold text-cyan-300">
                    {r.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {ALL_PERMISSIONS.map((perm) => (
                <tr key={perm.key} className="hover:bg-cyan-500/5">
                  <td className="py-2.5 text-slate-200">
                    <div>{perm.label}</div>
                    <div className="text-[10px] font-mono-num text-slate-500">{perm.key}</div>
                  </td>
                  {roles.map((role) => {
                    const checked = role.permissions.includes(perm.key);
                    return (
                      <td key={role.id} className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={role.code === 'ADMIN'}
                          onChange={() => handleTogglePermission(role, perm.key)}
                          className="w-4 h-4 accent-cyan-400 cursor-pointer disabled:opacity-60"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Audit Log Tab */}
      {tab === 'audit' && (
        <div className="enterprise-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-sm text-white">Nhật ký thao tác hệ thống (Audit Log)</h2>
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Tìm theo người dùng, hành động, chi tiết..."
              className="w-full sm:w-72 bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-1.5 text-xs text-white"
            />
          </div>
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Thời gian</th>
                  <th className="py-2 px-2 text-left">Người thực hiện</th>
                  <th className="py-2 px-2 text-left">Hành động</th>
                  <th className="py-2 px-2 text-left">Đối tượng</th>
                  <th className="py-2 pl-2 text-left">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-cyan-500/5">
                    <td className="py-2 font-mono-num text-slate-400 whitespace-nowrap">
                      {new Date(l.timestamp).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2 px-2 text-white whitespace-nowrap">
                      {l.actorName} <span className="text-cyan-400">({l.actorRole})</span>
                    </td>
                    <td className="py-2 px-2 font-mono-num text-cyan-300 whitespace-nowrap">{l.action}</td>
                    <td className="py-2 px-2 text-slate-300 whitespace-nowrap">{l.entityType}</td>
                    <td className="py-2 pl-2 text-slate-200">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">Tạo tài khoản mới</h3>
              <button type="button" onClick={() => setUserModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Username *</label>
                  <input
                    required
                    value={newUser.username}
                    onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Mật khẩu *</label>
                  <input
                    required
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Họ và tên *</label>
                <input
                  required
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Vai trò *</label>
                  <select
                    value={newUser.roleId}
                    onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Vendor (nếu là Vendor User)</label>
                  <select
                    value={newUser.vendorId}
                    onChange={(e) => setNewUser({ ...newUser, vendorId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {error && (
                <div className="text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-300 hover:bg-white/5"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] font-semibold"
                >
                  {busy ? 'Đang tạo...' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
