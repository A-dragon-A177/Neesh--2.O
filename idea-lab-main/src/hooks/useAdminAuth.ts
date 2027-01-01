import { useState, useCallback, useEffect } from 'react';
import { getAdminToken, storeAdminToken } from '@/lib/adminApi';

// Admin token lives in module memory (adminApi.ts) only — never persisted to localStorage.
// Shared listeners ensure Login -> /admin preserves the in-memory admin session across route transitions.
let _sharedAdminName: string | null = null;
const _listeners = new Set<() => void>();

function notifyAdminListeners() {
  for (const fn of _listeners) fn();
}

export const useAdminAuth = () => {
  const [adminToken, setAdminToken] = useState<string | null>(() => getAdminToken());
  const [adminName, setAdminName] = useState<string | null>(() => _sharedAdminName);
  const [loading] = useState(false);

  useEffect(() => {
    const sync = () => {
      setAdminToken(getAdminToken());
      setAdminName(_sharedAdminName);
    };
    _listeners.add(sync);
    return () => {
      _listeners.delete(sync);
    };
  }, []);

  const adminLogin = useCallback((token: string, displayName: string) => {
    storeAdminToken(token);
    _sharedAdminName = displayName;
    notifyAdminListeners();
  }, []);

  const adminLogout = useCallback(() => {
    storeAdminToken(null);
    _sharedAdminName = null;
    notifyAdminListeners();
  }, []);

  return {
    adminToken,
    adminName,
    isAdmin: !!adminToken,
    loading,
    adminLogin,
    adminLogout,
  };
};
