import React from 'react';
import { RefreshCw, Zap, Database, CheckCircle2, AlertTriangle, XCircle, ShieldCheck, LogOut, KeyRound, Users } from 'lucide-react';
import { SyncStatus, OrganicSyncStatus, Campaign } from '../types/dashboard';
import { UserProfile } from '../types/auth';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { CampaignSelector } from './CampaignSelector';

interface NavbarProps {
  campaignName: string;
  campaigns?: Campaign[];
  selectedCampaignId?: string;
  onSelectCampaign?: (id: string) => void;
  isCampaignsLoading?: boolean;
  syncStatus?: SyncStatus;
  organicSyncStatus?: OrganicSyncStatus;
  isSyncing: boolean;
  isOrganicSyncing?: boolean;
  onRefresh: () => void;
  onSyncNow: () => void;
  onOrganicSyncNow?: () => void;
  onSeedDemo: () => void;
  startDate: string;
  endDate: string;
  onDatePreset: (preset: 'acceptance' | '7d' | '14d' | '30d' | 'all') => void;
  isProduction?: boolean;
  isDemoMode?: boolean;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  user?: UserProfile | null;
  isSuperAdmin?: boolean;
  canManageCrm?: boolean;
  pendingUsersCount?: number;
  onLogout?: () => void;
  onChangePassword?: () => void;
}


function formatSyncTime(dateStr?: string | null): string {
  if (!dateStr) return 'Synced recently IST';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) {
      return `Synced ${dateStr} IST`;
    }
    const day = d.getDate();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[d.getMonth()];
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `Synced ${day} ${month}, ${hours}:${minutes} ${ampm} IST`;
  } catch {
    return `Synced ${dateStr} IST`;
  }
}

export const Navbar: React.FC<NavbarProps> = ({
  campaignName,
  campaigns,
  selectedCampaignId,
  onSelectCampaign,
  isCampaignsLoading = false,
  syncStatus,
  organicSyncStatus,
  isSyncing,
  isOrganicSyncing = false,
  onRefresh,
  onSyncNow,
  onOrganicSyncNow,
  onSeedDemo,
  startDate,
  endDate,
  onDatePreset,
  isProduction = false,
  isDemoMode = false,
  activeTab = 'overview',
  onTabChange,
  user,
  isSuperAdmin = false,
  canManageCrm = false,
  pendingUsersCount = 0,
  onLogout,
  onChangePassword,
}) => {
  const isOrganicTab = activeTab === 'organic';
  const isUserMgmtTab = activeTab === 'user-management';

  // Campaign Sync status (never display COMPLETE for IDLE or unknown state)
  const isPartial = syncStatus?.status === 'PARTIAL SYNC' || syncStatus?.status === 'PARTIAL';
  const isFailed = syncStatus?.status === 'FAILED';
  const isComplete = syncStatus?.status === 'COMPLETE' || syncStatus?.status === 'SUCCESS';
  const campaignSyncPill = isSyncing
    ? 'SYNCING'
    : isFailed
    ? 'FAILED'
    : isPartial
    ? 'PARTIAL'
    : isComplete
    ? 'COMPLETE'
    : 'IDLE';

  // Organic Sync status (independent; never display COMPLETE for IDLE or unknown state)
  const isOrgFailed = organicSyncStatus?.status === 'FAILED';
  const isOrgPartial = organicSyncStatus?.status === 'PARTIAL' || organicSyncStatus?.status === 'PARTIAL SYNC';
  const isOrgComplete = organicSyncStatus?.status === 'COMPLETE' || organicSyncStatus?.status === 'SUCCESS';
  const organicSyncPill = isOrganicSyncing
    ? 'SYNCING'
    : isOrgFailed
    ? 'FAILED'
    : isOrgPartial
    ? 'PARTIAL'
    : isOrgComplete
    ? 'COMPLETE'
    : 'IDLE';

  const currentSyncPill = isOrganicTab ? organicSyncPill : campaignSyncPill;
  const currentIsSyncing = isOrganicTab ? isOrganicSyncing : isSyncing;

  const navItems: { id: string; label: string; highlight?: boolean; badgeCount?: number; isAdmin?: boolean }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'cohorts', label: 'Created-On Cohorts' },
    { id: 'assignees', label: 'Assignee Performance' },
    { id: 'transitions', label: 'Status Changes' },
    ...(canManageCrm ? [{ id: 'leads', label: 'Leads' }] : []),
    { id: 'reconciliation', label: 'Reconciliation' },
    { id: 'sync', label: 'Sync Monitor' },
    { id: 'organic', label: 'Organic Leads', highlight: true },
    ...(isSuperAdmin
      ? [
          {
            id: 'user-management',
            label: 'User Access Management',
            isAdmin: true,
            badgeCount: pendingUsersCount,
          },
        ]
      : []),
  ];

  const roleBadgeLabel =
    user?.role === 'SUPER_ADMIN'
      ? 'SUPER ADMIN'
      : user?.role === 'ADMIN'
      ? 'ADMIN'
      : user?.role === 'ASSIGNEE'
      ? 'ASSIGNEE'
      : '';
  const roleBadgeClasses =
    user?.role === 'SUPER_ADMIN'
      ? 'bg-[#A78BFA]/12 border-[#A78BFA]/40 text-[#C4B5FD]'
      : user?.role === 'ADMIN'
      ? 'bg-[#5B8DEF]/10 border-[#5B8DEF]/35 text-[#5B8DEF]'
      : 'bg-[#2DD4BF]/10 border-[#2DD4BF]/35 text-[#2DD4BF]';

  return (
    <header className="border-b border-[#242938] bg-[#0B0E14]/90 backdrop-blur-md sticky top-0 z-40 px-6 pt-3 pb-0">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-2.5">
        {/* Left: Brand, Campaign/Scope and Mode */}
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-[6px] bg-[#1A1E29] border border-[#242938] flex items-center justify-center font-bold text-xs text-[#5B8DEF] font-mono select-none">
            {isOrganicTab ? 'OL' : 'TC'}
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[15px] font-semibold text-[#E8EAED] tracking-[0.01em] uppercase flex items-center gap-1.5">
                <span>{isOrganicTab ? 'ORGANIC LEADS INTELLIGENCE' : 'TELECRM CAMPAIGN INTELLIGENCE'}</span>
              </h1>
              {isDemoMode && !isOrganicTab ? (
                <span className={PILL_BASE_CLASSES} style={getPillStyle('negative')}>
                  <Database className="h-3 w-3" />
                  DEMO MODE
                </span>
              ) : (
                <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                  <ShieldCheck className="h-3 w-3" />
                  LIVE TELECRM
                </span>
              )}
              {/* Grouped non-pill timestamp + timezone string */}
              <span className="text-[11px] text-[#8A8F9C] font-mono">
                {isOrganicTab
                  ? formatSyncTime(organicSyncStatus?.last_successful_sync_at)
                  : formatSyncTime(syncStatus?.last_successful_sync_at)}
              </span>
            </div>
            {isOrganicTab ? (
              <p className="text-[11px] text-[#8A8F9C] flex items-center gap-1.5 mt-0.5">
                <span>Data Scope:</span>
                <span className="text-[#E8EAED] font-mono font-medium px-1.5 py-0.5 rounded-[4px] bg-[#12151D] border border-[#242938]">
                  Organic Lead = YES (Campaign Independent)
                </span>
              </p>
            ) : campaigns && onSelectCampaign ? (
              <div className="mt-1">
                <CampaignSelector
                  campaigns={campaigns}
                  selectedCampaignId={selectedCampaignId || ''}
                  onSelectCampaign={onSelectCampaign}
                  isLoading={isCampaignsLoading}
                />
              </div>
            ) : (
              <p className="text-[11px] text-[#8A8F9C] flex items-center gap-1.5 mt-0.5">
                <span>Facebook Campaign:</span>
                <span className="text-[#E8EAED] font-mono font-medium px-1.5 py-0.5 rounded-[4px] bg-[#12151D] border border-[#242938]">
                  {campaignName}
                </span>
              </p>
            )}
          </div>
        </div>



        {/* Right: Date Presets, Completeness Pill, and Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Date Presets */}
          <div className="flex items-center bg-[#12151D] border border-[#242938] rounded-[6px] p-0.5 text-xs">
            <button
              onClick={() => onDatePreset('acceptance')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#1A1E29] transition font-medium text-[11px]"
              title="View Sep 2 to Sep 6 Test Scenario"
            >
              Sep 2–6 Test
            </button>
            <button
              onClick={() => onDatePreset('7d')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#1A1E29] transition text-[11px]"
            >
              7 Days
            </button>
            <button
              onClick={() => onDatePreset('14d')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#1A1E29] transition text-[11px]"
            >
              14 Days
            </button>
            <button
              onClick={() => onDatePreset('all')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#1A1E29] transition text-[11px]"
              title="Sep 1 through Today"
            >
              Sep 1–Today
            </button>
          </div>

          {/* Sync Status Badge (standardized 4px pill) */}
          <div className="flex items-center gap-1.5">
            <span className={PILL_BASE_CLASSES} style={getPillStyle(currentSyncPill)}>
              {currentIsSyncing ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : currentSyncPill === 'FAILED' ? (
                <XCircle className="h-3 w-3" />
              ) : currentSyncPill === 'PARTIAL' ? (
                <AlertTriangle className="h-3 w-3" />
              ) : currentSyncPill === 'IDLE' ? (
                <ShieldCheck className="h-3 w-3" />
              ) : (
                <CheckCircle2 className="h-3 w-3" />
              )}
              {isOrganicTab ? `Organic: ${currentSyncPill}` : currentSyncPill}
            </span>
            {isOrganicTab ? (
              organicSyncStatus && organicSyncStatus.unique_records > 0 && (
                <span className="text-[11px] text-[#8A8F9C] font-mono hidden sm:inline">
                  ({organicSyncStatus.unique_records} organic leads)
                </span>
              )
            ) : (
              syncStatus && syncStatus.leads_fetched > 0 && (
                <span className="text-[11px] text-[#8A8F9C] font-mono hidden sm:inline">
                  ({syncStatus.leads_fetched} leads)
                </span>
              )
            )}
          </div>

          {/* Refresh Dashboard Button */}
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#12151D] hover:bg-[#1A1E29] text-[#8A8F9C] hover:text-[#E8EAED] text-[11px] font-medium border border-[#242938] transition cursor-pointer"
            title="Refresh dashboard data from database"
          >
            <RefreshCw className="h-3 w-3 text-[#8A8F9C]" />
            Refresh
          </button>

          {/* Sync Button (Hidden for read-only Assignee) */}
          {canManageCrm && !isUserMgmtTab && (
            <button
              onClick={isOrganicTab ? (onOrganicSyncNow || onSyncNow) : onSyncNow}
              disabled={currentIsSyncing}
              className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-[#5B8DEF] hover:bg-[#4C7FE5] disabled:opacity-50 text-[#0B0E14] text-[11px] font-semibold transition cursor-pointer"
              title={isOrganicTab ? "Trigger live TeleCRM Organic Leads synchronization" : "Trigger live TeleCRM Campaign synchronization"}
            >
              <Zap className={`h-3 w-3 ${currentIsSyncing ? 'animate-spin' : ''}`} />
              {currentIsSyncing ? 'Syncing...' : isOrganicTab ? 'Sync Organic' : 'Sync TeleCRM'}
            </button>
          )}

          {/* Seed Demo Leads Fixture Button (Hidden in Live TeleCRM, Production, and for Assignee) */}
          {canManageCrm && !isProduction && isDemoMode && (
            <button
              onClick={onSeedDemo}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#12151D] hover:bg-[#1A1E29] text-[#8A8F9C] hover:text-[#E8EAED] text-[11px] font-medium border border-[#242938] transition cursor-pointer"
              title="Seed development demo scenario (Sep 2–13)"
            >
              <Database className="h-3 w-3 text-[#5B8DEF]" />
              Seed Demo
            </button>
          )}

          {/* Authenticated User Account Menu */}
          {user && (
            <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-[#242938]">
              <div className="hidden sm:flex flex-col items-end leading-tight pr-1">
                <span className="text-[11px] font-medium text-[#E8EAED] max-w-[140px] truncate">
                  {user.full_name}
                </span>
                {roleBadgeLabel && (
                  <span className={`text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded-[3px] border ${roleBadgeClasses}`}>
                    {roleBadgeLabel}
                  </span>
                )}
              </div>
              {onChangePassword && (
                <button
                  onClick={onChangePassword}
                  className="p-1.5 rounded-[6px] bg-[#12151D] hover:bg-[#1A1E29] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
                  title="Change Password"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
              )}
              {onLogout && (
                <button
                  onClick={onLogout}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[#12151D] hover:bg-[#1A1E29] text-[#8A8F9C] hover:text-[#F0655B] text-[11px] font-medium border border-[#242938] transition cursor-pointer"
                  title="Sign Out"
                >
                  <LogOut className="h-3 w-3" />
                  <span className="hidden md:inline">Sign Out</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs Row (Section 8) */}
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-[#242938]/60 pt-1 -mb-px">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange && onTabChange(item.id)}
              className={`px-3 py-2 text-xs font-semibold whitespace-nowrap transition-all border-b-2 flex items-center gap-1.5 cursor-pointer select-none ${
                isActive
                  ? 'border-[#5B8DEF] text-[#5B8DEF]'
                  : 'border-transparent text-[#8A8F9C] hover:text-[#E8EAED] hover:border-[#565B68]'
              }`}
            >
              {item.isAdmin && <Users className="h-3.5 w-3.5" />}
              <span>{item.label}</span>
              {item.highlight && (
                <span className="text-[9px] px-1.5 py-0.2 rounded font-mono font-bold bg-[#5B8DEF]/20 text-[#5B8DEF] border border-[#5B8DEF]/30">
                  NEW
                </span>
              )}
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded font-mono font-bold bg-[#5B8DEF]/20 text-[#5B8DEF] border border-[#5B8DEF]/40">
                  {item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};

