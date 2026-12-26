import React, { useState } from 'react';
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

function getStatusBadge(status: AccountStatus): { label: string; className: string } {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'ACTIVE',
        className: 'bg-[#3DD68C]/10 border-[#3DD68C]/35 text-[#3DD68C]',
      };
    case 'PENDING':
      return {
        label: 'PENDING',
        className: 'bg-[#5B8DEF]/10 border-[#5B8DEF]/35 text-[#5B8DEF]',
      };
    case 'REJECTED':
      return {
        label: 'REJECTED',
        className: 'bg-[#F0655B]/10 border-[#F0655B]/35 text-[#F0655B]',
      };
    case 'SUSPENDED':
      return {
        label: 'SUSPENDED',
        className: 'bg-[#F0A25B]/10 border-[#F0A25B]/35 text-[#F0A25B]',
      };
  }
}

function getRoleBadge(role: UserRole | null): { label: string; className: string } {
  switch (role) {
    case 'SUPER_ADMIN':
      return {
        label: 'SUPER ADMIN',
        className: 'bg-[#A78BFA]/12 border-[#A78BFA]/40 text-[#C4B5FD]',
      };
    case 'ADMIN':
      return {
        label: 'ADMIN',
        className: 'bg-[#5B8DEF]/10 border-[#5B8DEF]/35 text-[#5B8DEF]',
      };
    case 'ASSIGNEE':
      return {
        label: 'ASSIGNEE',
        className: 'bg-[#2DD4BF]/10 border-[#2DD4BF]/35 text-[#2DD4BF]',
      };
    default:
      return {
        label: 'UNASSIGNED',
        className: 'bg-[#8A8F9C]/10 border-[#242938] text-[#8A8F9C]',
      };
  }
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
      <div className="bg-[#12151D] border border-[#242938] rounded-[8px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-[8px] bg-[#A78BFA]/10 border border-[#A78BFA]/35 flex items-center justify-center text-[#C4B5FD] shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-[#E8EAED] uppercase tracking-wide">
                User Access Management
              </h2>
              <span className="px-2 py-0.5 rounded-[4px] bg-[#A78BFA]/10 border border-[#A78BFA]/35 text-[10px] font-mono font-semibold text-[#C4B5FD]">
                SUPER ADMIN ONLY
              </span>
            </div>
            <p className="text-xs text-[#8A8F9C] mt-0.5">
              Approve pending registrations, assign ADMIN or ASSIGNEE roles, manage account status,
              and review security audit history.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (activeTab === 'AUDIT' ? refetchAudit() : refetchUsers())}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#1A1E29] hover:bg-[#202533] border border-[#242938] text-xs font-medium text-[#E8EAED] transition cursor-pointer shrink-0 self-start md:self-auto"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${(isUsersFetching || isAuditFetching) ? 'animate-spin' : ''}`}
          />
          Refresh
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Pending Approval', value: summary?.pending_count ?? 0, color: '#5B8DEF' },
          { label: 'Active Users', value: summary?.active_count ?? 0, color: '#3DD68C' },
          { label: 'Admins', value: summary?.admin_count ?? 0, color: '#5B8DEF' },
          { label: 'Assignees', value: summary?.assignee_count ?? 0, color: '#2DD4BF' },
          { label: 'Suspended', value: summary?.suspended_count ?? 0, color: '#F0A25B' },
          { label: 'Rejected', value: summary?.rejected_count ?? 0, color: '#F0655B' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3.5 space-y-1"
          >
            <span className="text-[10px] uppercase tracking-[0.04em] text-[#8A8F9C] font-mono block">
              {kpi.label}
            </span>
            <span
              className="text-xl font-semibold font-mono tabular-nums block"
              style={{ color: kpi.color }}
            >
              {kpi.value}
            </span>
          </div>
        ))}
      </div>

      {/* Role Permissions Legend */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3.5 flex items-start gap-3">
          <div className="h-8 w-8 rounded-[6px] bg-[#5B8DEF]/10 border border-[#5B8DEF]/30 flex items-center justify-center text-[#5B8DEF] shrink-0">
            <Shield className="h-4 w-4" />
          </div>
          <div className="text-xs">
            <p className="font-semibold text-[#E8EAED]">ADMIN ACCESS</p>
            <p className="text-[#8A8F9C] text-[11px] mt-0.5 leading-snug">
              Full CRM dashboard, analytics, leads, exports, WhatsApp & email messaging, and sync
              triggers. Cannot manage user accounts or roles.
            </p>
          </div>
        </div>
        <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3.5 flex items-start gap-3">
          <div className="h-8 w-8 rounded-[6px] bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 flex items-center justify-center text-[#2DD4BF] shrink-0">
            <Eye className="h-4 w-4" />
          </div>
          <div className="text-xs">
            <p className="font-semibold text-[#E8EAED]">ASSIGNEE ACCESS (Read-Only)</p>
            <p className="text-[#8A8F9C] text-[11px] mt-0.5 leading-snug">
              Strictly read-only dashboard analytics and aggregate charts. Blocked on backend from
              leads PII, WhatsApp, email, sync, and user management.
            </p>
          </div>
        </div>
      </div>

      {/* Main Card: Tabs + Controls + Table */}
      <div className="bg-[#12151D] border border-[#242938] rounded-[8px] overflow-hidden">
        {/* Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#242938] px-3 pt-2 bg-[#0F131B]">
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
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition cursor-pointer ${
                  active
                    ? 'border-[#5B8DEF] text-[#5B8DEF]'
                    : 'border-transparent text-[#8A8F9C] hover:text-[#E8EAED]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-[4px] text-[10px] font-mono font-semibold ${
                      tab.key === 'PENDING' && tab.count > 0
                        ? 'bg-[#5B8DEF]/20 text-[#5B8DEF]'
                        : 'bg-[#1A1E29] text-[#8A8F9C]'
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
            {/* Search Bar */}
            <div className="p-3.5 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151D]">
              <div className="relative w-full sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#565B68]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search users by name or email..."
                  className="w-full pl-9 pr-3 py-1.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-xs text-[#E8EAED] placeholder-[#565B68] focus:outline-none"
                />
              </div>
              <span className="text-[11px] font-mono text-[#8A8F9C]">
                {usersData?.total ?? 0} account{(usersData?.total ?? 0) === 1 ? '' : 's'}
              </span>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#242938] bg-[#161A24] text-[10px] uppercase tracking-[0.05em] text-[#8A8F9C] font-mono">
                    <th className="px-4 py-3 font-medium">User ID</th>
                    <th className="px-4 py-3 font-medium">Full Name</th>
                    <th className="px-4 py-3 font-medium">Email Address</th>
                    <th className="px-4 py-3 font-medium">Registration Date</th>
                    <th className="px-4 py-3 font-medium">Account Status</th>
                    <th className="px-4 py-3 font-medium">Assigned Role</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C212E]">
                  {isUsersLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        {Array.from({ length: 7 }).map((__, j) => (
                          <td key={j} className="px-4 py-3.5">
                            <div className="h-3.5 rounded bg-[#1A1E29] w-20" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : isUsersError ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[#F0655B]">
                        <AlertTriangle className="h-5 w-5 mx-auto mb-2" />
                        <p>{(usersError as Error)?.message || 'Failed to load users.'}</p>
                      </td>
                    </tr>
                  ) : !usersData || usersData.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-[#565B68]">
                        No users found in this view.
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
                        <tr key={u.id} className="hover:bg-[#1A1E29]/50 transition">
                          <td className="px-4 py-3 font-mono text-[#8A8F9C] tabular-nums">
                            #{u.id}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#E8EAED] flex items-center gap-1.5">
                              <span>{u.full_name}</span>
                              {isSelf && (
                                <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[#5B8DEF]/15 text-[#5B8DEF]">
                                  YOU
                                </span>
                              )}
                            </div>
                            {u.approved_by_email && (
                              <span className="text-[10px] text-[#565B68] font-mono block">
                                Approved by {u.approved_by_email}
                              </span>
                            )}
                            {u.rejection_reason && (
                              <span className="text-[10px] text-[#F0655B]/80 block mt-0.5">
                                Reason: {u.rejection_reason}
                              </span>
                            )}
                            {u.suspension_reason && (
                              <span className="text-[10px] text-[#F0A25B]/90 block mt-0.5">
                                Reason: {u.suspension_reason}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-[#E8EAED]">{u.email}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-[#8A8F9C] whitespace-nowrap">
                            {formatIST(u.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-[4px] border text-[10px] font-mono font-semibold ${statusBadge.className}`}
                            >
                              {statusBadge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-[4px] border text-[10px] font-mono font-semibold ${roleBadge.className}`}
                            >
                              {roleBadge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isProtectedSuper || isSelf ? (
                              <span className="text-[10px] font-mono text-[#565B68]">
                                Protected
                              </span>
                            ) : u.account_status === 'PENDING' ? (
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                <div className="inline-flex rounded-[5px] border border-[#242938] bg-[#0B0E14] p-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedRoles((p) => ({ ...p, [u.id]: 'ADMIN' }))
                                    }
                                    className={`px-2 py-1 rounded-[4px] text-[10px] font-mono font-semibold transition cursor-pointer ${
                                      chosenRole === 'ADMIN'
                                        ? 'bg-[#5B8DEF]/20 text-[#5B8DEF]'
                                        : 'text-[#8A8F9C] hover:text-[#E8EAED]'
                                    }`}
                                  >
                                    ADMIN ACCESS
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedRoles((p) => ({ ...p, [u.id]: 'ASSIGNEE' }))
                                    }
                                    className={`px-2 py-1 rounded-[4px] text-[10px] font-mono font-semibold transition cursor-pointer ${
                                      chosenRole === 'ASSIGNEE'
                                        ? 'bg-[#2DD4BF]/20 text-[#2DD4BF]'
                                        : 'text-[#8A8F9C] hover:text-[#E8EAED]'
                                    }`}
                                  >
                                    ASSIGNEE ACCESS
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#3DD68C]/15 hover:bg-[#3DD68C]/25 border border-[#3DD68C]/35 text-[#3DD68C] text-[11px] font-medium transition cursor-pointer"
                                >
                                  <UserCheck className="h-3 w-3" />
                                  Approve as {chosenRole === 'ADMIN' ? 'Admin' : 'Assignee'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionReason('');
                                    setPendingAction({ type: 'reject', user: u });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#F0655B]/10 hover:bg-[#F0655B]/20 border border-[#F0655B]/35 text-[#F0655B] text-[11px] font-medium transition cursor-pointer"
                                >
                                  <UserX className="h-3 w-3" />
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#5B8DEF]/10 hover:bg-[#5B8DEF]/20 border border-[#5B8DEF]/35 text-[#5B8DEF] text-[11px] font-medium transition cursor-pointer"
                                >
                                  <ArrowLeftRight className="h-3 w-3" />
                                  Switch to {u.role === 'ADMIN' ? 'Assignee' : 'Admin'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionReason('');
                                    setPendingAction({ type: 'suspend', user: u });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#F0A25B]/10 hover:bg-[#F0A25B]/20 border border-[#F0A25B]/35 text-[#F0A25B] text-[11px] font-medium transition cursor-pointer"
                                >
                                  <Ban className="h-3 w-3" />
                                  Suspend
                                </button>
                              </div>
                            ) : u.account_status === 'SUSPENDED' ? (
                              <button
                                type="button"
                                onClick={() => setPendingAction({ type: 'restore', user: u })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#3DD68C]/15 hover:bg-[#3DD68C]/25 border border-[#3DD68C]/35 text-[#3DD68C] text-[11px] font-medium transition cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Restore Account
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono text-[#565B68]">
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

            {/* Pagination */}
            {usersData && usersData.total_pages > 1 && (
              <div className="px-4 py-3 border-t border-[#242938] flex items-center justify-between text-xs text-[#8A8F9C]">
                <span className="font-mono">
                  Page {usersData.page} of {usersData.total_pages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-[#242938] bg-[#1A1E29] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= usersData.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                    className="p-1.5 rounded border border-[#242938] bg-[#1A1E29] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Audit History View */
          <>
            <div className="p-3.5 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#8A8F9C] font-mono text-[11px]">Action:</span>
                <select
                  value={auditActionFilter}
                  onChange={(e) => {
                    setAuditActionFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  className="bg-[#0B0E14] border border-[#242938] rounded-[6px] px-2.5 py-1.5 text-xs text-[#E8EAED] outline-none font-mono"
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
              <span className="text-[11px] font-mono text-[#8A8F9C]">
                {auditData?.total ?? 0} audit event{(auditData?.total ?? 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#242938] bg-[#161A24] text-[10px] uppercase tracking-[0.05em] text-[#8A8F9C] font-mono">
                    <th className="px-4 py-3 font-medium">Timestamp (IST)</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Target User</th>
                    <th className="px-4 py-3 font-medium">Role Change</th>
                    <th className="px-4 py-3 font-medium">Status Change</th>
                    <th className="px-4 py-3 font-medium">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C212E]">
                  {isAuditLoading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[#8A8F9C] font-mono">
                        Loading audit logs...
                      </td>
                    </tr>
                  ) : isAuditError ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[#F0655B]">
                        Failed to load audit logs.
                      </td>
                    </tr>
                  ) : !auditData || auditData.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[#565B68]">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditData.items.map((log) => (
                      <tr key={log.id} className="hover:bg-[#1A1E29]/40 transition">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#8A8F9C] whitespace-nowrap">
                          {formatIST(log.created_at)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded-[4px] bg-[#1A1E29] border border-[#242938] text-[10px] font-mono text-[#E8EAED]">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#E8EAED]">
                          {log.actor_email || 'system'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#8A8F9C]">
                          {log.target_email || '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#8A8F9C]">
                          {log.previous_role || log.new_role
                            ? `${log.previous_role || 'NONE'} → ${log.new_role || 'NONE'}`
                            : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#8A8F9C]">
                          {log.previous_status || log.new_status
                            ? `${log.previous_status || 'NONE'} → ${log.new_status || 'NONE'}`
                            : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#565B68]">
                          {log.ip_address || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {auditData && auditData.total_pages > 1 && (
              <div className="px-4 py-3 border-t border-[#242938] flex items-center justify-between text-xs text-[#8A8F9C]">
                <span className="font-mono">
                  Page {auditData.page} of {auditData.total_pages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={auditPage <= 1}
                    onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-[#242938] bg-[#1A1E29] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={auditPage >= auditData.total_pages}
                    onClick={() => setAuditPage((p) => p + 1)}
                    className="p-1.5 rounded border border-[#242938] bg-[#1A1E29] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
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
          className="fixed inset-0 z-50 bg-[#0B0E14]/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#12151D] border border-[#242938] rounded-[10px] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#E8EAED]">
                  {pendingAction.type === 'approve' && 'Confirm User Approval'}
                  {pendingAction.type === 'reject' && 'Confirm Registration Rejection'}
                  {pendingAction.type === 'changeRole' && 'Confirm Role Change'}
                  {pendingAction.type === 'suspend' && 'Confirm Account Suspension'}
                  {pendingAction.type === 'restore' && 'Confirm Account Restoration'}
                </h3>
                <p className="text-[11px] font-mono text-[#8A8F9C] mt-0.5">
                  {pendingAction.user.full_name} ({pendingAction.user.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="p-1 rounded hover:bg-[#1A1E29] text-[#8A8F9C] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-[6px] bg-[#0B0E14] border border-[#242938] text-xs text-[#8A8F9C] leading-relaxed">
              {pendingAction.type === 'approve' && (
                <>
                  This will activate the account with{' '}
                  <strong className="text-[#E8EAED]">{pendingAction.role}</strong> permissions.
                  {pendingAction.role === 'ASSIGNEE'
                    ? ' The user will have strictly read-only dashboard analytics access.'
                    : ' The user will have normal CRM access including leads, WhatsApp, and email.'}
                </>
              )}
              {pendingAction.type === 'reject' && (
                <>
                  This will mark the registration as{' '}
                  <strong className="text-[#F0655B]">REJECTED</strong> and revoke any active
                  restricted session.
                </>
              )}
              {pendingAction.type === 'changeRole' && (
                <>
                  This will change the user&apos;s role from{' '}
                  <strong className="text-[#E8EAED]">{pendingAction.user.role}</strong> to{' '}
                  <strong className="text-[#5B8DEF]">{pendingAction.newRole}</strong> immediately.
                </>
              )}
              {pendingAction.type === 'suspend' && (
                <>
                  This will <strong className="text-[#F0A25B]">SUSPEND</strong> the account and
                  immediately revoke all active sessions.
                </>
              )}
              {pendingAction.type === 'restore' && (
                <>
                  This will restore the account to{' '}
                  <strong className="text-[#3DD68C]">ACTIVE</strong> status with its previous role (
                  <strong className="text-[#E8EAED]">{pendingAction.user.role}</strong>).
                </>
              )}
            </div>

            {(pendingAction.type === 'reject' || pendingAction.type === 'suspend') && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]">
                  Reason (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Enter an optional note recorded in the audit log..."
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-xs text-[#E8EAED] placeholder-[#565B68] focus:outline-none resize-none"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-2 rounded-[6px] bg-[#1A1E29] hover:bg-[#202533] border border-[#242938] text-xs font-medium text-[#E8EAED] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={confirmPendingAction}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] text-xs font-semibold transition cursor-pointer disabled:opacity-60 ${
                  pendingAction.type === 'reject'
                    ? 'bg-[#F0655B] hover:bg-[#dc574e] text-[#0B0E14]'
                    : pendingAction.type === 'suspend'
                    ? 'bg-[#F0A25B] hover:bg-[#df924c] text-[#0B0E14]'
                    : 'bg-[#5B8DEF] hover:bg-[#4C7FE5] text-[#0B0E14]'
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
