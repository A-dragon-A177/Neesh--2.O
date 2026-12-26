import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthContext } from '@/contexts/AuthContext';
import { useAdminAuth } from '@/hooks/useAdminAuth';

interface ProtectedAdminRouteProps {
  children: React.ReactNode;
}

/**
 * K12: Route guard for the Admin Dashboard.
 * Accepts ONLY a verified AdminToken session (`isAdmin`) OR a Supabase JWT
 * with server-assigned `app_metadata.role === 'ADMIN'`.
 * Never trusts email domain suffixes or user_metadata.
 */
export const ProtectedAdminRoute: React.FC<ProtectedAdminRouteProps> = ({ children }) => {
  const { user, loading } = useAuthContext();
  const { isAdmin } = useAdminAuth();

  if (isAdmin) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Verifying admin access...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const appRole = String((user as any).app_metadata?.role || '').toUpperCase().trim();
  if (appRole !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};
