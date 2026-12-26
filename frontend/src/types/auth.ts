export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'ASSIGNEE';

export type AccountStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export interface UserProfile {
  id: number;
  full_name: string;
  email: string;
  role: UserRole | null;
  account_status: AccountStatus;
  must_change_password: boolean;
  approved_at?: string | null;
  approved_by?: number | null;
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
  rejection_reason?: string | null;
  suspension_reason?: string | null;
}

export interface RegisterRequest {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
}

export interface RegisterResponse {
  id: number;
  full_name: string;
  email: string;
  account_status: AccountStatus;
  role: UserRole | null;
  message: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: UserProfile;
  csrf_token: string;
  expires_at: string;
  must_change_password: boolean;
  message: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

export interface AdminUserItem {
  id: number;
  full_name: string;
  email: string;
  role: UserRole | null;
  account_status: AccountStatus;
  must_change_password: boolean;
  rejection_reason?: string | null;
  suspension_reason?: string | null;
  approved_at?: string | null;
  approved_by?: number | null;
  approved_by_email?: string | null;
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminUserSummary {
  total_users: number;
  pending_count: number;
  active_count: number;
  rejected_count: number;
  suspended_count: number;
  super_admin_count: number;
  admin_count: number;
  assignee_count: number;
}

export interface PaginatedAdminUsers {
  items: AdminUserItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  summary: AdminUserSummary;
}

export interface AdminUserActionResponse {
  message: string;
  user: AdminUserItem;
}

export interface AuditLogItem {
  id: number;
  actor_user_id?: number | null;
  actor_email?: string | null;
  actor_name?: string | null;
  target_user_id?: number | null;
  target_email?: string | null;
  target_name?: string | null;
  action: string;
  previous_role?: string | null;
  new_role?: string | null;
  previous_status?: string | null;
  new_status?: string | null;
  details?: Record<string, unknown> | null;
  ip_address?: string | null;
  created_at: string;
}

export interface PaginatedAuditLogs {
  items: AuditLogItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
