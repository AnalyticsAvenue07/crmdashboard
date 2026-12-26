import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DataFlowScene } from '../DataFlowScene';

function formatDate(iso: string): string {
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

export const PendingApprovalPage: React.FC = () => {
  const { user, logout, refreshUser } = useAuth();
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      await refreshUser();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E8EAED] flex items-center justify-center p-6 relative overflow-hidden">
      <DataFlowScene className="opacity-20" />
      <div className="w-full max-w-[460px] bg-[#12151D] border border-[#242938] rounded-[10px] p-8 shadow-2xl shadow-black/40 relative z-10 text-center space-y-6">
        <div className="mx-auto h-14 w-14 rounded-full bg-[#5B8DEF]/10 border border-[#5B8DEF]/35 flex items-center justify-center text-[#5B8DEF]">
          <Clock className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[4px] bg-[#5B8DEF]/10 border border-[#5B8DEF]/30 text-[10px] font-mono font-semibold text-[#5B8DEF] tracking-wider uppercase">
            <ShieldAlert className="h-3 w-3" />
            Pending Approval
          </span>
          <h1 className="text-xl font-semibold text-[#E8EAED]">Access Pending Review</h1>
          <p className="text-xs text-[#8A8F9C] leading-relaxed">
            Your account has been created successfully. Access is pending approval from the Super
            Admin. You will be able to access the CRM workspace once a role is assigned.
          </p>
        </div>

        {user && (
          <div className="p-4 rounded-[6px] bg-[#0B0E14] border border-[#242938] text-left space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#8A8F9C]">Full Name</span>
              <span className="text-[#E8EAED] font-medium truncate">{user.full_name}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#8A8F9C]">Email</span>
              <span className="text-[#E8EAED] font-mono truncate">{user.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#8A8F9C]">Account Status</span>
              <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-mono font-semibold bg-[#5B8DEF]/10 border border-[#5B8DEF]/30 text-[#5B8DEF]">
                {user.account_status}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#8A8F9C]">Assigned Role</span>
              <span className="text-[#565B68] font-mono">{user.role || 'Unassigned'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#8A8F9C]">Registered</span>
              <span className="text-[#8A8F9C] font-mono text-[11px]">
                {formatDate(user.created_at)}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleCheck}
            disabled={checking}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[6px] bg-[#1A1E29] hover:bg-[#202533] border border-[#242938] text-xs font-medium text-[#E8EAED] transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Check Status
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[6px] bg-[#5B8DEF] hover:bg-[#4C7FE5] text-xs font-semibold text-[#0B0E14] transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
