import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { appendAuditLog, getDb, hashPassword, resetDb, saveDb, verifyPassword } from './db.ts';
import type { PublicUser, RoleCode, User, WorkforceDetail } from './types.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  userId: string;
  exp: number;
}

function signToken(userId: string): string {
  const payload: TokenPayload = {
    userId,
    exp: Date.now() + 1000 * 60 * 60 * 24,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function toPublicUser(user: User): PublicUser {
  const db = getDb();
  const role = db.roles.find((r) => r.id === user.roleId) ?? db.roles[3];
  const vendor = user.vendorId ? db.vendors.find((v) => v.id === user.vendorId) : undefined;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    roleId: user.roleId,
    vendorId: user.vendorId,
    status: user.status,
    roleCode: role.code,
    roleName: role.name,
    permissions: role.permissions,
    vendorName: vendor?.name,
  };
}

interface AuthedRequest extends Request {
  currentUser?: PublicUser;
}

function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Thiếu token xác thực phiên làm việc.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.userId && u.status === 'active');
  if (!user) {
    res.status(401).json({ error: 'Tài khoản không tồn tại hoặc đã bị khóa.' });
    return;
  }
  req.currentUser = toPublicUser(user);
  next();
}

function hasPermission(user: PublicUser, perm: string): boolean {
  return user.roleCode === 'ADMIN' || user.permissions.includes(perm);
}

function requirePermission(perm: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !hasPermission(req.currentUser, perm)) {
      res.status(403).json({ error: 'Bạn không có quyền thực hiện thao tác này.' });
      return;
    }
    next();
  };
}

export function registerRoutes(app: Express): void {
  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'oos-etms-pro' });
  });

  // Initial demo session or login
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Tài khoản đã bị khóa.' });
      return;
    }
    const pub = toPublicUser(user);
    appendAuditLog(db, {
      actorName: pub.fullName,
      actorRole: pub.roleCode,
      action: 'USER_LOGIN',
      entityType: 'Users',
      entityId: pub.id,
      details: `Đăng nhập hệ thống (${pub.username})`,
    });
    saveDb(db);
    res.json({ token: signToken(user.id), user: pub });
  });

  app.post('/api/auth/demo-session', (req, res) => {
    const { userId } = req.body ?? {};
    const db = getDb();
    const target =
      (typeof userId === 'string' && db.users.find((u) => u.id === userId && u.status === 'active')) ||
      db.users.find((u) => u.roleId === 'role_admin' && u.status === 'active') ||
      db.users[0];

    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản khả dụng.' });
      return;
    }
    const pub = toPublicUser(target);
    res.json({ token: signToken(target.id), user: pub });
  });

  // Bootstrap workspace data (RBAC scoped)
  app.get('/api/bootstrap', authMiddleware, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const db = getDb();
    const isVendor = user.roleCode === 'VENDOR' && user.vendorId;

    const publicUsers = db.users.map(toPublicUser);
    const demoAccounts = publicUsers.map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      roleCode: u.roleCode,
      roleName: u.roleName,
      vendorId: u.vendorId,
      vendorName: u.vendorName,
      status: u.status,
    }));

    res.json({
      currentUser: user,
      demoAccounts,
      vendors: db.vendors,
      teams: db.teams,
      positions: db.positions,
      roles: db.roles,
      users: hasPermission(user, 'rbac:manage') ? publicUsers : [],
      reportingCycles: db.reportingCycles,
      workforceWeekly: isVendor
        ? db.workforceWeekly.filter((w) => w.vendorId === user.vendorId)
        : db.workforceWeekly,
      workforceDetails: isVendor
        ? db.workforceDetails.filter((d) => d.vendorId === user.vendorId)
        : db.workforceDetails,
      workforceChanges: isVendor
        ? db.workforceChanges.filter((c) => c.vendorId === user.vendorId)
        : db.workforceChanges,
      workforcePlans: isVendor
        ? db.workforcePlans.filter((p) => p.vendorId === user.vendorId)
        : db.workforcePlans,
      approvalHistory: isVendor
        ? db.approvalHistory.filter((a) => a.vendorId === user.vendorId)
        : db.approvalHistory,
      auditLogs: hasPermission(user, 'rbac:manage') || user.roleCode === 'PLANNER' ? db.auditLogs : [],
    });
  });

  // ==================== MASTER DATA (ADMIN) ====================
  app.post('/api/vendors', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const { code, name, status, managerName, contactInfo, color } = req.body ?? {};
    if (!code || !name) {
      res.status(400).json({ error: 'Mã và tên Vendor là bắt buộc.' });
      return;
    }
    const db = getDb();
    if (db.vendors.some((v) => v.code.toLowerCase() === String(code).trim().toLowerCase())) {
      res.status(409).json({ error: 'Mã Vendor đã tồn tại.' });
      return;
    }
    const newVendor = {
      id: `v_${Date.now()}`,
      code: String(code).trim().toUpperCase(),
      name: String(name).trim(),
      status: (['active', 'locked', 'inactive'].includes(status) ? status : 'active') as 'active' | 'locked' | 'inactive',
      managerName: String(managerName || 'Chưa phân công').trim(),
      contactInfo: String(contactInfo || '').trim(),
      color: String(color || '#22d3ee'),
      createdAt: new Date().toISOString(),
    };
    db.vendors.push(newVendor);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'CREATE_VENDOR',
      entityType: 'Vendors',
      entityId: newVendor.id,
      details: `Thêm Vendor mới: ${newVendor.name} (${newVendor.code})`,
    });
    saveDb(db);
    res.status(201).json(newVendor);
  });

  app.patch('/api/vendors/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const vendor = db.vendors.find((v) => v.id === req.params.id);
    if (!vendor) {
      res.status(404).json({ error: 'Không tìm thấy Vendor.' });
      return;
    }
    const { code, name, status, managerName, contactInfo, color } = req.body ?? {};
    const prev = `${vendor.name} (${vendor.status})`;
    if (code) vendor.code = String(code).trim().toUpperCase();
    if (name) vendor.name = String(name).trim();
    if (status && ['active', 'locked', 'inactive'].includes(status)) vendor.status = status;
    if (managerName !== undefined) vendor.managerName = String(managerName).trim();
    if (contactInfo !== undefined) vendor.contactInfo = String(contactInfo).trim();
    if (color) vendor.color = String(color);

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'UPDATE_VENDOR',
      entityType: 'Vendors',
      entityId: vendor.id,
      details: `Cập nhật Vendor ${vendor.name}`,
      previousValue: prev,
      newValue: `${vendor.name} (${vendor.status})`,
    });
    saveDb(db);
    res.json(vendor);
  });

  app.delete('/api/vendors/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.vendors.findIndex((v) => v.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy Vendor.' });
      return;
    }
    const hasHistory = db.workforceWeekly.some((w) => w.vendorId === req.params.id);
    if (hasHistory) {
      db.vendors[idx].status = 'inactive';
      appendAuditLog(db, {
        actorName: req.currentUser!.fullName,
        actorRole: req.currentUser!.roleCode,
        action: 'DEACTIVATE_VENDOR',
        entityType: 'Vendors',
        entityId: db.vendors[idx].id,
        details: `Ngừng hoạt động Vendor ${db.vendors[idx].name} (đã có dữ liệu lịch sử)`,
      });
      saveDb(db);
      res.json({ softDeleted: true, vendor: db.vendors[idx] });
      return;
    }
    const [removed] = db.vendors.splice(idx, 1);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'DELETE_VENDOR',
      entityType: 'Vendors',
      entityId: removed.id,
      details: `Xóa Vendor ${removed.name}`,
    });
    saveDb(db);
    res.json({ deleted: true });
  });

  // Positions
  app.post('/api/positions', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const { code, name, description, status } = req.body ?? {};
    if (!code || !name) {
      res.status(400).json({ error: 'Mã và tên chức danh là bắt buộc.' });
      return;
    }
    const db = getDb();
    if (db.positions.some((p) => p.code.toLowerCase() === String(code).trim().toLowerCase())) {
      res.status(409).json({ error: 'Mã chức danh đã tồn tại.' });
      return;
    }
    const item = {
      id: `pos_${Date.now()}`,
      code: String(code).trim().toUpperCase(),
      name: String(name).trim(),
      description: String(description || '').trim(),
      status: (status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
    };
    db.positions.push(item);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'CREATE_POSITION',
      entityType: 'Positions',
      entityId: item.id,
      details: `Thêm chức danh động: ${item.name} (${item.code})`,
    });
    saveDb(db);
    res.status(201).json(item);
  });

  app.patch('/api/positions/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const item = db.positions.find((p) => p.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Không tìm thấy chức danh.' });
      return;
    }
    const { code, name, description, status } = req.body ?? {};
    if (code) item.code = String(code).trim().toUpperCase();
    if (name) item.name = String(name).trim();
    if (description !== undefined) item.description = String(description).trim();
    if (status === 'active' || status === 'inactive') item.status = status;

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'UPDATE_POSITION',
      entityType: 'Positions',
      entityId: item.id,
      details: `Cập nhật chức danh ${item.name} (${item.status})`,
    });
    saveDb(db);
    res.json(item);
  });

  app.delete('/api/positions/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.positions.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy chức danh.' });
      return;
    }
    const used = db.workforceDetails.some((d) => d.positionId === req.params.id);
    if (used) {
      db.positions[idx].status = 'inactive';
      saveDb(db);
      res.json({ softDeleted: true, item: db.positions[idx] });
      return;
    }
    const [removed] = db.positions.splice(idx, 1);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'DELETE_POSITION',
      entityType: 'Positions',
      entityId: removed.id,
      details: `Xóa chức danh ${removed.name}`,
    });
    saveDb(db);
    res.json({ deleted: true });
  });

  // Teams
  app.post('/api/teams', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const { code, name, description, status } = req.body ?? {};
    if (!code || !name) {
      res.status(400).json({ error: 'Mã và tên Nhóm/Team là bắt buộc.' });
      return;
    }
    const db = getDb();
    if (db.teams.some((t) => t.code.toLowerCase() === String(code).trim().toLowerCase())) {
      res.status(409).json({ error: 'Mã Nhóm đã tồn tại.' });
      return;
    }
    const item = {
      id: `team_${Date.now()}`,
      code: String(code).trim().toUpperCase(),
      name: String(name).trim(),
      description: String(description || '').trim(),
      status: (status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
    };
    db.teams.push(item);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'CREATE_TEAM',
      entityType: 'Teams',
      entityId: item.id,
      details: `Thêm Nhóm/Team động: ${item.name} (${item.code})`,
    });
    saveDb(db);
    res.status(201).json(item);
  });

  app.patch('/api/teams/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const item = db.teams.find((t) => t.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Không tìm thấy Nhóm/Team.' });
      return;
    }
    const { code, name, description, status } = req.body ?? {};
    if (code) item.code = String(code).trim().toUpperCase();
    if (name) item.name = String(name).trim();
    if (description !== undefined) item.description = String(description).trim();
    if (status === 'active' || status === 'inactive') item.status = status;

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'UPDATE_TEAM',
      entityType: 'Teams',
      entityId: item.id,
      details: `Cập nhật Nhóm ${item.name} (${item.status})`,
    });
    saveDb(db);
    res.json(item);
  });

  app.delete('/api/teams/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.teams.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy Nhóm/Team.' });
      return;
    }
    const used = db.workforceDetails.some((d) => d.teamId === req.params.id);
    if (used) {
      db.teams[idx].status = 'inactive';
      saveDb(db);
      res.json({ softDeleted: true, item: db.teams[idx] });
      return;
    }
    const [removed] = db.teams.splice(idx, 1);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'DELETE_TEAM',
      entityType: 'Teams',
      entityId: removed.id,
      details: `Xóa Nhóm ${removed.name}`,
    });
    saveDb(db);
    res.json({ deleted: true });
  });

  // Reporting Cycles
  app.post('/api/cycles', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const { weekCode, label, month, startDate, endDate, declareDeadline, approveDeadline, lockAfterApproval, allowPostApprovalEditWithLog, status } = req.body ?? {};
    if (!weekCode || !startDate || !endDate) {
      res.status(400).json({ error: 'Thiếu thông tin chu kỳ tuần.' });
      return;
    }
    const db = getDb();
    if (db.reportingCycles.some((c) => c.weekCode === String(weekCode).trim().toUpperCase())) {
      res.status(409).json({ error: 'Tuần báo cáo đã tồn tại.' });
      return;
    }
    const cycle = {
      id: `cyc_${Date.now()}`,
      weekCode: String(weekCode).trim().toUpperCase(),
      label: String(label || `${weekCode} (${startDate} - ${endDate})`).trim(),
      month: String(month || startDate.slice(0, 7)),
      startDate,
      endDate,
      declareDeadline: declareDeadline || `${endDate} 17:00`,
      approveDeadline: approveDeadline || `${endDate} 20:00`,
      lockAfterApproval: Boolean(lockAfterApproval ?? true),
      allowPostApprovalEditWithLog: Boolean(allowPostApprovalEditWithLog ?? true),
      status: (['closed', 'open', 'upcoming'].includes(status) ? status : 'open') as 'closed' | 'open' | 'upcoming',
    };
    db.reportingCycles.push(cycle);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'CREATE_CYCLE',
      entityType: 'Reporting_Cycles',
      entityId: cycle.id,
      details: `Tạo chu kỳ báo cáo mới: ${cycle.label}`,
    });
    saveDb(db);
    res.status(201).json(cycle);
  });

  app.patch('/api/cycles/:id', authMiddleware, requirePermission('masterdata:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const cycle = db.reportingCycles.find((c) => c.id === req.params.id);
    if (!cycle) {
      res.status(404).json({ error: 'Không tìm thấy chu kỳ.' });
      return;
    }
    const { declareDeadline, approveDeadline, lockAfterApproval, allowPostApprovalEditWithLog, status, label } = req.body ?? {};
    if (label !== undefined) cycle.label = String(label);
    if (declareDeadline !== undefined) cycle.declareDeadline = String(declareDeadline);
    if (approveDeadline !== undefined) cycle.approveDeadline = String(approveDeadline);
    if (lockAfterApproval !== undefined) cycle.lockAfterApproval = Boolean(lockAfterApproval);
    if (allowPostApprovalEditWithLog !== undefined) cycle.allowPostApprovalEditWithLog = Boolean(allowPostApprovalEditWithLog);
    if (status && ['closed', 'open', 'upcoming'].includes(status)) cycle.status = status;

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'UPDATE_CYCLE',
      entityType: 'Reporting_Cycles',
      entityId: cycle.id,
      details: `Cập nhật quy định chu kỳ ${cycle.weekCode} (${cycle.status})`,
    });
    saveDb(db);
    res.json(cycle);
  });

  // ==================== WEEKLY DECLARATIONS (SCREEN 03) ====================
  app.post('/api/declarations/save', authMiddleware, requirePermission('declaration:edit'), (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const {
      vendorId,
      weekCode,
      action,
      hiredCount,
      resignedCount,
      adjustmentCount,
      adjustmentReason,
      internalTransferCount,
      internalChanges,
      notes,
      details,
    } = req.body ?? {};

    const db = getDb();
    if (user.roleCode === 'VENDOR' && user.vendorId !== vendorId) {
      res.status(403).json({ error: 'Tài khoản Vendor chỉ được khai báo dữ liệu của chính mình.' });
      return;
    }
    const vendor = db.vendors.find((v) => v.id === vendorId);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor không tồn tại.' });
      return;
    }
    if (vendor.status !== 'active') {
      res.status(403).json({ error: `Vendor ${vendor.name} đang bị khóa hoặc ngừng hoạt động.` });
      return;
    }
    const cycle = db.reportingCycles.find((c) => c.weekCode === weekCode);
    if (!cycle) {
      res.status(404).json({ error: 'Tuần báo cáo không hợp lệ.' });
      return;
    }
    if (!Array.isArray(details) || details.length === 0) {
      res.status(400).json({ error: 'Vui lòng nhập ít nhất 1 dòng phân bổ nhân sự theo chức danh và nhóm.' });
      return;
    }

    // Rule 8: No negative hire, resignation, or internal transfer quantities
    const rawHire = Number(hiredCount ?? 0);
    const rawResign = Number(resignedCount ?? 0);
    const rawInternal = Number(internalTransferCount ?? 0);
    if (!Number.isFinite(rawHire) || rawHire < 0 || !Number.isFinite(rawResign) || rawResign < 0 || !Number.isFinite(rawInternal) || rawInternal < 0) {
      res.status(400).json({ error: 'Số lượng tuyển mới, nghỉ việc và điều chuyển nội bộ không được âm.' });
      return;
    }

    // Rule 7 & 8: Approved quantity adjustments require ADMIN/PLANNER role and explicit reason
    const rawAdj = Number(adjustmentCount ?? 0);
    if (!Number.isFinite(rawAdj)) {
      res.status(400).json({ error: 'Giá trị điều chỉnh số lượng không hợp lệ.' });
      return;
    }
    const adj = Math.round(rawAdj);
    const adjReason = String(adjustmentReason || '').trim();
    if (adj !== 0) {
      if (user.roleCode !== 'ADMIN' && user.roleCode !== 'PLANNER') {
        res.status(403).json({ error: 'Chỉ Admin hoặc Planner mới có quyền nhập điều chỉnh số lượng được duyệt.' });
        return;
      }
      if (!adjReason) {
        res.status(400).json({ error: 'Điều chỉnh số lượng bắt buộc phải có lý do cụ thể.' });
        return;
      }
    }

    // Validate all positionId, teamId, contractType, and non-negative quantities
    const validDetails: Array<{
      positionId: string;
      teamId: string;
      contractType: 'official' | 'seasonal';
      quantity: number;
      note: string;
    }> = [];
    for (const row of details) {
      const pos = db.positions.find((p) => p.id === row.positionId && p.status === 'active');
      const team = db.teams.find((t) => t.id === row.teamId && t.status === 'active');
      const contractType = row.contractType === 'seasonal' ? 'seasonal' : 'official';
      const qty = Number(row.quantity);
      if (!pos || !team) {
        res.status(400).json({ error: 'Chức danh hoặc Nhóm/Team không hợp lệ hoặc đã ngừng kích hoạt.' });
        return;
      }
      if (!Number.isFinite(qty) || qty < 0) {
        res.status(400).json({ error: 'Số lượng nhân sự theo Nhóm/Chức danh không được âm.' });
        return;
      }
      validDetails.push({
        positionId: pos.id,
        teamId: team.id,
        contractType,
        quantity: Math.round(qty),
        note: String(row.note || '').trim(),
      });
    }

    // Rule 8: Validate internal organizational changes balance within the same vendor (net = 0)
    const validInternalChanges: Array<{
      changeType: 'INTERNAL_TEAM_CHANGE' | 'INTERNAL_POSITION_CHANGE';
      contractType: 'official' | 'seasonal';
      fromTeamId: string;
      toTeamId: string;
      fromPositionId: string;
      toPositionId: string;
      quantity: number;
      reason: string;
    }> = [];
    if (Array.isArray(internalChanges)) {
      const teamDelta = new Map<string, number>();
      const posDelta = new Map<string, number>();
      for (const ic of internalChanges) {
        const icQty = Math.round(Number(ic.quantity) || 0);
        if (icQty <= 0) {
          res.status(400).json({ error: 'Số lượng điều chuyển nội bộ phải lớn hơn 0.' });
          return;
        }
        const fromT = db.teams.find((t) => t.id === ic.fromTeamId && t.status === 'active');
        const toT = db.teams.find((t) => t.id === ic.toTeamId && t.status === 'active');
        const fromP = db.positions.find((p) => p.id === ic.fromPositionId && p.status === 'active');
        const toP = db.positions.find((p) => p.id === ic.toPositionId && p.status === 'active');
        if (!fromT || !toT || !fromP || !toP) {
          res.status(400).json({ error: 'Thông tin Nhóm hoặc Chức danh điều chuyển nội bộ không hợp lệ.' });
          return;
        }
        if (fromT.id === toT.id && fromP.id === toP.id) {
          res.status(400).json({ error: 'Điều chuyển nội bộ phải khác Nhóm hoặc Chức danh nguồn/đích.' });
          return;
        }
        teamDelta.set(fromT.id, (teamDelta.get(fromT.id) || 0) - icQty);
        teamDelta.set(toT.id, (teamDelta.get(toT.id) || 0) + icQty);
        posDelta.set(fromP.id, (posDelta.get(fromP.id) || 0) - icQty);
        posDelta.set(toP.id, (posDelta.get(toP.id) || 0) + icQty);
        const cType: 'INTERNAL_TEAM_CHANGE' | 'INTERNAL_POSITION_CHANGE' =
          fromT.id !== toT.id ? 'INTERNAL_TEAM_CHANGE' : 'INTERNAL_POSITION_CHANGE';
        validInternalChanges.push({
          changeType: cType,
          contractType: ic.contractType === 'seasonal' ? 'seasonal' : 'official',
          fromTeamId: fromT.id,
          toTeamId: toT.id,
          fromPositionId: fromP.id,
          toPositionId: toP.id,
          quantity: icQty,
          reason: String(ic.reason || 'Điều chuyển nội bộ theo kỳ báo cáo').trim(),
        });
      }
      const sumTeamDelta = Array.from(teamDelta.values()).reduce((a, b) => a + b, 0);
      const sumPosDelta = Array.from(posDelta.values()).reduce((a, b) => a + b, 0);
      if (sumTeamDelta !== 0 || sumPosDelta !== 0) {
        res.status(400).json({ error: 'Điều chuyển nội bộ không cân bằng trong cùng Vendor (tổng tăng/giảm phải bằng 0).' });
        return;
      }
    }

    const existing = db.workforceWeekly.find((w) => w.vendorId === vendorId && w.weekCode === weekCode);
    if (existing && existing.status === 'approved') {
      if (cycle.lockAfterApproval && user.roleCode !== 'ADMIN') {
        res.status(403).json({ error: 'Dữ liệu tuần này đã được Planner xác nhận và khóa. Chỉ Admin có quyền điều chỉnh.' });
        return;
      }
      if (cycle.lockAfterApproval && !cycle.allowPostApprovalEditWithLog) {
        res.status(403).json({ error: 'Quy định chu kỳ không cho phép chỉnh sửa sau khi đã xác nhận.' });
        return;
      }
    }

    // Determine previous week closing headcount
    const cycleIndex = db.reportingCycles.findIndex((c) => c.weekCode === weekCode);
    let opening = existing?.openingHeadcount ?? 0;
    if (!existing && cycleIndex > 0) {
      const prevWeekCode = db.reportingCycles[cycleIndex - 1].weekCode;
      const prevWeekly = db.workforceWeekly.find((w) => w.vendorId === vendorId && w.weekCode === prevWeekCode);
      opening = prevWeekly ? prevWeekly.closingHeadcount : 0;
    }

    const totalDetailHeadcount = validDetails.reduce((acc, r) => acc + r.quantity, 0);
    const officialCount = validDetails
      .filter((r) => r.contractType === 'official')
      .reduce((acc, r) => acc + r.quantity, 0);
    const seasonalCount = validDetails
      .filter((r) => r.contractType === 'seasonal')
      .reduce((acc, r) => acc + r.quantity, 0);
    const hire = Math.round(rawHire);
    const resign = Math.round(rawResign);
    const internalFromChanges = validInternalChanges.reduce((acc, c) => acc + c.quantity, 0);
    const internal = Math.max(Math.round(rawInternal), internalFromChanges);
    const expectedClosing = opening + hire - resign + adj;

    // Rule 4 & 8: Enforce Team/Position total equals expected Closing = Opening + New Hires - Resignations + Approved Adjustments
    if (action === 'submit' && totalDetailHeadcount !== expectedClosing) {
      res.status(400).json({
        error: `Lỗi đối soát số liệu: Tổng chi tiết theo Nhóm/Chức danh (${totalDetailHeadcount}) phải bằng Đầu tuần + Tuyển mới - Nghỉ việc${adj !== 0 ? ' + Điều chỉnh' : ''} (${expectedClosing}).`,
      });
      return;
    }

    const nextStatus = action === 'submit' ? 'submitted' : 'draft';
    const nowIso = new Date().toISOString();
    const weeklyId = existing?.id || `wk_${vendorId}_${weekCode}`;
    const prevSnapshot = existing ? `${existing.closingHeadcount} (${existing.status})` : 'Chưa có';

    // Rule 8: Retain historical versions when updating an existing (especially approved) record
    const previousVersions = existing?.previousVersions ? [...existing.previousVersions] : [];
    if (existing) {
      previousVersions.push({
        version: existing.version,
        closingHeadcount: existing.closingHeadcount,
        officialCount: existing.officialCount,
        seasonalCount: existing.seasonalCount,
        hiredCount: existing.hiredCount,
        resignedCount: existing.resignedCount,
        adjustmentCount: existing.adjustmentCount ?? 0,
        ...(existing.adjustmentReason ? { adjustmentReason: existing.adjustmentReason } : {}),
        internalTransferCount: existing.internalTransferCount,
        status: existing.status,
        savedAt: existing.approvedAt || existing.submittedAt || nowIso,
        actorName: existing.approvedBy || existing.submittedBy || user.fullName,
      });
    }

    const record = {
      id: weeklyId,
      vendorId,
      weekCode,
      openingHeadcount: opening,
      closingHeadcount: totalDetailHeadcount,
      officialCount,
      seasonalCount,
      hiredCount: hire,
      resignedCount: resign,
      adjustmentCount: adj,
      ...(adjReason ? { adjustmentReason: adjReason } : {}),
      internalTransferCount: internal,
      status: nextStatus as 'draft' | 'submitted',
      submittedBy: action === 'submit' ? user.fullName : existing?.submittedBy ?? null,
      submittedAt: action === 'submit' ? nowIso : existing?.submittedAt ?? null,
      approvedBy: null,
      approvedAt: null,
      rejectionReason: null,
      notes: String(notes || '').trim(),
      version: (existing?.version || 0) + 1,
      previousVersions,
    };

    if (existing) {
      const idx = db.workforceWeekly.findIndex((w) => w.id === weeklyId);
      db.workforceWeekly[idx] = record;
    } else {
      db.workforceWeekly.push(record);
    }

    // Replace details for this weeklyId
    db.workforceDetails = db.workforceDetails.filter((d) => d.weeklyId !== weeklyId);
    const newDetails: WorkforceDetail[] = validDetails.map((d, idx) => ({
      id: `det_${weeklyId}_${Date.now()}_${idx + 1}`,
      weeklyId,
      vendorId,
      weekCode,
      positionId: d.positionId,
      teamId: d.teamId,
      contractType: d.contractType,
      quantity: d.quantity,
      note: d.note,
    }));
    db.workforceDetails.push(...newDetails);

    // Record internal organizational changes when submitted
    if (action === 'submit' && validInternalChanges.length > 0) {
      validInternalChanges.forEach((ic, idx) => {
        const fromT = db.teams.find((t) => t.id === ic.fromTeamId);
        const toT = db.teams.find((t) => t.id === ic.toTeamId);
        db.workforceChanges.unshift({
          id: `chg_${Date.now()}_${idx}`,
          effectiveDate: cycle.endDate || nowIso.slice(0, 10),
          weekCode,
          vendorId,
          changeType: ic.changeType,
          contractType: ic.contractType,
          quantity: ic.quantity,
          employeeNameOrRef: `Điều chuyển nội bộ ${fromT?.code || ''} → ${toT?.code || ''}`,
          oldTeamId: ic.fromTeamId,
          newTeamId: ic.toTeamId,
          oldPositionId: ic.fromPositionId,
          newPositionId: ic.toPositionId,
          reason: ic.reason,
          updatedBy: user.fullName,
          approvalStatus: 'pending',
        });
      });
    }

    if (action === 'submit') {
      db.approvalHistory.unshift({
        id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        weeklyId,
        vendorId,
        weekCode,
        action: existing?.status === 'rejected' ? 'resubmitted' : 'submitted',
        actorName: user.fullName,
        actorRole: user.roleCode,
        comment: existing?.status === 'rejected' ? 'Gửi lại khai báo sau điều chỉnh' : `Gửi khai báo tuần ${weekCode}`,
        snapshotTotal: totalDetailHeadcount,
        timestamp: nowIso,
      });
    }

    appendAuditLog(db, {
      actorName: user.fullName,
      actorRole: user.roleCode,
      action: action === 'submit' ? 'SUBMIT_WEEKLY' : 'SAVE_DRAFT_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: weeklyId,
      details: `${action === 'submit' ? 'Gửi xác nhận' : 'Lưu nháp'} nhân lực ${vendor.name} tuần ${weekCode}: ${totalDetailHeadcount} nhân sự (v${record.version})`,
      previousValue: prevSnapshot,
      newValue: `${totalDetailHeadcount} (${nextStatus})`,
    });

    saveDb(db);
    res.json({ weekly: record, details: newDetails });
  });

  // ==================== PLANNER APPROVAL (SCREEN 04) ====================
  app.post('/api/approvals/:weeklyId/approve', authMiddleware, requirePermission('approval:decide'), (req: AuthedRequest, res) => {
    const db = getDb();
    const weekly = db.workforceWeekly.find((w) => w.id === req.params.weeklyId);
    if (!weekly) {
      res.status(404).json({ error: 'Không tìm thấy bản khai báo.' });
      return;
    }
    const detailSum = db.workforceDetails
      .filter((d) => d.weeklyId === weekly.id)
      .reduce((s, d) => s + d.quantity, 0);
    const expected =
      weekly.openingHeadcount + weekly.hiredCount - weekly.resignedCount + (weekly.adjustmentCount ?? 0);
    if (weekly.closingHeadcount !== expected || detailSum !== weekly.closingHeadcount) {
      res.status(400).json({
        error: `Không thể xác nhận do số liệu chưa khớp công thức (Tổng chi tiết: ${detailSum}, Cuối tuần: ${weekly.closingHeadcount}, Dự kiến: ${expected}).`,
      });
      return;
    }
    const vendor = db.vendors.find((v) => v.id === weekly.vendorId);
    const nowIso = new Date().toISOString();
    const comment = String(req.body?.comment || 'Đã kiểm tra và xác nhận số liệu hợp lệ.').trim();

    weekly.status = 'approved';
    weekly.approvedBy = req.currentUser!.fullName;
    weekly.approvedAt = nowIso;
    weekly.rejectionReason = null;

    // Approve pending change events for this vendor/week
    db.workforceChanges.forEach((c) => {
      if (c.vendorId === weekly.vendorId && c.weekCode === weekly.weekCode && c.approvalStatus === 'pending') {
        c.approvalStatus = 'approved';
      }
    });

    // Update plan currentHeadcount if matching vendor
    const plan = db.workforcePlans.find((p) => p.vendorId === weekly.vendorId);
    if (plan) {
      plan.currentHeadcount = weekly.closingHeadcount;
    }

    db.approvalHistory.unshift({
      id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      weeklyId: weekly.id,
      vendorId: weekly.vendorId,
      weekCode: weekly.weekCode,
      action: 'approved',
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      comment,
      snapshotTotal: weekly.closingHeadcount,
      timestamp: nowIso,
    });

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'APPROVE_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: weekly.id,
      details: `Xác nhận chính thức ${vendor?.name ?? weekly.vendorId} tuần ${weekly.weekCode} (${weekly.closingHeadcount} nhân sự)`,
    });

    saveDb(db);
    res.json(weekly);
  });

  app.post('/api/approvals/:weeklyId/reject', authMiddleware, requirePermission('approval:decide'), (req: AuthedRequest, res) => {
    const db = getDb();
    const weekly = db.workforceWeekly.find((w) => w.id === req.params.weeklyId);
    if (!weekly) {
      res.status(404).json({ error: 'Không tìm thấy bản khai báo.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Vui lòng nhập lý do từ chối / yêu cầu khai báo lại.' });
      return;
    }
    const vendor = db.vendors.find((v) => v.id === weekly.vendorId);
    const nowIso = new Date().toISOString();

    weekly.status = 'rejected';
    weekly.rejectionReason = reason;
    weekly.approvedBy = null;
    weekly.approvedAt = null;

    db.approvalHistory.unshift({
      id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      weeklyId: weekly.id,
      vendorId: weekly.vendorId,
      weekCode: weekly.weekCode,
      action: 'rejected',
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      comment: reason,
      snapshotTotal: weekly.closingHeadcount,
      timestamp: nowIso,
    });

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'REJECT_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: weekly.id,
      details: `Từ chối khai báo ${vendor?.name ?? weekly.vendorId} tuần ${weekly.weekCode}: ${reason}`,
    });

    saveDb(db);
    res.json(weekly);
  });

  app.post('/api/approvals/approve-all', authMiddleware, requirePermission('approval:decide'), (req: AuthedRequest, res) => {
    const { weekCode } = req.body ?? {};
    const db = getDb();
    const nowIso = new Date().toISOString();
    const targets = db.workforceWeekly.filter(
      (w) => w.status === 'submitted' && (!weekCode || w.weekCode === weekCode)
    );

    const invalidVendors: string[] = [];
    for (const weekly of targets) {
      const detailSum = db.workforceDetails
        .filter((d) => d.weeklyId === weekly.id)
        .reduce((s, d) => s + d.quantity, 0);
      const expected =
        weekly.openingHeadcount + weekly.hiredCount - weekly.resignedCount + (weekly.adjustmentCount ?? 0);
      if (weekly.closingHeadcount !== expected || detailSum !== weekly.closingHeadcount) {
        const vName = db.vendors.find((v) => v.id === weekly.vendorId)?.name || weekly.vendorId;
        invalidVendors.push(`${vName} (${weekly.weekCode})`);
      }
    }

    if (invalidVendors.length > 0) {
      res.status(400).json({
        error: `Không thể xác nhận hàng loạt vì số liệu chưa khớp công thức tại: ${invalidVendors.join(', ')}.`,
      });
      return;
    }

    targets.forEach((weekly) => {
      weekly.status = 'approved';
      weekly.approvedBy = req.currentUser!.fullName;
      weekly.approvedAt = nowIso;
      weekly.rejectionReason = null;

      db.workforceChanges.forEach((c) => {
        if (c.vendorId === weekly.vendorId && c.weekCode === weekly.weekCode && c.approvalStatus === 'pending') {
          c.approvalStatus = 'approved';
        }
      });

      const plan = db.workforcePlans.find((p) => p.vendorId === weekly.vendorId);
      if (plan) plan.currentHeadcount = weekly.closingHeadcount;

      db.approvalHistory.unshift({
        id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        weeklyId: weekly.id,
        vendorId: weekly.vendorId,
        weekCode: weekly.weekCode,
        action: 'approved',
        actorName: req.currentUser!.fullName,
        actorRole: req.currentUser!.roleCode,
        comment: 'Xác nhận hàng loạt dữ liệu hợp lệ.',
        snapshotTotal: weekly.closingHeadcount,
        timestamp: nowIso,
      });
    });

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'APPROVE_ALL_WEEKLY',
      entityType: 'Workforce_Weekly',
      entityId: String(weekCode || 'ALL'),
      details: `Xác nhận hàng loạt ${targets.length} khai báo tuần ${weekCode || 'tất cả'}`,
    });

    saveDb(db);
    res.json({ approvedCount: targets.length });
  });

  // ==================== WORKFORCE CHANGES (SCREEN 05) ====================
  app.post('/api/changes', authMiddleware, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasPermission(user, 'changes:edit') && !hasPermission(user, 'changes:edit_own')) {
      res.status(403).json({ error: 'Bạn không có quyền ghi nhận biến động nhân sự.' });
      return;
    }
    const {
      effectiveDate,
      weekCode,
      vendorId,
      changeType,
      contractType,
      quantity,
      employeeNameOrRef,
      oldTeamId,
      newTeamId,
      oldPositionId,
      newPositionId,
      reason,
    } = req.body ?? {};

    if (user.roleCode === 'VENDOR' && user.vendorId !== vendorId) {
      res.status(403).json({ error: 'Chỉ được khai báo biến động cho Vendor của mình.' });
      return;
    }

    const qty = Math.round(Number(quantity) || 0);
    if (!effectiveDate || !weekCode || !vendorId || !changeType) {
      res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin biến động.' });
      return;
    }
    const allowedChangeTypes = [
      'NEW_HIRE',
      'RESIGNATION',
      'INTERNAL_TEAM_CHANGE',
      'INTERNAL_POSITION_CHANGE',
      'APPROVED_QUANTITY_ADJUSTMENT',
    ];
    if (!allowedChangeTypes.includes(String(changeType))) {
      res.status(400).json({
        error: 'Loại biến động không hợp lệ. Các Vendor độc lập, không giao/điều chuyển nhân sự giữa các Vendor.',
      });
      return;
    }

    if (changeType === 'APPROVED_QUANTITY_ADJUSTMENT') {
      if (user.roleCode !== 'ADMIN' && user.roleCode !== 'PLANNER') {
        res.status(403).json({ error: 'Chỉ Admin hoặc Planner mới được ghi nhận điều chỉnh số lượng được duyệt.' });
        return;
      }
      if (qty === 0 || !String(reason || '').trim()) {
        res.status(400).json({ error: 'Điều chỉnh số lượng phải khác 0 và bắt buộc nhập lý do.' });
        return;
      }
    } else if (qty <= 0) {
      res.status(400).json({ error: 'Số lượng biến động phải lớn hơn 0 và không được âm.' });
      return;
    }

    if (changeType === 'INTERNAL_TEAM_CHANGE' && (!oldTeamId || !newTeamId || oldTeamId === newTeamId)) {
      res.status(400).json({ error: 'Điều chuyển Nhóm nội bộ phải chọn Nhóm cũ và Nhóm mới khác nhau trong cùng Vendor.' });
      return;
    }
    if (changeType === 'INTERNAL_POSITION_CHANGE' && (!oldPositionId || !newPositionId || oldPositionId === newPositionId)) {
      res.status(400).json({ error: 'Thay đổi Chức danh nội bộ phải chọn Chức danh cũ và Chức danh mới khác nhau.' });
      return;
    }

    const db = getDb();
    const vendor = db.vendors.find((v) => v.id === vendorId);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor không hợp lệ.' });
      return;
    }

    const change = {
      id: `chg_${Date.now()}`,
      effectiveDate: String(effectiveDate),
      weekCode: String(weekCode),
      vendorId: String(vendorId),
      changeType,
      contractType: (contractType === 'seasonal' ? 'seasonal' : 'official') as 'official' | 'seasonal',
      quantity: qty,
      employeeNameOrRef: String(employeeNameOrRef || `Biến động ${vendor.code}`).trim(),
      oldTeamId: oldTeamId || null,
      newTeamId: newTeamId || null,
      oldPositionId: oldPositionId || null,
      newPositionId: newPositionId || null,
      reason: String(reason || '').trim(),
      updatedBy: user.fullName,
      approvalStatus: (user.roleCode === 'ADMIN' || user.roleCode === 'PLANNER' ? 'approved' : 'pending') as
        | 'pending'
        | 'approved',
    };

    db.workforceChanges.unshift(change);
    appendAuditLog(db, {
      actorName: user.fullName,
      actorRole: user.roleCode,
      action: 'CREATE_CHANGE_EVENT',
      entityType: 'Workforce_Changes',
      entityId: change.id,
      details: `Ghi nhận ${changeType} (${qty} nhân sự) tại ${vendor.name} tuần ${weekCode}`,
    });
    saveDb(db);
    res.status(201).json(change);
  });

  app.delete('/api/changes/:id', authMiddleware, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const db = getDb();
    const idx = db.workforceChanges.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi biến động.' });
      return;
    }
    const item = db.workforceChanges[idx];
    if (user.roleCode === 'VENDOR' && (item.vendorId !== user.vendorId || item.approvalStatus === 'approved')) {
      res.status(403).json({ error: 'Không thể xóa biến động đã xác nhận hoặc thuộc Vendor khác.' });
      return;
    }
    if (user.roleCode === 'VIEWER') {
      res.status(403).json({ error: 'Tài khoản Viewer chỉ có quyền xem.' });
      return;
    }
    db.workforceChanges.splice(idx, 1);
    appendAuditLog(db, {
      actorName: user.fullName,
      actorRole: user.roleCode,
      action: 'DELETE_CHANGE_EVENT',
      entityType: 'Workforce_Changes',
      entityId: item.id,
      details: `Xóa sự kiện biến động ${item.employeeNameOrRef}`,
    });
    saveDb(db);
    res.json({ deleted: true });
  });

  // ==================== WORKFORCE PLANS (SCREEN 02) ====================
  app.post('/api/plans', authMiddleware, requirePermission('planning:edit'), (req: AuthedRequest, res) => {
    const { vendorId, baseWeekCode, currentHeadcount, targetDemand, w48, w49, w50, w51, status, notes } = req.body ?? {};
    const db = getDb();
    if (!vendorId) {
      res.status(400).json({ error: 'Vui lòng chọn Vendor.' });
      return;
    }
    const vendor = db.vendors.find((v) => v.id === vendorId);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor không tồn tại.' });
      return;
    }

    const existing = db.workforcePlans.find((p) => p.vendorId === vendorId);
    const nowIso = new Date().toISOString();
    const plan = {
      id: existing?.id || `pln_${vendorId}_${Date.now()}`,
      vendorId,
      baseWeekCode: String(baseWeekCode || 'W48'),
      currentHeadcount: Math.max(0, Math.round(Number(currentHeadcount) || 0)),
      targetDemand: Math.max(0, Math.round(Number(targetDemand) || 0)),
      w48: Math.max(0, Math.round(Number(w48) || 0)),
      w49: Math.max(0, Math.round(Number(w49) || 0)),
      w50: Math.max(0, Math.round(Number(w50) || 0)),
      w51: Math.max(0, Math.round(Number(w51) || 0)),
      status: (['draft', 'submitted', 'approved', 'rejected'].includes(status) ? status : 'draft') as
        | 'draft'
        | 'submitted'
        | 'approved'
        | 'rejected',
      notes: String(notes || '').trim(),
      updatedAt: nowIso,
      updatedBy: req.currentUser!.fullName,
    };

    if (existing) {
      const idx = db.workforcePlans.findIndex((p) => p.id === existing.id);
      db.workforcePlans[idx] = plan;
    } else {
      db.workforcePlans.push(plan);
    }

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: existing ? 'UPDATE_PLAN' : 'CREATE_PLAN',
      entityType: 'Workforce_Plans',
      entityId: plan.id,
      details: `${existing ? 'Cập nhật' : 'Tạo'} kế hoạch 4 tuần cho ${vendor.name} (Nhu cầu: ${plan.targetDemand})`,
    });
    saveDb(db);
    res.json(plan);
  });

  app.post('/api/plans/copy-previous', authMiddleware, requirePermission('planning:edit'), (req: AuthedRequest, res) => {
    const db = getDb();
    const nowIso = new Date().toISOString();
    db.workforcePlans.forEach((p) => {
      const latestApproved = db.workforceWeekly
        .filter((w) => w.vendorId === p.vendorId && w.status === 'approved')
        .sort((a, b) => b.weekCode.localeCompare(a.weekCode))[0];
      if (latestApproved) {
        p.currentHeadcount = latestApproved.closingHeadcount;
      }
      p.w48 = p.currentHeadcount;
      p.w49 = p.currentHeadcount + 2;
      p.w50 = p.targetDemand;
      p.w51 = p.targetDemand + 2;
      p.updatedAt = nowIso;
      p.updatedBy = req.currentUser!.fullName;
    });

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'COPY_PREVIOUS_PLAN',
      entityType: 'Workforce_Plans',
      entityId: 'ALL',
      details: 'Sao chép số liệu thực tế sang kế hoạch 4 tuần cho 7 Vendor',
    });
    saveDb(db);
    res.json(db.workforcePlans);
  });

  // ==================== RBAC & USERS (SCREEN 08) ====================
  app.post('/api/users', authMiddleware, requirePermission('rbac:manage'), (req: AuthedRequest, res) => {
    const { username, fullName, email, roleId, vendorId, password } = req.body ?? {};
    if (!username || !fullName || !roleId) {
      res.status(400).json({ error: 'Vui lòng nhập username, họ tên và vai trò.' });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.username.toLowerCase() === String(username).trim().toLowerCase())) {
      res.status(409).json({ error: 'Tên đăng nhập đã tồn tại.' });
      return;
    }
    const role = db.roles.find((r) => r.id === roleId);
    if (!role) {
      res.status(400).json({ error: 'Vai trò không tồn tại.' });
      return;
    }
    const newUser: User = {
      id: `usr_${Date.now()}`,
      username: String(username).trim(),
      fullName: String(fullName).trim(),
      email: String(email || `${username}@oos-etms.vn`).trim(),
      roleId: role.id,
      vendorId: role.code === 'VENDOR' ? (vendorId || null) : null,
      status: 'active',
      passwordHash: hashPassword(String(password || 'OosEtms@2026')),
    };
    db.users.push(newUser);
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'CREATE_USER',
      entityType: 'Users',
      entityId: newUser.id,
      details: `Tạo người dùng ${newUser.fullName} (${role.code})`,
    });
    saveDb(db);
    res.status(201).json(toPublicUser(newUser));
  });

  app.patch('/api/users/:id', authMiddleware, requirePermission('rbac:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy người dùng.' });
      return;
    }
    const { fullName, email, roleId, vendorId, status } = req.body ?? {};
    if (fullName) target.fullName = String(fullName).trim();
    if (email !== undefined) target.email = String(email).trim();
    if (roleId) {
      const role = db.roles.find((r) => r.id === roleId);
      if (role) {
        target.roleId = role.id;
        target.vendorId = role.code === 'VENDOR' ? (vendorId ?? target.vendorId) : null;
      }
    } else if (vendorId !== undefined) {
      target.vendorId = vendorId || null;
    }
    if (status === 'active' || status === 'locked') target.status = status;

    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'UPDATE_USER',
      entityType: 'Users',
      entityId: target.id,
      details: `Cập nhật tài khoản ${target.username} (${target.status})`,
    });
    saveDb(db);
    res.json(toPublicUser(target));
  });

  app.patch('/api/roles/:id', authMiddleware, requirePermission('rbac:manage'), (req: AuthedRequest, res) => {
    const db = getDb();
    const role = db.roles.find((r) => r.id === req.params.id);
    if (!role) {
      res.status(404).json({ error: 'Không tìm thấy vai trò.' });
      return;
    }
    const { permissions, description } = req.body ?? {};
    if (Array.isArray(permissions)) {
      role.permissions = permissions.map(String);
    }
    if (description !== undefined) {
      role.description = String(description).trim();
    }
    appendAuditLog(db, {
      actorName: req.currentUser!.fullName,
      actorRole: req.currentUser!.roleCode,
      action: 'UPDATE_ROLE_PERMISSIONS',
      entityType: 'Roles',
      entityId: role.id,
      details: `Cập nhật ma trận quyền cho vai trò ${role.code}`,
    });
    saveDb(db);
    res.json(role);
  });

  // Reset demo data (Admin only)
  app.post('/api/reset-demo', authMiddleware, (req: AuthedRequest, res) => {
    if (req.currentUser!.roleCode !== 'ADMIN') {
      res.status(403).json({ error: 'Chỉ Admin mới được khôi phục dữ liệu mẫu.' });
      return;
    }
    resetDb();
    res.json({ reset: true });
  });
}
