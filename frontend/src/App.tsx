import { useState, useEffect } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import Documents from './components/Documents';
import Analytics from './components/Analytics';
import Admin from './components/Admin';
import { clearToken, getUser, DEMO } from './api';
import {
  MessageSquare, FileText, BarChart3, ShieldAlert, LogOut, Sun, Moon, Sparkles, Menu, X
} from 'lucide-react';

const THEME_KEY = 'theme';

export default function App() {
  const [user, setUserState] = useState<any | null>(() => getUser());
  const [activeTab, setActiveTab] = useState('chat');
  // Light-first, as the design system specifies; the user's choice is remembered.
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem(THEME_KEY) === 'dark');
  // Mobile (< md) navigation drawer
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('dark', darkMode);
    localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Close the drawer with Escape, and when the viewport grows past the mobile breakpoint
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setNavOpen(false);
    const mq = window.matchMedia('(min-width: 768px)');
    const onResize = () => mq.matches && setNavOpen(false);
    window.addEventListener('keydown', onKey);
    mq.addEventListener('change', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onResize);
    };
  }, [navOpen]);

  const handleLogout = () => {
    setNavOpen(false);
    clearToken();
    setUserState(null);
    setActiveTab('chat');
  };

  if (!user) {
    return <Auth onAuthSuccess={(u) => setUserState(u)} />;
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'documents':
        return <Documents />;
      case 'analytics':
        return user.role === 'admin' ? <Analytics dark={darkMode} /> : <Chat />;
      case 'admin':
        return user.role === 'admin' ? <Admin /> : <Chat />;
      default:
        return <Chat />;
    }
  };

  const navItems = [
    { id: 'chat', label: 'Chat', icon: MessageSquare, role: ['user', 'admin'] },
    { id: 'documents', label: 'Documents', icon: FileText, role: ['user', 'admin'] },
    { id: 'analytics', label: 'Telemetry', icon: BarChart3, role: ['admin'] },
    { id: 'admin', label: 'Admin', icon: ShieldAlert, role: ['admin'] }
  ];

  return (
    <div className="h-dvh flex flex-col bg-canvas-soft text-ink">
      {DEMO && (
        <div className="shrink-0 bg-navy text-white text-[13px] px-4 py-2 flex items-center justify-center gap-x-3 gap-y-1 flex-wrap text-center">
          <span>Demo with sample data, running entirely in your browser.</span>
          <a
            href="https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
          >
            View the source and full stack on GitHub
          </a>
        </div>
      )}
    <div className="flex-1 min-h-0 flex flex-col md:flex-row">

      {/* Mobile top bar */}
      <header className="md:hidden h-14 shrink-0 flex items-center gap-2 px-2 bg-canvas border-b border-hairline">
        <button
          onClick={() => setNavOpen(true)}
          className="icon-btn"
          aria-label="Open navigation"
          aria-expanded={navOpen}
          aria-controls="app-sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="w-7 h-7 rounded-md bg-primary text-white flex items-center justify-center">
          <Sparkles className="w-3.5 h-3.5" />
        </div>
        <span className="text-[15px] font-normal tracking-[-0.2px] truncate">
          {navItems.find(i => i.id === activeTab)?.label ?? 'Antigravity RAG'}
        </span>
      </header>

      {/* Backdrop behind the mobile drawer */}
      <div
        onClick={() => setNavOpen(false)}
        aria-hidden="true"
        className={`md:hidden fixed inset-0 z-40 bg-[rgba(13,37,61,0.45)] transition-opacity duration-200 ${
          navOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Sidebar: static from md up, slide-in drawer below */}
      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 left-0 z-50 w-64 shadow-2 md:shadow-none md:static md:z-auto md:w-60 md:translate-x-0 md:visible
          bg-canvas border-r border-hairline flex flex-col justify-between shrink-0
          transition-[transform,visibility] duration-200 ease-out ${
          navOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'
        }`}
      >
        <div className="min-h-0 overflow-y-auto">
          {/* Brand */}
          <div className="h-14 md:h-16 flex items-center gap-2.5 px-5 border-b border-hairline">
            <div className="w-8 h-8 rounded-md bg-primary text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="leading-tight flex-1 min-w-0">
              <div className="text-[15px] font-normal tracking-[-0.2px] text-ink">Antigravity RAG</div>
              <div className="micro text-ink-mute">Document intelligence</div>
            </div>
            <button onClick={() => setNavOpen(false)} className="icon-btn md:hidden -mr-2" aria-label="Close navigation">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="px-3 pt-4 space-y-0.5">
            {navItems
              .filter(item => item.role.includes(user.role))
              .map(item => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setNavOpen(false);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 h-10 md:h-9 rounded-md text-[14px] transition-colors ${
                      active
                        ? 'bg-primary-tint text-primary-text font-normal'
                        : 'text-ink-secondary hover:bg-canvas-soft hover:text-ink'
                    }`}
                  >
                    <item.icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    {item.label}
                  </button>
                );
              })}
          </nav>
        </div>

        {/* Account & settings */}
        <div className="p-3 border-t border-hairline space-y-1">
          <div className="px-3 py-2.5 mb-1">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[14px] font-normal text-ink truncate">{user.full_name}</div>
              <span className="tag-soft capitalize">{user.role}</span>
            </div>
            <div className="micro text-ink-mute truncate mt-0.5">{user.email}</div>
          </div>

          <button
            onClick={() => setDarkMode(!darkMode)}
            className="w-full flex items-center gap-3 px-3 h-10 md:h-9 rounded-md text-[14px] text-ink-secondary hover:bg-canvas-soft hover:text-ink transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" strokeWidth={1.75} /> : <Moon className="w-4 h-4" strokeWidth={1.75} />}
            {darkMode ? 'Light mode' : 'Dark mode'}
          </button>

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 h-10 md:h-9 rounded-md text-[14px] text-danger hover:bg-danger-bg transition-colors"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main viewport */}
      <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">
        {renderContent()}
      </main>

    </div>
    </div>
  );
}
