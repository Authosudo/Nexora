import React from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { PermissionKey } from '../types';

interface PermissionGateProps {
  permission: PermissionKey;
  children: React.ReactNode;
  fallback?: React.ReactNode;
  title?: string;
  message?: string;
  hideCompletely?: boolean;
  compact?: boolean;
}

export const PermissionGate: React.FC<PermissionGateProps> = ({
  permission,
  children,
  fallback,
  title = 'Restricted Access',
  message = 'Restricted: Estimator or Admin access required.',
  hideCompletely = false,
  compact = false,
}) => {
  const { can, currentUser } = useAuth();

  if (can(permission)) {
    return <>{children}</>;
  }

  if (hideCompletely) {
    return null;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
        <Lock className="h-3.5 w-3.5 shrink-0" />
        <span>{message}</span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-amber-200/90 bg-gradient-to-r from-amber-50 to-orange-50/60 p-5 shadow-sm">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 border border-amber-200">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-amber-950">{title}</h4>
            {currentUser && (
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                Current Role: {currentUser.role}
              </span>
            )}
          </div>
          <p className="text-sm text-amber-900/80">{message}</p>
        </div>
      </div>
    </div>
  );
};
