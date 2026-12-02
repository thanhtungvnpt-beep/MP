import React, { useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  UserMinus,
  ArrowLeftRight,
  TrendingUp,
  Activity,
  AlertCircle,
  ArrowRight,
  X,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { DonutCompositionChart, Sparkline, TrendLineChart } from '../components/Charts';
import type {
  Position,
  PublicUser,
  ReportingCycle,
  ScreenId,
  Team,
  Vendor,
  WorkforceChange,
  WorkforceDetail,
  WorkforceWeekly,
} from '../types/workforce';

interface DashboardScreenProps {
  currentUser: PublicUser;
  vendors: Vendor[];
  teams: Team[];
  positions: Position[];
  cycles: ReportingCycle[];
  selectedWeek: string;
  selectedVendorId: string;
  workforceWeekly: WorkforceWeekly[];
  workforceDetails: WorkforceDetail[];
  workforceChanges: WorkforceChange[];
  onNavigate: (screen: ScreenId) => void;
  onSelectVendorForDeclaration: (vendorId: string) => void;
}

export function DashboardScreen({
  currentUser,
  vendors,
  teams,
  positions,
  cycles,
  selectedWeek,
  selectedVendorId,
  workforceWeekly,
  workforceDetails,
  workforceChanges,
  onNavigate,
  onSelectVendorForDeclaration,
}: DashboardScreenProps) {
  const [drillVendorId, setDrillVendorId] = useState<string | null>(null);
  const [structureTab, setStructureTab] = useState<'team' | 'position' | 'contract'>('team');

  const isVendorScoped = currentUser.roleCode === 'VENDOR' && currentUser.vendorId;
  const effectiveVendorFilter = isVendorScoped ? currentUser.vendorId! : selectedVendorId;

  const visibleVendors = useMemo(() => {
    const base = vendors.filter((v) => v.status !== 'inactive');
    if (effectiveVendorFilter !== 'ALL') {
      return base.filter((v) => v.id === effectiveVendorFilter);
    }
    return base;
  }, [vendors, effectiveVendorFilter]);

  const weekIdx = cycles.findIndex((c) => c.weekCode === selectedWeek);
  const prevWeekCode = weekIdx > 0 ? cycles[weekIdx - 1].weekCode : null;

  // Official records = approved only!
  const currentWeekRecords = useMemo(
    () =>
      workforceWeekly.filter(
        (w) =>
          w.weekCode === selectedWeek &&
          (effectiveVendorFilter === 'ALL' || w.vendorId === effectiveVendorFilter)
      ),
    [workforceWeekly, selectedWeek, effectiveVendorFilter]
  );

  const officialWeekRecords = useMemo(
    () => currentWeekRecords.filter((w) => w.status === 'approved'),
    [currentWeekRecords]
  );

  const pendingWeekRecords = useMemo(
    () => currentWeekRecords.filter((w) => w.status === 'submitted'),
    [currentWeekRecords]
  );

  // KPI computations strictly from approved official data
  const kpis = useMemo(() => {
    const totalCurrent = officialWeekRecords.reduce((s, r) => s + r.closingHeadcount, 0);
    const totalOfficial = officialWeekRecords.reduce((s, r) => s + (r.officialCount ?? 0), 0);
    const totalSeasonal = officialWeekRecords.reduce((s, r) => s + (r.seasonalCount ?? 0), 0);
    const totalOpening = officialWeekRecords.reduce((s, r) => s + r.openingHeadcount, 0);
    const totalHired = officialWeekRecords.reduce((s, r) => s + r.hiredCount, 0);
    const totalResigned = officialWeekRecords.reduce((s, r) => s + r.resignedCount, 0);
    const totalInternal = officialWeekRecords.reduce((s, r) => s + r.internalTransferCount, 0);

    // Net change formula: Tuyển mới - Nghỉ việc
    const netChange = totalHired - totalResigned;
    const turnoverRate = totalOpening > 0 ? (Math.abs(netChange) / totalOpening) * 100 : 0;

    return {
      totalCurrent,
      totalOfficial,
      totalSeasonal,
      totalOpening,
      totalHired,
      totalResigned,
      totalInternal,
      netChange,
      turnoverRate,
    };
  }, [officialWeekRecords]);

  // Vendor table rows
  const vendorRows = useMemo(() => {
    const recentWeeks = cycles.slice(Math.max(0, weekIdx - 3), weekIdx + 1).map((c) => c.weekCode);

    return visibleVendors.map((v) => {
      const curr = workforceWeekly.find((w) => w.vendorId === v.id && w.weekCode === selectedWeek);
      const prev = prevWeekCode
        ? workforceWeekly.find((w) => w.vendorId === v.id && w.weekCode === prevWeekCode)
        : undefined;

      const prevCount = curr?.openingHeadcount ?? prev?.closingHeadcount ?? 0;
      const isOfficial = curr?.status === 'approved';
      const currCount = curr ? curr.closingHeadcount : prevCount;
      const officialCount = curr?.officialCount ?? 0;
      const seasonalCount = curr?.seasonalCount ?? 0;
      const hired = curr?.hiredCount ?? 0;
      const resigned = curr?.resignedCount ?? 0;
      const net = curr ? curr.closingHeadcount - prevCount : 0;
      const pct = prevCount > 0 ? (net / prevCount) * 100 : 0;

      const spark = recentWeeks.map((wk) => {
        const rec = workforceWeekly.find((w) => w.vendorId === v.id && w.weekCode === wk);
        return rec ? rec.closingHeadcount : prevCount;
      });

      return {
        vendor: v,
        curr,
        isOfficial,
        prevCount,
        currCount,
        officialCount,
        seasonalCount,
        hired,
        resigned,
        net,
        pct,
        spark,
      };
    });
  }, [visibleVendors, workforceWeekly, selectedWeek, prevWeekCode, cycles, weekIdx]);

  // Donut slices (Official approved data, or fallback to submitted preview if none approved yet in selected week)
  const donutSlices = useMemo(() => {
    const officialRows = vendorRows.filter((r) => r.isOfficial);
    const sourceRows = officialRows.length > 0 ? officialRows : vendorRows;
    return sourceRows.map((r) => ({
      id: r.vendor.id,
      label: r.vendor.name,
      value: r.currCount,
      color: r.vendor.color,
    }));
  }, [vendorRows]);

  const donutTotal = donutSlices.reduce((s, x) => s + x.value, 0);

  // Multi-week Trend Line (Approved data per cycle)
  const trendPoints = useMemo(() => {
    return cycles
      .filter((c) => c.status !== 'upcoming')
      .map((c) => {
        const approved = workforceWeekly.filter(
          (w) =>
            w.weekCode === c.weekCode &&
            w.status === 'approved' &&
            (effectiveVendorFilter === 'ALL' || w.vendorId === effectiveVendorFilter)
        );
        const total = approved.reduce((s, r) => s + r.closingHeadcount, 0);
        return {
          label: c.weekCode,
          value: total,
        };
      })
      .filter((pt) => pt.value > 0);
  }, [cycles, workforceWeekly, effectiveVendorFilter]);

  // Team & Position breakdown from WorkforceDetails of official records
  const approvedWeeklyIds = useMemo(() => new Set(officialWeekRecords.map((w) => w.id)), [officialWeekRecords]);

  const teamBreakdown = useMemo(() => {
    const relevantDetails = workforceDetails.filter((d) => approvedWeeklyIds.has(d.weeklyId));
    const total = relevantDetails.reduce((s, d) => s + d.quantity, 0) || 1;
    return teams
      .filter((t) => t.status === 'active')
      .map((t) => {
        const count = relevantDetails
          .filter((d) => d.teamId === t.id)
          .reduce((s, d) => s + d.quantity, 0);
        return {
          id: t.id,
          name: t.name,
          code: t.code,
          count,
          pct: (count / total) * 100,
        };
      })
      .sort((a, b) => b.count - a.count);
  }, [workforceDetails, approvedWeeklyIds, teams]);

  const positionBreakdown = useMemo(() => {
    const relevantDetails = workforceDetails.filter((d) => approvedWeeklyIds.has(d.weeklyId));
    const total = relevantDetails.reduce((s, d) => s + d.quantity, 0) || 1;
    return positions
      .filter((p) => p.status === 'active')
      .map((p) => {
        const count = relevantDetails
          .filter((d) => d.positionId === p.id)
          .reduce((s, d) => s + d.quantity, 0);
        return {
          id: p.id,
          name: p.name,
          code: p.code,
          count,
          pct: (count / total) * 100,
        };
      })
      .sort((a, b) => b.count - a.count);
  }, [workforceDetails, approvedWeeklyIds, positions]);

  const contractBreakdown = useMemo(() => {
    const relevantDetails = workforceDetails.filter((d) => approvedWeeklyIds.has(d.weeklyId));
    const official = relevantDetails
      .filter((d) => (d.contractType ?? 'official') === 'official')
      .reduce((s, d) => s + d.quantity, 0);
    const seasonal = relevantDetails
      .filter((d) => d.contractType === 'seasonal')
      .reduce((s, d) => s + d.quantity, 0);
    const total = official + seasonal || 1;
    return [
      {
        id: 'official',
        name: 'Nhân viên chính thức',
        code: 'CHÍNH THỨC',
        count: official,
        pct: (official / total) * 100,
      },
      {
        id: 'seasonal',
        name: 'Nhân viên thời vụ',
        code: 'THỜI VỤ',
        count: seasonal,
        pct: (seasonal / total) * 100,
      },
    ];
  }, [workforceDetails, approvedWeeklyIds]);

  const weekChanges = useMemo(
    () =>
      workforceChanges.filter(
        (c) =>
          c.weekCode === selectedWeek &&
          (effectiveVendorFilter === 'ALL' || c.vendorId === effectiveVendorFilter)
      ),
    [workforceChanges, selectedWeek, effectiveVendorFilter]
  );

  // Vendor Drilldown Data
  const drillVendor = vendors.find((v) => v.id === drillVendorId);
  const drillWeekly = drillVendorId
    ? workforceWeekly.find((w) => w.vendorId === drillVendorId && w.weekCode === selectedWeek)
    : undefined;
  const drillDetails = drillWeekly ? workforceDetails.filter((d) => d.weeklyId === drillWeekly.id) : [];

  const statusBadge = (status?: string) => {
    switch (status) {
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
            <CheckCircle2 className="w-3 h-3" /> Đã xác nhận
          </span>
        );
      case 'submitted':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
            <Clock className="w-3 h-3" /> Chờ xác nhận
          </span>
        );
      case 'rejected':
        return <span className="text-[11px] font-medium text-rose-300">Từ chối</span>;
      case 'draft':
        return <span className="text-[11px] font-medium text-slate-400">Bản nháp</span>;
      default:
        return <span className="text-[11px] font-medium text-slate-500">Chưa khai báo</span>;
    }
  };

  return (
    <div className="space-y-5">
      {/* Pending Approval Notice */}
      {pendingWeekRecords.length > 0 && (
        <div className="enterprise-panel rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-400/35 bg-amber-500/5">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Tuần <strong>{selectedWeek}</strong> hiện có{' '}
              <strong className="font-mono-num text-white">{pendingWeekRecords.length}</strong> Vendor đang chờ Planner xác nhận. Chỉ số liệu đã xác nhận chính thức mới được tổng hợp vào KPI và Báo cáo.
            </span>
          </div>
          {(currentUser.roleCode === 'ADMIN' || currentUser.roleCode === 'PLANNER') && (
            <button
              type="button"
              onClick={() => onNavigate('approval')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#050b1a] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Mở Xác nhận (Planner) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Top 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="enterprise-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Tổng nhân sự</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-white mt-2">
            {kpis.totalCurrent.toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-cyan-300 mt-1 font-mono-num">
            CT: {kpis.totalOfficial.toLocaleString('vi-VN')} · TV: {kpis.totalSeasonal.toLocaleString('vi-VN')}
          </div>
          <div className="text-[10px] text-emerald-300/90 mt-0.5 font-mono-num">
            {officialWeekRecords.length}/{visibleVendors.length} Vendor chính thức
          </div>
        </div>

        <div className="enterprise-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Tuyển mới</span>
            <UserPlus className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-emerald-300 mt-2">
            +{kpis.totalHired.toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Tuần {selectedWeek}</div>
        </div>

        <div className="enterprise-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Nghỉ việc</span>
            <UserMinus className="w-4 h-4 text-rose-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-rose-300 mt-2">
            -{kpis.totalResigned.toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Tuần {selectedWeek}</div>
        </div>

        <div className="enterprise-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Điều chuyển nội bộ</span>
            <ArrowLeftRight className="w-4 h-4 text-sky-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-sky-300 mt-2">
            {kpis.totalInternal.toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Chuyển nhóm / chức danh
          </div>
        </div>

        <div className="enterprise-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Biến động ròng</span>
            <TrendingUp className="w-4 h-4 text-cyan-400" />
          </div>
          <div
            className={`font-mono-num text-2xl font-bold mt-2 ${
              kpis.netChange >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {kpis.netChange >= 0 ? `+${kpis.netChange}` : kpis.netChange}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Tuyển mới − Nghỉ việc</div>
        </div>

        <div className="enterprise-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Tỷ lệ biến động</span>
            <Activity className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-white mt-2">
            {kpis.turnoverRate.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1">So với đầu tuần</div>
        </div>
      </div>

      {/* Main Grid: Area A (7-Vendor Table) + Area B & C (Donut + Trend) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Area A: 7-Vendor Table */}
        <div className="xl:col-span-7 enterprise-panel rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-cyan-500/20">
            <div>
              <h2 className="font-display font-semibold text-sm text-white">
                Biến động nhân sự theo Vendor ({selectedWeek})
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Nhấn vào từng dòng Vendor để xem cơ cấu chi tiết theo Nhóm & Chức danh
              </p>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 pr-2 text-left font-medium">Vendor</th>
                  <th className="py-2 px-2 text-right font-medium">Tuần trước</th>
                  <th className="py-2 px-2 text-right font-medium">Tuần này</th>
                  <th className="py-2 px-2 text-right font-medium">Chính thức</th>
                  <th className="py-2 px-2 text-right font-medium">Thời vụ</th>
                  <th className="py-2 px-2 text-right font-medium">Tăng (+)</th>
                  <th className="py-2 px-2 text-right font-medium">Giảm (-)</th>
                  <th className="py-2 px-2 text-right font-medium">Ròng</th>
                  <th className="py-2 px-2 text-right font-medium">Tỷ lệ</th>
                  <th className="py-2 px-2 text-center font-medium">Xu hướng</th>
                  <th className="py-2 pl-2 text-left font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {vendorRows.map((row) => (
                  <tr
                    key={row.vendor.id}
                    onClick={() => setDrillVendorId(row.vendor.id)}
                    className="hover:bg-cyan-500/10 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-2 font-medium text-white whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: row.vendor.color }}
                        />
                        <span>{row.vendor.name}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-300">
                      {row.prevCount.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-white">
                      {row.currCount.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-cyan-300">
                      {row.officialCount.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-amber-300">
                      {row.seasonalCount.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-emerald-300">
                      +{row.hired}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-rose-300">
                      -{row.resigned}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono-num font-semibold ${
                        row.net >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {row.net >= 0 ? `+${row.net}` : row.net}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono-num ${
                        row.pct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {row.pct >= 0 ? `+${row.pct.toFixed(1)}%` : `${row.pct.toFixed(1)}%`}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <Sparkline values={row.spark} color={row.vendor.color} />
                    </td>
                    <td className="py-2.5 pl-2 whitespace-nowrap">{statusBadge(row.curr?.status)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-cyan-500/30 bg-cyan-500/5 font-semibold text-white">
                  <td className="py-2.5 pr-2">Tổng (đã xác nhận)</td>
                  <td className="py-2.5 px-2 text-right font-mono-num">
                    {kpis.totalOpening.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-cyan-300">
                    {kpis.totalCurrent.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-cyan-200">
                    {kpis.totalOfficial.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-amber-200">
                    {kpis.totalSeasonal.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-emerald-300">+{kpis.totalHired}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-rose-300">-{kpis.totalResigned}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-emerald-300">
                    {kpis.netChange >= 0 ? `+${kpis.netChange}` : kpis.netChange}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num">{kpis.turnoverRate.toFixed(1)}%</td>
                  <td colSpan={2} className="py-2.5 pl-2 text-[11px] font-normal text-slate-400">
                    {officialWeekRecords.length}/{visibleVendors.length} Vendor chính thức
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Right Stack: Area B (Donut) + Area C (Multi-week Trend) */}
        <div className="xl:col-span-5 space-y-5">
          <div className="enterprise-panel rounded-xl p-4">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-cyan-500/20">
              <h2 className="font-display font-semibold text-sm text-white">
                Cơ cấu nhân sự theo Vendor ({selectedWeek})
              </h2>
              <span className="text-[11px] text-cyan-300 font-mono-num">
                {donutTotal.toLocaleString('vi-VN')} nhân sự
              </span>
            </div>
            <DonutCompositionChart
              slices={donutSlices}
              centerValue={donutTotal.toLocaleString('vi-VN')}
              centerLabel="Tổng nhân sự"
              onSelectSlice={(id) => setDrillVendorId(id)}
            />
          </div>

          <div className="enterprise-panel rounded-xl p-4">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-cyan-500/20">
              <h2 className="font-display font-semibold text-sm text-white">
                Xu hướng tổng nhân sự ({trendPoints.length} tuần gần nhất)
              </h2>
              <span className="text-[11px] text-slate-400">Số liệu đã xác nhận</span>
            </div>
            <TrendLineChart points={trendPoints} height={155} />
          </div>
        </div>
      </div>

      {/* Bottom Row: Area D & E (Team & Position Structure) + Area F (Weekly Change Log) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Area D & E: Team & Position */}
        <div className="lg:col-span-7 enterprise-panel rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-cyan-500/20">
            <h2 className="font-display font-semibold text-sm text-white">
              Cơ cấu theo Nhóm / Chức danh / Hợp đồng ({selectedWeek})
            </h2>
            <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#060f24] border border-cyan-500/25">
              <button
                type="button"
                onClick={() => setStructureTab('team')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  structureTab === 'team' ? 'bg-cyan-500 text-[#041024]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Theo Nhóm / Team
              </button>
              <button
                type="button"
                onClick={() => setStructureTab('position')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  structureTab === 'position' ? 'bg-cyan-500 text-[#041024]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Theo Chức danh
              </button>
              <button
                type="button"
                onClick={() => setStructureTab('contract')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  structureTab === 'contract' ? 'bg-cyan-500 text-[#041024]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Theo Hợp đồng
              </button>
            </div>
          </div>

          {officialWeekRecords.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Chưa có khai báo nào được Planner xác nhận cho tuần {selectedWeek}.
            </div>
          ) : (
            <div className="space-y-3">
              {(structureTab === 'team'
                ? teamBreakdown
                : structureTab === 'position'
                  ? positionBreakdown
                  : contractBreakdown
              ).map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 font-medium">
                      {item.name} <span className="text-slate-500 font-mono-num">({item.code})</span>
                    </span>
                    <span className="font-mono-num text-white">
                      {item.count.toLocaleString('vi-VN')}{' '}
                      <span className="text-cyan-300">({item.pct.toFixed(1)}%)</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#061026] overflow-hidden border border-cyan-500/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Area F: Weekly Movements History */}
        <div className="lg:col-span-5 enterprise-panel rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-cyan-500/20">
            <h2 className="font-display font-semibold text-sm text-white">
              Lịch sử biến động trong tuần ({selectedWeek})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('changes')}
              className="text-xs text-cyan-300 hover:text-cyan-200 transition-colors"
            >
              Xem chi tiết →
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-3 text-center">
            <div className="enterprise-panel-subtle rounded-lg p-2">
              <div className="text-[11px] text-slate-400">Tuyển mới</div>
              <div className="font-mono-num text-sm font-bold text-emerald-300">+{kpis.totalHired}</div>
            </div>
            <div className="enterprise-panel-subtle rounded-lg p-2">
              <div className="text-[11px] text-slate-400">Nghỉ việc</div>
              <div className="font-mono-num text-sm font-bold text-rose-300">-{kpis.totalResigned}</div>
            </div>
            <div className="enterprise-panel-subtle rounded-lg p-2">
              <div className="text-[11px] text-slate-400">Điều chuyển</div>
              <div className="font-mono-num text-sm font-bold text-sky-300">{kpis.totalInternal}</div>
            </div>
          </div>

          <div className="space-y-2 overflow-y-auto max-h-56 pr-1">
            {weekChanges.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Chưa có sự kiện biến động chi tiết được ghi nhận trong tuần {selectedWeek}.
              </div>
            ) : (
              weekChanges.slice(0, 6).map((chg) => {
                const v = vendors.find((x) => x.id === chg.vendorId);
                return (
                  <div
                    key={chg.id}
                    className="enterprise-panel-subtle rounded-lg px-3 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">
                        {v?.name} · {chg.employeeNameOrRef}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">{chg.reason}</div>
                    </div>
                    <span
                      className={`font-mono-num text-xs font-semibold shrink-0 ${
                        chg.changeType === 'NEW_HIRE'
                          ? 'text-emerald-300'
                          : chg.changeType === 'RESIGNATION'
                            ? 'text-rose-300'
                            : 'text-sky-300'
                      }`}
                    >
                      {chg.changeType === 'NEW_HIRE' ? `+${chg.quantity}` : chg.changeType === 'RESIGNATION' ? `-${chg.quantity}` : `${chg.quantity}`}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Vendor Detail Drilldown Modal */}
      {drillVendor && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-2xl w-full p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <div>
                <h3 className="font-display font-semibold text-base text-white">
                  Chi tiết nhân lực Vendor: {drillVendor.name} ({selectedWeek})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Phụ trách: {drillVendor.managerName} · {drillVendor.contactInfo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillVendorId(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {drillWeekly ? (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center">
                  <div className="enterprise-panel-subtle rounded-lg p-2.5">
                    <div className="text-[11px] text-slate-400">Đầu tuần</div>
                    <div className="font-mono-num text-base font-bold text-white">
                      {drillWeekly.openingHeadcount}
                    </div>
                  </div>
                  <div className="enterprise-panel-subtle rounded-lg p-2.5">
                    <div className="text-[11px] text-slate-400">Tuyển mới</div>
                    <div className="font-mono-num text-base font-bold text-emerald-300">
                      +{drillWeekly.hiredCount}
                    </div>
                  </div>
                  <div className="enterprise-panel-subtle rounded-lg p-2.5">
                    <div className="text-[11px] text-slate-400">Nghỉ việc</div>
                    <div className="font-mono-num text-base font-bold text-rose-300">
                      -{drillWeekly.resignedCount}
                    </div>
                  </div>
                  <div className="enterprise-panel-subtle rounded-lg p-2.5">
                    <div className="text-[11px] text-slate-400">Cuối tuần</div>
                    <div className="font-mono-num text-base font-bold text-cyan-300">
                      {drillWeekly.closingHeadcount}
                    </div>
                  </div>
                  <div className="enterprise-panel-subtle rounded-lg p-2.5">
                    <div className="text-[11px] text-slate-400">Chính thức</div>
                    <div className="font-mono-num text-base font-bold text-cyan-200">
                      {drillWeekly.officialCount ?? 0}
                    </div>
                  </div>
                  <div className="enterprise-panel-subtle rounded-lg p-2.5">
                    <div className="text-[11px] text-slate-400">Thời vụ</div>
                    <div className="font-mono-num text-base font-bold text-amber-300">
                      {drillWeekly.seasonalCount ?? 0}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-400 border-b border-cyan-500/20">
                        <th className="py-2 text-left">Chức danh</th>
                        <th className="py-2 text-left">Nhóm / Team</th>
                        <th className="py-2 text-left">Loại hợp đồng</th>
                        <th className="py-2 text-right">Số lượng</th>
                        <th className="py-2 pl-3 text-left">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cyan-500/10">
                      {drillDetails.map((d) => {
                        const pos = positions.find((p) => p.id === d.positionId);
                        const tm = teams.find((t) => t.id === d.teamId);
                        const isSeasonal = d.contractType === 'seasonal';
                        return (
                          <tr key={d.id}>
                            <td className="py-2 text-white font-medium">{pos?.name ?? d.positionId}</td>
                            <td className="py-2 text-slate-300">{tm?.name ?? d.teamId}</td>
                            <td className="py-2">
                              <span className={isSeasonal ? 'text-amber-300' : 'text-cyan-300'}>
                                {isSeasonal ? 'Nhân viên thời vụ' : 'Nhân viên chính thức'}
                              </span>
                            </td>
                            <td className="py-2 text-right font-mono-num font-semibold text-cyan-300">
                              {d.quantity.toLocaleString('vi-VN')}
                            </td>
                            <td className="py-2 pl-3 text-slate-400">{d.note || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-cyan-500/20">
                  {currentUser.roleCode !== 'VIEWER' && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectVendorForDeclaration(drillVendor.id);
                        setDrillVendorId(null);
                      }}
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
                    >
                      Mở khai báo tuần {selectedWeek}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                Vendor {drillVendor.name} chưa có bản khai báo cho tuần {selectedWeek}.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
