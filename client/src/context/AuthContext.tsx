import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { roleCan } from '../config/permissions';
import { loginRequest, oauthLoginRequest, registerBusinessRequest } from '../services/api';
import { ensureInitialized, getStoredSession, saveStoredSession } from '../services/storage';
import type { AuthMode, PermissionKey, User, Workspace } from '../types';

interface AuthContextValue {
  currentUser: User | null;
  currentWorkspace: Workspace | null;
  token: string | null;
  mode: AuthMode;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  registerBusiness: (payload: {
    name: string;
    companyName: string;
    department: string;
    email: string;
    password: string;
  }) => Promise<void>;
  loginWithProvider: (payload: {
    provider: 'GOOGLE' | 'MICROSOFT' | 'APPLE';
    email: string;
    name: string;
    companyName?: string;
  }) => Promise<void>;
  logout: () => void;
  can: (permission: PermissionKey) => boolean;
  syncCurrentUser: (user: User) => void;
  syncWorkspaceName: (name: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentWorkspace, setCurrentWorkspace] = useState<Workspace | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<AuthMode>('local');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    ensureInitialized();
    const saved = getStoredSession();
    if (saved?.user && saved?.token && saved?.workspace) {
      setCurrentUser(saved.user);
      setCurrentWorkspace(saved.workspace);
      setToken(saved.token);
      setMode(saved.mode);
    }
    setHydrated(true);
  }, []);

  const persist = useCallback(
    (result: { token: string; user: User; workspace: Workspace; mode: AuthMode }) => {
      setCurrentUser(result.user);
      setCurrentWorkspace(result.workspace);
      setToken(result.token);
      setMode(result.mode);
      saveStoredSession({
        token: result.token,
        user: result.user,
        workspace: result.workspace,
        mode: result.mode,
      });
    },
    []
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await loginRequest(email, password);
      persist(result);
    },
    [persist]
  );

  const registerBusiness = useCallback(
    async (payload: {
      name: string;
      companyName: string;
      department: string;
      email: string;
      password: string;
    }) => {
      const result = await registerBusinessRequest(payload);
      persist(result);
    },
    [persist]
  );

  const loginWithProvider = useCallback(
    async (payload: {
      provider: 'GOOGLE' | 'MICROSOFT' | 'APPLE';
      email: string;
      name: string;
      companyName?: string;
    }) => {
      const result = await oauthLoginRequest(payload);
      persist(result);
    },
    [persist]
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
    setCurrentWorkspace(null);
    setToken(null);
    setMode('local');
    saveStoredSession(null);
  }, []);

  const syncCurrentUser = useCallback(
    (user: User) => {
      setCurrentUser(user);
      if (token && currentWorkspace) {
        saveStoredSession({ token, user, workspace: currentWorkspace, mode });
      }
    },
    [token, currentWorkspace, mode]
  );

  const syncWorkspaceName = useCallback(
    (name: string) => {
      setCurrentWorkspace((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, name };
        if (token && currentUser) {
          saveStoredSession({ token, user: currentUser, workspace: updated, mode });
        }
        return updated;
      });
    },
    [token, currentUser, mode]
  );

  const can = useCallback(
    (permission: PermissionKey) => roleCan(currentUser?.role, permission),
    [currentUser?.role]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      currentUser,
      currentWorkspace,
      token,
      mode,
      isAuthenticated: Boolean(currentUser && currentWorkspace && token),
      login,
      registerBusiness,
      loginWithProvider,
      logout,
      can,
      syncCurrentUser,
      syncWorkspaceName,
    }),
    [
      currentUser,
      currentWorkspace,
      token,
      mode,
      login,
      registerBusiness,
      loginWithProvider,
      logout,
      can,
      syncCurrentUser,
      syncWorkspaceName,
    ]
  );

  if (!hydrated) return null;

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return ctx;
}
