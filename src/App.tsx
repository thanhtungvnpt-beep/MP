import React, { useCallback, useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { DashboardScreen } from './screens/DashboardScreen';
import { PlanningScreen } from './screens/PlanningScreen';
import { ChangesScreen } from './screens/ChangesScreen';
import { DeclarationScreen } from './screens/DeclarationScreen';
import { ApprovalScreen } from './screens/ApprovalScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { MasterDataScreen } from './screens/MasterDataScreen';
import { SettingsRbacScreen } from './screens/SettingsRbacScreen';
import { api } from './services/api';
import type { BootstrapPayload, ScreenId } from './types/workforce';

export default function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('dashboard');
  const [selectedWeek, setSelectedWeek] = useState<string>('W48');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedVendorId, setSelectedVendorId] = useState<string>('ALL');
  const [declarationVendorId, setDeclarationVendorId] = useState<string | undefined>(undefined);

  const loadWorkspace = useCallback(async () => {
    const payload = await api.bootstrap();
    setData(payload);
    setSelectedWeek((prev) => {
      if (payload.reportingCycles.some((c) => c.weekCode === prev)) return prev;
      const open = payload.reportingCycles.find((c) => c.status === 'open');
      return open?.weekCode || payload.reportingCycles[0]?.weekCode || 'W48';
    });
    return payload;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await api.initDemoSession('usr_admin');
        const payload = await api.bootstrap();
        if (active) {
          setData(payload);
          const openCycle = payload.reportingCycles.find((c) => c.status === 'open');
          if (openCycle) setSelectedWeek(openCycle.weekCode);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Không thể khởi tạo hệ thống.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const ensureAllowedScreen = (roleCode: string, screen: ScreenId): ScreenId => {
    if (roleCode === 'ADMIN') return screen;
    if (roleCode === 'PLANNER') {
      if (['master_vendors', 'master_positions', 'master_teams', 'master_cycles', 'settings_rbac'].includes(screen)) {
        return 'approval';
      }
      return screen;
    }
    if (roleCode === 'VENDOR') {
      if (['dashboard', 'planning', 'changes', 'declaration'].includes(screen)) return screen;
      return 'declaration';
    }
    if (roleCode === 'VIEWER') {
      if (['dashboard', 'reports'].includes(screen)) return screen;
      return 'dashboard';
    }
    return 'dashboard';
  };

  const handleSwitchAccount = async (userId: string) => {
    await api.initDemoSession(userId);
    const payload = await loadWorkspace();
    setCurrentScreen((prev) => ensureAllowedScreen(payload.currentUser.roleCode, prev));
    if (payload.currentUser.roleCode === 'VENDOR' && payload.currentUser.vendorId) {
      setSelectedVendorId(payload.currentUser.vendorId);
      setDeclarationVendorId(payload.currentUser.vendorId);
    } else {
      setSelectedVendorId('ALL');
    }
  };

  const handleLoginWithPassword = async (username: string, password: string) => {
    await api.login(username, password);
    const payload = await loadWorkspace();
    setCurrentScreen((prev) => ensureAllowedScreen(payload.currentUser.roleCode, prev));
    if (payload.currentUser.roleCode === 'VENDOR' && payload.currentUser.vendorId) {
      setSelectedVendorId(payload.currentUser.vendorId);
      setDeclarationVendorId(payload.currentUser.vendorId);
    } else {
      setSelectedVendorId('ALL');
    }
  };

  const handleRefresh = async () => {
    await loadWorkspace();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050b1a] flex items-center justify-center p-6">
        <div className="enterprise-panel rounded-xl px-8 py-6 text-center space-y-2">
          <div className="font-display font-bold text-lg text-white">OOS / ETMS PRO</div>
          <div className="text-xs text-cyan-300">Đang nạp dữ liệu quản trị nhân lực 7 Vendor...</div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#050b1a] flex items-center justify-center p-6">
        <div className="enterprise-panel rounded-xl max-w-md w-full p-6 text-center space-y-3">
          <div className="font-display font-semibold text-base text-rose-300">Không thể kết nối máy chủ</div>
          <div className="text-xs text-slate-300">{error || 'Lỗi không xác định'}</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-cyan-500 text-[#041024] text-xs font-semibold"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <Layout
      currentScreen={currentScreen}
      onNavigate={setCurrentScreen}
      currentUser={data.currentUser}
      demoAccounts={data.demoAccounts}
      onSwitchAccount={handleSwitchAccount}
      onLoginWithPassword={handleLoginWithPassword}
      vendors={data.vendors}
      cycles={data.reportingCycles}
      selectedWeek={selectedWeek}
      onSelectWeek={setSelectedWeek}
      selectedMonth={selectedMonth}
      onSelectMonth={setSelectedMonth}
      selectedVendorId={selectedVendorId}
      onSelectVendorId={setSelectedVendorId}
      workforceWeekly={data.workforceWeekly}
    >
      {currentScreen === 'dashboard' && (
        <DashboardScreen
          currentUser={data.currentUser}
          vendors={data.vendors}
          teams={data.teams}
          positions={data.positions}
          cycles={data.reportingCycles}
          selectedWeek={selectedWeek}
          selectedVendorId={selectedVendorId}
          workforceWeekly={data.workforceWeekly}
          workforceDetails={data.workforceDetails}
          workforceChanges={data.workforceChanges}
          onNavigate={setCurrentScreen}
          onSelectVendorForDeclaration={(vId) => {
            setDeclarationVendorId(vId);
            setCurrentScreen('declaration');
          }}
        />
      )}

      {currentScreen === 'planning' && (
        <PlanningScreen
          currentUser={data.currentUser}
          vendors={data.vendors}
          plans={data.workforcePlans}
          selectedWeek={selectedWeek}
          onRefresh={handleRefresh}
        />
      )}

      {currentScreen === 'changes' && (
        <ChangesScreen
          currentUser={data.currentUser}
          vendors={data.vendors}
          teams={data.teams}
          positions={data.positions}
          cycles={data.reportingCycles}
          selectedWeek={selectedWeek}
          selectedMonth={selectedMonth}
          selectedVendorId={selectedVendorId}
          changes={data.workforceChanges}
          workforceWeekly={data.workforceWeekly}
          onRefresh={handleRefresh}
        />
      )}

      {currentScreen === 'declaration' && (
        <DeclarationScreen
          currentUser={data.currentUser}
          vendors={data.vendors}
          positions={data.positions}
          teams={data.teams}
          cycles={data.reportingCycles}
          selectedWeek={selectedWeek}
          initialVendorId={declarationVendorId}
          workforceWeekly={data.workforceWeekly}
          workforceDetails={data.workforceDetails}
          onRefresh={handleRefresh}
        />
      )}

      {currentScreen === 'approval' && (
        <ApprovalScreen
          currentUser={data.currentUser}
          vendors={data.vendors}
          positions={data.positions}
          teams={data.teams}
          cycles={data.reportingCycles}
          selectedWeek={selectedWeek}
          workforceWeekly={data.workforceWeekly}
          workforceDetails={data.workforceDetails}
          approvalHistory={data.approvalHistory}
          onRefresh={handleRefresh}
        />
      )}

      {currentScreen === 'reports' && (
        <ReportsScreen
          vendors={data.vendors}
          teams={data.teams}
          positions={data.positions}
          cycles={data.reportingCycles}
          selectedWeek={selectedWeek}
          workforceWeekly={data.workforceWeekly}
          workforceDetails={data.workforceDetails}
          workforceChanges={data.workforceChanges}
          workforcePlans={data.workforcePlans}
        />
      )}

      {(currentScreen === 'master_vendors' ||
        currentScreen === 'master_positions' ||
        currentScreen === 'master_teams' ||
        currentScreen === 'master_cycles') && (
        <MasterDataScreen
          activeScreen={currentScreen}
          onNavigate={setCurrentScreen}
          vendors={data.vendors}
          positions={data.positions}
          teams={data.teams}
          cycles={data.reportingCycles}
          onRefresh={handleRefresh}
        />
      )}

      {currentScreen === 'settings_rbac' && (
        <SettingsRbacScreen
          currentUser={data.currentUser}
          roles={data.roles}
          users={data.users}
          vendors={data.vendors}
          auditLogs={data.auditLogs}
          onRefresh={handleRefresh}
        />
      )}
    </Layout>
  );
}
