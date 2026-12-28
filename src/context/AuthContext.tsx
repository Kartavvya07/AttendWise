import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { api, ApiError, sessionInvalidatedEvent } from '@/src/lib/api';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
}

interface AuthContextType {
  user: UserProfile | null;
  isLoading: boolean;
  sessionExpired: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (displayName: string, email: string, password: string) => Promise<void>;
  googleLogin: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Restore authenticated user on page load via /api/auth/me
  useEffect(() => {
    let isMounted = true;

    async function checkAuth() {
      try {
        const data = await api.get<{ user: UserProfile }>('/api/auth/me');
        if (isMounted) {
          setUser(data.user);
        }
      } catch (err) {
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    checkAuth();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const onSessionInvalidated = () => {
      setUser(null);
      setSessionExpired(true);
    };
    window.addEventListener(sessionInvalidatedEvent, onSessionInvalidated);
    return () => window.removeEventListener(sessionInvalidatedEvent, onSessionInvalidated);
  }, [user]);

  const login = async (email: string, password: string) => {
    setError(null);
    try {
      const data = await api.post<{ user: UserProfile }>('/api/auth/login', { email, password });
      setUser(data.user);
      setSessionExpired(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Login failed. Please try again.';
      setError(message);
      throw err;
    }
  };

  const register = async (displayName: string, email: string, password: string) => {
    setError(null);
    try {
      const data = await api.post<{ user: UserProfile }>('/api/auth/register', {
        displayName,
        email,
        password,
      });
      setUser(data.user);
      setSessionExpired(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Registration failed. Please try again.';
      setError(message);
      throw err;
    }
  };

  const googleLogin = useCallback(async (credential: string) => {
    setError(null);
    try {
      const data = await api.post<{ user: UserProfile }>('/api/auth/google', { credential });
      setUser(data.user);
      setSessionExpired(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.';
      setError(message);
      throw err;
    }
  }, []);

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setUser(null);
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        sessionExpired,
        error,
        login,
        register,
        googleLogin,
        logout,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
