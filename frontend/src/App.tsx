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

export default function App() {
  const [user, setUserState] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState('chat');
  const [darkMode, setDarkMode] = useState(true);

  useEffect(() => {
    const cachedUser = getUser();
    if (cachedUser) {
      setUserState(cachedUser);
    }
    
    // Apply dark mode by default
    if (darkMode) {
      document.body.classList.add('dark');
    } else {
      document.body.classList.remove('dark');
    }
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
        return user.role === 'admin' ? <Analytics /> : <Chat />;
      case 'admin':
        return user.role === 'admin' ? <Admin /> : <Chat />;
      default:
        return <Chat />;
    }
  };

  const navItems = [
    { id: 'chat', label: 'RAG Chat Workspace', icon: MessageSquare, role: ['user', 'admin'] },
    { id: 'documents', label: 'Document Library', icon: FileText, role: ['user', 'admin'] },
    { id: 'analytics', label: 'System Telemetry', icon: BarChart3, role: ['admin'] },
    { id: 'admin', label: 'Admin Center', icon: ShieldAlert, role: ['admin'] }
  ];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      
      {/* Sidebar navigation panel */}
      <aside className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between shrink-0">
        
        <div>
          {/* Brand header */}
          <div className="h-16 flex items-center gap-2.5 px-6 border-b border-slate-100 dark:border-slate-800">
            <div className="p-1.5 bg-blue-600 rounded-lg text-white">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-slate-850 dark:text-slate-100">Antigravity RAG</h1>
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">Enterprise Platform</span>
            </div>
          </div>

          {/* User profile capsule */}
          <div className="p-4 mx-4 my-4 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800/80 rounded-xl">
            <div className="text-xs font-bold text-slate-850 dark:text-slate-100 truncate">{user.full_name}</div>
            <div className="text-[10px] text-slate-400 truncate mt-0.5">{user.email}</div>
            <span className="inline-block mt-2 px-2 py-0.5 text-[8px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-500 rounded border border-blue-500/20">
              {user.role}
            </span>
          </div>

          {/* Navigation links */}
          <nav className="px-3 space-y-1">
            {navItems
              .filter(item => item.role.includes(user.role))
              .map(item => (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold tracking-wide transition-all ${
                    activeTab === item.id
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/10'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              ))}
          </nav>
        </div>

        {/* Footer controls */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {/* Light/Dark toggle */}
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all"
          >
            {darkMode ? (
              <>
                <Sun className="w-4 h-4" />
                <span>Light Workspace</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4" />
                <span>Dark Workspace</span>
              </>
            )}
          </button>

          {/* Sign Out */}
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold text-red-500 hover:bg-red-500/5 transition-all"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

      </aside>

      {/* Main content display viewport */}
      <main className="flex-1 overflow-y-auto">
        {renderContent()}
      </main>

    </div>
  );
}
