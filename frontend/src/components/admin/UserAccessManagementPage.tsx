import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  Clock,
  Search,
  RefreshCw,
  Ban,
  RotateCcw,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  History,
  AlertTriangle,
  X,
  Loader2,
  Shield,
  Eye,
} from 'lucide-react';
import { api } from '../../services/api';
import { notifyToast } from '../../services/exportService';
import { useAuth } from '../../context/AuthContext';
import { AdminUserItem, AccountStatus, UserRole } from '../../types/auth';
import { getInitials } from '../../lib/utils';
import { EmptyState, Skeleton } from '../ui/Primitives';

type TabKey = AccountStatus | 'ALL' | 'AUDIT';

type PendingAction =
  | { type: 'approve'; user: AdminUserItem; role: 'ADMIN' | 'ASSIGNEE' }
  | { type: 'reject'; user: AdminUserItem }
  | { type: 'changeRole'; user: AdminUserItem; newRole: 'ADMIN' | 'ASSIGNEE' }
  | { type: 'suspend'; user: AdminUserItem }
  | { type: 'restore'; user: AdminUserItem };

function formatIST(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function getStatusBadge(status: AccountStatus): { label: string; dot: string; className: string } {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'ACTIVE',
        dot: '#34D399',
        className: 'bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success)]',
      };
    case 'PENDING':
      return {
        label: 'PENDING',
        dot: '#60A5FA',
        className: 'bg-[var(--info-bg)] border-[var(--info-border)] text-[var(--info)]',
      };
    case 'REJECTED':
      return {
        label: 'REJECTED',
        dot: '#F16D6D',
        className: 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]',
      };
    case 'SUSPENDED':
      return {
        label: 'SUSPENDED',
        dot: '#F0B44C',
        className: 'bg-[var(--warning-bg)] border-[var(--warning-border)] text-[var(--warning)]',
      };
  }
}

function getRoleBadge(role: UserRole | null): { label: string; className: string } {
  switch (role) {
    case 'SUPER_ADMIN':
      return {
        label: 'SUPER ADMIN',
        className: 'bg-[#A78BFA]/12 border-[#A78BFA]/35 text-[#C4B5FD]',
      };
    case 'ADMIN':
      return {
        label: 'ADMIN',
        className: 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[#8BB3FA]',
      };
    case 'ASSIGNEE':
      return {
        label: 'ASSIGNEE',
        className: 'bg-[#2DD4BF]/10 border-[#2DD4BF]/30 text-[#5EEAD4]',
      };
    default:
      return {
        label: 'UNASSIGNED',
        className: 'bg-slate-400/10 border-[var(--border-default)] text-[var(--text-muted)]',
      };
  }
}

function getAuditBadgeClass(action: string): string {
  if (action.includes('APPROVED') || action.includes('RESTORED') || action.includes('SUCCESS')) {
    return 'bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success)]';
  }
  if (action.includes('REJECTED') || action.includes('FAILED')) {
    return 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]';
  }
  if (action.includes('SUSPENDED')) {
    return 'bg-[var(--warning-bg)] border-[var(--warning-border)] text-[var(--warning)]';
  }
  if (action.includes('ROLE_CHANGED') || action.includes('BOOTSTRAPPED')) {
    return 'bg-[#A78BFA]/12 border-[#A78BFA]/35 text-[#C4B5FD]';
  }
  return 'bg-[var(--bg-secondary)] border-[var(--border-default)] text-[var(--text-secondary)]';
}

export const UserAccessManagementPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<TabKey>('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const [selectedRoles, setSelectedRoles] = useState<Record<number, 'ADMIN' | 'ASSIGNEE'>>({});
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionReason, setActionReason] = useState('');

  const pageSize = 15;

  useEffect(() => {
    if (!pendingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingAction(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingAction]);

  const {
    data: usersData,
    isLoading: isUsersLoading,
    isError: isUsersError,
    error: usersError,
    refetch: refetchUsers,
    isFetching: isUsersFetching,
  } = useQuery({
    queryKey: ['adminUsers', activeTab, search, page],
    queryFn: () =>
      api.getAdminUsers({
        status: activeTab === 'AUDIT' ? 'ALL' : activeTab,
        search: search.trim() || undefined,
        page,
        pageSize,
      }),
    enabled: activeTab !== 'AUDIT',
  });

  const {
    data: auditData,
    isLoading: isAuditLoading,
    isError: isAuditError,
    refetch: refetchAudit,
    isFetching: isAuditFetching,
  } = useQuery({
    queryKey: ['adminAuditLogs', auditActionFilter, auditPage],
    queryFn: () =>
      api.getAdminAuditLogs({
        action: auditActionFilter !== 'ALL' ? auditActionFilter : undefined,
        page: auditPage,
        pageSize: 20,
      }),
    enabled: activeTab === 'AUDIT',
  });

  const { data: summaryOnly } = useQuery({
    queryKey: ['adminUsersSummary'],
    queryFn: api.getAdminUsersSummary,
  });

  const summary = usersData?.summary || summaryOnly;

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['adminUsers'] });
    qc.invalidateQueries({ queryKey: ['adminUsersSummary'] });
    qc.invalidateQueries({ queryKey: ['adminAuditLogs'] });
  };

  const approveMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: number; role: 'ADMIN' | 'ASSIGNEE' }) =>
      api.approveUser(userId, role),
    onSuccess: (res) => {
      notifyToast('success', 'User Approved', res.message);
      setPendingAction(null);
      invalidateAll();
    },
    onError: (err: Error) => notifyToast('error', 'Approval Failed', err.message),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ userId, reason }: { userId: number; reason?: string }) =>
      api.rejectUser(userId, reason),
    onSuccess: (res) => {
      notifyToast('success', 'Registration Rejected', res.message);
      setPendingAction(null);
      setActionReason('');
      invalidateAll();
    },
    onError: (err: Error) => notifyToast('error', 'Rejection Failed', err.message),
  });

  const changeRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: number; role: 'ADMIN' | 'ASSIGNEE' }) =>
      api.changeUserRole(userId, role),
    onSuccess: (res) => {
      notifyToast('success', 'Role Updated', res.message);
      setPendingAction(null);
      invalidateAll();
    },
    onError: (err: Error) => notifyToast('error', 'Role Change Failed', err.message),
  });

  const suspendMutation = useMutation({
    mutationFn: ({ userId, reason }: { userId: number; reason?: string }) =>
      api.suspendUser(userId, reason),
    onSuccess: (res) => {
      notifyToast('success', 'Account Suspended', res.message);
      setPendingAction(null);
      setActionReason('');
      invalidateAll();
    },
    onError: (err: Error) => notifyToast('error', 'Suspension Failed', err.message),
  });

  const restoreMutation = useMutation({
    mutationFn: (userId: number) => api.restoreUser(userId),
    onSuccess: (res) => {
      notifyToast('success', 'Account Restored', res.message);
      setPendingAction(null);
      invalidateAll();
    },
    onError: (err: Error) => notifyToast('error', 'Restore Failed', err.message),
  });

  const isMutating =
    approveMutation.isPending ||
    rejectMutation.isPending ||
    changeRoleMutation.isPending ||
    suspendMutation.isPending ||
    restoreMutation.isPending;

  const confirmPendingAction = () => {
    if (!pendingAction) return;
    switch (pendingAction.type) {
      case 'approve':
        approveMutation.mutate({ userId: pendingAction.user.id, role: pendingAction.role });
        break;
      case 'reject':
        rejectMutation.mutate({
          userId: pendingAction.user.id,
          reason: actionReason.trim() || undefined,
        });
        break;
      case 'changeRole':
        changeRoleMutation.mutate({ userId: pendingAction.user.id, role: pendingAction.newRole });
        break;
      case 'suspend':
        suspendMutation.mutate({
          userId: pendingAction.user.id,
          reason: actionReason.trim() || undefined,
        });
        break;
      case 'restore':
        restoreMutation.mutate(pendingAction.user.id);
        break;
    }
  };

  const tabs: { key: TabKey; label: string; count?: number; icon: React.ReactNode }[] = [
    {
      key: 'PENDING',
      label: 'Pending Approval',
      count: summary?.pending_count,
      icon: <Clock className="h-3.5 w-3.5" />,
    },
    {
      key: 'ACTIVE',
      label: 'Active Users',
      count: summary?.active_count,
      icon: <UserCheck className="h-3.5 w-3.5" />,
    },
    {
      key: 'REJECTED',
      label: 'Rejected',
      count: summary?.rejected_count,
      icon: <UserX className="h-3.5 w-3.5" />,
    },
    {
      key: 'SUSPENDED',
      label: 'Suspended',
      count: summary?.suspended_count,
      icon: <Ban className="h-3.5 w-3.5" />,
    },
    {
      key: 'ALL',
      label: 'All Users',
      count: summary?.total_users,
      icon: <Users className="h-3.5 w-3.5" />,
    },
    {
      key: 'AUDIT',
      label: 'Audit History',
      icon: <History className="h-3.5 w-3.5" />,
    },
  ];

  const getSelectedRole = (u: AdminUserItem): 'ADMIN' | 'ASSIGNEE' =>
    selectedRoles[u.id] || 'ASSIGNEE';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="tc-card relative overflow-hidden p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div
          className="absolute inset-0 pointer-events-none"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(ellipse 45% 100% at 4% 0%, rgba(167, 139, 250, 0.09), transparent 65%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-[11px] bg-[#A78BFA]/12 border border-[#A78BFA]/35 flex items-center justify-center text-[#C4B5FD] shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[17px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                User Access Management
              </h2>
              <span className="px-2 py-0.5 rounded-[5px] bg-[#A78BFA]/12 border border-[#A78BFA]/35 text-[10px] font-mono font-semibold text-[#C4B5FD]">
                SUPER ADMIN ONLY
              </span>
            </div>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
              Approve pending registrations, assign ADMIN or ASSIGNEE roles, manage account status,
              and review security audit history.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (activeTab === 'AUDIT' ? refetchAudit() : refetchUsers())}
          className="tc-btn-secondary relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium cursor-pointer shrink-0 self-start md:self-auto"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isUsersFetching || isAuditFetching ? 'animate-spin' : ''}`}
          />
          Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Pending Approval', value: summary?.pending_count ?? 0, color: '#60A5FA' },
          { label: 'Active Users', value: summary?.active_count ?? 0, color: '#34D399' },
          { label: 'Admins', value: summary?.admin_count ?? 0, color: '#5B8DEF' },
          { label: 'Assignees', value: summary?.assignee_count ?? 0, color: '#2DD4BF' },
          { label: 'Suspended', value: summary?.suspended_count ?? 0, color: '#F0B44C' },
          { label: 'Rejected', value: summary?.rejected_count ?? 0, color: '#F16D6D' },
        ].map((kpi) => (
          <div key={kpi.label} className="tc-card p-4 space-y-1.5">
            <span className="text-[11px] font-medium text-[var(--text-muted)] block">
              {kpi.label}
            </span>
            <span
              className="text-[24px] font-semibold font-mono tabular-nums block leading-none tracking-[-0.02em]"
              style={{ color: kpi.color }}
            >
              {kpi.value}
            </span>
          </div>
        ))}
      </div>

      {/* Role Permissions Legend */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="tc-card p-4 flex items-start gap-3">
          <div className="h-9 w-9 rounded-[9px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <Shield className="h-4 w-4" />
          </div>
          <div className="text-[12px]">
            <p className="font-semibold text-[var(--text-primary)]">ADMIN Access</p>
            <p className="text-[var(--text-muted)] text-[11.5px] mt-0.5 leading-relaxed">
              Full CRM dashboard, analytics, leads, exports, WhatsApp &amp; email messaging, and
              sync triggers. Cannot manage user accounts or roles.
            </p>
          </div>
        </div>
        <div className="tc-card p-4 flex items-start gap-3">
          <div className="h-9 w-9 rounded-[9px] bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 flex items-center justify-center text-[#5EEAD4] shrink-0">
            <Eye className="h-4 w-4" />
          </div>
          <div className="text-[12px]">
            <p className="font-semibold text-[var(--text-primary)]">ASSIGNEE Access (Read-Only)</p>
            <p className="text-[var(--text-muted)] text-[11.5px] mt-0.5 leading-relaxed">
              Strictly read-only dashboard analytics and aggregate charts. Blocked on backend from
              leads PII, WhatsApp, email, sync, and user management.
            </p>
          </div>
        </div>
      </div>

      {/* Main Card: Tabs + Table */}
      <div className="tc-card overflow-hidden">
        {/* Tabs */}
        <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar border-b border-[var(--border-subtle)] px-3 pt-1 bg-[var(--bg-nav)]">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-[12px] font-medium whitespace-nowrap border-b-2 transition cursor-pointer ${
                  active
                    ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span className={active ? 'text-[var(--accent-primary)]' : ''}>{tab.icon}</span>
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold leading-none tabular-nums ${
                      tab.key === 'PENDING' && tab.count > 0
                        ? 'bg-[var(--accent-subtle)] text-[#8BB3FA] border border-[var(--accent-border)]'
                        : 'bg-white/[0.06] text-[var(--text-muted)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Users View */}
        {activeTab !== 'AUDIT' ? (
          <>
            <div className="p-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)] pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search users by name or email…"
                  className="tc-input w-full pl-9 pr-3 py-2 text-[12.5px]"
                />
              </div>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)] tabular-nums">
                {usersData?.total ?? 0} account{(usersData?.total ?? 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[#121A2C] text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Email Address</th>
                    <th className="px-4 py-3 font-medium">Registered</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {isUsersLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 6 }).map((__, j) => (
                          <td key={j} className="px-4 py-3.5">
                            <Skeleton className="h-4 w-24" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : isUsersError ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-[var(--danger)]">
                        <AlertTriangle className="h-5 w-5 mx-auto mb-2" />
                        <p>{(usersError as Error)?.message || 'Failed to load users.'}</p>
                      </td>
                    </tr>
                  ) : !usersData || usersData.items.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState
                          icon={<Users className="h-5 w-5" />}
                          title="No users in this view"
                          description="There are no accounts matching this tab and search filter."
                        />
                      </td>
                    </tr>
                  ) : (
                    usersData.items.map((u) => {
                      const statusBadge = getStatusBadge(u.account_status);
                      const roleBadge = getRoleBadge(u.role);
                      const isSelf = currentUser?.id === u.id;
                      const isProtectedSuper = u.role === 'SUPER_ADMIN';
                      const chosenRole = getSelectedRole(u);

                      return (
                        <tr
                          key={u.id}
                          className="hover:bg-[#161F33]/55 transition-colors"
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center text-[10.5px] font-mono font-semibold text-[var(--text-secondary)] shrink-0">
                                {getInitials(u.full_name)}
                              </div>
                              <div>
                                <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                                  <span>{u.full_name}</span>
                                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                    #{u.id}
                                  </span>
                                  {isSelf && (
                                    <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded-[4px] bg-[var(--accent-subtle)] text-[#8BB3FA] border border-[var(--accent-border)]">
                                      YOU
                                    </span>
                                  )}
                                </div>
                                {u.approved_by_email && (
                                  <span className="text-[10.5px] text-[var(--text-muted)] font-mono block">
                                    Approved by {u.approved_by_email}
                                  </span>
                                )}
                                {u.rejection_reason && (
                                  <span className="text-[10.5px] text-[var(--danger)] block mt-0.5">
                                    Reason: {u.rejection_reason}
                                  </span>
                                )}
                                {u.suspension_reason && (
                                  <span className="text-[10.5px] text-[var(--warning)] block mt-0.5">
                                    Reason: {u.suspension_reason}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[var(--text-secondary)]">
                            {u.email}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                            {formatIST(u.created_at)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] border text-[10.5px] font-mono font-semibold whitespace-nowrap ${statusBadge.className}`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: statusBadge.dot }}
                              />
                              {statusBadge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-[5px] border text-[10.5px] font-mono font-semibold whitespace-nowrap ${roleBadge.className}`}
                            >
                              {roleBadge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            {isProtectedSuper || isSelf ? (
                              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                                Protected
                              </span>
                            ) : u.account_status === 'PENDING' ? (
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                <div className="inline-flex rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-inset)] p-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedRoles((p) => ({ ...p, [u.id]: 'ADMIN' }))
                                    }
                                    className={`px-2 py-1 rounded-[5px] text-[10px] font-mono font-semibold transition cursor-pointer ${
                                      chosenRole === 'ADMIN'
                                        ? 'bg-[var(--accent-subtle)] text-[#8BB3FA]'
                                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    ADMIN
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedRoles((p) => ({ ...p, [u.id]: 'ASSIGNEE' }))
                                    }
                                    className={`px-2 py-1 rounded-[5px] text-[10px] font-mono font-semibold transition cursor-pointer ${
                                      chosenRole === 'ASSIGNEE'
                                        ? 'bg-[#2DD4BF]/15 text-[#5EEAD4]'
                                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    ASSIGNEE
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      type: 'approve',
                                      user: u,
                                      role: chosenRole,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[var(--success-bg)] hover:bg-[#34D399]/20 border border-[var(--success-border)] text-[var(--success)] text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Approve as {chosenRole === 'ADMIN' ? 'Admin' : 'Assignee'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionReason('');
                                    setPendingAction({ type: 'reject', user: u });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[var(--danger-bg)] hover:bg-[#F16D6D]/20 border border-[var(--danger-border)] text-[var(--danger)] text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                                >
                                  <UserX className="h-3.5 w-3.5" />
                                  Reject
                                </button>
                              </div>
                            ) : u.account_status === 'ACTIVE' ? (
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      type: 'changeRole',
                                      user: u,
                                      newRole: u.role === 'ADMIN' ? 'ASSIGNEE' : 'ADMIN',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[var(--accent-subtle)] hover:bg-[#5B8DEF]/20 border border-[var(--accent-border)] text-[#8BB3FA] text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                                >
                                  <ArrowLeftRight className="h-3.5 w-3.5" />
                                  Switch to {u.role === 'ADMIN' ? 'Assignee' : 'Admin'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionReason('');
                                    setPendingAction({ type: 'suspend', user: u });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[var(--warning-bg)] hover:bg-[#F0B44C]/20 border border-[var(--warning-border)] text-[var(--warning)] text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Suspend
                                </button>
                              </div>
                            ) : u.account_status === 'SUSPENDED' ? (
                              <button
                                type="button"
                                onClick={() => setPendingAction({ type: 'restore', user: u })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[var(--success-bg)] hover:bg-[#34D399]/20 border border-[var(--success-border)] text-[var(--success)] text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Restore Account
                              </button>
                            ) : (
                              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                                Rejected
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {usersData && usersData.total_pages > 1 && (
              <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span className="font-mono">
                  Page <strong className="text-[var(--text-primary)]">{usersData.page}</strong> of{' '}
                  {usersData.total_pages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= usersData.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                    aria-label="Next page"
                    className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Audit History View */
          <>
            <div className="p-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[12px]">
                <span className="text-[var(--text-muted)]">Action filter:</span>
                <select
                  value={auditActionFilter}
                  onChange={(e) => {
                    setAuditActionFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  aria-label="Filter audit logs by action"
                  className="tc-input px-2.5 py-1.5 text-[12px] font-mono cursor-pointer"
                >
                  <option value="ALL">All Events</option>
                  <option value="USER_REGISTERED">USER_REGISTERED</option>
                  <option value="SUPER_ADMIN_BOOTSTRAPPED">SUPER_ADMIN_BOOTSTRAPPED</option>
                  <option value="USER_APPROVED">USER_APPROVED</option>
                  <option value="USER_REJECTED">USER_REJECTED</option>
                  <option value="ROLE_CHANGED">ROLE_CHANGED</option>
                  <option value="USER_SUSPENDED">USER_SUSPENDED</option>
                  <option value="USER_RESTORED">USER_RESTORED</option>
                  <option value="PASSWORD_CHANGED">PASSWORD_CHANGED</option>
                  <option value="LOGIN_SUCCESS">LOGIN_SUCCESS</option>
                  <option value="LOGIN_FAILED">LOGIN_FAILED</option>
                  <option value="LOGOUT">LOGOUT</option>
                </select>
              </div>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)] tabular-nums">
                {auditData?.total ?? 0} audit event{(auditData?.total ?? 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[#121A2C] text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    <th className="px-4 py-3 font-medium">Timestamp (IST)</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Target User</th>
                    <th className="px-4 py-3 font-medium">Role Change</th>
                    <th className="px-4 py-3 font-medium">Status Change</th>
                    <th className="px-4 py-3 font-medium">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {isAuditLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 7 }).map((__, j) => (
                          <td key={j} className="px-4 py-3">
                            <Skeleton className="h-4 w-20" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : isAuditError ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[var(--danger)]">
                        Failed to load audit logs.
                      </td>
                    </tr>
                  ) : !auditData || auditData.items.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        <EmptyState
                          icon={<History className="h-5 w-5" />}
                          title="No audit events yet"
                          description="Security and access management events will appear here."
                        />
                      </td>
                    </tr>
                  ) : (
                    auditData.items.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-[#161F33]/50 transition-colors"
                      >
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                          {formatIST(log.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-[5px] border text-[10px] font-mono font-semibold whitespace-nowrap ${getAuditBadgeClass(
                              log.action,
                            )}`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11.5px] text-[var(--text-primary)]">
                          {log.actor_email || 'system'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11.5px] text-[var(--text-secondary)]">
                          {log.target_email || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                          {log.previous_role || log.new_role
                            ? `${log.previous_role || 'NONE'} → ${log.new_role || 'NONE'}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                          {log.previous_status || log.new_status
                            ? `${log.previous_status || 'NONE'} → ${log.new_status || 'NONE'}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-muted)]">
                          {log.ip_address || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {auditData && auditData.total_pages > 1 && (
              <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span className="font-mono">
                  Page <strong className="text-[var(--text-primary)]">{auditData.page}</strong> of{' '}
                  {auditData.total_pages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={auditPage <= 1}
                    onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous audit page"
                    className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={auditPage >= auditData.total_pages}
                    onClick={() => setAuditPage((p) => p + 1)}
                    aria-label="Next audit page"
                    className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirmation Modal */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 bg-[#04070E]/80 backdrop-blur-sm flex items-center justify-center p-4 tc-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isMutating) setPendingAction(null);
          }}
        >
          <div
            className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-[14px] p-6 space-y-4 tc-scale-in"
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                  {pendingAction.type === 'approve' && 'Confirm User Approval'}
                  {pendingAction.type === 'reject' && 'Confirm Registration Rejection'}
                  {pendingAction.type === 'changeRole' && 'Confirm Role Change'}
                  {pendingAction.type === 'suspend' && 'Confirm Account Suspension'}
                  {pendingAction.type === 'restore' && 'Confirm Account Restoration'}
                </h3>
                <p className="text-[11.5px] font-mono text-[var(--text-muted)] mt-0.5">
                  {pendingAction.user.full_name} ({pendingAction.user.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                aria-label="Close confirmation dialog"
                className="tc-btn-secondary p-1.5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
              {pendingAction.type === 'approve' && (
                <>
                  This will activate the account with{' '}
                  <strong className="text-[var(--text-primary)]">{pendingAction.role}</strong>{' '}
                  permissions.
                  {pendingAction.role === 'ASSIGNEE'
                    ? ' The user will have strictly read-only dashboard analytics access.'
                    : ' The user will have normal CRM access including leads, WhatsApp, and email.'}
                </>
              )}
              {pendingAction.type === 'reject' && (
                <>
                  This will mark the registration as{' '}
                  <strong className="text-[var(--danger)]">REJECTED</strong> and revoke any active
                  restricted session.
                </>
              )}
              {pendingAction.type === 'changeRole' && (
                <>
                  This will change the user&apos;s role from{' '}
                  <strong className="text-[var(--text-primary)]">{pendingAction.user.role}</strong>{' '}
                  to <strong className="text-[#8BB3FA]">{pendingAction.newRole}</strong>{' '}
                  immediately.
                </>
              )}
              {pendingAction.type === 'suspend' && (
                <>
                  This will <strong className="text-[var(--warning)]">SUSPEND</strong> the account
                  and immediately revoke all active sessions.
                </>
              )}
              {pendingAction.type === 'restore' && (
                <>
                  This will restore the account to{' '}
                  <strong className="text-[var(--success)]">ACTIVE</strong> status with its previous
                  role (
                  <strong className="text-[var(--text-primary)]">{pendingAction.user.role}</strong>
                  ).
                </>
              )}
            </div>

            {(pendingAction.type === 'reject' || pendingAction.type === 'suspend') && (
              <div className="space-y-1.5">
                <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                  Reason (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Enter an optional note recorded in the audit log…"
                  className="tc-input w-full px-3 py-2 text-[12.5px] resize-none"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingAction(null)}
                className="tc-btn-secondary px-4 py-2 text-[12.5px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={confirmPendingAction}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] text-[12.5px] font-semibold transition cursor-pointer disabled:opacity-60 ${
                  pendingAction.type === 'reject'
                    ? 'bg-[var(--danger)] hover:brightness-105 text-[#070B14]'
                    : pendingAction.type === 'suspend'
                    ? 'bg-[var(--warning)] hover:brightness-105 text-[#070B14]'
                    : 'tc-btn-primary'
                }`}
              >
                {isMutating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
