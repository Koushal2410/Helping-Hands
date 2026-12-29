import { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);
export async function authRequest(path, body) {
  const response = await fetch('/api/auth' + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000)
  });
  let data;
  try { data = await response.json(); } catch { throw new Error('Authentication service is unavailable. Please try again shortly.'); }
  if (!response.ok || !data.success) {
    const error = new Error(data.message || 'Authentication request failed.');
    error.status = response.status;
    throw error;
  }
  return data;
}
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    // Remove legacy plaintext credentials and impersonable local admin flags.
    ['hh_user', 'hh_users', 'hh_admin', 'adminToken'].forEach(key => localStorage.removeItem(key));
    let current = true;
    authRequest('/me').then(data => { if (current) setUser(data.user); })
      .catch(() => {}).finally(() => { if (current) setChecking(false); });
    return () => { current = false; };
  }, []);
  const login = async ({ email, password, role = 'user' }) => {
    const data = await authRequest('/login', { email, password, role });
    setUser(data.user); return data.user;
  };
  const signup = async (details) => {
    const data = await authRequest('/signup', details);
    setUser(data.user); return data.user;
  };
  const logout = async () => {
    await authRequest('/logout', {});
    setUser(null);
  };
  const changePassword = async (details) => {
    const data = await authRequest('/change-password', details);
    setUser(data.user); return data;
  };
  return <AuthContext.Provider value={{ user, isAdmin: user?.role === 'admin', checking, login, signup, logout, changePassword }}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
