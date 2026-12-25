import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { LAWordmark } from '../../components/BrandMark';

/** Only allow internal /admin paths as a post-login target (no open redirects). */
function safeRedirect(from: unknown): string {
  if (typeof from !== 'string') return '/admin';
  const isAdminPath =
    from === '/admin' || from.startsWith('/admin/') || from.startsWith('/admin?');
  const isLoginPath =
    from === '/admin/login' ||
    from.startsWith('/admin/login/') ||
    from.startsWith('/admin/login?');
  return isAdminPath && !isLoginPath ? from : '/admin';
}

/**
 * DESIGN.md §9: calm #2F140D brand side (logo-gold.png) + clean #FFFFFF sign-in form.
 * Zero demo badges.
 */
export function AdminLoginPage() {
  const { user, checking, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in: skip the login form and go straight to the requested admin page.
  if (!checking && user) {
    return <Navigate to={safeRedirect(from)} replace />;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await login(trimmedEmail, password);
      navigate(safeRedirect(from), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] bg-white admin-surface">
      {/* Brand side */}
      <aside className="relative overflow-hidden hidden lg:flex flex-col justify-between bg-[#2F140D] text-[#F5EFEA] px-12 py-10">
        <img
          src="/assets/Box/art-pralines-24pcs-flower.jpg"
          alt="Louis-Aline Chocolatier assorted art pralines box"
          className="absolute inset-0 w-full h-full object-cover object-center brightness-75"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#2F140D]/80 via-[#2F140D]/55 to-[#1E0C07]/95"
        />
        <div className="relative z-10">
          <LAWordmark variant="dark" size="md" className="h-10" />
        </div>
        <div className="relative z-10 space-y-6">
          <div className="space-y-2 max-w-[34ch]">
            <p className="text-3xl font-semibold leading-[1.18] tracking-[-0.02em] text-white drop-shadow-sm">
              Delicious chocolates in elegant boxes.
            </p>
            <p className="text-[15px] leading-[1.65] text-[#F5EFEA]/90 drop-shadow-sm">
              Denpasar kitchen, orders, and accounts.
            </p>
          </div>
          <p className="text-[13px] text-[#F5EFEA]/75 drop-shadow-sm">
            Staff workspace. Access is limited to kitchen and owner accounts.
          </p>
        </div>
      </aside>

      {/* Form side */}
      <main className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-[400px] space-y-8">
          <div className="lg:hidden flex justify-center">
            <LAWordmark variant="light" size="md" />
          </div>

          <div className="space-y-2">
            <h1 className="text-[40px] leading-[1.18] font-semibold text-[#2F140D] tracking-[-0.02em]">
              Staff Sign In
            </h1>
            <p className="text-[15px] leading-[1.65] text-[#5C4640]">
              Sign in to open the kitchen and orders workspace.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {error && (
              <div
                role="alert"
                className="px-4 py-3 bg-[#F5EFEA] rounded-[6px] text-sm text-[#2F140D] flex items-start gap-2.5"
              >
                <span className="w-2 h-2 mt-[7px] rounded-full bg-[#8A2B36] shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="adm-email" className="block text-sm font-medium text-[#2F140D] mb-1.5">
                Email
              </label>
              <input
                id="adm-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@louisaline.com"
                className="w-full h-11 sm:h-12 px-3.5 rounded-[6px] border border-[#9B867B] bg-white text-base text-[#2F140D] placeholder:text-[#6E5851] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
              />
            </div>

            <div>
              <label htmlFor="adm-pass" className="block text-sm font-medium text-[#2F140D] mb-1.5">
                Password
              </label>
              <input
                id="adm-pass"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-11 sm:h-12 px-3.5 rounded-[6px] border border-[#9B867B] bg-white text-base text-[#2F140D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 sm:h-12 px-6 rounded-[6px] bg-[#2F140D] hover:bg-[#421E14] disabled:opacity-60 disabled:cursor-not-allowed text-white text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2 cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-5 border-t border-[#E6DDD6] flex items-center justify-between text-sm text-[#5C4640]">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 hover:text-[#2F140D] transition-colors rounded-[6px] min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
            >
              <ArrowLeft className="w-4 h-4" /> Return to Storefront
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
