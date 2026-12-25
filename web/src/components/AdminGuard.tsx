/**
 * Route guard for the admin workspace.
 *
 * - While the stored session is being validated, shows a loading screen so an
 *   authenticated admin is never bounced out on a hard refresh.
 * - Without a valid admin session, redirects to /admin/login and remembers the
 *   requested page so the login screen can return there.
 * - With a valid session, renders the nested admin routes.
 *
 * Not a substitute for the API's requireAdmin middleware: every /api/admin/*
 * endpoint validates the bearer token server-side, which is the real
 * enforcement boundary.
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LAWordmark } from './BrandMark';

export function AdminGuard() {
  const { user, checking } = useAuth();
  const location = useLocation();

  if (checking) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4 p-6">
        <LAWordmark variant="light" size="sm" />
        <p className="text-sm text-[#5C4640]">Checking admin session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
}
