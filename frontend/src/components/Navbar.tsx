import React from 'react';
import {
  RefreshCw,
  Zap,
  Database,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShieldCheck,
  LogOut,
  KeyRound,
  Users,
  LayoutDashboard,
  CalendarRange,
  GitCommitHorizontal,
  UserSearch,
  GitBranch,
  Scale,
  Activity,
  Leaf,
} from 'lucide-react';
import { SyncStatus, OrganicSyncStatus, Campaign } from '../types/dashboard';
import { UserProfile } from '../types/auth';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { formatSyncTimestamp, getInitials } from '../lib/utils';
import { CampaignSelector } from './CampaignSelector';
import { BrandMark } from './ui/BrandMark';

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

  const isOrgFailed = organicSyncStatus?.status === 'FAILED';
  const isOrgPartial =
    organicSyncStatus?.status === 'PARTIAL' || organicSyncStatus?.status === 'PARTIAL SYNC';
  const isOrgComplete =
    organicSyncStatus?.status === 'COMPLETE' || organicSyncStatus?.status === 'SUCCESS';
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

  const navItems: {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    highlight?: boolean;
    badgeCount?: number;
  }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'cohorts', label: 'Created-On Cohorts', icon: CalendarRange },
    { id: 'assignees', label: 'Assignee Performance', icon: Users },
    { id: 'transitions', label: 'Status Changes', icon: GitCommitHorizontal },
    ...(canManageCrm
      ? [
          { id: 'leads', label: 'Leads', icon: UserSearch },
          { id: 'lead-summary', label: 'Lead Summary', icon: GitBranch },
        ]
      : []),
    { id: 'reconciliation', label: 'Reconciliation', icon: Scale },
    { id: 'sync', label: 'Sync Monitor', icon: Activity },
    { id: 'organic', label: 'Organic Leads', icon: Leaf, highlight: true },
    ...(isSuperAdmin
      ? [
          {
            id: 'user-management',
            label: 'User Access Management',
            icon: ShieldCheck,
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
      ? 'bg-[#A78BFA]/12 border-[#A78BFA]/35 text-[#C4B5FD]'
      : user?.role === 'ADMIN'
      ? 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[#8BB3FA]'
      : 'bg-[#2DD4BF]/10 border-[#2DD4BF]/30 text-[#5EEAD4]';

  const syncTimestampText = isOrganicTab
    ? formatSyncTimestamp(organicSyncStatus?.last_successful_sync_at)
    : formatSyncTimestamp(syncStatus?.last_successful_sync_at);

  const isPresetActive = (preset: 'acceptance' | '7d' | '14d' | 'all') => {
    if (preset === 'acceptance') return startDate === '2026-09-02' && endDate === '2026-09-06';
    if (preset === 'all') return startDate === '2026-09-01' && endDate !== '2026-09-06';
    return false;
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-default)] bg-[var(--bg-nav)]/95 backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6">
        {/* Tier 1: Brand, Scope Selector, Controls & User Menu */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 py-3">
          {/* Left: Brand & Campaign Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <BrandMark variant={isOrganicTab ? 'organic' : 'default'} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] whitespace-nowrap">
                    {isOrganicTab ? 'Organic Leads' : 'TeleCRM'}
                    <span className="text-[var(--text-muted)] font-normal ml-1.5 hidden sm:inline">
                      Intelligence
                    </span>
                  </h1>
                  {isDemoMode && !isOrganicTab ? (
                    <span className={PILL_BASE_CLASSES} style={getPillStyle('negative')}>
                      <Database className="h-3 w-3" />
                      DEMO
                    </span>
                  ) : (
                    <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)] tc-live-dot" />
                      LIVE TELECRM
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)] font-mono mt-0.5 truncate">
                  {syncTimestampText}
                </p>
              </div>
            </div>

            <div className="hidden sm:block h-7 w-px bg-[var(--border-subtle)] shrink-0" aria-hidden="true" />

            {/* Campaign Selector or Organic Scope Chip */}
            {isOrganicTab ? (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] bg-[var(--bg-card)] border border-[var(--border-default)] text-[11.5px] w-fit">
                <Leaf className="h-3.5 w-3.5 text-[var(--success)] shrink-0" />
                <span className="text-[var(--text-muted)]">Scope:</span>
                <span className="text-[var(--text-primary)] font-mono font-medium">
                  Organic Lead = YES
                </span>
              </div>
            ) : campaigns && onSelectCampaign ? (
              <CampaignSelector
                campaigns={campaigns}
                selectedCampaignId={selectedCampaignId || ''}
                onSelectCampaign={onSelectCampaign}
                isLoading={isCampaignsLoading}
              />
            ) : (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] bg-[var(--bg-card)] border border-[var(--border-default)] text-[11.5px] min-w-0 max-w-[340px]">
                <span className="text-[var(--text-muted)] shrink-0">Campaign:</span>
                <span className="text-[var(--text-primary)] font-mono font-medium truncate">
                  {campaignName}
                </span>
              </div>
            )}
          </div>

          {/* Right: Date Presets, Sync Status, Actions & Account */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented Date Presets */}
            <div
              className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[8px] p-0.5 text-[11px]"
              role="group"
              aria-label="Date range presets"
            >
              {(
                [
                  { id: 'acceptance', label: 'Sep 2–6', title: 'View Sep 2 to Sep 6 Test Scenario' },
                  { id: '7d', label: '7D', title: 'Last 7 Days' },
                  { id: '14d', label: '14D', title: 'Last 14 Days' },
                  { id: 'all', label: 'All', title: 'Sep 1 through Today' },
                ] as const
              ).map((p) => {
                const active = isPresetActive(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onDatePreset(p.id)}
                    title={p.title}
                    className={`px-2.5 py-1 rounded-[6px] font-medium transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Sync Status Badge */}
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
              {isOrganicTab
                ? organicSyncStatus &&
                  organicSyncStatus.unique_records > 0 && (
                    <span className="text-[11px] text-[var(--text-muted)] font-mono hidden 2xl:inline tabular-nums">
                      ({organicSyncStatus.unique_records})
                    </span>
                  )
                : syncStatus &&
                  syncStatus.leads_fetched > 0 && (
                    <span className="text-[11px] text-[var(--text-muted)] font-mono hidden 2xl:inline tabular-nums">
                      ({syncStatus.leads_fetched})
                    </span>
                  )}
            </div>

            {/* Refresh */}
            <button
              type="button"
              onClick={onRefresh}
              className="tc-btn-secondary flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer"
              title="Refresh dashboard data from database"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {/* Primary Sync CTA */}
            {canManageCrm && !isUserMgmtTab && (
              <button
                type="button"
                onClick={isOrganicTab ? onOrganicSyncNow || onSyncNow : onSyncNow}
                disabled={currentIsSyncing}
                className="tc-btn-primary flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap"
                title={
                  isOrganicTab
                    ? 'Trigger live TeleCRM Organic Leads synchronization'
                    : 'Trigger live TeleCRM Campaign synchronization'
                }
              >
                <Zap className={`h-3.5 w-3.5 ${currentIsSyncing ? 'animate-spin' : ''}`} />
                {currentIsSyncing
                  ? 'Syncing…'
                  : isOrganicTab
                  ? 'Sync Organic'
                  : 'Sync TeleCRM'}
              </button>
            )}

            {/* Demo seed button (non-production demo mode only) */}
            {canManageCrm && !isProduction && isDemoMode && (
              <button
                type="button"
                onClick={onSeedDemo}
                className="tc-btn-secondary flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer"
                title="Seed development demo scenario (Sep 2–13)"
              >
                <Database className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                Seed Demo
              </button>
            )}

            {/* User Identity & Session Actions */}
            {user && (
              <div className="flex items-center gap-1.5 pl-2.5 ml-0.5 border-l border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 pr-1">
                  <div
                    className="h-7 w-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-[10px] font-semibold font-mono text-[var(--text-primary)] shrink-0"
                    title={user.email}
                  >
                    {getInitials(user.full_name)}
                  </div>
                  <div className="hidden md:flex flex-col leading-tight">
                    <span className="text-[11.5px] font-medium text-[var(--text-primary)] max-w-[130px] truncate">
                      {user.full_name}
                    </span>
                    {roleBadgeLabel && (
                      <span
                        className={`text-[9px] font-mono font-semibold px-1.5 py-[1px] rounded-[4px] border w-fit mt-0.5 ${roleBadgeClasses}`}
                      >
                        {roleBadgeLabel}
                      </span>
                    )}
                  </div>
                </div>
                {onChangePassword && (
                  <button
                    type="button"
                    onClick={onChangePassword}
                    className="tc-btn-secondary p-1.5 cursor-pointer"
                    title="Change password"
                    aria-label="Change password"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </button>
                )}
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="tc-btn-secondary flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium hover:!text-[var(--danger)] hover:!border-[var(--danger-border)] hover:!bg-[var(--danger-bg)] cursor-pointer"
                    title="Sign out"
                    aria-label="Sign out"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Sign Out</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tier 2: Horizontal Navigation Tabs */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-0.5 overflow-x-auto no-scrollbar border-t border-[var(--border-subtle)] -mb-px"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isOrganicItem = item.id === 'organic';
            const activeColorClass = isOrganicItem
              ? 'border-[var(--success)] text-[var(--success)]'
              : 'border-[var(--accent-primary)] text-[var(--text-primary)]';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange && onTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer select-none ${
                  isActive
                    ? activeColorClass
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                    isActive
                      ? isOrganicItem
                        ? 'text-[var(--success)]'
                        : 'text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>{item.label}</span>
                {item.highlight && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-[4px] font-mono font-semibold leading-none bg-[var(--success-bg)] text-[var(--success)] border border-[var(--success-border)]">
                    NEW
                  </span>
                )}
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-mono font-semibold leading-none bg-[var(--accent-subtle)] text-[#8BB3FA] border border-[var(--accent-border)] tabular-nums">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
