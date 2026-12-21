import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  LogOut,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Store,
  Wallet,
  Wheat,
  X,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { LAWordmark } from './BrandMark';
import { Sheet } from './ui/overlay';
import { FOCUS_RING_DARK } from './ui/admin';
import type { ExpiryReport } from '../types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof BarChart3;
  end?: boolean;
  /** Live pending count: Orders = paid orders waiting to pack. */
  count?: number;
}

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Operations',
    items: [
      { to: '/admin', label: 'Overview', icon: BarChart3, end: true },
      { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
      { to: '/admin/inventory', label: 'Inventory', icon: Boxes },
      { to: '/admin/ingredients', label: 'Ingredients', icon: Wheat },
      { to: '/admin/expiry', label: 'Expiry', icon: CalendarClock },
    ],
  },
  {
    label: 'Planning',
    items: [
      { to: '/admin/finance', label: 'Finance', icon: Wallet },
      { to: '/admin/studio', label: 'Box Studio', icon: Palette },
    ],
  },
];

const CREST_SRC = '/assets/logo-mark.png';

/** Live counts shown as a small gold dot beside the nav label; null hides the cue. */
interface NavCounts {
  orders: number | null;
  inventory: number | null;
  ingredients: number | null;
  expiry: number | null;
}

/**
 * Fetches the pending-work counts from the same endpoints the pages use.
 * Runs once when the shell mounts; a failed request leaves its cue hidden.
 */
async function fetchNavCounts(): Promise<NavCounts> {
  const [orders, analytics, expiry] = await Promise.allSettled([
    apiFetch<{ orders: Array<{ status: string }> }>('/api/admin/orders', { admin: true }),
    apiFetch<{
      alerts: {
        lowStockSkus: Array<{ id: string }>;
        lowStockRaw: Array<{ id: string }>;
        lowStockSkusCount?: number;
        lowStockRawCount?: number;
      };
    }>('/api/admin/analytics', { admin: true }),
    apiFetch<ExpiryReport>('/api/admin/expiry?horizon=7', { admin: true }),
  ]);

  const orderCount =
    orders.status === 'fulfilled'
      ? orders.value.orders.filter((order) => order.status === 'PAID').length
      : null;

  let lowStockSkus: number | null = null;
  let lowStockRaw: number | null = null;
  if (analytics.status === 'fulfilled') {
    const { alerts } = analytics.value;
    lowStockSkus = alerts.lowStockSkusCount ?? alerts.lowStockSkus.length;
    lowStockRaw = alerts.lowStockRawCount ?? alerts.lowStockRaw.length;
  }

  let expiryCount: number | null = null;
  if (expiry.status === 'fulfilled') {
    expiryCount = expiry.value.alerts.expired + expiry.value.alerts.expiringSoon;
  }

  return {
    orders: orderCount,
    inventory: lowStockSkus,
    ingredients: lowStockRaw,
    expiry: expiryCount,
  };
}

export function AdminLayout() {
  const { user, checking, ensureSession, switchRole, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isOverview = pathname === '/admin' || pathname === '/admin/';
  // Orders, Inventory, Expiry, and Finance own their cards on the muted canvas, like the overview.
  const isOrders = pathname === '/admin/orders' || pathname === '/admin/orders/';
  const isInventory = pathname === '/admin/inventory' || pathname === '/admin/inventory/';
  const isIngredients = pathname === '/admin/ingredients' || pathname === '/admin/ingredients/';
  const isExpiry = pathname === '/admin/expiry' || pathname === '/admin/expiry/';
  const isFinance = pathname === '/admin/finance' || pathname === '/admin/finance/';
  const usesCanvasCards = isOverview || isOrders || isInventory || isIngredients || isExpiry || isFinance;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [roleSwitchError, setRoleSwitchError] = useState<string | null>(null);
  const [navCounts, setNavCounts] = useState<NavCounts>({ orders: null, inventory: null, ingredients: null, expiry: null });

  // Focus management refs for the mobile/tablet Sheet drawer
  const drawerTriggerRef = useRef<HTMLElement | null>(null);
  // Role menu refs for focus management and outside click handling
  const roleMenuRef = useRef<HTMLDivElement | null>(null);
  const roleMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasRoleMenuOpenRef = useRef(false);

  useEffect(() => {
    if (checking || user || bootstrapping) return;
    setBootstrapping(true);
    ensureSession('owner')
      .catch((err) => setBootstrapError(err instanceof Error ? err.message : 'Unable to start staff session.'))
      .finally(() => setBootstrapping(false));
  }, [checking, user, bootstrapping, ensureSession]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const loadCounts = () => {
      fetchNavCounts()
        .then((counts) => {
          if (!cancelled) setNavCounts(counts);
        })
        .catch(() => {
          /* a failed count hides the cue; the page itself reports real load errors */
        });
    };
    loadCounts();
    // Admin pages fire this after stock or ingredient mutations so the live cues stay current.
    window.addEventListener('admin:nav-refresh', loadCounts);
    return () => {
      cancelled = true;
      window.removeEventListener('admin:nav-refresh', loadCounts);
    };
  }, [user]);

  // Close the role menu when the sidebar collapses (the trigger disappears).
  useEffect(() => {
    if (collapsed) setRoleMenuOpen(false);
  }, [collapsed]);

  // Focus management, Escape handling, and outside click for the role menu popover
  useEffect(() => {
    if (roleMenuOpen) {
      wasRoleMenuOpenRef.current = true;
      const timer = setTimeout(() => {
        const firstItem = roleMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
        firstItem?.focus();
      }, 0);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setRoleMenuOpen(false);
          return;
        }
        if (e.key === 'Tab' && roleMenuRef.current) {
          const focusable = Array.from(
            roleMenuRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]')
          ).filter((el): el is HTMLElement => el instanceof HTMLElement && el.offsetParent !== null);
          if (!focusable.length) return;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      const onClickOutside = (e: MouseEvent) => {
        const target = e.target as Node;
        if (roleMenuRef.current && !roleMenuRef.current.contains(target)) {
          if (roleMenuTriggerRef.current && !roleMenuTriggerRef.current.contains(target)) {
            setRoleMenuOpen(false);
          }
        }
      };
      window.addEventListener('keydown', onKey);
      document.addEventListener('mousedown', onClickOutside, true);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('mousedown', onClickOutside, true);
      };
    } else if (wasRoleMenuOpenRef.current) {
      wasRoleMenuOpenRef.current = false;
      roleMenuTriggerRef.current?.focus();
    }
  }, [roleMenuOpen]);

  async function handleRoleSwitch(role: 'owner' | 'kitchen') {
    setRoleMenuOpen(false);
    if (user?.role === role) return;
    setSwitchingRole(true);
    setRoleSwitchError(null);
    try {
      await switchRole(role);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to switch role. Please try again.';
      setRoleSwitchError(message);
    } finally {
      setSwitchingRole(false);
    }
  }

  function handleSignOut() {
    setRoleMenuOpen(false);
    logout();
    navigate('/admin/login');
  }

  if (bootstrapError && !user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center space-y-5">
          <div className="flex justify-center">
            <LAWordmark variant="light" size="md" />
          </div>
          <h1 className="text-3xl font-semibold text-[#2F140D]">Unable to Connect</h1>
          <p className="text-sm text-[#8A2B36]">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => {
              setBootstrapError(null);
              setBootstrapping(false);
            }}
            className="px-6 py-3 rounded-[6px] bg-[#2F140D] hover:bg-[#421E14] text-white text-sm font-medium min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (checking || !user) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4 p-6">
        <LAWordmark variant="light" size="sm" />
        <p className="text-sm text-[#5C4640]">Opening workspace...</p>
      </div>
    );
  }

  const staffName = user.name.split(' (')[0];
  const staffRole = user.role === 'kitchen' ? 'Head Chocolatier' : 'Owner';
  const standings = {
    orders: navCounts.orders,
    inventory: navCounts.inventory,
    ingredients: navCounts.ingredients,
    expiry: navCounts.expiry,
  };
  const pendingLabel: Record<string, string> = {
    orders: 'paid orders waiting to pack',
    inventory: 'finished items at or below reorder level',
    ingredients: 'raw materials at or below reorder level',
    expiry: 'lots expired or expiring within 7 days',
  };

  // The sidebar badge is a live status dot only (DESIGN.md section 3); never a pill.
  const navGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      const key = item.to.split('/').pop() as keyof typeof standings;
      const raw = key in standings ? standings[key] : null;
      return { ...item, count: raw && raw > 0 ? raw : undefined };
    }),
  }));

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `group relative flex items-center rounded-[6px] text-sm transition-colors min-h-[44px] ${collapsed ? 'w-11 mx-auto justify-center px-0' : 'gap-3 px-3'} ${FOCUS_RING_DARK} ${
      isActive
        ? 'text-[#F5EFEA] font-semibold'
        : 'text-[#F5EFEA]/80 hover:text-[#F5EFEA] hover:bg-[#513128]'
    }`;

  // Active route marker: a gold left rule that survives collapse; no fill, no glow.
  const activeMarker = (isActive: boolean) =>
    isActive ? (
      <span
        aria-hidden="true"
        className="absolute left-0 top-2 bottom-2 w-1 rounded-full bg-[#DDA83C]"
      />
    ) : null;

  const sidebarContent = (isDrawer: boolean, onNavigate?: () => void) => {
    const compact = collapsed && !isDrawer;
    return (
      <div
        id={isDrawer ? undefined : 'admin-desktop-sidebar'}
        className="flex flex-col h-full bg-[#2F140D] text-[#F5EFEA]"
      >
        {/* Brand: one gold wordmark, centred on the rail. The collapse control floats on the right border. */}
        <div className={`shrink-0 px-4 pt-3 pb-4 ${compact ? '' : 'border-b border-[#4D2B22]'}`}>
          {compact ? (
            <div className="flex flex-col items-center gap-2">
              <Link
                to="/admin"
                onClick={onNavigate}
                aria-label="Louis-Aline Chocolatier admin home"
                className={`inline-flex h-11 w-11 items-center justify-center rounded-[6px] ${FOCUS_RING_DARK}`}
              >
                <img
                  src={CREST_SRC}
                  alt=""
                  width={718}
                  height={759}
                  className="h-10 w-auto shrink-0 object-contain select-none"
                  draggable={false}
                />
              </Link>
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                aria-expanded={!collapsed}
                aria-controls="admin-desktop-sidebar"
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className={`inline-flex h-11 w-11 items-center justify-center rounded-[6px] text-[#F5EFEA]/75 transition-colors hover:bg-[#513128] hover:text-[#F5EFEA] ${FOCUS_RING_DARK}`}
              >
                <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="relative flex min-h-[44px] items-center justify-center gap-1">
              <Link
                to="/admin"
                onClick={onNavigate}
                aria-label="Louis-Aline Chocolatier admin home"
                className={`inline-flex h-11 min-w-0 items-center rounded-[6px] ${FOCUS_RING_DARK}`}
              >
                <img
                  src="/assets/logo-gold.png"
                  alt="Louis-Aline Chocolatier"
                  width={350}
                  height={90}
                  className="h-9 w-auto max-w-none shrink-0 object-contain select-none"
                  draggable={false}
                />
              </Link>
              {isDrawer && (
                <button
                  type="button"
                  onClick={onNavigate}
                  className={`absolute right-4 top-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-[#F5EFEA]/75 transition-colors hover:bg-[#513128] hover:text-[#F5EFEA] ${FOCUS_RING_DARK}`}
                  aria-label="Close sidebar"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Navigation: Operations / Planning groups */}
        <nav
          className={`flex-1 py-2 space-y-5 overflow-y-auto ${compact ? 'px-2' : 'px-3'}`}
          aria-label="Staff navigation"
        >
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!compact && (
                <div className="px-3 pb-1 text-xs font-medium text-[#F5EFEA]/70">{group.label}</div>
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  aria-label={
                    compact || item.count
                      ? `${item.label}${item.count ? `, ${item.count} ${pendingLabel[item.to.split('/').pop() ?? ''] ?? 'pending'}` : ''}`
                      : undefined
                  }
                  title={compact ? item.label : undefined}
                  className={linkClass}
                >
                  {({ isActive }) => (
                    <>
                      {activeMarker(isActive)}
                      <span className="relative inline-flex shrink-0">
                        <item.icon
                          aria-hidden="true"
                          className={`w-[18px] h-[18px] stroke-[1.5] transition-colors ${
                            isActive ? 'text-[#DDA83C]' : 'text-[#F5EFEA]/75 group-hover:text-[#F5EFEA]'
                          }`}
                        />
                      </span>
                      {!compact && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* Bottom Links & Staff Profile */}
        <div className={`border-t border-[#4D2B22] py-4 space-y-3 shrink-0 ${compact ? 'px-2' : 'px-4'}`}>
          <Link
            to="/"
            title={compact ? 'View Storefront' : undefined}
            aria-label={compact ? 'View Storefront' : undefined}
            className={`flex items-center gap-3 rounded-[6px] text-sm text-[#F5EFEA]/85 hover:text-[#F5EFEA] hover:bg-[#513128] transition-colors min-h-[44px] ${FOCUS_RING_DARK} ${
              compact ? 'justify-center px-0' : 'px-3'
            }`}
          >
            <Store className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            {!compact && <span>View Storefront</span>}
          </Link>

          {/* Staff Profile Switcher */}
          <div className="relative">
            <button
              ref={roleMenuTriggerRef}
              type="button"
              disabled={switchingRole}
              onClick={() => setRoleMenuOpen((v) => !v)}
              className={`w-full flex items-center gap-2.5 rounded-[6px] bg-[#513128] hover:bg-[#421E14] text-left transition-colors min-h-[44px] ${FOCUS_RING_DARK} ${
                compact ? 'justify-center px-0' : 'justify-between px-3 py-2.5'
              }`}
              aria-expanded={roleMenuOpen}
              aria-haspopup="menu"
              aria-label={compact ? `Staff switcher: ${staffName}, ${staffRole}` : undefined}
            >
            {compact ? (
              <span className="text-sm font-semibold text-[#DDA83C]">
                {staffName
                  .split(' ')
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)}
              </span>
            ) : (
              <>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F5EFEA] truncate">{staffName}</div>
                  <div className="text-xs text-[#F5EFEA]/70 truncate">{staffRole}</div>
                </div>
                <ChevronDown
                  aria-hidden="true"
                  className={`w-4 h-4 text-[#F5EFEA]/70 shrink-0 transition-transform ${roleMenuOpen ? 'rotate-180' : ''}`}
                />
              </>
            )}
          </button>

          {roleSwitchError && (
            <div
              role="alert"
              className="absolute bottom-full left-0 right-0 mb-1.5 px-3 py-2 bg-[#421E14] border border-[#4D2B22] text-[#F5EFEA] text-xs rounded-[6px] shadow-overlay z-20 flex items-center gap-2"
            >
              <AlertCircle className="w-3 h-3 shrink-0 text-[#DDA83C]" aria-hidden="true" />
              <span>{roleSwitchError}</span>
            </div>
          )}

          {roleMenuOpen && (
            <div
              ref={roleMenuRef}
              role="menu"
              aria-label="Switch staff role"
              className="absolute bottom-full left-0 right-0 mb-1.5 min-w-[180px] bg-white rounded-[6px] overflow-hidden shadow-overlay z-20"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleRoleSwitch('owner')}
                className={`w-full px-3 py-2.5 text-left hover:bg-[#F5EFEA] transition-colors flex items-center justify-between min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2F140D]`}
              >
                <div>
                  <div className="text-sm text-[#2F140D]">Aline Laurent</div>
                  <div className="text-xs text-[#5C4640]">Owner</div>
                </div>
                {user.role === 'owner' && (
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#DDA83C] shrink-0" />
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleRoleSwitch('kitchen')}
                className={`w-full px-3 py-2.5 text-left hover:bg-[#F5EFEA] border-t border-[#E6DDD6] transition-colors flex items-center justify-between min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2F140D]`}
              >
                <div>
                  <div className="text-sm text-[#2F140D]">Made Putra</div>
                  <div className="text-xs text-[#5C4640]">Head Chocolatier</div>
                </div>
                {user.role === 'kitchen' && (
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#DDA83C] shrink-0" />
                )}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          title={compact ? 'Sign Out' : undefined}
          aria-label={compact ? 'Sign Out' : undefined}
          className={`flex items-center gap-3 rounded-[6px] text-sm text-[#F5EFEA]/85 hover:text-[#F5EFEA] hover:bg-[#513128] transition-colors min-h-[44px] ${FOCUS_RING_DARK} ${
            compact ? 'w-11 mx-auto justify-center px-0' : 'w-full px-3'
          }`}
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          {!compact && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );
  };

  return (
    <div className="admin-surface min-h-screen flex bg-canvas-muted text-[#2F140D]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[6px] focus:bg-[#2F140D] focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-[#F5EFEA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDA83C]"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside
        id="admin-desktop-sidebar"
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-150 ${collapsed ? 'w-[76px]' : 'w-60'}`}
      >
        <div className="h-full relative">
          {sidebarContent(false)}
          {/* Floating collapse control: half on the rail, half on the workspace, level with the wordmark row. Hit area stays 44px while the visible circle is 32px. */}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-controls="admin-desktop-sidebar"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`group absolute -right-[22px] top-[14px] z-10 inline-flex h-11 w-11 items-center justify-center rounded-full ${FOCUS_RING_DARK} focus-visible:ring-[#2F140D] focus-visible:ring-offset-2`}
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F5EFEA] text-[#2F140D] border border-[#E6DDD6] shadow-card transition-colors group-hover:bg-white"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Sheet Drawer */}
      <Sheet open={drawerOpen} onClose={() => setDrawerOpen(false)} label="Navigation menu">
        {sidebarContent(true, () => setDrawerOpen(false))}
      </Sheet>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 h-16 px-4 bg-[#2F140D] text-[#F5EFEA] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={(e) => {
              drawerTriggerRef.current = e.currentTarget;
              setDrawerOpen(true);
            }}
            className={`w-11 h-11 -ml-2 flex items-center justify-center rounded-[6px] hover:bg-[#513128] ${FOCUS_RING_DARK}`}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-haspopup="dialog"
          >
            <Menu className="w-5 h-5 text-[#F5EFEA]" aria-hidden="true" />
          </button>
          <Link
            to="/admin"
            className={`rounded-[6px] ${FOCUS_RING_DARK}`}
          >
            <LAWordmark variant="dark" size="sm" />
          </Link>
          <Link
            to="/"
            className={`text-sm text-[#F5EFEA] hover:bg-[#513128] px-3 py-2 rounded-[6px] min-h-[44px] inline-flex items-center ${FOCUS_RING_DARK}`}
          >
            Store
          </Link>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 px-5 py-7 sm:px-8 lg:px-12 lg:py-10 max-w-[1280px] w-full mx-auto">
          {usesCanvasCards ? (
            <Outlet />
          ) : (
            <div className="bg-white border border-[#E6DDD6] rounded-[10px] shadow-card p-5 sm:p-6 lg:p-7">
              <Outlet />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
