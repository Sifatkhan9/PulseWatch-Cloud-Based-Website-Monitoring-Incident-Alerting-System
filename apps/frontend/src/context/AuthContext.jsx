import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { clearAccessToken, registerAuthFailureListener } from '../services/apiClient.js';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  logoutAllDevices,
  registerAccount,
  restoreSession,
  updatePassword,
} from '../services/authService.js';

export const AuthContext = createContext(null);

// Deduplicates startup session restoration across React 18 StrictMode double-mounts.
let bootstrapSessionPromise = null;

function restoreSessionOnce() {
  if (!bootstrapSessionPromise) {
    bootstrapSessionPromise = restoreSession()
      .catch(() => null)
      .finally(() => {
        setTimeout(() => {
          bootstrapSessionPromise = null;
        }, 500);
      });
  }
  return bootstrapSessionPromise;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const restored = await restoreSessionOnce();
      if (active) {
        setUser(restored?.user || null);
        setIsInitializing(false);
      }
    }

    bootstrap();

    const unsubscribe = registerAuthFailureListener(() => {
      if (active) {
        setUser(null);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const result = await loginAccount(credentials);
    setUser(result?.user || null);
    return result?.user || null;
  }, []);

  const register = useCallback(async (payload) => {
    const result = await registerAccount(payload);
    setUser(result?.user || null);
    return result?.user || null;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } finally {
      clearAccessToken();
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await logoutAllDevices();
    } finally {
      clearAccessToken();
      setUser(null);
    }
  }, []);

  const changePassword = useCallback(async (payload) => {
    const response = await updatePassword(payload);
    clearAccessToken();
    setUser(null);
    return response;
  }, []);

  const refreshUser = useCallback(async () => {
    const profile = await fetchCurrentUser();
    setUser(profile);
    return profile;
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      login,
      register,
      logout,
      logoutAll,
      changePassword,
      refreshUser,
    }),
    [user, isInitializing, login, register, logout, logoutAll, changePassword, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
