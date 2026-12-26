import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, setAuthExpiredHandler } from '../services/api';
import {
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  UserProfile,
} from '../types/auth';

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isPending: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isAssignee: boolean;
  canManageCrm: boolean;
  canManageUsers: boolean;
  login: (req: LoginRequest) => Promise<UserProfile>;
  register: (req: RegisterRequest) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
  changePassword: (req: ChangePasswordRequest) => Promise<UserProfile>;
  refreshUser: () => Promise<UserProfile | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const qc = useQueryClient();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const clearSessionState = useCallback(() => {
    setUser(null);
    qc.clear();
  }, [qc]);

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const profile = await api.getMe();
      setUser(profile);
      return profile;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    setAuthExpiredHandler(() => {
      clearSessionState();
    });

    (async () => {
      try {
        const profile = await api.getMe();
        if (active) setUser(profile);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
      setAuthExpiredHandler(null);
    };
  }, [clearSessionState]);

  const login = useCallback(
    async (req: LoginRequest): Promise<UserProfile> => {
      const res = await api.login(req);
      qc.clear();
      setUser(res.user);
      return res.user;
    },
    [qc],
  );

  const register = useCallback(async (req: RegisterRequest): Promise<RegisterResponse> => {
    return api.register(req);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local state regardless of network failure
    } finally {
      clearSessionState();
      if (window.location.pathname !== '/login') {
        window.history.pushState(null, '', '/login');
      }
    }
  }, [clearSessionState]);

  const changePassword = useCallback(
    async (req: ChangePasswordRequest): Promise<UserProfile> => {
      const res = await api.changePassword(req);
      setUser(res.user);
      return res.user;
    },
    [],
  );

  const isAuthenticated = Boolean(user);
  const isPending = user?.account_status === 'PENDING';
  const isActive = user?.account_status === 'ACTIVE' && !user?.must_change_password;
  const isSuperAdmin = Boolean(isActive && user?.role === 'SUPER_ADMIN');
  const isAdmin = Boolean(isActive && user?.role === 'ADMIN');
  const isAssignee = Boolean(isActive && user?.role === 'ASSIGNEE');
  const canManageCrm = isSuperAdmin || isAdmin;
  const canManageUsers = isSuperAdmin;

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated,
        isPending,
        isSuperAdmin,
        isAdmin,
        isAssignee,
        canManageCrm,
        canManageUsers,
        login,
        register,
        logout,
        changePassword,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
