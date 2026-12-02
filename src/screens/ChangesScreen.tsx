import React, { useMemo, useState } from 'react';
import { Plus, Trash2, ArrowLeftRight, X } from 'lucide-react';
import { HireResignComparisonChart } from '../components/Charts';
import { api } from '../services/api';
import type {
  ChangeType,
  ContractType,
  Position,
  PublicUser,
  ReportingCycle,
  Team,
  Vendor,
  WorkforceChange,
  WorkforceWeekly,
} from '../types/workforce';

interface ChangesScreenProps {
  currentUser: PublicUser;
  vendors: Vendor[];
  teams: Team[];
  positions: Position[];
  cycles: ReportingCycle[];
  selectedWeek: string;
  selectedMonth: string;
  selectedVendorId: string;
  changes: WorkforceChange[];
  workforceWeekly: WorkforceWeekly[];
  onRefresh: () => Promise<void>;
}

const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  NEW_HIRE: 'Tuyển mới (NEW_HIRE)',
  RESIGNATION: 'Nghỉ việc (RESIGNATION)',
  INTERNAL_TEAM_CHANGE: 'Chuyển Nhóm nội bộ (INTERNAL_TEAM_CHANGE)',
  INTERNAL_POSITION_CHANGE: 'Đổi Chức danh nội bộ (INTERNAL_POSITION_CHANGE)',
  APPROVED_QUANTITY_ADJUSTMENT: 'Điều chỉnh được duyệt (APPROVED_QUANTITY_ADJUSTMENT)',
};

export function ChangesScreen({
  currentUser,
  vendors,
  teams,
  positions,
  cycles,
  selectedWeek,
  selectedMonth,
  selectedVendorId,
  changes,
  workforceWeekly,
  onRefresh,
}: ChangesScreenProps) {
  const [weekFilter, setWeekFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [contractFilter, setContractFilter] = useState<'ALL' | ContractType>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isVendorScoped = currentUser.roleCode === 'VENDOR' && Boolean(currentUser.vendorId);
  const canCreate = currentUser.roleCode !== 'VIEWER';
  const canApproveAdj = currentUser.roleCode === 'ADMIN' || currentUser.roleCode === 'PLANNER';

  const [form, setForm] = useState({
    effectiveDate: '2026-11-28',
    weekCode: selectedWeek,
    vendorId: isVendorScoped && currentUser.vendorId ? currentUser.vendorId : vendors[0]?.id || '',
    changeType: 'NEW_HIRE' as ChangeType,
    contractType: 'official' as ContractType,
    quantity: 1,
    employeeNameOrRef: '',
    oldTeamId: teams[0]?.id || '',
    newTeamId: teams[0]?.id || '',
    oldPositionId: positions[0]?.id || '',
    newPositionId: positions[0]?.id || '',
    reason: '',
  });

  const filteredChanges = useMemo(() => {
    return changes.filter((c) => {
      if (isVendorScoped && currentUser.vendorId) {
        if (c.vendorId !== currentUser.vendorId) return false;
      } else if (selectedVendorId !== 'ALL') {
        if (c.vendorId !== selectedVendorId) return false;
      }
      if (weekFilter !== 'ALL' && c.weekCode !== weekFilter) return false;
      if (selectedMonth !== 'ALL') {
        const cyc = cycles.find((x) => x.weekCode === c.weekCode);
        if (cyc && cyc.month !== selectedMonth) return false;
      }
      if (typeFilter !== 'ALL' && c.changeType !== typeFilter) return false;
      if (contractFilter !== 'ALL' && (c.contractType ?? 'official') !== contractFilter) return false;
      if (teamFilter !== 'ALL' && c.oldTeamId !== teamFilter && c.newTeamId !== teamFilter) return false;
      if (posFilter !== 'ALL' && c.oldPositionId !== posFilter && c.newPositionId !== posFilter) return false;
      return true;
    });
  }, [changes, isVendorScoped, currentUser.vendorId, selectedVendorId, weekFilter, selectedMonth, cycles, typeFilter, contractFilter, teamFilter, posFilter]);

  // System-wide vs internal movements
  const systemSummary = useMemo(() => {
    const hires = filteredChanges
      .filter((c) => c.changeType === 'NEW_HIRE')
      .reduce((s, c) => s + c.quantity, 0);
    const resigns = filteredChanges
      .filter((c) => c.changeType === 'RESIGNATION')
      .reduce((s, c) => s + c.quantity, 0);
    const internal = filteredChanges
      .filter((c) => c.changeType === 'INTERNAL_TEAM_CHANGE' || c.changeType === 'INTERNAL_POSITION_CHANGE')
      .reduce((s, c) => s + c.quantity, 0);

    return {
      hires,
      resigns,
      systemNet: hires - resigns,
      internal,
    };
  }, [filteredChanges]);

  // Weekly trend from official workforceWeekly
  const weeklyTrendPoints = useMemo(() => {
    return cycles
      .filter((c) => c.status !== 'upcoming')
      .map((c) => {
        const rows = workforceWeekly.filter(
          (w) =>
            w.weekCode === c.weekCode &&
            w.status === 'approved' &&
            (selectedVendorId === 'ALL' || w.vendorId === selectedVendorId)
        );
        const hired = rows.reduce((s, r) => s + r.hiredCount, 0);
        const resigned = rows.reduce((s, r) => s + r.resignedCount, 0);
        return {
          label: c.weekCode,
          hired,
          resigned,
          net: hired - resigned,
        };
      });
  }, [cycles, workforceWeekly, selectedVendorId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.createChange({
        ...form,
        oldTeamId: form.changeType === 'NEW_HIRE' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT' ? null : form.oldTeamId || null,
        newTeamId: form.changeType === 'RESIGNATION' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT' ? null : form.newTeamId || null,
        oldPositionId: form.changeType === 'NEW_HIRE' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT' ? null : form.oldPositionId || null,
        newPositionId: form.changeType === 'RESIGNATION' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT' ? null : form.newPositionId || null,
      });
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu biến động thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteChange(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bản ghi');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="enterprise-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-base text-white flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
            Phân tích & Nhật ký biến động nhân sự
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Phân biệt rõ biến động tăng/giảm thực tế (Tuyển mới − Nghỉ việc) và điều chuyển vị trí/nhóm nội bộ trong từng Vendor
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold shrink-0"
          >
            <Plus className="w-4 h-4" /> Ghi nhận biến động
          </button>
        )}
      </div>

      {/* System vs Internal Split Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="enterprise-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Tuyển mới (Hệ thống)</div>
          <div className="font-mono-num text-xl font-bold text-emerald-300 mt-1">+{systemSummary.hires}</div>
        </div>
        <div className="enterprise-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Nghỉ việc (Hệ thống)</div>
          <div className="font-mono-num text-xl font-bold text-rose-300 mt-1">-{systemSummary.resigns}</div>
        </div>
        <div className="enterprise-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Ròng thực tế toàn hệ thống</div>
          <div
            className={`font-mono-num text-xl font-bold mt-1 ${
              systemSummary.systemNet >= 0 ? 'text-cyan-300' : 'text-rose-300'
            }`}
          >
            {systemSummary.systemNet >= 0 ? `+${systemSummary.systemNet}` : systemSummary.systemNet}
          </div>
        </div>
        <div className="enterprise-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Điều chuyển / Đổi vị trí nội bộ</div>
          <div className="font-mono-num text-xl font-bold text-sky-300 mt-1">{systemSummary.internal}</div>
        </div>
      </div>

      {/* Filters + Trend Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 enterprise-panel rounded-xl p-4">
          <h2 className="font-display font-semibold text-sm text-white mb-2">
            Xu hướng Tuyển mới vs Nghỉ việc theo tuần
          </h2>
          <HireResignComparisonChart points={weeklyTrendPoints} height={190} />
        </div>

        <div className="xl:col-span-7 enterprise-panel rounded-xl p-4 flex flex-col justify-between">
          <div>
            <h2 className="font-display font-semibold text-sm text-white mb-3">Bộ lọc chi tiết sự kiện</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Tuần</label>
                <select
                  value={weekFilter}
                  onChange={(e) => setWeekFilter(e.target.value)}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white"
                >
                  <option value="ALL">Tất cả tuần</option>
                  {cycles.map((c) => (
                    <option key={c.id} value={c.weekCode}>
                      {c.weekCode}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Loại biến động</label>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white"
                >
                  <option value="ALL">Tất cả 5 loại</option>
                  {Object.entries(CHANGE_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Loại hợp đồng</label>
                <select
                  value={contractFilter}
                  onChange={(e) => setContractFilter(e.target.value as 'ALL' | ContractType)}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white"
                >
                  <option value="ALL">Tất cả hợp đồng</option>
                  <option value="official">Nhân viên chính thức</option>
                  <option value="seasonal">Nhân viên thời vụ</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Nhóm / Team</label>
                <select
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white"
                >
                  <option value="ALL">Tất cả nhóm</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Chức danh</label>
                <select
                  value={posFilter}
                  onChange={(e) => setPosFilter(e.target.value)}
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white"
                >
                  <option value="ALL">Tất cả chức danh</option>
                  {positions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-cyan-500/20 text-xs text-slate-400">
            Đang hiển thị <strong className="font-mono-num text-cyan-300">{filteredChanges.length}</strong> sự kiện biến động phù hợp bộ lọc.
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-2.5 bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Detailed Events Table */}
      <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 border-b border-cyan-500/20">
              <th className="py-2.5 pr-2 text-left">Ngày hiệu lực</th>
              <th className="py-2.5 px-2 text-left">Vendor</th>
              <th className="py-2.5 px-2 text-left">Nhân sự / Đợt</th>
              <th className="py-2.5 px-2 text-left">Loại hợp đồng</th>
              <th className="py-2.5 px-2 text-right">SL</th>
              <th className="py-2.5 px-2 text-left">Loại biến động</th>
              <th className="py-2.5 px-2 text-left">Nhóm (Cũ → Mới)</th>
              <th className="py-2.5 px-2 text-left">Chức danh (Cũ → Mới)</th>
              <th className="py-2.5 px-2 text-left">Lý do & Người nhập</th>
              <th className="py-2.5 px-2 text-left">Xác nhận</th>
              {canCreate && <th className="py-2.5 pl-2 text-right">Xóa</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan-500/10">
            {filteredChanges.map((c) => {
              const v = vendors.find((x) => x.id === c.vendorId);
              const oldT = teams.find((t) => t.id === c.oldTeamId);
              const newT = teams.find((t) => t.id === c.newTeamId);
              const oldP = positions.find((p) => p.id === c.oldPositionId);
              const newP = positions.find((p) => p.id === c.newPositionId);
              const isSeasonal = c.contractType === 'seasonal';

              return (
                <tr key={c.id} className="hover:bg-cyan-500/10">
                  <td className="py-2.5 pr-2 font-mono-num text-slate-300 whitespace-nowrap">
                    {c.effectiveDate} · <span className="text-cyan-300">{c.weekCode}</span>
                  </td>
                  <td className="py-2.5 px-2 text-white font-medium whitespace-nowrap">
                    {v?.name}
                  </td>
                  <td className="py-2.5 px-2 text-slate-200">{c.employeeNameOrRef}</td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <span className={isSeasonal ? 'text-amber-300' : 'text-cyan-300'}>
                      {isSeasonal ? 'Thời vụ' : 'Chính thức'}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num font-bold text-cyan-300">{c.quantity}</td>
                  <td className="py-2.5 px-2 whitespace-nowrap text-slate-200">
                    {CHANGE_TYPE_LABELS[c.changeType]}
                  </td>
                  <td className="py-2.5 px-2 text-slate-300">
                    {oldT?.code || '—'} → {newT?.code || '—'}
                  </td>
                  <td className="py-2.5 px-2 text-slate-300">
                    {oldP?.name || '—'} → {newP?.name || '—'}
                  </td>
                  <td className="py-2.5 px-2 text-slate-400 max-w-[200px]">
                    <div className="truncate">{c.reason || '—'}</div>
                    <div className="text-[10px] text-slate-500">{c.updatedBy}</div>
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <span
                      className={
                        c.approvalStatus === 'approved'
                          ? 'text-emerald-300'
                          : c.approvalStatus === 'rejected'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                      }
                    >
                      {c.approvalStatus === 'approved'
                        ? 'Đã xác nhận'
                        : c.approvalStatus === 'rejected'
                          ? 'Từ chối'
                          : 'Chờ xác nhận'}
                    </span>
                  </td>
                  {canCreate && (
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15"
                        title="Xóa sự kiện"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add Change Event Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-xl w-full p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">Ghi nhận sự kiện biến động nhân sự</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Loại biến động *</label>
                  <select
                    value={form.changeType}
                    onChange={(e) => setForm({ ...form, changeType: e.target.value as ChangeType })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    {Object.entries(CHANGE_TYPE_LABELS)
                      .filter(([k]) => canApproveAdj || k !== 'APPROVED_QUANTITY_ADJUSTMENT')
                      .map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Ngày hiệu lực *</label>
                  <input
                    type="date"
                    required
                    value={form.effectiveDate}
                    onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Tuần *</label>
                  <select
                    value={form.weekCode}
                    onChange={(e) => setForm({ ...form, weekCode: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    {cycles.map((c) => (
                      <option key={c.id} value={c.weekCode}>
                        {c.weekCode}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Vendor *</label>
                  <select
                    disabled={isVendorScoped}
                    value={form.vendorId}
                    onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Loại hợp đồng *</label>
                  <select
                    value={form.contractType}
                    onChange={(e) => setForm({ ...form, contractType: e.target.value as ContractType })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    <option value="official">Nhân viên chính thức</option>
                    <option value="seasonal">Nhân viên thời vụ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Số lượng *</label>
                  <input
                    type="number"
                    min={form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT' ? undefined : 1}
                    required
                    value={form.quantity}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        quantity:
                          form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT'
                            ? Number(e.target.value)
                            : Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Nhóm cũ</label>
                  <select
                    disabled={form.changeType === 'NEW_HIRE' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT'}
                    value={form.oldTeamId}
                    onChange={(e) => setForm({ ...form, oldTeamId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white disabled:opacity-40"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Nhóm mới</label>
                  <select
                    disabled={form.changeType === 'RESIGNATION' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT'}
                    value={form.newTeamId}
                    onChange={(e) => setForm({ ...form, newTeamId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white disabled:opacity-40"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Chức danh cũ</label>
                  <select
                    disabled={form.changeType === 'NEW_HIRE' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT'}
                    value={form.oldPositionId}
                    onChange={(e) => setForm({ ...form, oldPositionId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white disabled:opacity-40"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Chức danh mới</label>
                  <select
                    disabled={form.changeType === 'RESIGNATION' || form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT'}
                    value={form.newPositionId}
                    onChange={(e) => setForm({ ...form, newPositionId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white disabled:opacity-40"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Tên nhân viên / Mã đợt biến động</label>
                <input
                  type="text"
                  required
                  value={form.employeeNameOrRef}
                  onChange={(e) => setForm({ ...form, employeeNameOrRef: e.target.value })}
                  placeholder="Ví dụ: Nguyễn Văn A hoặc Đợt tuyển bổ sung Line 3"
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1">
                  Lý do {form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT' ? '*' : ''}
                </label>
                <input
                  type="text"
                  required={form.changeType === 'APPROVED_QUANTITY_ADJUSTMENT'}
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="Nhập lý do chi tiết..."
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-300 hover:bg-white/5"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] font-semibold"
                >
                  {busy ? 'Đang lưu...' : 'Lưu biến động'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
