import React, { useState } from 'react';
import { Plus, Edit3, Trash2, Lock, Unlock, X, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import type {
  MasterStatus,
  Position,
  ReportingCycle,
  ScreenId,
  Team,
  Vendor,
  VendorStatus,
} from '../types/workforce';

interface MasterDataScreenProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  vendors: Vendor[];
  positions: Position[];
  teams: Team[];
  cycles: ReportingCycle[];
  onRefresh: () => Promise<void>;
}

export function MasterDataScreen({
  activeScreen,
  onNavigate,
  vendors,
  positions,
  teams,
  cycles,
  onRefresh,
}: MasterDataScreenProps) {
  const [modalType, setModalType] = useState<'vendor' | 'position' | 'team' | 'cycle' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [vendorForm, setVendorForm] = useState({
    code: '',
    name: '',
    status: 'active' as VendorStatus,
    managerName: '',
    contactInfo: '',
    color: '#06b6d4',
  });

  const [masterForm, setMasterForm] = useState({
    code: '',
    name: '',
    description: '',
    status: 'active' as MasterStatus,
  });

  const [cycleForm, setCycleForm] = useState({
    weekCode: '',
    label: '',
    month: '2026-12',
    startDate: '2026-12-08',
    endDate: '2026-12-14',
    declareDeadline: '2026-12-15 17:00',
    approveDeadline: '2026-12-16 12:00',
    lockAfterApproval: true,
    allowPostApprovalEditWithLog: true,
    status: 'open' as 'closed' | 'open' | 'upcoming',
  });

  const tabs: Array<{ id: ScreenId; label: string }> = [
    { id: 'master_vendors', label: 'Vendor' },
    { id: 'master_positions', label: 'Chức danh' },
    { id: 'master_teams', label: 'Nhóm / Team' },
    { id: 'master_cycles', label: 'Quy định & Chu kỳ' },
  ];

  const openVendorModal = (v?: Vendor) => {
    setError(null);
    if (v) {
      setEditingId(v.id);
      setVendorForm({
        code: v.code,
        name: v.name,
        status: v.status,
        managerName: v.managerName,
        contactInfo: v.contactInfo,
        color: v.color,
      });
    } else {
      setEditingId(null);
      setVendorForm({
        code: '',
        name: '',
        status: 'active',
        managerName: '',
        contactInfo: '',
        color: '#22d3ee',
      });
    }
    setModalType('vendor');
  };

  const openPositionModal = (p?: Position) => {
    setError(null);
    if (p) {
      setEditingId(p.id);
      setMasterForm({ code: p.code, name: p.name, description: p.description, status: p.status });
    } else {
      setEditingId(null);
      setMasterForm({
        code: `PX00${positions.length + 1}`,
        name: '',
        description: '',
        status: 'active',
      });
    }
    setModalType('position');
  };

  const openTeamModal = (t?: Team) => {
    setError(null);
    if (t) {
      setEditingId(t.id);
      setMasterForm({ code: t.code, name: t.name, description: t.description, status: t.status });
    } else {
      setEditingId(null);
      setMasterForm({ code: '', name: '', description: '', status: 'active' });
    }
    setModalType('team');
  };

  const openCycleModal = (c?: ReportingCycle) => {
    setError(null);
    if (c) {
      setEditingId(c.id);
      setCycleForm({
        weekCode: c.weekCode,
        label: c.label,
        month: c.month,
        startDate: c.startDate,
        endDate: c.endDate,
        declareDeadline: c.declareDeadline,
        approveDeadline: c.approveDeadline,
        lockAfterApproval: c.lockAfterApproval,
        allowPostApprovalEditWithLog: c.allowPostApprovalEditWithLog,
        status: c.status,
      });
    } else {
      setEditingId(null);
      setCycleForm({
        weekCode: `W${44 + cycles.length}`,
        label: '',
        month: '2026-12',
        startDate: '2026-12-08',
        endDate: '2026-12-14',
        declareDeadline: '2026-12-15 17:00',
        approveDeadline: '2026-12-16 12:00',
        lockAfterApproval: true,
        allowPostApprovalEditWithLog: true,
        status: 'open',
      });
    }
    setModalType('cycle');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (modalType === 'vendor') {
        if (editingId) await api.updateVendor(editingId, vendorForm);
        else await api.createVendor(vendorForm);
        setNotice('Đã cập nhật danh mục Vendor.');
      } else if (modalType === 'position') {
        if (editingId) await api.updatePosition(editingId, masterForm);
        else await api.createPosition(masterForm);
        setNotice('Đã cập nhật Chức danh! Danh mục mới tự động đồng bộ vào màn hình Khai báo của 7 Vendor.');
      } else if (modalType === 'team') {
        if (editingId) await api.updateTeam(editingId, masterForm);
        else await api.createTeam(masterForm);
        setNotice('Đã cập nhật Nhóm / Team! Danh mục mới tự động đồng bộ vào màn hình Khai báo của 7 Vendor.');
      } else if (modalType === 'cycle') {
        if (editingId) await api.updateCycle(editingId, cycleForm);
        else await api.createCycle(cycleForm);
        setNotice('Đã cập nhật Quy định & Chu kỳ báo cáo.');
      }
      await onRefresh();
      setModalType(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const toggleVendorLock = async (v: Vendor) => {
    const nextStatus = v.status === 'active' ? 'locked' : 'active';
    await api.updateVendor(v.id, { status: nextStatus });
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="enterprise-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-base text-white">
            Quản trị Danh mục Gốc (Dynamic Master Data)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Mọi thay đổi Chức danh, Nhóm/Team và Vendor được đồng bộ tức thì tới toàn bộ 7 Vendor
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060f24] border border-cyan-500/25 text-xs">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigate(t.id)}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                activeScreen === t.id
                  ? 'bg-cyan-500 text-[#041024] font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl px-4 py-3 bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB A: VENDORS */}
      {activeScreen === 'master_vendors' && (
        <div className="enterprise-panel rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-white">
              Danh sách Vendor ({vendors.length})
            </h2>
            <button
              type="button"
              onClick={() => openVendorModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm Vendor
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Mã Vendor</th>
                  <th className="py-2 px-2 text-left">Tên Vendor</th>
                  <th className="py-2 px-2 text-left">Người phụ trách</th>
                  <th className="py-2 px-2 text-left">Thông tin liên hệ</th>
                  <th className="py-2 px-2 text-left">Trạng thái</th>
                  <th className="py-2 pl-2 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-cyan-500/5">
                    <td className="py-2.5 font-mono-num font-semibold text-cyan-300">{v.code}</td>
                    <td className="py-2.5 px-2 text-white font-medium">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: v.color }} />
                        {v.name}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-200">{v.managerName}</td>
                    <td className="py-2.5 px-2 text-slate-400">{v.contactInfo}</td>
                    <td className="py-2.5 px-2">
                      <span
                        className={
                          v.status === 'active'
                            ? 'text-emerald-300'
                            : v.status === 'locked'
                              ? 'text-amber-300'
                              : 'text-rose-300'
                        }
                      >
                        {v.status === 'active'
                          ? 'Đang hoạt động'
                          : v.status === 'locked'
                            ? 'Đang khóa'
                            : 'Ngừng hoạt động'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => openVendorModal(v)}
                        className="p-1.5 rounded text-cyan-300 hover:bg-cyan-500/15"
                        title="Sửa"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleVendorLock(v)}
                        className="p-1.5 rounded text-amber-300 hover:bg-amber-500/15"
                        title={v.status === 'active' ? 'Khóa Vendor' : 'Mở khóa'}
                      >
                        {v.status === 'active' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteVendor(v.id);
                          await onRefresh();
                        }}
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15"
                        title="Ngừng / Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB B: POSITIONS */}
      {activeScreen === 'master_positions' && (
        <div className="enterprise-panel rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-white">
              Danh mục Chức danh động ({positions.length})
            </h2>
            <button
              type="button"
              onClick={() => openPositionModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm chức danh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Mã chức danh</th>
                  <th className="py-2 px-2 text-left">Tên chức danh</th>
                  <th className="py-2 px-2 text-left">Mô tả</th>
                  <th className="py-2 px-2 text-left">Trạng thái</th>
                  <th className="py-2 pl-2 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {positions.map((p) => (
                  <tr key={p.id} className="hover:bg-cyan-500/5">
                    <td className="py-2.5 font-mono-num text-cyan-300 font-semibold">{p.code}</td>
                    <td className="py-2.5 px-2 text-white font-medium">{p.name}</td>
                    <td className="py-2.5 px-2 text-slate-400">{p.description || '—'}</td>
                    <td className="py-2.5 px-2">
                      <span className={p.status === 'active' ? 'text-emerald-300' : 'text-rose-300'}>
                        {p.status === 'active' ? 'Đang kích hoạt' : 'Tạm ngưng'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => openPositionModal(p)}
                        className="p-1.5 rounded text-cyan-300 hover:bg-cyan-500/15"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deletePosition(p.id);
                          await onRefresh();
                        }}
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB C: TEAMS */}
      {activeScreen === 'master_teams' && (
        <div className="enterprise-panel rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-white">
              Danh mục Nhóm / Team động ({teams.length})
            </h2>
            <button
              type="button"
              onClick={() => openTeamModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm Nhóm / Team
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Mã nhóm</th>
                  <th className="py-2 px-2 text-left">Tên nhóm</th>
                  <th className="py-2 px-2 text-left">Mô tả</th>
                  <th className="py-2 px-2 text-left">Trạng thái</th>
                  <th className="py-2 pl-2 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {teams.map((t) => (
                  <tr key={t.id} className="hover:bg-cyan-500/5">
                    <td className="py-2.5 font-mono-num text-cyan-300 font-semibold">{t.code}</td>
                    <td className="py-2.5 px-2 text-white font-medium">{t.name}</td>
                    <td className="py-2.5 px-2 text-slate-400">{t.description || '—'}</td>
                    <td className="py-2.5 px-2">
                      <span className={t.status === 'active' ? 'text-emerald-300' : 'text-rose-300'}>
                        {t.status === 'active' ? 'Đang kích hoạt' : 'Tạm ngưng'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => openTeamModal(t)}
                        className="p-1.5 rounded text-cyan-300 hover:bg-cyan-500/15"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteTeam(t.id);
                          await onRefresh();
                        }}
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB D: CYCLES & RULES */}
      {activeScreen === 'master_cycles' && (
        <div className="enterprise-panel rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-white">
              Chu kỳ báo cáo & Quy định khóa dữ liệu
            </h2>
            <button
              type="button"
              onClick={() => openCycleModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Mở chu kỳ tuần mới
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Tuần</th>
                  <th className="py-2 px-2 text-left">Khoảng thời gian</th>
                  <th className="py-2 px-2 text-left">Hạn chót khai báo</th>
                  <th className="py-2 px-2 text-left">Hạn chót xác nhận</th>
                  <th className="py-2 px-2 text-left">Khóa sau xác nhận</th>
                  <th className="py-2 px-2 text-left">Trạng thái</th>
                  <th className="py-2 pl-2 text-right">Cấu hình</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {cycles.map((c) => (
                  <tr key={c.id} className="hover:bg-cyan-500/5">
                    <td className="py-2.5 font-mono-num font-bold text-cyan-300">{c.weekCode}</td>
                    <td className="py-2.5 px-2 text-white">{c.label}</td>
                    <td className="py-2.5 px-2 font-mono-num text-slate-300">{c.declareDeadline}</td>
                    <td className="py-2.5 px-2 font-mono-num text-slate-300">{c.approveDeadline}</td>
                    <td className="py-2.5 px-2 text-slate-200">
                      {c.lockAfterApproval ? 'Khóa (Chỉ Admin sửa có Log)' : 'Cho phép sửa'}
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={
                          c.status === 'open'
                            ? 'text-emerald-300'
                            : c.status === 'closed'
                              ? 'text-slate-400'
                              : 'text-cyan-300'
                        }
                      >
                        {c.status === 'open' ? 'Đang mở' : c.status === 'closed' ? 'Đã đóng' : 'Sắp tới'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => openCycleModal(c)}
                        className="p-1.5 rounded text-cyan-300 hover:bg-cyan-500/15"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal */}
      {modalType && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">
                {modalType === 'vendor'
                  ? editingId
                    ? 'Cập nhật Vendor'
                    : 'Thêm Vendor mới'
                  : modalType === 'position'
                    ? editingId
                      ? 'Cập nhật Chức danh'
                      : 'Thêm Chức danh mới'
                    : modalType === 'team'
                      ? editingId
                        ? 'Cập nhật Nhóm / Team'
                        : 'Thêm Nhóm / Team mới'
                      : editingId
                        ? 'Cấu hình Chu kỳ báo cáo'
                        : 'Tạo Chu kỳ tuần mới'}
              </h3>
              <button type="button" onClick={() => setModalType(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
              {modalType === 'vendor' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 mb-1">Mã Vendor *</label>
                      <input
                        required
                        value={vendorForm.code}
                        onChange={(e) => setVendorForm({ ...vendorForm, code: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Màu nhận diện</label>
                      <input
                        type="color"
                        value={vendorForm.color}
                        onChange={(e) => setVendorForm({ ...vendorForm, color: e.target.value })}
                        className="w-full h-9 bg-[#060f24] border border-cyan-500/30 rounded-lg px-1 py-1"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Tên Vendor *</label>
                    <input
                      required
                      value={vendorForm.name}
                      onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Người phụ trách</label>
                    <input
                      value={vendorForm.managerName}
                      onChange={(e) => setVendorForm({ ...vendorForm, managerName: e.target.value })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Thông tin liên hệ</label>
                    <input
                      value={vendorForm.contactInfo}
                      onChange={(e) => setVendorForm({ ...vendorForm, contactInfo: e.target.value })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Trạng thái</label>
                    <select
                      value={vendorForm.status}
                      onChange={(e) => setVendorForm({ ...vendorForm, status: e.target.value as VendorStatus })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    >
                      <option value="active">Đang hoạt động</option>
                      <option value="locked">Khóa</option>
                      <option value="inactive">Ngừng hoạt động</option>
                    </select>
                  </div>
                </>
              )}

              {(modalType === 'position' || modalType === 'team') && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 mb-1">Mã *</label>
                      <input
                        required
                        value={masterForm.code}
                        onChange={(e) => setMasterForm({ ...masterForm, code: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Trạng thái</label>
                      <select
                        value={masterForm.status}
                        onChange={(e) => setMasterForm({ ...masterForm, status: e.target.value as MasterStatus })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      >
                        <option value="active">Kích hoạt</option>
                        <option value="inactive">Ngừng</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Tên *</label>
                    <input
                      required
                      value={masterForm.name}
                      onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Mô tả</label>
                    <textarea
                      rows={2}
                      value={masterForm.description}
                      onChange={(e) => setMasterForm({ ...masterForm, description: e.target.value })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                </>
              )}

              {modalType === 'cycle' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 mb-1">Mã tuần *</label>
                      <input
                        required
                        disabled={Boolean(editingId)}
                        value={cycleForm.weekCode}
                        onChange={(e) => setCycleForm({ ...cycleForm, weekCode: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Trạng thái</label>
                      <select
                        value={cycleForm.status}
                        onChange={(e) =>
                          setCycleForm({ ...cycleForm, status: e.target.value as 'closed' | 'open' | 'upcoming' })
                        }
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      >
                        <option value="open">Đang mở</option>
                        <option value="upcoming">Sắp tới</option>
                        <option value="closed">Đã đóng</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Nhãn hiển thị</label>
                    <input
                      value={cycleForm.label}
                      onChange={(e) => setCycleForm({ ...cycleForm, label: e.target.value })}
                      placeholder="W50 (08/12 - 14/12/2026)"
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 mb-1">Ngày bắt đầu</label>
                      <input
                        type="date"
                        value={cycleForm.startDate}
                        onChange={(e) => setCycleForm({ ...cycleForm, startDate: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Ngày kết thúc</label>
                      <input
                        type="date"
                        value={cycleForm.endDate}
                        onChange={(e) => setCycleForm({ ...cycleForm, endDate: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 mb-1">Hạn chót khai báo</label>
                      <input
                        value={cycleForm.declareDeadline}
                        onChange={(e) => setCycleForm({ ...cycleForm, declareDeadline: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Hạn chót xác nhận</label>
                      <input
                        value={cycleForm.approveDeadline}
                        onChange={(e) => setCycleForm({ ...cycleForm, approveDeadline: e.target.value })}
                        className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-slate-200 pt-1">
                    <input
                      type="checkbox"
                      checked={cycleForm.lockAfterApproval}
                      onChange={(e) => setCycleForm({ ...cycleForm, lockAfterApproval: e.target.checked })}
                    />
                    Khóa dữ liệu sau khi Planner xác nhận
                  </label>
                  <label className="flex items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={cycleForm.allowPostApprovalEditWithLog}
                      onChange={(e) =>
                        setCycleForm({ ...cycleForm, allowPostApprovalEditWithLog: e.target.checked })
                      }
                    />
                    Cho phép Admin chỉnh sửa sau xác nhận (bắt buộc ghi Audit Log)
                  </label>
                </>
              )}

              {error && (
                <div className="text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="px-4 py-2 rounded-lg text-slate-300 hover:bg-white/5"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] font-semibold"
                >
                  {busy ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
