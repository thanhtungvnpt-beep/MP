export type VendorStatus = 'active' | 'locked' | 'inactive';
export type MasterStatus = 'active' | 'inactive';
export type DeclarationStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export type PlanStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export type ChangeType =
  | 'NEW_HIRE'
  | 'RESIGNATION'
  | 'INTERNAL_TEAM_CHANGE'
  | 'INTERNAL_POSITION_CHANGE'
  | 'APPROVED_QUANTITY_ADJUSTMENT';
export type RoleCode = 'ADMIN' | 'PLANNER' | 'VENDOR' | 'VIEWER';
export type ContractType = 'official' | 'seasonal';

export type ScreenId =
  | 'dashboard'
  | 'planning'
  | 'changes'
  | 'declaration'
  | 'approval'
  | 'reports'
  | 'master_vendors'
  | 'master_positions'
  | 'master_teams'
  | 'master_cycles'
  | 'settings_rbac';

export interface Vendor {
  id: string;
  code: string;
  name: string;
  status: VendorStatus;
  managerName: string;
  contactInfo: string;
  color: string;
  createdAt: string;
}

export interface Team {
  id: string;
  code: string;
  name: string;
  description: string;
  status: MasterStatus;
}

export interface Position {
  id: string;
  code: string;
  name: string;
  description: string;
  status: MasterStatus;
}

export interface Role {
  id: string;
  code: RoleCode;
  name: string;
  description: string;
  permissions: string[];
}

export interface PublicUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  roleId: string;
  vendorId: string | null;
  status: 'active' | 'locked';
  roleCode: RoleCode;
  roleName: string;
  permissions: string[];
  vendorName?: string;
}

export interface DemoAccount {
  id: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  vendorId: string | null;
  vendorName?: string;
  status: 'active' | 'locked';
}

export interface ReportingCycle {
  id: string;
  weekCode: string;
  label: string;
  month: string;
  startDate: string;
  endDate: string;
  declareDeadline: string;
  approveDeadline: string;
  lockAfterApproval: boolean;
  allowPostApprovalEditWithLog: boolean;
  status: 'closed' | 'open' | 'upcoming';
}

export interface WorkforceWeeklySnapshot {
  version: number;
  closingHeadcount: number;
  officialCount: number;
  seasonalCount: number;
  hiredCount: number;
  resignedCount: number;
  adjustmentCount: number;
  adjustmentReason?: string;
  internalTransferCount: number;
  status: DeclarationStatus;
  savedAt: string;
  actorName: string;
}

export interface WorkforceWeekly {
  id: string;
  vendorId: string;
  weekCode: string;
  openingHeadcount: number;
  closingHeadcount: number;
  officialCount: number;
  seasonalCount: number;
  hiredCount: number;
  resignedCount: number;
  adjustmentCount: number;
  adjustmentReason?: string;
  internalTransferCount: number;
  status: DeclarationStatus;
  submittedBy: string | null;
  submittedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  notes: string;
  version: number;
  previousVersions?: WorkforceWeeklySnapshot[];
}

export interface WorkforceDetail {
  id: string;
  weeklyId: string;
  vendorId: string;
  weekCode: string;
  positionId: string;
  teamId: string;
  contractType: ContractType;
  quantity: number;
  note: string;
}

export interface WorkforceChange {
  id: string;
  effectiveDate: string;
  weekCode: string;
  vendorId: string;
  changeType: ChangeType;
  contractType: ContractType;
  quantity: number;
  employeeNameOrRef: string;
  oldTeamId: string | null;
  newTeamId: string | null;
  oldPositionId: string | null;
  newPositionId: string | null;
  reason: string;
  updatedBy: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
}

export interface WorkforcePlan {
  id: string;
  vendorId: string;
  baseWeekCode: string;
  currentHeadcount: number;
  targetDemand: number;
  w48: number;
  w49: number;
  w50: number;
  w51: number;
  status: PlanStatus;
  notes: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ApprovalHistoryRecord {
  id: string;
  weeklyId: string;
  vendorId: string;
  weekCode: string;
  action: 'submitted' | 'approved' | 'rejected' | 'resubmitted' | 'unlocked_edit';
  actorName: string;
  actorRole: string;
  comment: string;
  snapshotTotal: number;
  timestamp: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  previousValue?: string;
  newValue?: string;
}

export interface BootstrapPayload {
  currentUser: PublicUser;
  demoAccounts: DemoAccount[];
  vendors: Vendor[];
  teams: Team[];
  positions: Position[];
  roles: Role[];
  users: PublicUser[];
  reportingCycles: ReportingCycle[];
  workforceWeekly: WorkforceWeekly[];
  workforceDetails: WorkforceDetail[];
  workforceChanges: WorkforceChange[];
  workforcePlans: WorkforcePlan[];
  approvalHistory: ApprovalHistoryRecord[];
  auditLogs: AuditLog[];
}
