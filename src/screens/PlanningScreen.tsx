import React, { useMemo, useState } from 'react';
import { Plus, Copy, Download, Edit3, X, CalendarRange } from 'lucide-react';
import { api } from '../services/api';
import { exportRowsToExcel } from '../utils/excel';
import type { PlanStatus, PublicUser, Vendor, WorkforcePlan } from '../types/workforce';

interface PlanningScreenProps {
  currentUser: PublicUser;
  vendors: Vendor[];
  plans: WorkforcePlan[];
  selectedWeek: string;
  onRefresh: () => Promise<void>;
}

export function PlanningScreen({
  currentUser,
  vendors,
  plans,
  selectedWeek,
  onRefresh,
}: PlanningScreenProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    vendorId: '',
    currentHeadcount: 0,
    targetDemand: 0,
    w48: 0,
    w49: 0,
    w50: 0,
    w51: 0,
    status: 'draft' as PlanStatus,
    notes: '',
  });

  const canEdit = currentUser.roleCode === 'ADMIN' || currentUser.roleCode === 'PLANNER';
  const visiblePlans = useMemo(() => {
    if (currentUser.roleCode === 'VENDOR' && currentUser.vendorId) {
      return plans.filter((p) => p.vendorId === currentUser.vendorId);
    }
    return plans;
  }, [plans, currentUser]);

  const totals = useMemo(() => {
    return visiblePlans.reduce(
      (acc, p) => ({
        current: acc.current + p.currentHeadcount,
        demand: acc.demand + p.targetDemand,
        w48: acc.w48 + p.w48,
        w49: acc.w49 + p.w49,
        w50: acc.w50 + p.w50,
        w51: acc.w51 + p.w51,
      }),
      { current: 0, demand: 0, w48: 0, w49: 0, w50: 0, w51: 0 }
    );
  }, [visiblePlans]);

  const openEditModal = (plan?: WorkforcePlan) => {
    if (plan) {
      setForm({
        vendorId: plan.vendorId,
        currentHeadcount: plan.currentHeadcount,
        targetDemand: plan.targetDemand,
        w48: plan.w48,
        w49: plan.w49,
        w50: plan.w50,
        w51: plan.w51,
        status: plan.status,
        notes: plan.notes,
      });
    } else {
      const firstVendor = vendors.find((v) => v.status === 'active');
      setForm({
        vendorId: firstVendor?.id || '',
        currentHeadcount: 300,
        targetDemand: 310,
        w48: 300,
        w49: 304,
        w50: 308,
        w51: 310,
        status: 'draft',
        notes: '',
      });
    }
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.savePlan({
        ...form,
        baseWeekCode: selectedWeek,
      });
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu kế hoạch thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPrevious = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.copyPreviousPlans();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sao chép thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleExportExcel = () => {
    const rows = visiblePlans.map((p) => {
      const v = vendors.find((x) => x.id === p.vendorId);
      return {
        Vendor: v?.name || p.vendorId,
        'Nhân sự hiện tại': p.currentHeadcount,
        'Nhu cầu nhân sự': p.targetDemand,
        'Chênh lệch': p.targetDemand - p.currentHeadcount,
        W48: p.w48,
        W49: p.w49,
        W50: p.w50,
        W51: p.w51,
        'Trạng thái': p.status.toUpperCase(),
        'Ghi chú': p.notes,
      };
    });
    exportRowsToExcel(`Ke_Hoach_Nhan_Luc_${selectedWeek}`, 'KeHoach4Tuan', rows);
  };

  const statusLabel = (st: PlanStatus) => {
    switch (st) {
      case 'approved':
        return <span className="text-emerald-300 font-medium">Approved</span>;
      case 'submitted':
        return <span className="text-cyan-300 font-medium">Submitted</span>;
      case 'rejected':
        return <span className="text-rose-300 font-medium">Rejected</span>;
      default:
        return <span className="text-slate-400 font-medium">Draft</span>;
    }
  };

  // Timeline weekly incremental delta across all visible plans
  const timelineWeeklyDelta = [
    { week: 'W48', total: totals.w48, delta: totals.w48 - totals.current },
    { week: 'W49', total: totals.w49, delta: totals.w49 - totals.w48 },
    { week: 'W50', total: totals.w50, delta: totals.w50 - totals.w49 },
    { week: 'W51', total: totals.w51, delta: totals.w51 - totals.w50 },
  ];

  return (
    <div className="space-y-5">
      {/* Action Header */}
      <div className="enterprise-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-base text-white flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-cyan-400" />
            Kế hoạch nhân lực Vendor (Dự báo 4 tuần: W48 – W51)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Theo dõi nhu cầu bổ sung nhân lực theo từng tuần và phê duyệt kế hoạch tuyển dụng
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleCopyPrevious}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0c1d45] hover:bg-cyan-500/15 border border-cyan-500/35 text-xs font-medium text-cyan-200 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" /> Sao chép tuần trước
              </button>
              <button
                type="button"
                onClick={() => openEditModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Tạo / Cập nhật kế hoạch
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-200 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Xuất Excel
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg px-4 py-2.5">
          {error}
        </div>
      )}

      {/* 4-Week Timeline Delta Chart */}
      <div className="enterprise-panel rounded-xl p-4">
        <h2 className="font-display font-semibold text-sm text-white mb-3">
          Timeline biến động nhu cầu bổ sung / giảm theo tuần
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {timelineWeeklyDelta.map((item) => {
            const maxBar = Math.max(15, ...timelineWeeklyDelta.map((x) => Math.abs(x.delta)));
            const pct = Math.min(100, (Math.abs(item.delta) / maxBar) * 100);
            return (
              <div key={item.week} className="enterprise-panel-subtle rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-cyan-300">{item.week}</span>
                  <span className="font-mono-num text-white">{item.total.toLocaleString('vi-VN')} NS</span>
                </div>
                <div className="h-2 rounded-full bg-[#050b1a] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${item.delta >= 0 ? 'bg-cyan-400' : 'bg-rose-500'}`}
                    style={{ width: `${Math.max(8, pct)}%` }}
                  />
                </div>
                <div className="text-[11px] font-mono-num text-slate-300">
                  Cần bổ sung:{' '}
                  <strong className={item.delta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {item.delta >= 0 ? `+${item.delta}` : item.delta}
                  </strong>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Planning Table + Visual 4-Week Progression Bars */}
      <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 border-b border-cyan-500/20">
              <th className="py-2.5 pr-3 text-left font-medium">Vendor</th>
              <th className="py-2.5 px-2 text-right font-medium">Hiện tại</th>
              <th className="py-2.5 px-2 text-right font-medium">Nhu cầu</th>
              <th className="py-2.5 px-2 text-right font-medium">Chênh lệch</th>
              <th className="py-2.5 px-2 text-right font-medium">W48</th>
              <th className="py-2.5 px-2 text-right font-medium">W49</th>
              <th className="py-2.5 px-2 text-right font-medium">W50</th>
              <th className="py-2.5 px-2 text-right font-medium">W51</th>
              <th className="py-2.5 px-3 text-left font-medium min-w-[160px]">Lộ trình 4 tuần</th>
              <th className="py-2.5 px-2 text-left font-medium">Trạng thái</th>
              {canEdit && <th className="py-2.5 pl-2 text-right font-medium">Sửa</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan-500/10">
            {visiblePlans.map((p) => {
              const v = vendors.find((x) => x.id === p.vendorId);
              const gap = p.targetDemand - p.currentHeadcount;
              const maxWeekVal = Math.max(p.w48, p.w49, p.w50, p.w51, 1);
              return (
                <tr key={p.id} className="hover:bg-cyan-500/10 transition-colors">
                  <td className="py-3 pr-3 font-medium text-white whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: v?.color || '#22d3ee' }} />
                      {v?.name || p.vendorId}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-200">{p.currentHeadcount}</td>
                  <td className="py-3 px-2 text-right font-mono-num font-semibold text-white">{p.targetDemand}</td>
                  <td
                    className={`py-3 px-2 text-right font-mono-num font-semibold ${
                      gap >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {gap >= 0 ? `+${gap}` : gap}
                  </td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-300">{p.w48}</td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-300">{p.w49}</td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-300">{p.w50}</td>
                  <td className="py-3 px-2 text-right font-mono-num text-cyan-300 font-semibold">{p.w51}</td>
                  <td className="py-3 px-3">
                    <div className="grid grid-cols-4 gap-1 items-end h-5">
                      {[p.w48, p.w49, p.w50, p.w51].map((val, idx) => (
                        <div
                          key={idx}
                          className="bg-cyan-500/20 rounded-xs overflow-hidden h-full flex items-end"
                          title={`W${48 + idx}: ${val}`}
                        >
                          <div
                            className="w-full bg-gradient-to-t from-blue-500 to-cyan-300"
                            style={{ height: `${Math.max(20, (val / maxWeekVal) * 100)}%` }}
                          />
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-2 whitespace-nowrap">{statusLabel(p.status)}</td>
                  {canEdit && (
                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="p-1.5 rounded hover:bg-cyan-500/20 text-cyan-300"
                        title="Chỉnh sửa kế hoạch"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-cyan-500/30 bg-cyan-500/5 font-semibold text-white">
              <td className="py-3 pr-3">Tổng cộng</td>
              <td className="py-3 px-2 text-right font-mono-num">{totals.current.toLocaleString('vi-VN')}</td>
              <td className="py-3 px-2 text-right font-mono-num">{totals.demand.toLocaleString('vi-VN')}</td>
              <td className="py-3 px-2 text-right font-mono-num text-emerald-300">
                +{totals.demand - totals.current}
              </td>
              <td className="py-3 px-2 text-right font-mono-num">{totals.w48.toLocaleString('vi-VN')}</td>
              <td className="py-3 px-2 text-right font-mono-num">{totals.w49.toLocaleString('vi-VN')}</td>
              <td className="py-3 px-2 text-right font-mono-num">{totals.w50.toLocaleString('vi-VN')}</td>
              <td className="py-3 px-2 text-right font-mono-num text-cyan-300">{totals.w51.toLocaleString('vi-VN')}</td>
              <td colSpan={canEdit ? 3 : 2} />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-lg w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">
                Thiết lập kế hoạch nhân lực 4 tuần
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Vendor</label>
                  <select
                    value={form.vendorId}
                    onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    {vendors
                      .filter((v) => v.status === 'active')
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Trạng thái</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as PlanStatus })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                  >
                    <option value="draft">Draft</option>
                    <option value="submitted">Submitted</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Nhân sự hiện tại</label>
                  <input
                    type="number"
                    min={0}
                    value={form.currentHeadcount}
                    onChange={(e) => setForm({ ...form, currentHeadcount: Number(e.target.value) })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Nhu cầu nhân sự</label>
                  <input
                    type="number"
                    min={0}
                    value={form.targetDemand}
                    onChange={(e) => setForm({ ...form, targetDemand: Number(e.target.value) })}
                    className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {(['w48', 'w49', 'w50', 'w51'] as const).map((wk) => (
                  <div key={wk}>
                    <label className="block text-slate-300 mb-1 uppercase">{wk}</label>
                    <input
                      type="number"
                      min={0}
                      value={form[wk]}
                      onChange={(e) => setForm({ ...form, [wk]: Number(e.target.value) })}
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white font-mono-num"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Ghi chú kế hoạch</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
                  {busy ? 'Đang lưu...' : 'Lưu kế hoạch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
