import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DatabaseSchema,
  WorkforceDetail,
  WorkforceWeekly,
  WorkforceChange,
  ApprovalHistoryRecord,
  AuditLog,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'workforce-db.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function buildDetailsForVendorWeek(
  weeklyId: string,
  vendorId: string,
  weekCode: string,
  total: number,
  seedOffset: number
): WorkforceDetail[] {
  const wProd = Math.round(total * 0.54) + (seedOffset % 3);
  const wProdOfficial = Math.round(wProd * 0.76);
  const wProdSeasonal = wProd - wProdOfficial;
  const wEqm = Math.round(total * 0.14);
  const wQc = Math.round(total * 0.125);
  const wHhp = Math.round(total * 0.12);
  const wHhpOfficial = Math.round(wHhp * 0.4);
  const wHhpSeasonal = wHhp - wHhpOfficial;
  const wLead = Math.max(2, Math.round(total * 0.03));
  const wEng = Math.max(2, Math.round(total * 0.025));
  const wMgmt = Math.max(1, total - (wProd + wEqm + wQc + wHhp + wLead + wEng));

  const rows: Array<{
    positionId: string;
    teamId: string;
    contractType: 'official' | 'seasonal';
    quantity: number;
    note: string;
  }> = [
    { positionId: 'pos_cn', teamId: 'team_prod', contractType: 'official', quantity: wProdOfficial, note: 'Công nhân chính thức dây chuyền' },
    { positionId: 'pos_cn', teamId: 'team_prod', contractType: 'seasonal', quantity: wProdSeasonal, note: 'Công nhân thời vụ tăng cường' },
    { positionId: 'pos_ktv', teamId: 'team_eqm', contractType: 'official', quantity: wEqm, note: 'Bảo trì & vận hành thiết bị' },
    { positionId: 'pos_qc', teamId: 'team_qc', contractType: 'official', quantity: wQc, note: 'Kiểm soát chất lượng đầu ra' },
    { positionId: 'pos_ht', teamId: 'team_hhp', contractType: 'official', quantity: wHhpOfficial, note: 'Hỗ trợ vật tư chính thức' },
    { positionId: 'pos_ht', teamId: 'team_hhp', contractType: 'seasonal', quantity: wHhpSeasonal, note: 'Nhân sự đóng gói thời vụ' },
    { positionId: 'pos_tt', teamId: 'team_prod', contractType: 'official', quantity: wLead, note: 'Tổ trưởng ca sản xuất' },
    { positionId: 'pos_ks', teamId: 'team_eqm', contractType: 'official', quantity: wEng, note: 'Kỹ sư quy trình' },
    { positionId: 'pos_ql', teamId: 'team_mgmt', contractType: 'official', quantity: wMgmt, note: 'Điều hành hiện trường' },
  ];

  return rows.map((r, idx) => ({
    id: `det_${weeklyId}_${idx + 1}`,
    weeklyId,
    vendorId,
    weekCode,
    positionId: r.positionId,
    teamId: r.teamId,
    contractType: r.contractType,
    quantity: r.quantity,
    note: r.note,
  }));
}

function createInitialDatabase(): DatabaseSchema {
  const vendors = [
    {
      id: 'v_khv',
      code: 'KHV',
      name: 'KHV',
      status: 'active' as const,
      managerName: 'Nguyễn Minh Tuấn',
      contactInfo: 'tuan.nm@khv-vendor.vn · 0904 112 301',
      color: '#06b6d4',
      createdAt: '2026-01-05T08:00:00Z',
    },
    {
      id: 'v_daall',
      code: 'DAALL',
      name: 'DAALL',
      status: 'active' as const,
      managerName: 'Trần Thị Thu Hà',
      contactInfo: 'ha.tt@daall.vn · 0912 448 210',
      color: '#6366f1',
      createdAt: '2026-01-05T08:00:00Z',
    },
    {
      id: 'v_dream',
      code: 'DREAM',
      name: 'DREAM TECH',
      status: 'active' as const,
      managerName: 'Lê Hoàng Nam',
      contactInfo: 'nam.lh@dreamtech.vn · 0983 551 092',
      color: '#f59e0b',
      createdAt: '2026-01-05T08:00:00Z',
    },
    {
      id: 'v_ktech',
      code: 'KTECH',
      name: 'KTECH',
      status: 'active' as const,
      managerName: 'Phạm Quốc Bảo',
      contactInfo: 'bao.pq@ktech.vn · 0909 773 415',
      color: '#10b981',
      createdAt: '2026-01-05T08:00:00Z',
    },
    {
      id: 'v_hstec',
      code: 'HSTEC',
      name: 'HSTEC',
      status: 'active' as const,
      managerName: 'Vũ Thị Mai Anh',
      contactInfo: 'anh.vtm@hstec.vn · 0978 219 884',
      color: '#ec4899',
      createdAt: '2026-01-05T08:00:00Z',
    },
    {
      id: 'v_hoj',
      code: 'HOJ',
      name: 'HOJEONG',
      status: 'active' as const,
      managerName: 'Kim Seok Jin',
      contactInfo: 'jin.ks@hojeong.vn · 0936 802 119',
      color: '#8b5cf6',
      createdAt: '2026-01-05T08:00:00Z',
    },
    {
      id: 'v_hjvn',
      code: 'HJVN',
      name: 'HOJEONG VINA',
      status: 'active' as const,
      managerName: 'Đỗ Văn Hùng',
      contactInfo: 'hung.dv@hojeongvina.vn · 0918 665 300',
      color: '#3b82f6',
      createdAt: '2026-01-05T08:00:00Z',
    },
  ];

  const teams = [
    { id: 'team_prod', code: 'PROD', name: 'Sản xuất (Production)', description: 'Trực tiếp lắp ráp và vận hành chuyền', status: 'active' as const },
    { id: 'team_eqm', code: 'EQM', name: 'Kỹ thuật thiết bị (EQM)', description: 'Bảo dưỡng, sửa chữa máy móc thiết bị', status: 'active' as const },
    { id: 'team_qc', code: 'QC', name: 'Chất lượng (QC)', description: 'Kiểm tra chất lượng công đoạn & xuất xưởng', status: 'active' as const },
    { id: 'team_hhp', code: 'HHP', name: 'Hỗ trợ sản xuất (HHP)', description: 'Cấp phát vật tư, kho vận, đóng gói', status: 'active' as const },
    { id: 'team_mgmt', code: 'MGMT', name: 'Quản lý / Khác', description: 'Quản lý hiện trường, hành chính Vendor', status: 'active' as const },
  ];

  const positions = [
    { id: 'pos_cn', code: 'PX001', name: 'Công nhân', description: 'Công nhân sản xuất trực tiếp', status: 'active' as const },
    { id: 'pos_ktv', code: 'PX002', name: 'Kỹ thuật viên', description: 'Kỹ thuật viên vận hành và bảo trì', status: 'active' as const },
    { id: 'pos_ks', code: 'PX003', name: 'Kỹ sư', description: 'Kỹ sư quy trình, thiết bị, chất lượng', status: 'active' as const },
    { id: 'pos_tt', code: 'PX004', name: 'Tổ trưởng', description: 'Quản lý nhóm / chuyền sản xuất', status: 'active' as const },
    { id: 'pos_ql', code: 'PX005', name: 'Quản lý', description: 'Quản lý dự án và điều phối Vendor', status: 'active' as const },
    { id: 'pos_qc', code: 'PX006', name: 'QC', description: 'Nhân viên kiểm tra chất lượng', status: 'active' as const },
    { id: 'pos_ht', code: 'PX007', name: 'Nhân viên hỗ trợ', description: 'Nhân sự hỗ trợ kho, vật tư, HHP', status: 'active' as const },
  ];

  const roles = [
    {
      id: 'role_admin',
      code: 'ADMIN' as const,
      name: 'Quản trị viên (Admin)',
      description: 'Quản lý toàn bộ hệ thống, danh mục, 7 Vendor, phân quyền và nhật ký',
      permissions: [
        'dashboard:view',
        'planning:view',
        'planning:edit',
        'declaration:view',
        'declaration:edit',
        'approval:view',
        'approval:decide',
        'changes:view',
        'changes:edit',
        'reports:view',
        'reports:export',
        'masterdata:manage',
        'rbac:manage',
      ],
    },
    {
      id: 'role_planner',
      code: 'PLANNER' as const,
      name: 'Điều phối viên (Planner)',
      description: 'Xem toàn bộ Vendor, kế hoạch, kiểm tra, xác nhận hoặc từ chối khai báo',
      permissions: [
        'dashboard:view',
        'planning:view',
        'planning:edit',
        'approval:view',
        'approval:decide',
        'changes:view',
        'changes:edit',
        'reports:view',
        'reports:export',
      ],
    },
    {
      id: 'role_vendor',
      code: 'VENDOR' as const,
      name: 'Tài khoản Vendor',
      description: 'Chỉ xem dữ liệu Vendor của mình, khai báo và cập nhật số liệu hàng tuần',
      permissions: [
        'dashboard:view_own',
        'planning:view_own',
        'declaration:view',
        'declaration:edit',
        'changes:view_own',
        'changes:edit_own',
      ],
    },
    {
      id: 'role_viewer',
      code: 'VIEWER' as const,
      name: 'Người xem (Viewer)',
      description: 'Chỉ xem Dashboard và báo cáo tổng hợp được cấp quyền',
      permissions: ['dashboard:view', 'reports:view'],
    },
  ];

  const defaultPassHash = hashPassword('OosEtms@2026');
  const users = [
    {
      id: 'usr_admin',
      username: 'admin',
      fullName: 'Nguyễn Thanh Hải (Admin)',
      email: 'hai.nt@oos-etms.vn',
      roleId: 'role_admin',
      vendorId: null,
      status: 'active' as const,
      passwordHash: defaultPassHash,
    },
    {
      id: 'usr_planner',
      username: 'planner',
      fullName: 'Trần Minh Châu (Planner)',
      email: 'chau.tm@oos-etms.vn',
      roleId: 'role_planner',
      vendorId: null,
      status: 'active' as const,
      passwordHash: defaultPassHash,
    },
    {
      id: 'usr_khv',
      username: 'vendor_khv',
      fullName: 'KHV Pic (Nguyễn Minh Tuấn)',
      email: 'tuan.nm@khv-vendor.vn',
      roleId: 'role_vendor',
      vendorId: 'v_khv',
      status: 'active' as const,
      passwordHash: defaultPassHash,
    },
    {
      id: 'usr_daall',
      username: 'vendor_daall',
      fullName: 'DAALL Pic (Trần Thu Hà)',
      email: 'ha.tt@daall.vn',
      roleId: 'role_vendor',
      vendorId: 'v_daall',
      status: 'active' as const,
      passwordHash: defaultPassHash,
    },
    {
      id: 'usr_dream',
      username: 'vendor_dream',
      fullName: 'DREAM TECH Pic (Lê Hoàng Nam)',
      email: 'nam.lh@dreamtech.vn',
      roleId: 'role_vendor',
      vendorId: 'v_dream',
      status: 'active' as const,
      passwordHash: defaultPassHash,
    },
    {
      id: 'usr_viewer',
      username: 'viewer',
      fullName: 'Ban Giám Đốc (Viewer)',
      email: 'bod@oos-etms.vn',
      roleId: 'role_viewer',
      vendorId: null,
      status: 'active' as const,
      passwordHash: defaultPassHash,
    },
  ];

  const reportingCycles = [
    {
      id: 'cyc_w44',
      weekCode: 'W44',
      label: 'W44 (27/10 - 02/11/2026)',
      month: '2026-10',
      startDate: '2026-10-27',
      endDate: '2026-11-02',
      declareDeadline: '2026-11-03 17:00',
      approveDeadline: '2026-11-04 12:00',
      lockAfterApproval: true,
      allowPostApprovalEditWithLog: true,
      status: 'closed' as const,
    },
    {
      id: 'cyc_w45',
      weekCode: 'W45',
      label: 'W45 (03/11 - 09/11/2026)',
      month: '2026-11',
      startDate: '2026-11-03',
      endDate: '2026-11-09',
      declareDeadline: '2026-11-10 17:00',
      approveDeadline: '2026-11-11 12:00',
      lockAfterApproval: true,
      allowPostApprovalEditWithLog: true,
      status: 'closed' as const,
    },
    {
      id: 'cyc_w46',
      weekCode: 'W46',
      label: 'W46 (10/11 - 16/11/2026)',
      month: '2026-11',
      startDate: '2026-11-10',
      endDate: '2026-11-16',
      declareDeadline: '2026-11-17 17:00',
      approveDeadline: '2026-11-18 12:00',
      lockAfterApproval: true,
      allowPostApprovalEditWithLog: true,
      status: 'closed' as const,
    },
    {
      id: 'cyc_w47',
      weekCode: 'W47',
      label: 'W47 (17/11 - 23/11/2026)',
      month: '2026-11',
      startDate: '2026-11-17',
      endDate: '2026-11-23',
      declareDeadline: '2026-11-24 17:00',
      approveDeadline: '2026-11-25 12:00',
      lockAfterApproval: true,
      allowPostApprovalEditWithLog: true,
      status: 'closed' as const,
    },
    {
      id: 'cyc_w48',
      weekCode: 'W48',
      label: 'W48 (24/11 - 30/11/2026)',
      month: '2026-11',
      startDate: '2026-11-24',
      endDate: '2026-11-30',
      declareDeadline: '2026-12-01 17:00',
      approveDeadline: '2026-12-02 12:00',
      lockAfterApproval: true,
      allowPostApprovalEditWithLog: true,
      status: 'open' as const,
    },
    {
      id: 'cyc_w49',
      weekCode: 'W49',
      label: 'W49 (01/12 - 07/12/2026)',
      month: '2026-12',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      declareDeadline: '2026-12-08 17:00',
      approveDeadline: '2026-12-09 12:00',
      lockAfterApproval: true,
      allowPostApprovalEditWithLog: true,
      status: 'upcoming' as const,
    },
  ];

  // Historical baseline (W44 -> W48) with exact arithmetic:
  // closing = opening + hired - resigned (Vendors operate independently with no inter-vendor transfers)
  const weeklyMatrix: Array<{
    vendorId: string;
    weeks: Record<
      string,
      {
        open: number;
        hire: number;
        resign: number;
        internal: number;
        status: 'approved' | 'submitted';
      }
    >;
  }> = [
    {
      vendorId: 'v_khv',
      weeks: {
        W44: { open: 332, hire: 7, resign: 3, internal: 2, status: 'approved' }, // 336
        W45: { open: 336, hire: 8, resign: 4, internal: 3, status: 'approved' }, // 340
        W46: { open: 340, hire: 6, resign: 2, internal: 1, status: 'approved' }, // 344
        W47: { open: 344, hire: 8, resign: 4, internal: 2, status: 'approved' }, // 348
        W48: { open: 348, hire: 12, resign: 5, internal: 4, status: 'submitted' }, // 355
      },
    },
    {
      vendorId: 'v_daall',
      weeks: {
        W44: { open: 285, hire: 5, resign: 2, internal: 1, status: 'approved' }, // 288
        W45: { open: 288, hire: 6, resign: 3, internal: 2, status: 'approved' }, // 291
        W46: { open: 291, hire: 5, resign: 2, internal: 1, status: 'approved' }, // 294
        W47: { open: 294, hire: 6, resign: 2, internal: 2, status: 'approved' }, // 298
        W48: { open: 298, hire: 8, resign: 4, internal: 2, status: 'submitted' }, // 302
      },
    },
    {
      vendorId: 'v_dream',
      weeks: {
        W44: { open: 318, hire: 6, resign: 3, internal: 2, status: 'approved' }, // 321
        W45: { open: 321, hire: 5, resign: 2, internal: 1, status: 'approved' }, // 324
        W46: { open: 324, hire: 7, resign: 3, internal: 2, status: 'approved' }, // 328
        W47: { open: 328, hire: 4, resign: 6, internal: 2, status: 'approved' }, // 326
        W48: { open: 326, hire: 4, resign: 9, internal: 3, status: 'submitted' }, // 321
      },
    },
    {
      vendorId: 'v_ktech',
      weeks: {
        W44: { open: 382, hire: 9, resign: 4, internal: 2, status: 'approved' }, // 387
        W45: { open: 387, hire: 8, resign: 3, internal: 3, status: 'approved' }, // 392
        W46: { open: 392, hire: 9, resign: 4, internal: 2, status: 'approved' }, // 397
        W47: { open: 397, hire: 8, resign: 3, internal: 3, status: 'approved' }, // 402
        W48: { open: 402, hire: 14, resign: 7, internal: 3, status: 'approved' }, // 409
      },
    },
    {
      vendorId: 'v_hstec',
      weeks: {
        W44: { open: 300, hire: 6, resign: 2, internal: 1, status: 'approved' }, // 304
        W45: { open: 304, hire: 7, resign: 3, internal: 2, status: 'approved' }, // 308
        W46: { open: 308, hire: 8, resign: 3, internal: 1, status: 'approved' }, // 313
        W47: { open: 313, hire: 7, resign: 2, internal: 2, status: 'approved' }, // 318
        W48: { open: 318, hire: 9, resign: 3, internal: 2, status: 'approved' }, // 324
      },
    },
    {
      vendorId: 'v_hoj',
      weeks: {
        W44: { open: 378, hire: 8, resign: 3, internal: 2, status: 'approved' }, // 383
        W45: { open: 383, hire: 7, resign: 3, internal: 2, status: 'approved' }, // 387
        W46: { open: 387, hire: 8, resign: 4, internal: 2, status: 'approved' }, // 391
        W47: { open: 391, hire: 8, resign: 3, internal: 3, status: 'approved' }, // 396
        W48: { open: 396, hire: 11, resign: 6, internal: 2, status: 'approved' }, // 401
      },
    },
    {
      vendorId: 'v_hjvn',
      weeks: {
        W44: { open: 330, hire: 7, resign: 2, internal: 1, status: 'approved' }, // 335
        W45: { open: 335, hire: 6, resign: 2, internal: 1, status: 'approved' }, // 339
        W46: { open: 339, hire: 7, resign: 2, internal: 2, status: 'approved' }, // 344
        W47: { open: 344, hire: 6, resign: 2, internal: 2, status: 'approved' }, // 348
        W48: { open: 348, hire: 9, resign: 1, internal: 2, status: 'approved' }, // 356
      },
    },
  ];

  const workforceWeekly: WorkforceWeekly[] = [];
  const workforceDetails: WorkforceDetail[] = [];
  const approvalHistory: ApprovalHistoryRecord[] = [];

  weeklyMatrix.forEach((vRow, vIdx) => {
    Object.entries(vRow.weeks).forEach(([weekCode, stats]) => {
      const closing = stats.open + stats.hire - stats.resign;
      const weeklyId = `wk_${vRow.vendorId}_${weekCode}`;
      const isSubmittedOrApproved = true;
      const isApproved = stats.status === 'approved';
      const submittedTime =
        weekCode === 'W48' ? '2026-11-30T14:25:00Z' : `2026-11-23T15:10:00Z`;
      const approvedTime = isApproved
        ? weekCode === 'W48'
          ? '2026-12-01T08:40:00Z'
          : '2026-11-24T09:15:00Z'
        : null;

      const builtDetails = buildDetailsForVendorWeek(weeklyId, vRow.vendorId, weekCode, closing, vIdx);
      const officialCount = builtDetails
        .filter((d) => d.contractType === 'official')
        .reduce((s, d) => s + d.quantity, 0);
      const seasonalCount = builtDetails
        .filter((d) => d.contractType === 'seasonal')
        .reduce((s, d) => s + d.quantity, 0);

      workforceWeekly.push({
        id: weeklyId,
        vendorId: vRow.vendorId,
        weekCode,
        openingHeadcount: stats.open,
        closingHeadcount: closing,
        officialCount,
        seasonalCount,
        hiredCount: stats.hire,
        resignedCount: stats.resign,
        adjustmentCount: 0,
        internalTransferCount: stats.internal,
        status: stats.status,
        submittedBy: isSubmittedOrApproved ? `${vRow.vendorId.replace('v_', '').toUpperCase()} Pic` : null,
        submittedAt: submittedTime,
        approvedBy: isApproved ? 'Trần Minh Châu (Planner)' : null,
        approvedAt: approvedTime,
        rejectionReason: null,
        notes:
          weekCode === 'W48' && vRow.vendorId === 'v_dream'
            ? 'Tăng nghỉ việc bộ phận QC do kết thúc hợp đồng thời vụ.'
            : 'Khai báo định kỳ hàng tuần theo bộ phận.',
        version: 1,
        previousVersions: [],
      });

      workforceDetails.push(...builtDetails);

      if (weekCode === 'W48') {
        approvalHistory.push({
          id: `app_${weeklyId}_1`,
          weeklyId,
          vendorId: vRow.vendorId,
          weekCode,
          action: 'submitted',
          actorName: `${vRow.vendorId.replace('v_', '').toUpperCase()} Pic`,
          actorRole: 'VENDOR',
          comment: 'Gửi số liệu khai báo tuần W48',
          snapshotTotal: closing,
          timestamp: submittedTime,
        });
        if (isApproved && approvedTime) {
          approvalHistory.push({
            id: `app_${weeklyId}_2`,
            weeklyId,
            vendorId: vRow.vendorId,
            weekCode,
            action: 'approved',
            actorName: 'Trần Minh Châu (Planner)',
            actorRole: 'PLANNER',
            comment: 'Số liệu khớp biến động tuần, xác nhận chính thức.',
            snapshotTotal: closing,
            timestamp: approvedTime,
          });
        }
      }
    });
  });

  const workforceChanges: WorkforceChange[] = [
    {
      id: 'chg_1',
      effectiveDate: '2026-11-25',
      weekCode: 'W48',
      vendorId: 'v_khv',
      changeType: 'NEW_HIRE',
      contractType: 'official',
      quantity: 12,
      employeeNameOrRef: 'Đợt tuyển CN Sản xuất #W48-01',
      oldTeamId: null,
      newTeamId: 'team_prod',
      oldPositionId: null,
      newPositionId: 'pos_cn',
      reason: 'Bổ sung chuyền lắp ráp Line B2',
      updatedBy: 'KHV Pic',
      approvalStatus: 'pending',
    },
    {
      id: 'chg_2',
      effectiveDate: '2026-11-27',
      weekCode: 'W48',
      vendorId: 'v_khv',
      changeType: 'RESIGNATION',
      contractType: 'seasonal',
      quantity: 5,
      employeeNameOrRef: 'Nhóm nghỉ việc thời vụ W48',
      oldTeamId: 'team_prod',
      newTeamId: null,
      oldPositionId: 'pos_cn',
      newPositionId: null,
      reason: 'Nghỉ việc cá nhân / hết hợp đồng thời vụ',
      updatedBy: 'KHV Pic',
      approvalStatus: 'pending',
    },
    {
      id: 'chg_3',
      effectiveDate: '2026-11-26',
      weekCode: 'W48',
      vendorId: 'v_khv',
      changeType: 'INTERNAL_TEAM_CHANGE',
      contractType: 'official',
      quantity: 4,
      employeeNameOrRef: 'Điều chuyển nội bộ Sản xuất -> QC',
      oldTeamId: 'team_prod',
      newTeamId: 'team_qc',
      oldPositionId: 'pos_cn',
      newPositionId: 'pos_qc',
      reason: 'Tăng cường kiểm tra chất lượng cuối tháng',
      updatedBy: 'KHV Pic',
      approvalStatus: 'pending',
    },
    {
      id: 'chg_4',
      effectiveDate: '2026-11-28',
      weekCode: 'W48',
      vendorId: 'v_dream',
      changeType: 'RESIGNATION',
      contractType: 'seasonal',
      quantity: 9,
      employeeNameOrRef: 'Nhân sự QC thời vụ kết thúc HĐ',
      oldTeamId: 'team_qc',
      newTeamId: null,
      oldPositionId: 'pos_qc',
      newPositionId: null,
      reason: 'Kết thúc hợp đồng thời vụ cuối tháng 11',
      updatedBy: 'DREAM TECH Pic',
      approvalStatus: 'pending',
    },
    {
      id: 'chg_5',
      effectiveDate: '2026-11-26',
      weekCode: 'W48',
      vendorId: 'v_ktech',
      changeType: 'NEW_HIRE',
      contractType: 'official',
      quantity: 14,
      employeeNameOrRef: 'Tuyển mới Kỹ thuật viên & CN W48',
      oldTeamId: null,
      newTeamId: 'team_eqm',
      oldPositionId: null,
      newPositionId: 'pos_ktv',
      reason: 'Đáp ứng mở rộng chuyền SMT mới',
      updatedBy: 'Trần Minh Châu (Planner)',
      approvalStatus: 'approved',
    },
    {
      id: 'chg_6',
      effectiveDate: '2026-11-27',
      weekCode: 'W48',
      vendorId: 'v_hjvn',
      changeType: 'INTERNAL_POSITION_CHANGE',
      contractType: 'official',
      quantity: 2,
      employeeNameOrRef: 'Bổ nhiệm Tổ trưởng ca đêm',
      oldTeamId: 'team_prod',
      newTeamId: 'team_prod',
      oldPositionId: 'pos_cn',
      newPositionId: 'pos_tt',
      reason: 'Đánh giá nâng bậc nội bộ Q4',
      updatedBy: 'Đỗ Văn Hùng',
      approvalStatus: 'approved',
    },
    {
      id: 'chg_7',
      effectiveDate: '2026-11-20',
      weekCode: 'W47',
      vendorId: 'v_daall',
      changeType: 'INTERNAL_TEAM_CHANGE',
      contractType: 'official',
      quantity: 3,
      employeeNameOrRef: 'Điều phối nội bộ Sản xuất sang HHP',
      oldTeamId: 'team_prod',
      newTeamId: 'team_hhp',
      oldPositionId: 'pos_cn',
      newPositionId: 'pos_ht',
      reason: 'Cân đối nhân sự hỗ trợ đóng gói tuần W47',
      updatedBy: 'Trần Minh Châu (Planner)',
      approvalStatus: 'approved',
    },
  ];

  const workforcePlans = [
    {
      id: 'pln_khv',
      vendorId: 'v_khv',
      baseWeekCode: 'W48',
      currentHeadcount: 355,
      targetDemand: 360,
      w48: 355,
      w49: 358,
      w50: 360,
      w51: 362,
      status: 'approved' as const,
      notes: 'Tăng +5 nhân sự cho chuyền B2 trong tháng 12',
      updatedAt: '2026-11-29T10:00:00Z',
      updatedBy: 'Trần Minh Châu (Planner)',
    },
    {
      id: 'pln_daall',
      vendorId: 'v_daall',
      baseWeekCode: 'W48',
      currentHeadcount: 302,
      targetDemand: 305,
      w48: 302,
      w49: 304,
      w50: 305,
      w51: 306,
      status: 'approved' as const,
      notes: 'Bổ sung 3 QC & HHP theo sản lượng dự kiến',
      updatedAt: '2026-11-29T10:05:00Z',
      updatedBy: 'Trần Minh Châu (Planner)',
    },
    {
      id: 'pln_dream',
      vendorId: 'v_dream',
      baseWeekCode: 'W48',
      currentHeadcount: 321,
      targetDemand: 325,
      w48: 321,
      w49: 323,
      w50: 325,
      w51: 328,
      status: 'submitted' as const,
      notes: 'Tuyển bù 4 vị trí QC sau đợt nghỉ thời vụ',
      updatedAt: '2026-11-30T09:30:00Z',
      updatedBy: 'Lê Hoàng Nam',
    },
    {
      id: 'pln_ktech',
      vendorId: 'v_ktech',
      baseWeekCode: 'W48',
      currentHeadcount: 409,
      targetDemand: 410,
      w48: 409,
      w49: 410,
      w50: 412,
      w51: 415,
      status: 'approved' as const,
      notes: 'Ổn định quân số chuyền SMT, dự phòng +6 cuối năm',
      updatedAt: '2026-11-28T16:10:00Z',
      updatedBy: 'Trần Minh Châu (Planner)',
    },
    {
      id: 'pln_hstec',
      vendorId: 'v_hstec',
      baseWeekCode: 'W48',
      currentHeadcount: 324,
      targetDemand: 330,
      w48: 324,
      w49: 326,
      w50: 328,
      w51: 330,
      status: 'approved' as const,
      notes: 'Mở rộng ca đêm tổ EQM',
      updatedAt: '2026-11-29T11:20:00Z',
      updatedBy: 'Trần Minh Châu (Planner)',
    },
    {
      id: 'pln_hoj',
      vendorId: 'v_hoj',
      baseWeekCode: 'W48',
      currentHeadcount: 401,
      targetDemand: 405,
      w48: 401,
      w49: 403,
      w50: 405,
      w51: 405,
      status: 'approved' as const,
      notes: 'Giữ ổn định 405 nhân sự',
      updatedAt: '2026-11-29T14:00:00Z',
      updatedBy: 'Trần Minh Châu (Planner)',
    },
    {
      id: 'pln_hjvn',
      vendorId: 'v_hjvn',
      baseWeekCode: 'W48',
      currentHeadcount: 356,
      targetDemand: 360,
      w48: 356,
      w49: 358,
      w50: 360,
      w51: 362,
      status: 'draft' as const,
      notes: 'Đang rà soát nhu cầu đóng gói HHP',
      updatedAt: '2026-11-30T15:40:00Z',
      updatedBy: 'Đỗ Văn Hùng',
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'aud_1',
      timestamp: '2026-12-01T08:40:00Z',
      actorName: 'Trần Minh Châu (Planner)',
      actorRole: 'PLANNER',
      action: 'APPROVE_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: 'wk_v_ktech_W48',
      details: 'Xác nhận báo cáo nhân lực tuần W48 cho Vendor KTECH (409 nhân sự)',
    },
    {
      id: 'aud_2',
      timestamp: '2026-12-01T08:42:00Z',
      actorName: 'Trần Minh Châu (Planner)',
      actorRole: 'PLANNER',
      action: 'APPROVE_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: 'wk_v_hjvn_W48',
      details: 'Xác nhận báo cáo nhân lực tuần W48 cho Vendor HOJEONG VINA (356 nhân sự)',
    },
    {
      id: 'aud_3',
      timestamp: '2026-11-30T14:25:00Z',
      actorName: 'KHV Pic',
      actorRole: 'VENDOR',
      action: 'SUBMIT_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: 'wk_v_khv_W48',
      details: 'Gửi khai báo nhân lực tuần W48 (355 nhân sự, +7 ròng)',
    },
    {
      id: 'aud_4',
      timestamp: '2026-11-29T09:15:00Z',
      actorName: 'Nguyễn Thanh Hải (Admin)',
      actorRole: 'ADMIN',
      action: 'CONFIGURE_CYCLE',
      entityType: 'Reporting_Cycles',
      entityId: 'cyc_w48',
      details: 'Mở chu kỳ khai báo W48 (24/11 - 30/11/2026), bật khóa dữ liệu sau xác nhận',
    },
  ];

  return {
    vendors,
    teams,
    positions,
    roles,
    users,
    reportingCycles,
    workforceWeekly,
    workforceDetails,
    workforceChanges,
    workforcePlans,
    approvalHistory,
    auditLogs,
  };
}

let memoryDb: DatabaseSchema | null = null;

function mapLegacyChangeType(rawType: string): WorkforceChange['changeType'] | null {
  switch (rawType) {
    case 'NEW_HIRE':
    case 'hire':
      return 'NEW_HIRE';
    case 'RESIGNATION':
    case 'resign':
      return 'RESIGNATION';
    case 'INTERNAL_TEAM_CHANGE':
    case 'internal_transfer':
    case 'team_change':
      return 'INTERNAL_TEAM_CHANGE';
    case 'INTERNAL_POSITION_CHANGE':
    case 'position_change':
      return 'INTERNAL_POSITION_CHANGE';
    case 'APPROVED_QUANTITY_ADJUSTMENT':
      return 'APPROVED_QUANTITY_ADJUSTMENT';
    case 'inter_vendor_transfer':
      return null;
    default:
      return null;
  }
}

export function migrateToV11(parsed: DatabaseSchema): { db: DatabaseSchema; migrated: boolean } {
  let migrated = false;

  const migratedDetails: WorkforceDetail[] = (parsed.workforceDetails || []).map((d) => {
    if (!d.contractType) {
      migrated = true;
    }
    return {
      ...d,
      contractType: d.contractType === 'seasonal' ? 'seasonal' : 'official',
    };
  });

  const migratedWeekly: WorkforceWeekly[] = (parsed.workforceWeekly || []).map((rawW) => {
    const w = rawW as WorkforceWeekly & { transferInCount?: number; transferOutCount?: number };
    const hadObsoleteTransfer = 'transferInCount' in w || 'transferOutCount' in w;
    if (hadObsoleteTransfer || w.adjustmentCount === undefined || w.officialCount === undefined) {
      migrated = true;
    }

    const dets = migratedDetails.filter((d) => d.weeklyId === w.id);
    const officialCount =
      w.officialCount ??
      dets.filter((d) => d.contractType === 'official').reduce((s, d) => s + d.quantity, 0);
    const seasonalCount =
      w.seasonalCount ??
      dets.filter((d) => d.contractType === 'seasonal').reduce((s, d) => s + d.quantity, 0);

    const deltaFromExpected = w.closingHeadcount - (w.openingHeadcount + w.hiredCount - w.resignedCount);
    const adjustmentCount = w.adjustmentCount ?? deltaFromExpected;
    const adjustmentReason =
      w.adjustmentReason ??
      (adjustmentCount !== 0 ? 'Di trú snapshot lịch sử V1.0 sang V1.1' : undefined);

    const { transferInCount: _tin, transferOutCount: _tout, ...cleanWeekly } = w;
    return {
      ...cleanWeekly,
      officialCount,
      seasonalCount,
      adjustmentCount,
      ...(adjustmentReason ? { adjustmentReason } : {}),
      previousVersions: Array.isArray(w.previousVersions) ? w.previousVersions : [],
    };
  });

  const migratedChanges: WorkforceChange[] = [];
  for (const rawC of parsed.workforceChanges || []) {
    const c = rawC as WorkforceChange & { targetVendorId?: string | null };
    const mappedType = mapLegacyChangeType(String(c.changeType));
    if (!mappedType) {
      migrated = true;
      continue;
    }
    if (mappedType !== c.changeType || 'targetVendorId' in c || !c.contractType) {
      migrated = true;
    }
    const { targetVendorId: _tv, ...cleanChange } = c;
    migratedChanges.push({
      ...cleanChange,
      changeType: mappedType,
      contractType: c.contractType === 'seasonal' ? 'seasonal' : 'official',
    });
  }

  const nextDb: DatabaseSchema = {
    ...parsed,
    workforceWeekly: migratedWeekly,
    workforceDetails: migratedDetails,
    workforceChanges: migratedChanges,
  };

  if (migrated) {
    appendAuditLog(nextDb, {
      actorName: 'System Migration',
      actorRole: 'ADMIN',
      action: 'MIGRATE_V1_1',
      entityType: 'Database',
      entityId: 'v1.1',
      details: 'Di trú an toàn dữ liệu lịch sử sang chuẩn V1.1 (giữ nguyên snapshot đã duyệt, loại bỏ trường chuyển giao giữa các Vendor).',
    });
  }

  return { db: nextDb, migrated };
}

export function getDb(): DatabaseSchema {
  if (memoryDb) return memoryDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (Array.isArray(parsed.vendors) && parsed.vendors.length > 0 && Array.isArray(parsed.workforceWeekly)) {
        const { db, migrated } = migrateToV11(parsed);
        memoryDb = db;
        if (migrated) {
          saveDb(memoryDb);
        }
        return memoryDb;
      }
    } catch {
      // Fallback to re-seed if file is corrupted
    }
  }
  memoryDb = createInitialDatabase();
  saveDb(memoryDb);
  return memoryDb;
}

export function saveDb(db: DatabaseSchema): void {
  memoryDb = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetDb(): DatabaseSchema {
  if (fs.existsSync(DB_FILE)) {
    fs.unlinkSync(DB_FILE);
  }
  memoryDb = createInitialDatabase();
  saveDb(memoryDb);
  return memoryDb;
}

export function appendAuditLog(
  db: DatabaseSchema,
  entry: Omit<AuditLog, 'id' | 'timestamp'>
): void {
  db.auditLogs.unshift({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (db.auditLogs.length > 300) {
    db.auditLogs.length = 300;
  }
}
