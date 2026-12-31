import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { authAPI, setAuthToken, removeAuthToken } from '../services/api';
import { User } from '../types/auth';

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string, inviteCode?: string) => Promise<void>;
  logout: () => void;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check for saved token on app load
    const savedToken = localStorage.getItem('authToken');
    const savedUser = localStorage.getItem('userData');
    
    if (savedToken) {
      setAuthToken(savedToken);
      
      // Try to load saved user data
      if (savedUser) {
        try {
          // Older versions stored the Plaid access token here; drop it.
          const { plaidAccessToken, ...cleanUser } = JSON.parse(savedUser);
          setUser(cleanUser);
        } catch (error) {
          console.error('Error parsing saved user data:', error);
          localStorage.removeItem('userData');
        }
      }
    }
    setLoading(false);
  }, []);

  // Never remove it here: `user` is null for a moment at each start, and a second tab
  // opened in that moment would show the sign-in page. `logout` removes it.
  useEffect(() => {
    if (user) localStorage.setItem('userData', JSON.stringify(user));
  }, [user]);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const response = await authAPI.login(email, password);
      const { token: newToken, user: userData } = response;
      
      setUser(userData);
      setAuthToken(newToken);
    } catch (error) {
      console.error('Login error:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const register = async (email: string, password: string, fullName: string, inviteCode?: string) => {
    setLoading(true);
    try {
      const response = await authAPI.register(email, password, fullName, inviteCode);
      const { token: newToken, user: userData } = response;
      
      setUser(userData);
      setAuthToken(newToken);
    } catch (error) {
      console.error('Registration error:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    removeAuthToken();
    localStorage.removeItem('userData');
  };

  const value = {
    user,
    login,
    register,
    logout,
    loading,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};