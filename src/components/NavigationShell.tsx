import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronDown,
  ClipboardList,
  Clock,
  Code2,
  Headphones,
  Heart,
  Home,
  Info,
  Layers,
  LayoutDashboard,
  LogOut,
  MailCheck,
  MapPin,
  Menu,
  MessageSquareWarning,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Sun,
  Tag,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { BRAND_OPTIONS, DEFAULT_FILTERS, formatInr } from '../data/samplePhones';
import type {
  CatalogFilters,
  PhoneCondition,
  PreviewRole,
  RouteId,
  ShopProfile,
  SortOption,
  ThemeMode,
  VisualTheme,
} from '../types/navigation';
import { BrandLogo } from './BrandLogo';

export interface ActiveAuthSummary {
  name: string;
  email: string;
  emailVerified: boolean;
  verifiedRole: PreviewRole;
  isGuest: boolean;
}

export type SidebarNavKey =
  | 'shop-home'
  | 'shop-new'
  | 'shop-brands'
  | 'wishlist'
  | 'cart'
  | 'reservations'
  | 'orders'
  | 'sell'
  | 'support'
  | 'about'
  | 'profile'
  | 'admin-dashboard'
  | 'admin-phones'
  | 'admin-orders'
  | 'admin-reservations'
  | 'admin-requests'
  | 'admin-returns'
  | 'admin-customers'
  | 'admin-reviews'
  | 'admin-support'
  | 'admin-reports'
  | 'admin-price-advisor'
  | 'admin-shop-profile'
  | 'admin-faqs'
  | 'admin-maintenance'
  | 'developer-panel';

interface NavItem {
  id: RouteId;
  label: string;
  icon: typeof Home;
  badge?: number;
}

interface SidebarEntry {
  key: SidebarNavKey;
  label: string;
  icon: typeof Home;
  count?: number;
  onActivate: () => void;
}

interface SidebarGroup {
  id: string;
  heading: string;
  items: SidebarEntry[];
}

export const USER_HEADER_NAV: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'sell', label: 'Sell', icon: Tag },
  { id: 'about', label: 'About', icon: Info },
  { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: 0 },
];

export const USER_MENU_NAV: NavItem[] = [
  { id: 'wishlist', label: 'Wishlist', icon: Heart },
  { id: 'orders', label: 'Orders & Reservations', icon: Package },
  { id: 'support', label: 'Support (24x7)', icon: Headphones },
  { id: 'profile', label: 'Profile & Privacy', icon: User },
];

export const ADMIN_NAV: NavItem[] = [
  { id: 'admin-dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'admin-phones', label: 'Inventory', icon: Smartphone },
  { id: 'admin-orders', label: 'Orders', icon: Package },
  { id: 'admin-reservations', label: 'Reservations', icon: Clock },
  { id: 'admin-requests', label: 'Seller Requests', icon: ClipboardList },
  { id: 'admin-returns', label: 'Returns & Refunds', icon: RotateCcw },
  { id: 'admin-customers', label: 'Customers', icon: Users },
  { id: 'admin-reviews', label: 'Reviews', icon: MessageSquareWarning },
  { id: 'admin-support', label: 'Support', icon: Headphones },
  { id: 'admin-reports', label: 'Sales Insights', icon: BarChart3 },
  { id: 'admin-price-advisor', label: 'Price Advisor', icon: Sparkles },
  { id: 'admin-shop-profile', label: 'Shop Profile', icon: Store },
  { id: 'admin-maintenance', label: 'Maintenance', icon: Wrench },
];

const CONDITIONS: PhoneCondition[] = ['Excellent', 'Very good', 'Good', 'Fair'];
const SIDEBAR_COLLAPSE_KEY = 'gsm_sidebar_collapsed_v1';

const ROUTE_PAGE_TITLES: Record<RouteId, string> = {
  login: 'Sign in',
  home: 'Shop phones',
  detail: 'Phone details',
  sell: 'Sell your phone',
  about: 'About GetSetMobiles',
  cart: 'My cart',
  wishlist: 'Wishlist',
  orders: 'Orders & reservations',
  support: '24x7 support',
  profile: 'Profile & Privacy',
  checkout: 'Secure checkout',
  'payment-success': 'Payment status',
  bill: 'Bill & receipt',
  'admin-dashboard': 'Admin Home',
  'admin-phones': 'Inventory',
  'admin-orders': 'Orders',
  'admin-reservations': 'Reservations',
  'admin-requests': 'Seller Requests',
  'admin-returns': 'Returns & Refunds',
  'admin-customers': 'Customers',
  'admin-reviews': 'Reviews',
  'admin-support': 'Support & FAQs',
  'admin-reports': 'Sales Insights',
  'admin-price-advisor': 'Price Advisor',
  'admin-shop-profile': 'Shop Profile',
  'admin-faqs': 'Mobii FAQs & Pinecone',
  'admin-maintenance': 'Maintenance',
  'developer-panel': 'Developer workspace',
};

interface NavigationShellProps {
  route: RouteId;
  activeSidebarKey: SidebarNavKey;
  canGoBack: boolean;
  previousPageLabel?: string;
  onBack: () => void;
  onNavigate: (route: RouteId) => void;
  onSelectShopSection: (section: 'top' | 'new' | 'brands') => void;
  onSelectOrdersTab: (tab: 'orders' | 'reservations') => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  visualTheme: VisualTheme;
  onChangeVisualTheme: (next: VisualTheme) => void;
  role: PreviewRole;
  onChangeRole: (role: PreviewRole) => void;
  menuOpen: boolean;
  onToggleMenu: (open: boolean) => void;
  onReplayWelcome: () => void;
  onOpenLogin: () => void;
  onOpenCartDrawer?: () => void;
  cartCount: number;
  wishlistCount: number;
  reservationsCount: number;
  ordersCount: number;
  maintenanceActive?: boolean;
  authUser: ActiveAuthSummary | null;
  onSignOut: () => void;
  onResendVerification: () => void;
  filters: CatalogFilters;
  onChangeFilters: (next: CatalogFilters) => void;
  brandOptions?: string[];
  onSearchSubmit?: () => void;
  shopProfile?: ShopProfile | null;
  children: React.ReactNode;
}

export function NavigationShell({
  route,
  activeSidebarKey,
  canGoBack,
  previousPageLabel,
  onBack,
  onNavigate,
  onSelectShopSection,
  onSelectOrdersTab,
  theme,
  onToggleTheme,
  visualTheme,
  onChangeVisualTheme,
  role,
  onChangeRole,
  menuOpen,
  onToggleMenu,
  onReplayWelcome,
  onOpenLogin,
  onOpenCartDrawer,
  cartCount,
  wishlistCount,
  reservationsCount,
  ordersCount,
  maintenanceActive = false,
  authUser,
  onSignOut,
  onResendVerification,
  filters,
  onChangeFilters,
  brandOptions = BRAND_OPTIONS,
  onSearchSubmit,
  shopProfile,
  children,
}: NavigationShellProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const filterWrapRef = useRef<HTMLDivElement>(null);

  const [filterOpen, setFilterOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<CatalogFilters>(filters);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setDraftFilters(filters);
  }, [filters]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggleMenu(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [menuOpen, onToggleMenu]);

  useEffect(() => {
    if (!filterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [filterOpen]);

  const isUserMaintenance = role === 'user' && maintenanceActive;
  const showUserSearchAndFilters = role === 'user' && !isUserMaintenance;
  const verifiedIsAdmin = authUser?.verifiedRole === 'admin';
  const verifiedIsDeveloper = authUser?.verifiedRole === 'developer';

  const activeFilterCount = [
    filters.brand !== '',
    filters.minRamGb > 0,
    filters.minStorageGb > 0,
    filters.maxAgeMonths > 0,
    filters.condition !== '',
    Boolean(filters.minPriceInr && filters.minPriceInr > 0),
    Boolean(filters.priceBand),
    filters.maxPriceInr < 150000,
    filters.sort !== 'new',
  ].filter(Boolean).length;

  const headerNav: NavItem[] =
    role === 'admin' && verifiedIsAdmin
      ? ADMIN_NAV.slice(0, 4)
      : role === 'developer' && verifiedIsDeveloper
        ? [{ id: 'developer-panel', label: 'Developer panel', icon: Code2 }]
        : isUserMaintenance
          ? []
          : USER_HEADER_NAV.map((item) =>
              item.id === 'cart' ? { ...item, badge: cartCount } : item,
            );

  const logoRoute: RouteId =
    role === 'admin' && verifiedIsAdmin
      ? 'admin-dashboard'
      : role === 'developer' && verifiedIsDeveloper
        ? 'developer-panel'
        : 'home';

  const closeAfterSelect = (fn: () => void) => {
    fn();
    onToggleMenu(false);
  };

  const handleNavClick = (id: RouteId) => {
    closeAfterSelect(() => onNavigate(id));
  };

  // Build neatly grouped sidebar sections tailored strictly to verified role
  const sidebarGroups: SidebarGroup[] = [];

  if (!isUserMaintenance && role === 'user') {
    sidebarGroups.push(
      {
        id: 'shop',
        heading: 'Shop',
        items: [
          {
            key: 'shop-home',
            label: 'Home',
            icon: Home,
            onActivate: () => closeAfterSelect(() => onSelectShopSection('top')),
          },
          {
            key: 'shop-new',
            label: 'New arrivals',
            icon: Sparkles,
            onActivate: () => closeAfterSelect(() => onSelectShopSection('new')),
          },
          {
            key: 'shop-brands',
            label: 'Brands',
            icon: Layers,
            onActivate: () => closeAfterSelect(() => onSelectShopSection('brands')),
          },
        ],
      },
      {
        id: 'activity',
        heading: 'My activity',
        items: [
          {
            key: 'wishlist',
            label: 'Wishlist',
            icon: Heart,
            count: wishlistCount,
            onActivate: () => handleNavClick('wishlist'),
          },
          {
            key: 'cart',
            label: 'Cart',
            icon: ShoppingCart,
            count: cartCount,
            onActivate: () =>
              closeAfterSelect(() => {
                if (onOpenCartDrawer) onOpenCartDrawer();
                else onNavigate('cart');
              }),
          },
          {
            key: 'reservations',
            label: 'Reservations',
            icon: Clock,
            count: reservationsCount,
            onActivate: () => closeAfterSelect(() => onSelectOrdersTab('reservations')),
          },
          {
            key: 'orders',
            label: 'Orders',
            icon: Package,
            count: ordersCount,
            onActivate: () => closeAfterSelect(() => onSelectOrdersTab('orders')),
          },
        ],
      },
      {
        id: 'sell',
        heading: 'Sell',
        items: [
          {
            key: 'sell',
            label: 'Sell your phone',
            icon: Tag,
            onActivate: () => handleNavClick('sell'),
          },
        ],
      },
      {
        id: 'help',
        heading: 'Help',
        items: [
          {
            key: 'support',
            label: 'Support (24x7)',
            icon: Headphones,
            onActivate: () => handleNavClick('support'),
          },
          {
            key: 'about',
            label: 'About',
            icon: Info,
            onActivate: () => handleNavClick('about'),
          },
        ],
      },
    );
  }

  if (verifiedIsAdmin && role === 'admin') {
    sidebarGroups.push({
      id: 'admin',
      heading: 'Admin Workspace',
      items: ADMIN_NAV.map((item) => ({
        key: item.id as SidebarNavKey,
        label: item.label,
        icon: item.icon,
        onActivate: () => {
          onChangeRole('admin');
          handleNavClick(item.id);
        },
      })),
    });
  }

  if (verifiedIsDeveloper && role === 'developer') {
    sidebarGroups.push({
      id: 'developer',
      heading: 'Developer',
      items: [
        {
          key: 'developer-panel',
          label: 'Developer panel',
          icon: Code2,
          onActivate: () => handleNavClick('developer-panel'),
        },
      ],
    });
  }

  const handleQueryChange = (value: string) => {
    onChangeFilters({ ...filters, query: value });
    if (route !== 'home' && value.trim()) {
      onNavigate('home');
    }
  };

  const handleApplyFilters = () => {
    onChangeFilters({ ...draftFilters, query: filters.query });
    setFilterOpen(false);
    if (route !== 'home') {
      onNavigate('home');
    }
    onSearchSubmit?.();
  };

  const handleClearFilters = () => {
    const reset = { ...DEFAULT_FILTERS, query: '' };
    setDraftFilters(reset);
    onChangeFilters(reset);
    setFilterOpen(false);
  };

  const renderSidebarNavContent = (isCompactDesktop: boolean) => (
    <div className="flex h-full flex-col">
      {isUserMaintenance ? (
        <div className="gsm-info-box space-y-2 border-amber-500/40 bg-amber-500/15 p-3.5 text-xs">
          <p className="font-bold">Maintenance active</p>
          {!isCompactDesktop && (
            <p className="text-[var(--gsm-ink-muted)]">
              Shopping pages are paused temporarily while updates run.
            </p>
          )}
        </div>
      ) : (
        <nav aria-label="Sidebar navigation" className="flex-1 space-y-4 overflow-y-auto pr-0.5">
          {sidebarGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              {!isCompactDesktop && (
                <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--gsm-sidebar-muted)]">
                  {group.heading}
                </p>
              )}
              <div className="grid gap-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeSidebarKey === item.key;
                  const badgeText =
                    typeof item.count === 'number' && item.count > 0 ? ` (${item.count})` : '';
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={item.onActivate}
                      title={isCompactDesktop ? `${item.label}${badgeText}` : undefined}
                      aria-label={isCompactDesktop ? `${item.label}${badgeText}` : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`group flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold transition-all duration-150 active:scale-[0.98] ${
                        isCompactDesktop ? 'justify-center' : 'justify-between'
                      } ${
                        active
                          ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)] shadow-sm'
                          : 'text-[var(--gsm-sidebar-ink)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-accent-text)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110" aria-hidden="true" />
                        {!isCompactDesktop && <span className="truncate">{item.label}</span>}
                      </span>
                      {!isCompactDesktop && typeof item.count === 'number' && (
                        <span
                          className={`font-mono shrink-0 text-xs tabular-nums ${
                            active ? 'opacity-90' : 'text-[var(--gsm-sidebar-muted)]'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      )}

      {/* Sidebar Account + Actions */}
      <div className="mt-4 grid gap-2 border-t border-[var(--gsm-sidebar-border)] pt-3">
        {authUser && !authUser.isGuest && (
          <button
            type="button"
            onClick={() => handleNavClick('profile')}
            title={isCompactDesktop ? `Profile (${authUser.name})` : undefined}
            aria-current={activeSidebarKey === 'profile' ? 'page' : undefined}
            className={`gsm-info-box flex w-full items-center gap-2.5 p-2.5 text-left text-xs ${
              isCompactDesktop ? 'justify-center' : ''
            } ${
              activeSidebarKey === 'profile'
                ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)]'
                : ''
            }`}
          >
            <User className="h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
            {!isCompactDesktop && (
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-[var(--gsm-ink)]">
                  {authUser.name}
                </span>
                <span className="block truncate text-[11px] text-[var(--gsm-ink-muted)]">
                  Profile · {authUser.verifiedRole}
                </span>
              </span>
            )}
          </button>
        )}

        {authUser && !authUser.isGuest ? (
          <button
            type="button"
            onClick={() => closeAfterSelect(onSignOut)}
            title={isCompactDesktop ? 'Log out' : undefined}
            className={`gsm-btn gsm-btn-outline min-h-[42px] w-full text-sm ${
              isCompactDesktop ? 'px-0' : 'px-3'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!isCompactDesktop && <span>Log out</span>}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => closeAfterSelect(onOpenLogin)}
            title={isCompactDesktop ? 'Sign in / Register' : undefined}
            className={`gsm-btn gsm-btn-primary min-h-[42px] w-full text-sm ${
              isCompactDesktop ? 'px-0' : 'px-3'
            }`}
          >
            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!isCompactDesktop && <span>Sign in / Register</span>}
          </button>
        )}
      </div>
    </div>
  );

  const currentTitle =
    route === 'orders'
      ? activeSidebarKey === 'reservations'
        ? 'Reservations'
        : 'Orders'
      : ROUTE_PAGE_TITLES[route] ?? 'GetSetMobiles';

  return (
    <div data-role={role} className="flex min-h-screen w-full flex-col overflow-x-clip">
      {/* Top sticky solid header */}
      <header className="gsm-chrome-solid sticky top-0 z-40 w-full border-b text-white">
        <div className="flex h-16 w-full items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5">
          {/* Zone 1: Menu button (mobile/tablet drawer + desktop collapse shortcut) & Brand logo */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onToggleMenu(!menuOpen)}
              aria-label="Open side menu"
              aria-expanded={menuOpen}
              aria-controls="gsm-side-menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white transition-transform duration-150 hover:bg-white/20 active:scale-95 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <a
              href={`#${logoRoute}`}
              onClick={(e) => {
                e.preventDefault();
                if (logoRoute === 'home') {
                  closeAfterSelect(() => onSelectShopSection('top'));
                } else {
                  handleNavClick(logoRoute);
                }
              }}
              className="shrink-0 rounded-lg py-1 focus-visible:outline-amber-300"
            >
              <BrandLogo surface="dark" size="md" />
            </a>
          </div>

          {/* Zone 2: Search + Single Filters Dropdown */}
          {showUserSearchAndFilters && (
            <div ref={filterWrapRef} className="relative flex min-w-0 flex-1 items-center gap-2 max-w-xl">
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (route !== 'home') onNavigate('home');
                  onSearchSubmit?.();
                }}
                className="relative hidden min-w-0 flex-1 md:block"
              >
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/65"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filters.query}
                  onChange={(e) => handleQueryChange(e.target.value)}
                  placeholder="Search phones, brands, RAM, storage..."
                  aria-label="Search mobiles"
                  className="min-h-[40px] w-full rounded-xl border border-white/20 bg-white/10 pl-9 pr-8 text-sm text-white placeholder:text-white/65 focus:border-[#ffc857] focus:bg-slate-900/75 focus:outline-none"
                />
                {filters.query && (
                  <button
                    type="button"
                    onClick={() => handleQueryChange('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </form>

              <button
                type="button"
                aria-expanded={filterOpen}
                aria-controls="gsm-header-filters-panel"
                onClick={() => setFilterOpen((prev) => !prev)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                  filterOpen || activeFilterCount > 0
                    ? 'border-[#ffc857] bg-[#ffc857] text-[#1f1209]'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    filterOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {filterOpen && (
                <section
                  id="gsm-header-filters-panel"
                  aria-label="Filter and sort phones"
                  className="gsm-solid-panel fixed inset-x-3 top-28 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border p-4 text-[var(--gsm-ink)] shadow-2xl md:absolute md:inset-x-auto md:right-0 md:top-12 md:w-[440px]"
                >
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--gsm-border)] pb-2.5">
                    <h2 className="text-sm font-bold text-[var(--gsm-ink)]">Filter &amp; Sort</h2>
                    <button
                      type="button"
                      onClick={() => setFilterOpen(false)}
                      aria-label="Close filters dropdown"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--gsm-ink-muted)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-ink)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-xs">
                      <span className="font-semibold text-[var(--gsm-ink)]">Sort by</span>
                      <select
                        value={draftFilters.sort}
                        onChange={(e) =>
                          setDraftFilters((p) => ({ ...p, sort: e.target.value as SortOption }))
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value="new">Newest first</option>
                        <option value="old">Oldest first</option>
                        <option value="low">Price: low to high</option>
                        <option value="high">Price: high to low</option>
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-[var(--gsm-ink)]">Brand</span>
                      <select
                        value={draftFilters.brand}
                        onChange={(e) =>
                          setDraftFilters((p) => ({ ...p, brand: e.target.value }))
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value="">All brands</option>
                        {brandOptions.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-[var(--gsm-ink)]">Age</span>
                      <select
                        value={draftFilters.maxAgeMonths}
                        onChange={(e) =>
                          setDraftFilters((p) => ({ ...p, maxAgeMonths: Number(e.target.value) }))
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value={0}>Any age</option>
                        <option value={6}>Up to 6 months</option>
                        <option value={12}>Up to 1 year</option>
                        <option value={24}>Up to 2 years</option>
                        <option value={36}>Up to 3 years</option>
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-[var(--gsm-ink)]">Condition</span>
                      <select
                        value={draftFilters.condition}
                        onChange={(e) =>
                          setDraftFilters((p) => ({
                            ...p,
                            condition: e.target.value as '' | PhoneCondition,
                          }))
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value="">Any condition</option>
                        {CONDITIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-[var(--gsm-ink)]">RAM</span>
                      <select
                        value={draftFilters.minRamGb}
                        onChange={(e) =>
                          setDraftFilters((p) => ({ ...p, minRamGb: Number(e.target.value) }))
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value={0}>Any RAM</option>
                        <option value={4}>4 GB+</option>
                        <option value={6}>6 GB+</option>
                        <option value={8}>8 GB+</option>
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-[var(--gsm-ink)]">Storage</span>
                      <select
                        value={draftFilters.minStorageGb}
                        onChange={(e) =>
                          setDraftFilters((p) => ({ ...p, minStorageGb: Number(e.target.value) }))
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value={0}>Any storage</option>
                        <option value={64}>64 GB+</option>
                        <option value={128}>128 GB+</option>
                        <option value={256}>256 GB+</option>
                      </select>
                    </label>
                  </div>

                  <label className="mt-3 block text-xs">
                    <span className="flex items-center justify-between font-semibold text-[var(--gsm-ink)]">
                      <span>Max price</span>
                      <span className="font-mono tabular-nums text-[var(--gsm-accent-text)]">
                        {formatInr(draftFilters.maxPriceInr)}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={10000}
                      max={150000}
                      step={2000}
                      value={draftFilters.maxPriceInr}
                      onChange={(e) =>
                        setDraftFilters((p) => ({
                          ...p,
                          priceBand: undefined,
                          maxPriceInr: Number(e.target.value),
                        }))
                      }
                      aria-label="Maximum price in rupees"
                      className="mt-2 w-full accent-[var(--gsm-accent)]"
                    />
                  </label>

                  <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--gsm-border)] pt-3">
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="gsm-btn gsm-btn-outline min-h-[40px] px-4 text-xs"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyFilters}
                      className="gsm-btn gsm-btn-primary min-h-[40px] px-5 text-xs"
                    >
                      Apply
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Zone 3: Primary Header Links + Theme Toggle */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              {headerNav.map((item) => {
                const active = route === item.id;
                const labelText =
                  item.id === 'cart' ? `${item.label} (${item.badge ?? 0})` : item.label;
                return (
                  <button
                    key={item.id}
                    id={item.id === 'cart' ? 'gsm-header-cart-btn' : undefined}
                    type="button"
                    onClick={() => {
                      if (item.id === 'home') {
                        closeAfterSelect(() => onSelectShopSection('top'));
                      } else if (item.id === 'cart' && onOpenCartDrawer) {
                        closeAfterSelect(onOpenCartDrawer);
                      } else {
                        handleNavClick(item.id);
                      }
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                        : 'text-slate-100 hover:bg-white/12'
                    }`}
                  >
                    {labelText}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/80 bg-[#ffc857] px-3 text-xs font-bold text-[#1f1209] transition-transform duration-150 hover:bg-[#ffd985] active:scale-95 sm:text-sm"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">Dark</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile compact search bar row cleanly under header bar (below 768px only) */}
        {showUserSearchAndFilters && (
          <div className="border-t border-white/15 bg-black/20 px-3 py-2 md:hidden">
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (route !== 'home') onNavigate('home');
                onSearchSubmit?.();
              }}
              className="relative"
            >
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/65"
                aria-hidden="true"
              />
              <input
                type="search"
                value={filters.query}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder="Search phones, brands, specs..."
                aria-label="Search mobiles on mobile"
                className="min-h-[38px] w-full rounded-xl border border-white/20 bg-white/10 pl-9 pr-8 text-xs text-white placeholder:text-white/65 focus:border-[#ffc857] focus:outline-none"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => handleQueryChange('')}
                  aria-label="Clear mobile search"
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white/75 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </form>
          </div>
        )}
      </header>

      {/* Mobile & tablet slide-over backdrop */}
      {menuOpen && (
        <div
          aria-hidden="true"
          onClick={() => onToggleMenu(false)}
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Slide-over solid sidebar drawer for phones & tablets (< 1024px) */}
      <aside
        id="gsm-side-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        className={`gsm-sidebar-solid fixed inset-y-0 left-0 z-50 flex w-[min(308px,86vw)] flex-col border-r p-4 transition-transform duration-200 lg:hidden ${
          menuOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--gsm-sidebar-border)] pb-3">
          <BrandLogo surface={theme === 'dark' ? 'dark' : 'light'} size="sm" />
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => onToggleMenu(false)}
            aria-label="Close side menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--gsm-sidebar-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-sidebar-ink)] transition-transform duration-150 hover:border-[var(--gsm-accent)] active:scale-95"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">{renderSidebarNavContent(false)}</div>
      </aside>

      {/* Main layout frame: full width with compact side padding */}
      <div className="flex w-full flex-1 items-start gap-4 px-3 py-4 pb-24 sm:px-5 sm:py-6 md:pb-10">
        {/* Desktop persistent collapsible solid sidebar (lg+) */}
        <aside
          aria-label="Workspace sidebar"
          className={`gsm-sidebar-solid sticky top-20 hidden shrink-0 flex-col rounded-2xl border p-3 transition-[width] duration-200 lg:flex lg:h-[calc(100vh-6rem)] ${
            sidebarCollapsed ? 'w-[76px]' : 'w-64'
          }`}
        >
          <div
            className={`mb-3 flex items-center border-b border-[var(--gsm-sidebar-border)] pb-2.5 ${
              sidebarCollapsed ? 'justify-center' : 'justify-between px-1'
            }`}
          >
            {!sidebarCollapsed && (
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--gsm-sidebar-muted)]">
                Menu
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!sidebarCollapsed}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--gsm-sidebar-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-sidebar-ink)] transition-colors hover:border-[var(--gsm-accent)]"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {renderSidebarNavContent(sidebarCollapsed)}
          </div>
        </aside>

        {/* Primary content area */}
        <main className="min-w-0 flex-1 space-y-5">
          {/* Universal Back Button bar present on EVERY page */}
          <div className="gsm-no-print gsm-info-box flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={onBack}
              aria-label={
                canGoBack && previousPageLabel
                  ? `Back to ${previousPageLabel}`
                  : 'Back to Home'
              }
              className="gsm-btn gsm-btn-outline min-h-[38px] px-3 py-1.5 text-xs sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Back</span>
            </button>

            <p className="truncate px-1 text-xs font-medium text-[var(--gsm-ink-muted)] sm:text-sm">
              <span className="font-semibold text-[var(--gsm-ink)]">{currentTitle}</span>
              {canGoBack && previousPageLabel ? ` · From ${previousPageLabel}` : ''}
            </p>
          </div>

          {authUser && !authUser.isGuest && !authUser.emailVerified && (
            <div
              role="status"
              className="gsm-info-box flex flex-col gap-3 border-amber-500/45 bg-amber-500/15 p-4 text-sm text-[var(--gsm-ink)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <MailCheck
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#92400e] dark:text-amber-300"
                  aria-hidden="true"
                />
                <p>
                  Verify your email address (<strong>{authUser.email}</strong>) to unlock sell
                  submissions, return requests, and support tickets.
                </p>
              </div>
              <button
                type="button"
                onClick={onResendVerification}
                className="gsm-btn gsm-btn-secondary shrink-0 text-xs sm:text-sm"
              >
                Resend email
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      {/* Solid Footer */}
      <footer className="gsm-chrome-solid w-full border-t pb-24 text-slate-200 md:pb-8">
        <div className="flex w-full flex-col gap-5 px-3 py-7 sm:px-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <BrandLogo surface="dark" size="sm" />
              <p className="mt-2 max-w-2xl text-sm text-slate-200">
                {shopProfile?.shopName ? `${shopProfile.shopName} · ${shopProfile.fullAddress}` : 'Verified pre-owned smartphones & test-mode storefront.'}
              </p>
              {shopProfile?.hours && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>{shopProfile.phone} · {shopProfile.hours}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-amber-300" aria-hidden="true" />
                {authUser && !authUser.isGuest
                  ? `Verified role: ${authUser.verifiedRole}`
                  : 'Guest browsing'}
              </span>

              {verifiedIsAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const next: PreviewRole = role === 'admin' ? 'user' : 'admin';
                    onChangeRole(next);
                    onNavigate(next === 'admin' ? 'admin-dashboard' : 'home');
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-[#eba278]/50 bg-[#9c4221] px-3 text-xs font-semibold text-white hover:bg-[#7c3318]"
                >
                  {role === 'admin' ? 'Inspect user view' : 'Back to admin'}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-5 text-xs text-slate-300">
            <span>
              Admin and developer access are verified from server-only Firebase role records.
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onChangeVisualTheme(visualTheme === 'glass' ? 'legacy' : 'glass')
                }
                className="min-h-[44px] underline underline-offset-4 hover:text-white"
              >
                {visualTheme === 'glass'
                  ? 'Go back to previous theme'
                  : 'Use Glass UI theme'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => handleNavClick('about')}
                className="min-h-[44px] underline underline-offset-4 hover:text-white"
              >
                About
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => handleNavClick('support')}
                className="min-h-[44px] underline underline-offset-4 hover:text-white"
              >
                Contact support
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onReplayWelcome}
                className="min-h-[44px] underline underline-offset-4 hover:text-white"
              >
                Replay welcome
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile bottom solid navigation bar */}
      {headerNav.length > 1 && (
        <nav
          aria-label="Mobile navigation"
          className="gsm-chrome-solid fixed inset-x-0 bottom-0 z-30 border-t px-2 pb-[env(safe-area-inset-bottom)] pt-1 text-white md:hidden"
        >
          <div className="grid grid-cols-4 gap-1">
            {headerNav.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              const displayLabel =
                item.id === 'cart' && (item.badge ?? 0) > 0
                  ? `${item.label} ${item.badge}`
                  : item.label;
              return (
                <button
                  key={item.id}
                  id={item.id === 'cart' ? 'gsm-mobile-cart-btn' : undefined}
                  type="button"
                  onClick={() => {
                    if (item.id === 'home') {
                      closeAfterSelect(() => onSelectShopSection('top'));
                    } else if (item.id === 'cart' && onOpenCartDrawer) {
                      closeAfterSelect(onOpenCartDrawer);
                    } else {
                      handleNavClick(item.id);
                    }
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold transition-colors duration-150 active:scale-95 ${
                    active
                      ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                      : 'text-slate-100 hover:bg-white/12'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{displayLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
