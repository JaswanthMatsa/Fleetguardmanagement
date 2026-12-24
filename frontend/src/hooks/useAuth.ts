import { useState } from 'react';
import { signOut } from '../services/api';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

const read = (): AuthUser | null => {
  try {
    return localStorage.getItem('token') ? JSON.parse(localStorage.getItem('user') || 'null') : null;
  } catch {
    return null;
  }
};

export const useAuth = () => {
  const [user, setUser] = useState(read);
  const login = (next: AuthUser, token: string) => {
    localStorage.setItem('user', JSON.stringify(next));
    localStorage.setItem('token', token);
    setUser(next);
  };
  return { user, login, logout: signOut };
};
