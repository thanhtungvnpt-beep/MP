import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Download,
  Upload,
  Eye,
  Save,
  Send,
  Copy,
  CheckCircle2,
  AlertTriangle,
  ArrowLeftRight,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { downloadDeclarationTemplate, parseDeclarationExcel } from '../utils/excel';
import type {
  ContractType,
  Position,
  PublicUser,
  ReportingCycle,
  Team,
  Vendor,
  WorkforceDetail,
  WorkforceWeekly,
} from '../types/workforce';

interface DeclarationScreenProps {
  currentUser: PublicUser;
  vendors: Vendor[];
  positions: Position[];
  teams: Team[];
  cycles: ReportingCycle[];
  selectedWeek: string;
  initialVendorId?: string;
  workforceWeekly: WorkforceWeekly[];
  workforceDetails: WorkforceDetail[];
  onRefresh: () => Promise<void>;
}

interface EditableRow {
  localId: string;
  positionId: string;
  teamId: string;
  contractType: ContractType;
  quantity: number;
  note: string;
}

interface InternalChangeDraft {
  localId: string;
  fromTeamId: string;
  toTeamId: string;
  fromPositionId: string;
  toPositionId: string;
  contractType: ContractType;
  quantity: number;
  reason: string;
}

export function DeclarationScreen({
  currentUser,
  vendors,
  positions,
  teams,
  cycles,
  selectedWeek,
  initialVendorId,
  workforceWeekly,
  workforceDetails,
  onRefresh,
}: DeclarationScreenProps) {
  const isVendorRole = currentUser.roleCode === 'VENDOR' && Boolean(currentUser.vendorId);
  const activeVendors = useMemo(() => vendors.filter((v) => v.status === 'active'), [vendors]);
  const activePositions = useMemo(() => positions.filter((p) => p.status === 'active'), [positions]);
  const activeTeams = useMemo(() => teams.filter((t) => t.status === 'active'), [teams]);

  const [vendorId, setVendorId] = useState<string>(() => {
    if (isVendorRole && currentUser.vendorId) return currentUser.vendorId;
    if (initialVendorId && initialVendorId !== 'ALL') return initialVendorId;
    return activeVendors[0]?.id || '';
  });
  const [weekCode, setWeekCode] = useState<string>(selectedWeek);
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [hiredCount, setHiredCount] = useState(0);
  const [resignedCount, setResignedCount] = useState(0);
  const [adjustmentCount, setAdjustmentCount] = useState(0);
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [internalTransferCount, setInternalTransferCount] = useState(0);
  const [internalChanges, setInternalChanges] = useState<InternalChangeDraft[]>([]);
  const [icForm, setIcForm] = useState({
    fromTeamId: activeTeams[0]?.id || '',
    toTeamId: activeTeams[1]?.id || activeTeams[0]?.id || '',
    fromPositionId: activePositions[0]?.id || '',
    toPositionId: activePositions[0]?.id || '',
    contractType: 'official' as ContractType,
    quantity: 1,
    reason: '',
  });
  const [notes, setNotes] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canAdjust = currentUser.roleCode === 'ADMIN' || currentUser.roleCode === 'PLANNER';

  useEffect(() => {
    if (isVendorRole && currentUser.vendorId) {
      setVendorId(currentUser.vendorId);
    } else if (initialVendorId && initialVendorId !== 'ALL') {
      setVendorId(initialVendorId);
    }
  }, [isVendorRole, currentUser.vendorId, initialVendorId]);

  useEffect(() => {
    setWeekCode(selectedWeek);
  }, [selectedWeek]);

  const existingWeekly = useMemo(
    () => workforceWeekly.find((w) => w.vendorId === vendorId && w.weekCode === weekCode),
    [workforceWeekly, vendorId, weekCode]
  );

  const cycleIdx = cycles.findIndex((c) => c.weekCode === weekCode);
  const prevWeekCode = cycleIdx > 0 ? cycles[cycleIdx - 1].weekCode : null;
  const prevWeekly = useMemo(
    () => (prevWeekCode ? workforceWeekly.find((w) => w.vendorId === vendorId && w.weekCode === prevWeekCode) : undefined),
    [workforceWeekly, vendorId, prevWeekCode]
  );

  // Load current declaration or prefill empty/previous structure
  useEffect(() => {
    setMessage(null);
    if (existingWeekly) {
      const dets = workforceDetails.filter((d) => d.weeklyId === existingWeekly.id);
      setRows(
        dets.map((d, i) => ({
          localId: `${d.id}_${i}`,
          positionId: d.positionId,
          teamId: d.teamId,
          contractType: d.contractType || 'official',
          quantity: d.quantity,
          note: d.note,
        }))
      );
      setHiredCount(existingWeekly.hiredCount);
      setResignedCount(existingWeekly.resignedCount);
      setAdjustmentCount(existingWeekly.adjustmentCount ?? 0);
      setAdjustmentReason(existingWeekly.adjustmentReason || '');
      setInternalTransferCount(existingWeekly.internalTransferCount);
      setInternalChanges([]);
      setNotes(existingWeekly.notes || '');
    } else if (prevWeekly) {
      const prevDets = workforceDetails.filter((d) => d.weeklyId === prevWeekly.id);
      setRows(
        prevDets.map((d, i) => ({
          localId: `prefill_${i}_${Date.now()}`,
          positionId: d.positionId,
          teamId: d.teamId,
          contractType: d.contractType || 'official',
          quantity: d.quantity,
          note: d.note,
        }))
      );
      setHiredCount(0);
      setResignedCount(0);
      setAdjustmentCount(0);
      setAdjustmentReason('');
      setInternalTransferCount(0);
      setInternalChanges([]);
      setNotes('');
    } else {
      setRows([
        {
          localId: `new_${Date.now()}`,
          positionId: activePositions[0]?.id || '',
          teamId: activeTeams[0]?.id || '',
          contractType: 'official',
          quantity: 0,
          note: '',
        },
      ]);
      setHiredCount(0);
      setResignedCount(0);
      setAdjustmentCount(0);
      setAdjustmentReason('');
      setInternalTransferCount(0);
      setInternalChanges([]);
      setNotes('');
    }
  }, [existingWeekly, prevWeekly, workforceDetails, vendorId, weekCode, activePositions, activeTeams]);

  const currentVendor = vendors.find((v) => v.id === vendorId);
  const currentCycle = cycles.find((c) => c.weekCode === weekCode);

  const openingHeadcount = existingWeekly?.openingHeadcount ?? prevWeekly?.closingHeadcount ?? 0;
  const totalDeclared = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
  const officialTotal = rows
    .filter((r) => r.contractType === 'official')
    .reduce((s, r) => s + (Number(r.quantity) || 0), 0);
  const seasonalTotal = rows
    .filter((r) => r.contractType === 'seasonal')
    .reduce((s, r) => s + (Number(r.quantity) || 0), 0);
  const expectedClosing = openingHeadcount + hiredCount - resignedCount + adjustmentCount;
  const mismatch = totalDeclared - expectedClosing;

  const isLocked =
    existingWeekly?.status === 'approved' &&
    Boolean(currentCycle?.lockAfterApproval) &&
    currentUser.roleCode !== 'ADMIN';

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        positionId: activePositions[0]?.id || '',
        teamId: activeTeams[0]?.id || '',
        contractType: 'official',
        quantity: 0,
        note: '',
      },
    ]);
  };

  const handleCopyLastWeek = () => {
    if (!prevWeekly) {
      setMessage({ type: 'err', text: 'Không có dữ liệu tuần trước để sao chép.' });
      return;
    }
    const prevDets = workforceDetails.filter((d) => d.weeklyId === prevWeekly.id);
    setRows(
      prevDets.map((d, i) => ({
        localId: `cp_${i}_${Date.now()}`,
        positionId: d.positionId,
        teamId: d.teamId,
        contractType: d.contractType || 'official',
        quantity: d.quantity,
        note: d.note,
      }))
    );
    setMessage({ type: 'ok', text: `Đã sao chép nhanh ${prevDets.length} dòng từ tuần ${prevWeekCode}.` });
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { rows: parsed, warnings } = await parseDeclarationExcel(file, positions, teams);
      if (parsed.length === 0) {
        setMessage({
          type: 'err',
          text: warnings[0] || 'Không đọc được dòng dữ liệu hợp lệ nào từ file Excel.',
        });
      } else {
        setRows(
          parsed.map((r, i) => ({
            localId: `xls_${i}_${Date.now()}`,
            ...r,
          }))
        );
        setMessage({
          type: warnings.length > 0 ? 'err' : 'ok',
          text:
            warnings.length > 0
              ? `Đã nhập ${parsed.length} dòng. Cảnh báo: ${warnings.join(' ')}`
              : `Đã nhập thành công ${parsed.length} dòng từ file Excel.`,
        });
      }
    } catch {
      setMessage({ type: 'err', text: 'File Excel không đúng định dạng.' });
    }
    e.target.value = '';
  };

  const handleApplyInternalTransfer = () => {
    const qty = Math.round(Number(icForm.quantity) || 0);
    if (qty <= 0) {
      setMessage({ type: 'err', text: 'Số lượng điều chuyển nội bộ phải lớn hơn 0.' });
      return;
    }
    if (icForm.fromTeamId === icForm.toTeamId && icForm.fromPositionId === icForm.toPositionId) {
      setMessage({ type: 'err', text: 'Nhóm hoặc Chức danh đích phải khác nguồn trong cùng Vendor.' });
      return;
    }
    const sourceIdx = rows.findIndex(
      (r) =>
        r.teamId === icForm.fromTeamId &&
        r.positionId === icForm.fromPositionId &&
        r.contractType === icForm.contractType
    );
    if (sourceIdx === -1 || rows[sourceIdx].quantity < qty) {
      setMessage({
        type: 'err',
        text: 'Không đủ nhân sự ở Nhóm/Chức danh nguồn để điều chuyển (không cho phép số lượng âm).',
      });
      return;
    }
    const updatedRows = rows.map((r) => ({ ...r }));
    updatedRows[sourceIdx].quantity -= qty;

    const targetIdx = updatedRows.findIndex(
      (r) =>
        r.teamId === icForm.toTeamId &&
        r.positionId === icForm.toPositionId &&
        r.contractType === icForm.contractType
    );
    if (targetIdx >= 0) {
      updatedRows[targetIdx].quantity += qty;
    } else {
      updatedRows.push({
        localId: `ic_${Date.now()}`,
        positionId: icForm.toPositionId,
        teamId: icForm.toTeamId,
        contractType: icForm.contractType,
        quantity: qty,
        note: icForm.reason || 'Điều chuyển nội bộ',
      });
    }

    setRows(updatedRows);
    setInternalChanges((prev) => [
      ...prev,
      {
        localId: `icd_${Date.now()}`,
        ...icForm,
        quantity: qty,
      },
    ]);
    setInternalTransferCount((prev) => prev + qty);
    setIcForm((prev) => ({ ...prev, quantity: 1, reason: '' }));
    setMessage({
      type: 'ok',
      text: `Đã điều chuyển nội bộ ${qty} nhân sự trong ${currentVendor?.name}. Tổng nhân sự Vendor giữ nguyên (${totalDeclared}).`,
    });
  };

  const handleSaveOrSubmit = async (action: 'draft' | 'submit') => {
    if (rows.length === 0) {
      setMessage({ type: 'err', text: 'Vui lòng thêm ít nhất 1 dòng khai báo.' });
      return;
    }
    if (
      hiredCount < 0 ||
      resignedCount < 0 ||
      internalTransferCount < 0 ||
      rows.some((r) => Number(r.quantity) < 0)
    ) {
      setMessage({ type: 'err', text: 'Lỗi kiểm tra: Số lượng nhân sự, tuyển mới và nghỉ việc không được âm.' });
      return;
    }
    if (adjustmentCount !== 0 && !adjustmentReason.trim()) {
      setMessage({ type: 'err', text: 'Điều chỉnh số lượng bắt buộc phải nhập lý do.' });
      return;
    }
    if (action === 'submit' && mismatch !== 0) {
      setMessage({
        type: 'err',
        text: `Lỗi đối soát: Tổng Nhóm/Chức danh (${totalDeclared}) phải bằng Đầu tuần + Tuyển mới - Nghỉ việc${adjustmentCount !== 0 ? ' + Điều chỉnh' : ''} (${expectedClosing}).`,
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api.saveDeclaration({
        vendorId,
        weekCode,
        action,
        hiredCount,
        resignedCount,
        adjustmentCount: canAdjust ? adjustmentCount : 0,
        adjustmentReason: canAdjust ? adjustmentReason : '',
        internalTransferCount,
        internalChanges: internalChanges.map((ic) => ({
          fromTeamId: ic.fromTeamId,
          toTeamId: ic.toTeamId,
          fromPositionId: ic.fromPositionId,
          toPositionId: ic.toPositionId,
          contractType: ic.contractType,
          quantity: ic.quantity,
          reason: ic.reason,
        })),
        notes,
        details: rows.map((r) => ({
          positionId: r.positionId,
          teamId: r.teamId,
          contractType: r.contractType,
          quantity: Number(r.quantity) || 0,
          note: r.note,
        })),
      });
      await onRefresh();
      setPreviewOpen(false);
      setMessage({
        type: 'ok',
        text:
          action === 'submit'
            ? `Đã gửi khai báo tuần ${weekCode} của ${currentVendor?.name} tới hàng chờ xác nhận của Planner.`
            : `Đã lưu nháp khai báo tuần ${weekCode}.`,
      });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Lưu khai báo thất bại.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Step 1 & Step 2 Selector Bar */}
      <div className="enterprise-panel rounded-xl p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display font-semibold text-base text-white">
              Khai báo nhân lực hàng tuần (Nhập nhanh 30–60 giây)
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Danh mục Chức danh và Nhóm/Team được đồng bộ động từ Admin. Sau khi gửi, Planner sẽ kiểm tra & xác nhận.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
              1. Nhập dữ liệu
            </span>
            <span className="text-slate-500">→</span>
            <span className="px-2.5 py-1 rounded bg-[#0c1d45] text-slate-300 border border-cyan-500/20">
              2. Xem trước
            </span>
            <span className="text-slate-500">→</span>
            <span className="px-2.5 py-1 rounded bg-[#0c1d45] text-slate-300 border border-cyan-500/20">
              3. Gửi Planner
            </span>
          </div>
        </div>

        {/* Step 1 & 2 Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-4 border-t border-cyan-500/20 text-xs">
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Bước 1: Chọn Vendor *</label>
            <select
              value={vendorId}
              disabled={isVendorRole}
              onChange={(e) => setVendorId(e.target.value)}
              className="w-full bg-[#060f24] border border-cyan-500/35 rounded-lg px-3 py-2 text-white disabled:opacity-65"
            >
              {activeVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 mb-1 font-medium">Bước 2: Chọn Tuần khai báo *</label>
            <select
              value={weekCode}
              onChange={(e) => setWeekCode(e.target.value)}
              className="w-full bg-[#060f24] border border-cyan-500/35 rounded-lg px-3 py-2 text-white"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.weekCode}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="enterprise-panel-subtle rounded-lg px-3 py-2 flex flex-col justify-center">
            <span className="text-slate-400 text-[11px]">Trạng thái bản khai báo</span>
            <span className="font-semibold text-sm text-cyan-300 mt-0.5">
              {existingWeekly ? existingWeekly.status.toUpperCase() : 'CHƯA KHAI BÁO'}
              {existingWeekly ? ` (v${existingWeekly.version})` : ''}
            </span>
          </div>

          <div className="enterprise-panel-subtle rounded-lg px-3 py-2 flex flex-col justify-center">
            <span className="text-slate-400 text-[11px]">Đầu tuần ({prevWeekCode || 'Gốc'})</span>
            <span className="font-mono-num font-bold text-sm text-white mt-0.5">
              {openingHeadcount.toLocaleString('vi-VN')} nhân sự
            </span>
          </div>
        </div>
      </div>

      {/* Rejection Notice if Rejected */}
      {existingWeekly?.status === 'rejected' && (
        <div className="rounded-xl px-4 py-3 bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            <strong>Planner yêu cầu khai báo lại:</strong> {existingWeekly.rejectionReason}
          </span>
        </div>
      )}

      {message && (
        <div
          className={`rounded-xl px-4 py-3 text-xs flex items-center gap-2 border ${
            message.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          {message.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Weekly Movement Reconciliation Inputs */}
      <div className="enterprise-panel rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-cyan-500/20">
          <h2 className="font-display font-semibold text-sm text-white">
            Tổng hợp biến động tuần {weekCode} & Đối soát công thức
          </h2>
          <span
            className={`text-xs font-mono-num font-semibold ${
              mismatch === 0 ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {mismatch === 0
              ? `Khớp công thức: ${totalDeclared} nhân sự`
              : `Chênh lệch công thức: ${mismatch > 0 ? `+${mismatch}` : mismatch} (Dự kiến: ${expectedClosing})`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Tuyển mới (+)</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={hiredCount}
              onChange={(e) => setHiredCount(Math.max(0, Number(e.target.value)))}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-emerald-300 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Nghỉ việc (-)</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={resignedCount}
              onChange={(e) => setResignedCount(Math.max(0, Number(e.target.value)))}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-rose-300 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Điều chuyển nội bộ (Không đổi tổng)</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={internalTransferCount}
              onChange={(e) => setInternalTransferCount(Math.max(0, Number(e.target.value)))}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-sky-300 font-mono-num"
            />
          </div>
          {canAdjust && (
            <div>
              <label className="block text-slate-400 mb-1">Điều chỉnh duyệt (+/-)</label>
              <input
                type="number"
                disabled={isLocked}
                value={adjustmentCount}
                onChange={(e) => setAdjustmentCount(Math.round(Number(e.target.value) || 0))}
                className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-amber-300 font-mono-num"
              />
            </div>
          )}
          <div className={canAdjust ? '' : 'col-span-2 sm:col-span-1 lg:col-span-2'}>
            <label className="block text-slate-400 mb-1">
              {canAdjust && adjustmentCount !== 0 ? 'Lý do điều chỉnh * & Ghi chú tuần' : 'Ghi chú tuần'}
            </label>
            <input
              type="text"
              disabled={isLocked}
              value={canAdjust && adjustmentCount !== 0 ? adjustmentReason : notes}
              onChange={(e) =>
                canAdjust && adjustmentCount !== 0
                  ? setAdjustmentReason(e.target.value)
                  : setNotes(e.target.value)
              }
              placeholder={
                canAdjust && adjustmentCount !== 0
                  ? 'Bắt buộc nhập lý do điều chỉnh số lượng...'
                  : 'Lý do biến động...'
              }
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2.5 py-1.5 text-white"
            />
          </div>
        </div>
      </div>

      {/* Internal Organizational Change Builder (Same Vendor Only, Net = 0) */}
      <div className="enterprise-panel rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-cyan-500/20">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-sky-400" />
            <h2 className="font-display font-semibold text-sm text-white">
              Điều chuyển nội bộ Nhóm / Chức danh (Tổng nhân sự không đổi)
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Ví dụ: Sản xuất (-5) → EQM (+5) · Chỉ áp dụng trong nội bộ {currentVendor?.name}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 text-xs items-end">
          <div>
            <label className="block text-slate-400 mb-1">Từ Nhóm</label>
            <select
              disabled={isLocked}
              value={icForm.fromTeamId}
              onChange={(e) => setIcForm({ ...icForm, fromTeamId: e.target.value })}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2 py-1.5 text-white"
            >
              {activeTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Từ Chức danh</label>
            <select
              disabled={isLocked}
              value={icForm.fromPositionId}
              onChange={(e) => setIcForm({ ...icForm, fromPositionId: e.target.value })}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2 py-1.5 text-white"
            >
              {activePositions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Sang Nhóm</label>
            <select
              disabled={isLocked}
              value={icForm.toTeamId}
              onChange={(e) => setIcForm({ ...icForm, toTeamId: e.target.value })}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2 py-1.5 text-white"
            >
              {activeTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Sang Chức danh</label>
            <select
              disabled={isLocked}
              value={icForm.toPositionId}
              onChange={(e) => setIcForm({ ...icForm, toPositionId: e.target.value })}
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2 py-1.5 text-white"
            >
              {activePositions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Hợp đồng & SL</label>
            <div className="flex gap-1.5">
              <select
                disabled={isLocked}
                value={icForm.contractType}
                onChange={(e) => setIcForm({ ...icForm, contractType: e.target.value as ContractType })}
                className="w-24 bg-[#060f24] border border-cyan-500/30 rounded-lg px-1.5 py-1.5 text-white"
              >
                <option value="official">CT</option>
                <option value="seasonal">TV</option>
              </select>
              <input
                type="number"
                min={1}
                disabled={isLocked}
                value={icForm.quantity}
                onChange={(e) => setIcForm({ ...icForm, quantity: Math.max(1, Number(e.target.value)) })}
                className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2 py-1.5 text-cyan-300 font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Lý do</label>
            <input
              type="text"
              disabled={isLocked}
              value={icForm.reason}
              onChange={(e) => setIcForm({ ...icForm, reason: e.target.value })}
              placeholder="Cân đối chuyền..."
              className="w-full bg-[#060f24] border border-cyan-500/30 rounded-lg px-2 py-1.5 text-white"
            />
          </div>
          <button
            type="button"
            disabled={isLocked}
            onClick={handleApplyInternalTransfer}
            className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-semibold whitespace-nowrap disabled:opacity-40"
          >
            Áp dụng nội bộ
          </button>
        </div>

        {internalChanges.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-cyan-500/15 flex flex-wrap gap-2 text-[11px]">
            {internalChanges.map((ic) => {
              const ft = teams.find((t) => t.id === ic.fromTeamId)?.name;
              const tt = teams.find((t) => t.id === ic.toTeamId)?.name;
              const fp = positions.find((p) => p.id === ic.fromPositionId)?.name;
              const tp = positions.find((p) => p.id === ic.toPositionId)?.name;
              return (
                <span
                  key={ic.localId}
                  className="px-2.5 py-1 rounded bg-sky-500/15 border border-sky-400/30 text-sky-200"
                >
                  {fp} ({ft}) → {tp} ({tt}): <strong className="font-mono-num">{ic.quantity}</strong>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 3: Dynamic Position + Team Declaration Table */}
      <div className="enterprise-panel rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-cyan-500/20">
          <div className="text-sm font-display font-semibold text-white">
            Bước 3: Chi tiết nhân lực theo Chức danh & Nhóm / Team
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isLocked}
              onClick={handleCopyLastWeek}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b1b3f] hover:bg-cyan-500/15 border border-cyan-500/30 text-xs text-cyan-200"
            >
              <Copy className="w-3.5 h-3.5" /> Sao chép tuần trước
            </button>
            <button
              type="button"
              onClick={() =>
                downloadDeclarationTemplate(
                  currentVendor?.name || vendorId,
                  weekCode,
                  positions,
                  teams
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b1b3f] hover:bg-cyan-500/15 border border-cyan-500/30 text-xs text-slate-200"
            >
              <Download className="w-3.5 h-3.5" /> Tải mẫu Excel
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-200"
            >
              <Upload className="w-3.5 h-3.5" /> Nhập Excel
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleExcelUpload}
            />
            <button
              type="button"
              disabled={isLocked}
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm dòng khai báo
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-cyan-500/20">
                <th className="py-2 pr-2 text-left w-10">STT</th>
                <th className="py-2 px-2 text-left">Chức danh (Admin)</th>
                <th className="py-2 px-2 text-left">Nhóm / Team (Admin)</th>
                <th className="py-2 px-2 text-left w-40">Loại hợp đồng</th>
                <th className="py-2 px-2 text-right w-32">Số lượng</th>
                <th className="py-2 px-2 text-left">Ghi chú</th>
                <th className="py-2 pl-2 text-right w-14">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {rows.map((row, idx) => (
                <tr key={row.localId} className="hover:bg-cyan-500/5">
                  <td className="py-2 pr-2 font-mono-num text-slate-400">{idx + 1}</td>
                  <td className="py-2 px-2">
                    <select
                      disabled={isLocked}
                      value={row.positionId}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) => (r.localId === row.localId ? { ...r, positionId: e.target.value } : r))
                        )
                      }
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded px-2.5 py-1.5 text-white"
                    >
                      {activePositions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 px-2">
                    <select
                      disabled={isLocked}
                      value={row.teamId}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) => (r.localId === row.localId ? { ...r, teamId: e.target.value } : r))
                        )
                      }
                      className="w-full bg-[#060f24] border border-cyan-500/30 rounded px-2.5 py-1.5 text-white"
                    >
                      {activeTeams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 px-2">
                    <select
                      disabled={isLocked}
                      value={row.contractType}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.localId === row.localId ? { ...r, contractType: e.target.value as ContractType } : r
                          )
                        )
                      }
                      className={`w-full bg-[#060f24] border rounded px-2.5 py-1.5 font-medium ${
                        row.contractType === 'seasonal'
                          ? 'border-amber-400/40 text-amber-300'
                          : 'border-cyan-500/30 text-cyan-200'
                      }`}
                    >
                      <option value="official">Nhân viên chính thức</option>
                      <option value="seasonal">Nhân viên thời vụ</option>
                    </select>
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      min={0}
                      disabled={isLocked}
                      value={row.quantity}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.localId === row.localId ? { ...r, quantity: Math.max(0, Number(e.target.value)) } : r
                          )
                        )
                      }
                      className="w-full text-right bg-[#060f24] border border-cyan-500/30 rounded px-2.5 py-1.5 text-cyan-200 font-mono-num font-semibold"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      disabled={isLocked}
                      value={row.note}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) => (r.localId === row.localId ? { ...r, note: e.target.value } : r))
                        )
                      }
                      placeholder="Ghi chú..."
                      className="w-full bg-[#060f24] border border-cyan-500/20 rounded px-2.5 py-1.5 text-slate-200"
                    />
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <button
                      type="button"
                      disabled={isLocked || rows.length <= 1}
                      onClick={() => setRows((prev) => prev.filter((r) => r.localId !== row.localId))}
                      className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15 disabled:opacity-30"
                      aria-label="Xóa dòng"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-cyan-500/30 bg-cyan-500/5 font-semibold text-white">
                <td colSpan={4} className="py-2.5 px-2 text-right">
                  Tổng cộng nhân lực tuần {weekCode} (Chính thức:{' '}
                  <span className="font-mono-num text-cyan-300">{officialTotal.toLocaleString('vi-VN')}</span> · Thời vụ:{' '}
                  <span className="font-mono-num text-amber-300">{seasonalTotal.toLocaleString('vi-VN')}</span>):
                </td>
                <td className="py-2.5 px-2 text-right font-mono-num text-base text-cyan-300">
                  {totalDeclared.toLocaleString('vi-VN')}
                </td>
                <td colSpan={2} className="py-2.5 px-2 text-[11px] font-normal text-slate-400">
                  Chênh lệch vs tuần trước:{' '}
                  <span className="font-mono-num text-white">
                    {totalDeclared - openingHeadcount >= 0
                      ? `+${totalDeclared - openingHeadcount}`
                      : totalDeclared - openingHeadcount}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Bottom Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-cyan-500/20">
          <div className="text-xs text-slate-400">
            {isLocked
              ? 'Tuần này đã được Planner xác nhận và khóa dữ liệu. Liên hệ Admin nếu cần mở khóa chỉnh sửa.'
              : 'Kiểm tra tổng số lượng trước khi gửi sang Planner xác nhận.'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0b1b3f] hover:bg-cyan-500/15 border border-cyan-500/35 text-xs font-medium text-cyan-200"
            >
              <Eye className="w-3.5 h-3.5" /> Xem trước dữ liệu
            </button>
            <button
              type="button"
              disabled={busy || isLocked}
              onClick={() => handleSaveOrSubmit('draft')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-700/70 hover:bg-slate-600/80 border border-slate-500/40 text-xs font-medium text-white disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" /> Lưu nháp
            </button>
            <button
              type="button"
              disabled={busy || isLocked}
              onClick={() => handleSaveOrSubmit('submit')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-[#041024] text-xs font-bold disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" /> {busy ? 'Đang gửi...' : 'Gửi xác nhận'}
            </button>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="enterprise-panel rounded-xl max-w-2xl w-full p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h3 className="font-display font-semibold text-base text-white">
                Xem trước khai báo: {currentVendor?.name} — {weekCode}
              </h3>
              <button type="button" onClick={() => setPreviewOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Đầu tuần</div>
                  <div className="font-mono-num text-base font-bold text-white">{openingHeadcount}</div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Chính thức</div>
                  <div className="font-mono-num text-base font-bold text-cyan-300">{officialTotal}</div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Thời vụ</div>
                  <div className="font-mono-num text-base font-bold text-amber-300">{seasonalTotal}</div>
                </div>
                <div className="enterprise-panel-subtle rounded-lg p-2.5">
                  <div className="text-slate-400">Tổng mới ({totalDeclared - openingHeadcount >= 0 ? `+${totalDeclared - openingHeadcount}` : totalDeclared - openingHeadcount})</div>
                  <div className="font-mono-num text-base font-bold text-emerald-300">{totalDeclared}</div>
                </div>
              </div>

              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-cyan-500/20">
                    <th className="py-2 text-left">Chức danh</th>
                    <th className="py-2 text-left">Nhóm / Team</th>
                    <th className="py-2 text-left">Loại hợp đồng</th>
                    <th className="py-2 text-right">Số lượng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-500/10">
                  {rows.map((r) => {
                    const p = positions.find((x) => x.id === r.positionId);
                    const t = teams.find((x) => x.id === r.teamId);
                    return (
                      <tr key={r.localId}>
                        <td className="py-2 text-white">{p?.name}</td>
                        <td className="py-2 text-slate-300">{t?.name}</td>
                        <td className="py-2 text-slate-300">
                          {r.contractType === 'seasonal' ? (
                            <span className="text-amber-300">Thời vụ</span>
                          ) : (
                            <span className="text-cyan-300">Chính thức</span>
                          )}
                        </td>
                        <td className="py-2 text-right font-mono-num text-cyan-300 font-semibold">{r.quantity}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex justify-end gap-2 pt-3 border-t border-cyan-500/20">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-300 hover:bg-white/5"
                >
                  Quay lại sửa
                </button>
                <button
                  type="button"
                  disabled={busy || isLocked}
                  onClick={() => handleSaveOrSubmit('submit')}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#041024] font-semibold"
                >
                  Xác nhận gửi Planner
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
