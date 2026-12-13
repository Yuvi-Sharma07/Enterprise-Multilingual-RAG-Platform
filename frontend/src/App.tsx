import { useState, useEffect } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import Documents from './components/Documents';
import Analytics from './components/Analytics';
import Admin from './components/Admin';
import { clearToken, getUser } from './api';
import {
  MessageSquare, FileText, BarChart3, ShieldAlert, LogOut, Sun, Moon, Sparkles
} from 'lucide-react';

const THEME_KEY = 'theme';

export default function App() {
  const [user, setUserState] = useState<any | null>(() => getUser());
  const [activeTab, setActiveTab] = useState('chat');
  // Light-first, as the design system specifies; the user's choice is remembered.
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem(THEME_KEY) === 'dark');

  useEffect(() => {
    document.body.classList.toggle('dark', darkMode);
    localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const handleLogout = () => {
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
    <div className="h-screen flex bg-canvas-soft text-ink">

      {/* Sidebar */}
      <aside className="w-60 bg-canvas border-r border-hairline flex flex-col justify-between shrink-0">
        <div>
          {/* Brand */}
          <div className="h-16 flex items-center gap-2.5 px-5 border-b border-hairline">
            <div className="w-8 h-8 rounded-md bg-primary text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-normal tracking-[-0.2px] text-ink">Antigravity RAG</div>
              <div className="micro text-ink-mute">Document intelligence</div>
            </div>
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
                    onClick={() => setActiveTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 h-9 rounded-md text-[14px] transition-colors ${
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
            className="w-full flex items-center gap-3 px-3 h-9 rounded-md text-[14px] text-ink-secondary hover:bg-canvas-soft hover:text-ink transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" strokeWidth={1.75} /> : <Moon className="w-4 h-4" strokeWidth={1.75} />}
            {darkMode ? 'Light mode' : 'Dark mode'}
          </button>

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 h-9 rounded-md text-[14px] text-danger hover:bg-danger-bg transition-colors"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main viewport */}
      <main className="flex-1 min-w-0 overflow-y-auto">
        {renderContent()}
      </main>

    </div>
  );
}
