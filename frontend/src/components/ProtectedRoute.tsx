import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { homeFor } from '../lib/roles';

export const ProtectedRoute = ({ children, roles }: { children: ReactNode; roles?: string[] }) => {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/welcome" state={{ from: location }} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
};
