import { createContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../services/dataService';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore the cookie session on mount (survives page refresh).
  // A 401 here simply means "logged out" — no redirect; public pages
  // stay usable and ProtectedLayout guards the private ones.
  useEffect(() => {
    authService.getMe()
      .then(res => {
        setUser(res.data.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // Session invalidated elsewhere (expired/revoked/refresh failed).
  useEffect(() => {
    const onAuthFailed = () => setUser(null);
    window.addEventListener('cc:auth-failed', onAuthFailed);
    return () => window.removeEventListener('cc:auth-failed', onAuthFailed);
  }, []);

  const login = useCallback(async (email, password) => {
    // No token in the response anymore — the session lives in HttpOnly cookies.
    const res = await authService.login({ email, password });
    setUser(res.data.user);
    window.dispatchEvent(new Event('cc:auth-change'));
    return res.data;
  }, []);

  const register = useCallback(async (name, email, password, confirmPassword) => {
    const res = await authService.register({ name, email, password, confirmPassword });
    setUser(res.data.user);
    window.dispatchEvent(new Event('cc:auth-change'));
    return res.data;
  }, []);

  const logout = useCallback(async () => {
    // Revoke the server-side refresh token, then clear local state
    // regardless of the outcome (e.g. already-expired session).
    try {
      await authService.logout();
    } catch {
      // Session already dead server-side — still log out locally.
    }
    setUser(null);
    window.dispatchEvent(new Event('cc:auth-change'));
  }, []);

  const updateUser = useCallback((updatedUser) => {
    setUser(updatedUser);
  }, []);

  const value = {
    user,
    loading,
    login,
    register,
    logout,
    updateUser,
    isAuthenticated: !!user
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
