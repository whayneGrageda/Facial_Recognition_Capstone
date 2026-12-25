import { ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import Brand from './BrandMark';
import ThemeToggle from './ThemeToggle';
import './DashboardLayout.css';

interface NavItem {
  path: string;
  label: string;
  icon: ReactNode;
  section?: string;
}

interface DashboardLayoutProps {
  children: ReactNode;
  navItems: NavItem[];
  title: string;
}

const SECTION_LABELS: Record<string, string> = {
  MAIN: 'Workspace',
  GROUPS: 'People',
  METADATA: 'Academic setup',
  ADMIN: 'Administration',
};

const SIDEBAR_STORAGE_KEY = 'facetrack-sidebar-collapsed';

const getInitials = (name?: string) => {
  if (!name) return 'FT';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
};

const DashboardLayout = ({ children, navItems, title }: DashboardLayoutProps) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1024px)').matches : false
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const collapsed = isCollapsed && !isMobile;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  // Keep the mobile flag in sync with the viewport.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1024px)');
    const handleChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(query.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Persist the desktop sidebar state.
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Storage can be unavailable in private mode.
    }
  }, [isCollapsed]);

  // Close transient navigation on route change.
  useEffect(() => {
    setMobileOpen(false);
    setIsProfileOpen(false);
  }, [location.pathname]);

  // Lock body scroll while the mobile navigation is open.
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  // Profile menu: click outside and Escape.
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileOpen(false);
        setMobileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Sidebar keyboard shortcut: Ctrl or Cmd + B.
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'b') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      event.preventDefault();
      if (window.matchMedia('(max-width: 1024px)').matches) {
        setMobileOpen((open) => !open);
      } else {
        setIsCollapsed((value) => !value);
      }
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  // Group nav items by section while keeping their order.
  const sections: { name: string; items: NavItem[] }[] = [];
  navItems.forEach((item) => {
    const sectionName = item.section || '';
    const existing = sections.find((section) => section.name === sectionName);
    if (existing) {
      existing.items.push(item);
    } else {
      sections.push({ name: sectionName, items: [item] });
    }
  });

  const activeItem = navItems
    .filter((item) => location.pathname === item.path)
    .sort((a, b) => b.path.length - a.path.length)[0];

  const portalLabel = (() => {
    if (user?.role === 'admin') return 'Admin workspace';
    if (user?.role === 'moderator') return 'Moderator workspace';
    if (user?.userType === 'faculty') return 'Faculty workspace';
    return 'Student workspace';
  })();

  const roleLabel = (() => {
    if (user?.role === 'admin') return 'Administrator';
    if (user?.role === 'moderator') return 'Moderator';
    if (user?.userType === 'faculty') return 'Faculty';
    return 'Student';
  })();

  const homePath =
    user?.role === 'admin'
      ? '/admin'
      : user?.role === 'moderator'
        ? '/moderator'
        : '/user/dashboard';

  const settingsPath =
    user?.role === 'student' || user?.role === 'faculty' ? '/user/settings' : null;

  return (
    <div
      className={`dashboard-layout ${collapsed ? 'is-collapsed' : ''} ${
        mobileOpen ? 'is-mobile-nav-open' : ''
      }`}
    >
      <aside
        id="app-sidebar"
        className={`dashboard-sidebar ${mobileOpen ? 'is-mobile-open' : ''}`}
        aria-label="Workspace navigation"
      >
        <div className="sidebar-header">
          <Brand
            to={homePath}
            subtitle={portalLabel}
            compact={collapsed}
            className="sidebar-brand"
          />
          {!isMobile && (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={() => setIsCollapsed((value) => !value)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`}
            >
              {collapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => (
            <div key={section.name || 'default'} className="nav-section">
              {section.name && (
                <div className="nav-section-title">
                  {SECTION_LABELS[section.name] || section.name}
                </div>
              )}
              {section.items.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                  >
                    <span className="nav-icon">{item.icon}</span>
                    <span className="nav-label">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="sidebar-user-avatar">{getInitials(user?.name)}</span>
            <div className="sidebar-user-info">
              <strong>{user?.name || 'FaceTrack user'}</strong>
              <span>
                <i />
                {roleLabel} · Online
              </span>
            </div>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-icon-btn topbar-mobile-trigger"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              aria-controls="app-sidebar"
              aria-expanded={mobileOpen}
            >
              <Menu size={19} />
            </button>

            <nav className="topbar-breadcrumb" aria-label="Breadcrumb">
              <span className="topbar-crumb-root">{title}</span>
              <ChevronRight size={14} aria-hidden="true" />
              <span className="topbar-crumb-current">{activeItem?.label || 'Dashboard'}</span>
            </nav>
          </div>

          <div className="topbar-right">
            <span className="topbar-date">
              <CalendarDays size={15} />
              {today}
            </span>
            <ThemeToggle />

            <div className="profile-dropdown" ref={dropdownRef}>
              <button
                type="button"
                className="profile-button"
                onClick={() => setIsProfileOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={isProfileOpen}
              >
                <span className="profile-avatar">{getInitials(user?.name)}</span>
                <span className="profile-meta">
                  <span className="profile-name">{user?.name || 'User'}</span>
                  <span className="profile-role">{roleLabel}</span>
                </span>
                <ChevronDown size={15} className={`chevron ${isProfileOpen ? 'open' : ''}`} />
              </button>

              {isProfileOpen && (
                <div className="profile-dropdown-menu" role="menu">
                  <div className="profile-card">
                    <span className="profile-avatar">{getInitials(user?.name)}</span>
                    <div>
                      <strong>{user?.name || 'FaceTrack user'}</strong>
                      <span>{user?.email || 'Signed in'}</span>
                    </div>
                  </div>

                  {settingsPath && (
                    <>
                      <Link
                        to={settingsPath}
                        className="dropdown-item"
                        role="menuitem"
                        onClick={() => setIsProfileOpen(false)}
                      >
                        <Settings size={16} />
                        <span>Account settings</span>
                      </Link>
                      <div className="dropdown-divider" />
                    </>
                  )}

                  <button
                    type="button"
                    className="dropdown-item logout"
                    onClick={handleLogout}
                    role="menuitem"
                  >
                    <LogOut size={16} />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="dashboard-content">{children}</main>
      </div>
    </div>
  );
};

export default DashboardLayout;
