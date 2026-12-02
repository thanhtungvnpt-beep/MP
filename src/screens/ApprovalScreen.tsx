import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Eye,
  AlertTriangle,
  CheckCheck,
  History,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  ApprovalHistoryRecord,
  Position,
  PublicUser,
  ReportingCycle,
  Team,
  Vendor,
  WorkforceDetail,
  WorkforceWeekly,
} from '../types/workforce';

interface ApprovalScreenProps {
  currentUser: PublicUser;
  vendors: Vendor[];
  positions: Position[];
  teams: Team[];
  cycles: ReportingCycle[];
  selectedWeek: string;
  workforceWeekly: WorkforceWeekly[];
  workforceDetails: WorkforceDetail[];
  approvalHistory: ApprovalHistoryRecord[];
  onRefresh: () => Promise<void>;
}

export function ApprovalScreen({
  currentUser,
  vendors,
  positions,
  teams,
  cycles,
  selectedWeek,
  workforceWeekly,
  workforceDetails,
  approvalHistory,
  onRefresh,
}: ApprovalScreenProps) {
  const [tab, setTab] = useState<'submitted' | 'approved' | 'rejected'>('submitted');
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canDecide = currentUser.roleCode === 'ADMIN' || currentUser.roleCode === 'PLANNER';

  const detectAnomalies = (w: WorkforceWeekly): string[] => {
    const warnings: string[] = [];
    const delta = w.closingHeadcount - w.openingHeadcount;
    const pct = w.openingHeadcount > 0 ? Math.abs(delta / w.openingHeadcount) * 100 : 0;

    if (delta <= -5 || (delta < 0 && pct >= 3)) {
      warnings.push(`Nhân sự giảm mạnh (${delta} người / ${pct.toFixed(1)}%)`);
    } else if (pct >= 5) {
      warnings.push(`Biến động lớn (${pct.toFixed(1)}% so với tuần trước)`);
    }

    const adj = w.adjustmentCount ?? 0;
    const expected = w.openingHeadcount + w.hiredCount - w.resignedCount + adj;
    if (w.closingHeadcount !== expected) {
      warnings.push(`Số liệu không khớp công thức (Lệch ${w.closingHeadcount - expected})`);
    }
    if (w.closingHeadcount === 0) {
      warnings.push('Chưa khai báo đầy đủ (tổng = 0)');
    }
    return warnings;
  };

  const tabCounts = useMemo(() => {
    const byWeek = workforceWeekly.filter((w) => w.weekCode === selectedWeek);
    return {
      submitted: byWeek.filter((w) => w.status === 'submitted').length,
      approved: byWeek.filter((w) => w.status === 'approved').length,
      rejected: byWeek.filter((w) => w.status === 'rejected').length,
    };
  }, [workforceWeekly, selectedWeek]);

  const filteredList = useMemo(() => {
    return workforceWeekly
      .filter((w) => w.status === tab && w.weekCode === selectedWeek)
      .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  }, [workforceWeekly, tab, selectedWeek]);

  const handleApprove = async (weeklyId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await api.approveWeekly(weeklyId);
      await onRefresh();
      setInspectId(null);
      setNotice('Đã xác nhận chính thức! Dữ liệu trên Dashboard và Báo cáo đã được tự động cập nhật.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Xác nhận thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveAll = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = (await api.approveAllWeekly(selectedWeek)) as { approvedCount: number };
      await onRefresh();
      setNotice(`Đã xác nhận tất cả ${res.approvedCount} khai báo tuần ${selectedWeek}. Dashboard đã cập nhật.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Xác nhận hàng loạt thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTargetId) return;
    setBusy(true);
    try {
      await api.rejectWeekly(rejectTargetId, rejectReason);
      await onRefresh();
      setRejectTargetId(null);
      setRejectReason('');
      setInspectId(null);
      setNotice('Đã trả lại bản khai báo và yêu cầu Vendor cập nhật lại.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Thao tác thất bại.');
    } finally {
      setBusy(false);
    }
  };

  // Inspection data comparing current vs previous week
  const inspectWeekly = workforceWeekly.find((w) => w.id === inspectId);
  const inspectVendor = inspectWeekly ? vendors.find((v) => v.id === inspectWeekly.vendorId) : undefined;
  const cycleIdx = cycles.findIndex((c) => c.weekCode === inspectWeekly?.weekCode);
  const prevWeekCode = cycleIdx > 0 ? cycles[cycleIdx - 1].weekCode : null;
  const prevInspectWeekly =
    inspectWeekly && prevWeekCode
      ? workforceWeekly.find((w) => w.vendorId === inspectWeekly.vendorId && w.weekCode === prevWeekCode)
      : undefined;

  const inspectDetails = inspectWeekly ? workforceDetails.filter((d) => d.weeklyId === inspectWeekly.id) : [];
  const prevInspectDetails = prevInspectWeekly
    ? workforceDetails.filter((d) => d.weeklyId === prevInspectWeekly.id)
    : [];

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="enterprise-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-base text-white">
            Xác nhận dữ liệu nhân lực — Outsourcing Planner ({selectedWeek})
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Kiểm tra đối soát tuần trước/tuần này, cảnh báo bất thường và xác nhận đưa vào báo cáo chính thức
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060f24] border border-cyan-500/25 text-xs">
            <button
              type="button"
              onClick={() => setTab('submitted')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                tab === 'submitted' ? 'bg-amber-500 text-[#050b1a] font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              Chờ xác nhận ({tabCounts.submitted})
            </button>
            <button
              type="button"
              onClick={() => setTab('approved')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                tab === 'approved' ? 'bg-emerald-500 text-[#050b1a] font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              Đã xác nhận ({tabCounts.approved})
            </button>
            <button
              type="button"
              onClick={() => setTab('rejected')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                tab === 'rejected' ? 'bg-rose-500 text-white font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              Từ chối ({tabCounts.rejected})
            </button>
          </div>

          {canDecide && tab === 'submitted' && tabCounts.submitted > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleApproveAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#041024] text-xs font-bold whitespace-nowrap transition-colors"
            >
              <CheckCheck className="w-4 h-4" /> Xác nhận tất cả
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl px-4 py-3 bg-cyan-500/15 border border-cyan-400/35 text-xs text-cyan-100">
          {notice}
        </div>
      )}

      {/* Main Approval Queue Table */}
      <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
        {filteredList.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Không có bản khai báo nào trong mục này cho tuần {selectedWeek}.
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-cyan-500/20">
                <th className="py-2.5 pr-3 text-left">Vendor</th>
                <th className="py-2.5 px-2 text-left">Tuần</th>
                <th className="py-2.5 px-2 text-right">Tổng nhân sự</th>
                <th className="py-2.5 px-2 text-right">Chính thức</th>
                <th className="py-2.5 px-2 text-right">Thời vụ</th>
                <th className="py-2.5 px-2 text-right">Tuần trước</th>
                <th className="py-2.5 px-2 text-right">Chênh lệch</th>
                <th className="py-2.5 px-3 text-left">Cảnh báo kiểm tra</th>
                <th className="py-2.5 px-2 text-left">Thời gian gửi</th>
                <th className="py-2.5 pl-2 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {filteredList.map((w) => {
                const vendor = vendors.find((v) => v.id === w.vendorId);
                const delta = w.closingHeadcount - w.openingHeadcount;
                const warnings = detectAnomalies(w);
                return (
                  <tr key={w.id} className="hover:bg-cyan-500/10 transition-colors">
                    <td className="py-3 pr-3 font-medium text-white whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: vendor?.color || '#22d3ee' }} />
                        {vendor?.name || w.vendorId}
                      </span>
                    </td>
                    <td className="py-3 px-2 font-mono-num text-cyan-300">{w.weekCode}</td>
                    <td className="py-3 px-2 text-right font-mono-num font-bold text-white">
                      {w.closingHeadcount.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-2 text-right font-mono-num text-cyan-300">
                      {(w.officialCount ?? 0).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-2 text-right font-mono-num text-amber-300">
                      {(w.seasonalCount ?? 0).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-2 text-right font-mono-num text-slate-300">
                      {w.openingHeadcount.toLocaleString('vi-VN')}
                    </td>
                    <td
                      className={`py-3 px-2 text-right font-mono-num font-semibold ${
                        delta >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {delta >= 0 ? `+${delta}` : delta}
                    </td>
                    <td className="py-3 px-3">
                      {warnings.length > 0 ? (
                        <div className="flex items-start gap-1.5 text-amber-300">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{warnings.join(' · ')}</span>
                        </div>
                      ) : (
                        <span className="text-emerald-300/90">Số liệu hợp lệ</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-slate-400 font-mono-num whitespace-nowrap">
                      {w.submittedAt ? new Date(w.submittedAt).toLocaleString('vi-VN') : '—'}
                    </td>
                    <td className="py-3 pl-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectId(w.id)}
                          className="p-1.5 rounded bg-[#0c1d45] hover:bg-cyan-500/20 text-cyan-300"
                          title="Xem chi tiết & So sánh tuần trước"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canDecide && w.status === 'submitted' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApprove(w.id)}
                              className="p-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300"
                              title="Xác nhận"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejectTargetId(w.id);
                                setRejectReason('');
                              }}
                              className="p-1.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300"
                              title="Từ chối / Yêu cầu khai báo lại"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Approval History Log */}
      <div className="enterprise-panel rounded-xl p-4">
        <div className="flex items-center gap-2 pb-3 mb-3 border-b border-cyan-500/20">
          <History className="w-4 h-4 text-cyan-400" />
          <h2 className="font-display font-semibold text-sm text-white">Lịch sử xác nhận gần đây</h2>
        </div>
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {approvalHistory.slice(0, 12).map((h) => {
            const v = vendors.find((x) => x.id === h.vendorId);
            return (
              <div
                key={h.id}
                className="enterprise-panel-subtle rounded-lg px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{v?.name || h.vendorId}</span>
                  <span className="text-cyan-300 font-mono-num mx-1.5">({h.weekCode})</span>
                  <span
                    className={
                      h.action === 'approved'
                        ? 'text-emerald-300'
                        : h.action === 'rejected'
                          ? 'text-rose-300'
                          : 'text-amber-300'
                    }
                  >
                    {h.action.toUpperCase()}
                  </span>
                  <span className="text-slate-400 ml-2">· {h.comment}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num shrink-0">
                  {h.actorName} · {new Date(h.timestamp).toLocaleString('vi-VN')}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detail Inspection & Comparison Modal */}
      {inspectWeekly && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-3xl w-full p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <div>
                <h3 className="font-display font-semibold text-base text-white">
                  Đối soát khai báo: {inspectVendor?.name} — {inspectWeekly.weekCode} (v{inspectWeekly.version})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  So sánh trực tiếp với tuần {prevWeekCode || 'trước'} theo từng Chức danh và Nhóm/Team
                  {inspectWeekly.previousVersions && inspectWeekly.previousVersions.length > 0
                    ? ` · Đã lưu ${inspectWeekly.previousVersions.length} phiên bản lịch sử`
                    : ''}
                  {inspectWeekly.adjustmentCount ? ` · Điều chỉnh duyệt: ${inspectWeekly.adjustmentCount > 0 ? `+${inspectWeekly.adjustmentCount}` : inspectWeekly.adjustmentCount}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setInspectId(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Tuần trước</div>
                  <div className="font-mono-num text-base font-bold text-slate-200">
                    {inspectWeekly.openingHeadcount}
                  </div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Tuyển mới</div>
                  <div className="font-mono-num text-base font-bold text-emerald-300">
                    +{inspectWeekly.hiredCount}
                  </div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Nghỉ việc</div>
                  <div className="font-mono-num text-base font-bold text-rose-300">
                    -{inspectWeekly.resignedCount}
                  </div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">ĐC nội bộ</div>
                  <div className="font-mono-num text-base font-bold text-sky-300">
                    {inspectWeekly.internalTransferCount}
                  </div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Tuần này</div>
                  <div className="font-mono-num text-base font-bold text-cyan-300">
                    {inspectWeekly.closingHeadcount}
                  </div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Chính thức</div>
                  <div className="font-mono-num text-base font-bold text-cyan-200">
                    {inspectWeekly.officialCount ?? 0}
                  </div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Thời vụ</div>
                  <div className="font-mono-num text-base font-bold text-amber-300">
                    {inspectWeekly.seasonalCount ?? 0}
                  </div>
                </div>
              </div>

              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-cyan-500/20">
                    <th className="py-2 text-left">Chức danh</th>
                    <th className="py-2 text-left">Nhóm / Team</th>
                    <th className="py-2 text-left">Loại hợp đồng</th>
                    <th className="py-2 text-right">Tuần trước</th>
                    <th className="py-2 text-right">Tuần này</th>
                    <th className="py-2 text-right">Chênh lệch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-500/10">
                  {inspectDetails.map((d) => {
                    const pos = positions.find((p) => p.id === d.positionId);
                    const tm = teams.find((t) => t.id === d.teamId);
                    const contract = d.contractType ?? 'official';
                    const prevMatch = prevInspectDetails.find(
                      (pd) =>
                        pd.positionId === d.positionId &&
                        pd.teamId === d.teamId &&
                        (pd.contractType ?? 'official') === contract
                    );
                    const prevQty = prevMatch?.quantity ?? 0;
                    const diff = d.quantity - prevQty;
                    return (
                      <tr key={d.id}>
                        <td className="py-2 text-white font-medium">{pos?.name}</td>
                        <td className="py-2 text-slate-300">{tm?.name}</td>
                        <td className="py-2">
                          <span className={contract === 'seasonal' ? 'text-amber-300' : 'text-cyan-300'}>
                            {contract === 'seasonal' ? 'Nhân viên thời vụ' : 'Nhân viên chính thức'}
                          </span>
                        </td>
                        <td className="py-2 text-right font-mono-num text-slate-400">{prevQty}</td>
                        <td className="py-2 text-right font-mono-num text-white font-semibold">{d.quantity}</td>
                        <td
                          className={`py-2 text-right font-mono-num font-semibold ${
                            diff > 0 ? 'text-emerald-300' : diff < 0 ? 'text-rose-300' : 'text-slate-400'
                          }`}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {canDecide && inspectWeekly.status === 'submitted' && (
                <div className="flex justify-end gap-2 pt-3 border-t border-cyan-500/20">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRejectTargetId(inspectWeekly.id);
                      setRejectReason('');
                    }}
                    className="px-4 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 font-semibold"
                  >
                    Từ chối / Yêu cầu khai báo lại
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApprove(inspectWeekly.id)}
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#041024] font-bold"
                  >
                    Xác nhận chính thức
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTargetId && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">Yêu cầu Vendor khai báo lại</h3>
              <button type="button" onClick={() => setRejectTargetId(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Lý do từ chối / nội dung cần điều chỉnh *</label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Ví dụ: Số lượng QC giảm đột biến chưa khớp biến động nghỉ việc..."
                  className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTargetId(null)}
                  className="px-4 py-2 rounded-lg text-slate-300 hover:bg-white/5"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold"
                >
                  Xác nhận từ chối
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
