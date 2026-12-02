import React, { useMemo, useState } from 'react';
import { BarChart3, Download, FileText } from 'lucide-react';
import {
  DonutCompositionChart,
  HireResignComparisonChart,
  TrendLineChart,
} from '../components/Charts';
import { exportHtmlReportAsPdf, exportRowsToExcel } from '../utils/excel';
import type {
  Position,
  ReportingCycle,
  Team,
  Vendor,
  WorkforceChange,
  WorkforceDetail,
  WorkforcePlan,
  WorkforceWeekly,
} from '../types/workforce';

interface ReportsScreenProps {
  vendors: Vendor[];
  teams: Team[];
  positions: Position[];
  cycles: ReportingCycle[];
  selectedWeek: string;
  workforceWeekly: WorkforceWeekly[];
  workforceDetails: WorkforceDetail[];
  workforceChanges: WorkforceChange[];
  workforcePlans: WorkforcePlan[];
}

type ReportTab =
  | 'overview'
  | 'movements'
  | 'monthly'
  | 'by_vendor'
  | 'by_team'
  | 'by_position'
  | 'by_contract'
  | 'plan_fulfillment'
  | 'hiring'
  | 'resignation'
  | 'transfers';

const REPORT_TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'overview', label: 'Tổng quan' },
  { id: 'movements', label: 'Biến động tuần' },
  { id: 'monthly', label: 'Xu hướng tháng' },
  { id: 'by_vendor', label: 'Theo Vendor' },
  { id: 'by_team', label: 'Theo Nhóm / Team' },
  { id: 'by_position', label: 'Theo Chức danh' },
  { id: 'by_contract', label: 'Theo Hợp đồng' },
  { id: 'plan_fulfillment', label: 'Đáp ứng kế hoạch' },
  { id: 'hiring', label: 'Xu hướng tuyển mới' },
  { id: 'resignation', label: 'Xu hướng nghỉ việc' },
  { id: 'transfers', label: 'Điều chuyển nội bộ' },
];

export function ReportsScreen({
  vendors,
  teams,
  positions,
  cycles,
  selectedWeek,
  workforceWeekly,
  workforceDetails,
  workforceChanges,
  workforcePlans,
}: ReportsScreenProps) {
  const [tab, setTab] = useState<ReportTab>('overview');
  const [compareMode, setCompareMode] = useState<'prev_week' | 'prev_month'>('prev_week');

  const weekIdx = cycles.findIndex((c) => c.weekCode === selectedWeek);
  const compareWeekCode =
    compareMode === 'prev_week'
      ? weekIdx > 0
        ? cycles[weekIdx - 1].weekCode
        : selectedWeek
      : weekIdx >= 4
        ? cycles[weekIdx - 4].weekCode
        : cycles[0]?.weekCode || selectedWeek;

  // Official approved records only
  const officialCurrent = useMemo(
    () => workforceWeekly.filter((w) => w.weekCode === selectedWeek && w.status === 'approved'),
    [workforceWeekly, selectedWeek]
  );
  const officialCompare = useMemo(
    () => workforceWeekly.filter((w) => w.weekCode === compareWeekCode && w.status === 'approved'),
    [workforceWeekly, compareWeekCode]
  );

  const summary = useMemo(() => {
    const total = officialCurrent.reduce((s, r) => s + r.closingHeadcount, 0);
    const official = officialCurrent.reduce((s, r) => s + (r.officialCount ?? 0), 0);
    const seasonal = officialCurrent.reduce((s, r) => s + (r.seasonalCount ?? 0), 0);
    const compareTotal = officialCompare.reduce((s, r) => s + r.closingHeadcount, 0);
    const hired = officialCurrent.reduce((s, r) => s + r.hiredCount, 0);
    const resigned = officialCurrent.reduce((s, r) => s + r.resignedCount, 0);
    const net = hired - resigned;
    const rate = compareTotal > 0 ? (net / compareTotal) * 100 : 0;
    return { total, official, seasonal, compareTotal, hired, resigned, net, rate };
  }, [officialCurrent, officialCompare]);

  const weeklySeries = useMemo(() => {
    return cycles
      .filter((c) => c.status !== 'upcoming')
      .map((c) => {
        const rows = workforceWeekly.filter((w) => w.weekCode === c.weekCode && w.status === 'approved');
        const total = rows.reduce((s, r) => s + r.closingHeadcount, 0);
        const hired = rows.reduce((s, r) => s + r.hiredCount, 0);
        const resigned = rows.reduce((s, r) => s + r.resignedCount, 0);
        return { label: c.weekCode, value: total, hired, resigned, net: hired - resigned };
      })
      .filter((p) => p.value > 0);
  }, [cycles, workforceWeekly]);

  const monthlySeries = useMemo(() => {
    const byMonth = new Map<string, { weeks: string[]; lastTotal: number; hired: number; resigned: number }>();
    cycles
      .filter((c) => c.status !== 'upcoming')
      .forEach((c) => {
        const rows = workforceWeekly.filter((w) => w.weekCode === c.weekCode && w.status === 'approved');
        const total = rows.reduce((s, r) => s + r.closingHeadcount, 0);
        if (total === 0) return;
        const hired = rows.reduce((s, r) => s + r.hiredCount, 0);
        const resigned = rows.reduce((s, r) => s + r.resignedCount, 0);
        const prev = byMonth.get(c.month) ?? { weeks: [], lastTotal: 0, hired: 0, resigned: 0 };
        prev.weeks.push(c.weekCode);
        prev.lastTotal = total;
        prev.hired += hired;
        prev.resigned += resigned;
        byMonth.set(c.month, prev);
      });
    return Array.from(byMonth.entries()).map(([month, data]) => ({
      label: month,
      value: data.lastTotal,
      hired: data.hired,
      resigned: data.resigned,
      net: data.hired - data.resigned,
      weeksLabel: data.weeks.join(', '),
    }));
  }, [cycles, workforceWeekly]);

  const planFulfillmentRows = useMemo(() => {
    return vendors
      .filter((v) => v.status !== 'inactive')
      .map((v) => {
        const curr = officialCurrent.find((w) => w.vendorId === v.id);
        const plan = workforcePlans.find((p) => p.vendorId === v.id);
        const actual = curr?.closingHeadcount ?? plan?.currentHeadcount ?? 0;
        const target = plan?.targetDemand ?? 0;
        const gap = actual - target;
        const rate = target > 0 ? (actual / target) * 100 : 100;
        return {
          vendor: v,
          actual,
          target,
          gap,
          rate,
          status: plan?.status ?? 'draft',
        };
      });
  }, [vendors, officialCurrent, workforcePlans]);

  const officialIds = useMemo(() => new Set(officialCurrent.map((w) => w.id)), [officialCurrent]);

  const vendorComparison = useMemo(() => {
    return vendors
      .filter((v) => v.status !== 'inactive')
      .map((v) => {
        const curr = officialCurrent.find((w) => w.vendorId === v.id);
        const prev = officialCompare.find((w) => w.vendorId === v.id);
        const currCount = curr?.closingHeadcount ?? 0;
        const prevCount = prev?.closingHeadcount ?? 0;
        return {
          vendor: v,
          currCount,
          officialCount: curr?.officialCount ?? 0,
          seasonalCount: curr?.seasonalCount ?? 0,
          prevCount,
          diff: currCount - prevCount,
          hired: curr?.hiredCount ?? 0,
          resigned: curr?.resignedCount ?? 0,
          internal: curr?.internalTransferCount ?? 0,
        };
      });
  }, [vendors, officialCurrent, officialCompare]);

  const teamStats = useMemo(() => {
    const dets = workforceDetails.filter((d) => officialIds.has(d.weeklyId));
    const total = dets.reduce((s, d) => s + d.quantity, 0) || 1;
    return teams
      .filter((t) => t.status === 'active')
      .map((t, i) => {
        const count = dets.filter((d) => d.teamId === t.id).reduce((s, d) => s + d.quantity, 0);
        const palette = ['#06b6d4', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
        return {
          id: t.id,
          label: t.name,
          code: t.code,
          value: count,
          pct: (count / total) * 100,
          color: palette[i % palette.length],
        };
      });
  }, [teams, workforceDetails, officialIds]);

  const positionStats = useMemo(() => {
    const dets = workforceDetails.filter((d) => officialIds.has(d.weeklyId));
    const total = dets.reduce((s, d) => s + d.quantity, 0) || 1;
    return positions
      .filter((p) => p.status === 'active')
      .map((p, i) => {
        const count = dets.filter((d) => d.positionId === p.id).reduce((s, d) => s + d.quantity, 0);
        const palette = ['#22d3ee', '#6366f1', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6'];
        return {
          id: p.id,
          label: p.name,
          code: p.code,
          value: count,
          pct: (count / total) * 100,
          color: palette[i % palette.length],
        };
      });
  }, [positions, workforceDetails, officialIds]);

  const contractStats = useMemo(() => {
    const dets = workforceDetails.filter((d) => officialIds.has(d.weeklyId));
    const official = dets
      .filter((d) => (d.contractType ?? 'official') === 'official')
      .reduce((s, d) => s + d.quantity, 0);
    const seasonal = dets
      .filter((d) => d.contractType === 'seasonal')
      .reduce((s, d) => s + d.quantity, 0);
    const total = official + seasonal || 1;
    return [
      {
        id: 'official',
        label: 'Nhân viên chính thức',
        code: 'CHÍNH THỨC',
        value: official,
        pct: (official / total) * 100,
        color: '#22d3ee',
      },
      {
        id: 'seasonal',
        label: 'Nhân viên thời vụ',
        code: 'THỜI VỤ',
        value: seasonal,
        pct: (seasonal / total) * 100,
        color: '#f59e0b',
      },
    ];
  }, [workforceDetails, officialIds]);

  const handleExportExcel = () => {
    const rows = vendorComparison.map((r) => ({
      Vendor: r.vendor.name,
      [`Kỳ so sánh (${compareWeekCode})`]: r.prevCount,
      [`Tuần báo cáo (${selectedWeek})`]: r.currCount,
      'Nhân viên chính thức': r.officialCount,
      'Nhân viên thời vụ': r.seasonalCount,
      'Chênh lệch': r.diff,
      'Tuyển mới': r.hired,
      'Nghỉ việc': r.resigned,
      'Điều chuyển nội bộ': r.internal,
    }));
    exportRowsToExcel(`Bao_Cao_Nhan_Luc_${selectedWeek}`, 'BaoCaoTongHop', rows);
  };

  const handleExportPdf = () => {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const tableRows = vendorComparison
      .map(
        (r) =>
          `<tr><td>${esc(r.vendor.name)}</td><td class="num">${r.prevCount}</td><td class="num">${r.currCount}</td><td class="num">${r.officialCount}</td><td class="num">${r.seasonalCount}</td><td class="num">${r.diff >= 0 ? `+${r.diff}` : r.diff}</td><td class="num">+${r.hired}</td><td class="num">-${r.resigned}</td></tr>`
      )
      .join('');
    exportHtmlReportAsPdf(
      `Báo cáo nhân lực Vendor - ${selectedWeek}`,
      `So sánh kỳ ${selectedWeek} với ${compareWeekCode} (Số liệu đã xác nhận chính thức)`,
      `<table><thead><tr><th>Vendor</th><th class="num">${compareWeekCode}</th><th class="num">${selectedWeek}</th><th class="num">Chính thức</th><th class="num">Thời vụ</th><th class="num">Chênh lệch</th><th class="num">Tuyển mới</th><th class="num">Nghỉ việc</th></tr></thead><tbody>${tableRows}</tbody></table>`
    );
  };

  const filteredEventList = (types: string[]) =>
    workforceChanges.filter((c) => c.weekCode === selectedWeek && types.includes(c.changeType));

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="enterprise-panel rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-base text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-400" />
            Trung tâm Báo cáo & Phân tích chuyên sâu ({selectedWeek})
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Tổng hợp số liệu chính thức đã được Planner xác nhận · So sánh 7 Vendor và cơ cấu toàn hệ thống
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={compareMode}
            onChange={(e) => setCompareMode(e.target.value as 'prev_week' | 'prev_month')}
            className="bg-[#060f24] border border-cyan-500/35 rounded-lg px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="prev_week">So sánh tuần trước ({compareWeekCode})</option>
            <option value="prev_month">So sánh tháng trước</option>
          </select>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-200"
          >
            <Download className="w-3.5 h-3.5" /> Xuất Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200"
          >
            <FileText className="w-3.5 h-3.5" /> Xuất PDF
          </button>
        </div>
      </div>

      {/* 8 Report Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {REPORT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'bg-cyan-500 text-[#041024] font-semibold'
                : 'bg-[#091738] text-slate-300 border border-cyan-500/20 hover:text-white hover:border-cyan-400/40'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="enterprise-panel rounded-xl p-4">
          <div className="text-xs text-slate-400">Tổng nhân sự xác nhận ({selectedWeek})</div>
          <div className="font-mono-num text-2xl font-bold text-white mt-1">
            {summary.total.toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-cyan-300 mt-1 font-mono-num">
            Chính thức: {summary.official.toLocaleString('vi-VN')} · Thời vụ: {summary.seasonal.toLocaleString('vi-VN')}
          </div>
        </div>
        <div className="enterprise-panel rounded-xl p-4">
          <div className="text-xs text-slate-400">Biến động ròng</div>
          <div className="font-mono-num text-2xl font-bold text-emerald-300 mt-1">
            {summary.net >= 0 ? `+${summary.net}` : summary.net}
          </div>
        </div>
        <div className="enterprise-panel rounded-xl p-4">
          <div className="text-xs text-slate-400">Tuyển mới</div>
          <div className="font-mono-num text-2xl font-bold text-cyan-300 mt-1">+{summary.hired}</div>
        </div>
        <div className="enterprise-panel rounded-xl p-4">
          <div className="text-xs text-slate-400">Nghỉ việc</div>
          <div className="font-mono-num text-2xl font-bold text-rose-300 mt-1">-{summary.resigned}</div>
        </div>
      </div>

      {/* Tab Contents */}
      {(tab === 'overview' || tab === 'movements') && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="enterprise-panel rounded-xl p-4">
            <h2 className="font-display font-semibold text-sm text-white mb-2">
              Workforce Trend (Tổng nhân sự theo tuần)
            </h2>
            <TrendLineChart points={weeklySeries} height={190} />
          </div>
          <div className="enterprise-panel rounded-xl p-4">
            <h2 className="font-display font-semibold text-sm text-white mb-2">
              Hiring vs Resignation & Weekly Net Change
            </h2>
            <HireResignComparisonChart points={weeklySeries} height={190} />
          </div>
        </div>
      )}

      {(tab === 'overview' || tab === 'by_vendor') && (
        <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
          <h2 className="font-display font-semibold text-sm text-white mb-3">
            So sánh giữa 7 Vendor ({selectedWeek} vs {compareWeekCode})
          </h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-cyan-500/20">
                <th className="py-2 text-left">Vendor</th>
                <th className="py-2 px-2 text-right">{compareWeekCode}</th>
                <th className="py-2 px-2 text-right">{selectedWeek}</th>
                <th className="py-2 px-2 text-right">Chính thức</th>
                <th className="py-2 px-2 text-right">Thời vụ</th>
                <th className="py-2 px-2 text-right">Chênh lệch</th>
                <th className="py-2 px-2 text-right">Tuyển mới</th>
                <th className="py-2 px-2 text-right">Nghỉ việc</th>
                <th className="py-2 px-2 text-right">Điều chuyển nội bộ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {vendorComparison.map((r) => (
                <tr key={r.vendor.id} className="hover:bg-cyan-500/10">
                  <td className="py-2.5 font-medium text-white">{r.vendor.name}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-slate-300">{r.prevCount}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num font-bold text-white">{r.currCount}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-cyan-300">{r.officialCount}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-amber-300">{r.seasonalCount}</td>
                  <td
                    className={`py-2.5 px-2 text-right font-mono-num font-semibold ${
                      r.diff >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {r.diff >= 0 ? `+${r.diff}` : r.diff}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-emerald-300">+{r.hired}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-rose-300">-{r.resigned}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-sky-300">{r.internal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'by_team' && (
        <div className="enterprise-panel rounded-xl p-5">
          <h2 className="font-display font-semibold text-sm text-white mb-4">
            Cơ cấu nhân sự theo Nhóm / Team ({selectedWeek})
          </h2>
          <DonutCompositionChart
            slices={teamStats}
            centerValue={summary.total.toLocaleString('vi-VN')}
            centerLabel="Nhóm / Team"
          />
        </div>
      )}

      {tab === 'by_position' && (
        <div className="enterprise-panel rounded-xl p-5">
          <h2 className="font-display font-semibold text-sm text-white mb-4">
            Cơ cấu nhân sự theo Chức danh ({selectedWeek})
          </h2>
          <DonutCompositionChart
            slices={positionStats}
            centerValue={summary.total.toLocaleString('vi-VN')}
            centerLabel="Chức danh"
          />
        </div>
      )}

      {tab === 'by_contract' && (
        <div className="enterprise-panel rounded-xl p-5 space-y-5">
          <h2 className="font-display font-semibold text-sm text-white">
            Cơ cấu nhân sự theo Loại hợp đồng ({selectedWeek})
          </h2>
          <DonutCompositionChart
            slices={contractStats}
            centerValue={summary.total.toLocaleString('vi-VN')}
            centerLabel="Tổng nhân sự"
          />
          <div className="overflow-x-auto pt-2 border-t border-cyan-500/20">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Vendor</th>
                  <th className="py-2 px-2 text-right">Tổng ({selectedWeek})</th>
                  <th className="py-2 px-2 text-right">Nhân viên chính thức</th>
                  <th className="py-2 px-2 text-right">Nhân viên thời vụ</th>
                  <th className="py-2 pl-2 text-right">Tỷ lệ thời vụ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {vendorComparison.map((r) => {
                  const seasonalPct = r.currCount > 0 ? (r.seasonalCount / r.currCount) * 100 : 0;
                  return (
                    <tr key={r.vendor.id} className="hover:bg-cyan-500/10">
                      <td className="py-2 font-medium text-white">{r.vendor.name}</td>
                      <td className="py-2 px-2 text-right font-mono-num text-white font-semibold">{r.currCount}</td>
                      <td className="py-2 px-2 text-right font-mono-num text-cyan-300">{r.officialCount}</td>
                      <td className="py-2 px-2 text-right font-mono-num text-amber-300">{r.seasonalCount}</td>
                      <td className="py-2 pl-2 text-right font-mono-num text-slate-300">{seasonalPct.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'monthly' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="enterprise-panel rounded-xl p-4">
              <h2 className="font-display font-semibold text-sm text-white mb-2">
                Xu hướng tổng nhân sự theo tháng
              </h2>
              <TrendLineChart points={monthlySeries} height={190} />
            </div>
            <div className="enterprise-panel rounded-xl p-4">
              <h2 className="font-display font-semibold text-sm text-white mb-2">
                Tổng Tuyển mới vs Nghỉ việc theo tháng
              </h2>
              <HireResignComparisonChart points={monthlySeries} height={190} />
            </div>
          </div>
          <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Tháng</th>
                  <th className="py-2 px-2 text-left">Các tuần báo cáo</th>
                  <th className="py-2 px-2 text-right">Nhân sự cuối kỳ</th>
                  <th className="py-2 px-2 text-right">Tuyển mới</th>
                  <th className="py-2 px-2 text-right">Nghỉ việc</th>
                  <th className="py-2 pl-2 text-right">Biến động ròng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {monthlySeries.map((m) => (
                  <tr key={m.label} className="hover:bg-cyan-500/10">
                    <td className="py-2.5 font-mono-num font-semibold text-white">{m.label}</td>
                    <td className="py-2.5 px-2 text-slate-300 font-mono-num">{m.weeksLabel}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num font-bold text-cyan-300">{m.value.toLocaleString('vi-VN')}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-emerald-300">+{m.hired}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-rose-300">-{m.resigned}</td>
                    <td className={`py-2.5 pl-2 text-right font-mono-num font-semibold ${m.net >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {m.net >= 0 ? `+${m.net}` : m.net}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'plan_fulfillment' && (
        <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
          <h2 className="font-display font-semibold text-sm text-white mb-3">
            Báo cáo mức độ đáp ứng Kế hoạch nhân lực 7 Vendor ({selectedWeek})
          </h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-cyan-500/20">
                <th className="py-2 text-left">Vendor</th>
                <th className="py-2 px-2 text-right">Thực tế ({selectedWeek})</th>
                <th className="py-2 px-2 text-right">Nhu cầu kế hoạch</th>
                <th className="py-2 px-2 text-right">Chênh lệch</th>
                <th className="py-2 px-2 text-right">Tỷ lệ đáp ứng</th>
                <th className="py-2 pl-2 text-left">Trạng thái KH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {planFulfillmentRows.map((r) => (
                <tr key={r.vendor.id} className="hover:bg-cyan-500/10">
                  <td className="py-2.5 font-medium text-white">{r.vendor.name}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num font-bold text-white">{r.actual}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-cyan-300">{r.target}</td>
                  <td className={`py-2.5 px-2 text-right font-mono-num font-semibold ${r.gap >= 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {r.gap >= 0 ? `+${r.gap}` : r.gap}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-cyan-200">{r.rate.toFixed(1)}%</td>
                  <td className="py-2.5 pl-2 uppercase text-[11px] text-slate-300">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(tab === 'hiring' || tab === 'resignation' || tab === 'transfers') && (
        <div className="space-y-5">
          {(tab === 'hiring' || tab === 'resignation') && (
            <div className="enterprise-panel rounded-xl p-4">
              <h2 className="font-display font-semibold text-sm text-white mb-2">
                {tab === 'hiring' ? 'Xu hướng Tuyển mới theo tuần (New Hire Trend)' : 'Xu hướng Nghỉ việc theo tuần (Resignation Trend)'}
              </h2>
              <TrendLineChart
                points={weeklySeries.map((p) => ({
                  label: p.label,
                  value: tab === 'hiring' ? p.hired : p.resigned,
                }))}
                height={175}
              />
            </div>
          )}

          <div className="enterprise-panel rounded-xl p-4 overflow-x-auto">
            <h2 className="font-display font-semibold text-sm text-white mb-3">
              Danh sách sự kiện:{' '}
              {tab === 'hiring' ? 'Tuyển mới' : tab === 'resignation' ? 'Nghỉ việc' : 'Điều chuyển nội bộ & Điều chỉnh'} ({selectedWeek})
            </h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-cyan-500/20">
                  <th className="py-2 text-left">Ngày</th>
                  <th className="py-2 text-left">Vendor</th>
                  <th className="py-2 text-left">Mô tả / Đợt</th>
                  <th className="py-2 text-left">Loại hợp đồng</th>
                  <th className="py-2 text-right">Số lượng</th>
                  <th className="py-2 pl-3 text-left">Lý do</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {filteredEventList(
                  tab === 'hiring'
                    ? ['NEW_HIRE']
                    : tab === 'resignation'
                      ? ['RESIGNATION']
                      : ['INTERNAL_TEAM_CHANGE', 'INTERNAL_POSITION_CHANGE', 'APPROVED_QUANTITY_ADJUSTMENT']
                ).map((c) => {
                  const v = vendors.find((x) => x.id === c.vendorId);
                  const isSeasonal = c.contractType === 'seasonal';
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 font-mono-num text-slate-300">{c.effectiveDate}</td>
                      <td className="py-2.5 text-white font-medium">{v?.name}</td>
                      <td className="py-2.5 text-slate-200">{c.employeeNameOrRef}</td>
                      <td className="py-2.5">
                        <span className={isSeasonal ? 'text-amber-300' : 'text-cyan-300'}>
                          {isSeasonal ? 'Thời vụ' : 'Chính thức'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono-num text-cyan-300 font-semibold">{c.quantity}</td>
                      <td className="py-2.5 pl-3 text-slate-400">{c.reason || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
