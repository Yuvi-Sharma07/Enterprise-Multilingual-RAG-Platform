import React, { useState } from 'react';
import { api, setToken, setUser, DEMO } from '../api';
import { AlertCircle, ArrowRight, Sparkles, Languages, ShieldCheck, Search } from 'lucide-react';

interface AuthProps {
  onAuthSuccess: (user: any) => void;
}

/**
 * Atmospheric gradient mesh: blurred organic blobs washed horizontally across
 * the top of the page (cream -> sherbet -> lavender -> indigo -> ruby).
 */
function GradientMesh() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-x-0 top-0 w-full h-[80vh] min-h-[560px] pointer-events-none"
      viewBox="0 0 1440 800"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <filter id="mesh-blur" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1840" height="1200">
          <feGaussianBlur stdDeviation="70" />
        </filter>
        {/* Fade the wash out well before the SVG's bottom edge so the blur never clips */}
        <linearGradient id="mesh-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.3" stopColor="white" />
          <stop offset="0.8" stopColor="black" />
        </linearGradient>
        <mask id="mesh-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="800">
          <rect width="1440" height="800" fill="url(#mesh-fade)" />
        </mask>
      </defs>
      <g filter="url(#mesh-blur)" mask="url(#mesh-mask)">
        <ellipse cx="120" cy="140" rx="340" ry="220" fill="#f5e9d4" />
        <ellipse cx="420" cy="90" rx="300" ry="200" fill="#ffb37a" opacity="0.85" />
        <ellipse cx="720" cy="170" rx="320" ry="210" fill="#b9b9f9" />
        <ellipse cx="1010" cy="110" rx="300" ry="200" fill="#533afd" opacity="0.8" />
        <ellipse cx="1300" cy="180" rx="300" ry="220" fill="#ea2261" opacity="0.7" />
        <ellipse cx="1180" cy="20" rx="240" ry="150" fill="#f96bee" opacity="0.6" />
      </g>
    </svg>
  );
}

export default function Auth({ onAuthSuccess }: AuthProps) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState(DEMO ? 'demo@antigravity.dev' : '');
  const [password, setPassword] = useState(DEMO ? 'demo-password' : '');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (!isLogin) {
        await api.auth.register({ email, password, full_name: fullName });
      }
      // Log in (also right after registering)
      const data = await api.auth.login({ email, password });
      setToken(data.access_token);
      setUser(data.user);
      onAuthSuccess(data.user);
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const features = [
    { icon: Languages, text: 'Ask in English, Hindi or Punjabi' },
    { icon: Search, text: 'Hybrid search with cited sources' },
    { icon: ShieldCheck, text: 'Private to your workspace' },
  ];

  return (
    // The marketing-style hero is always rendered on the light canvas
    <div className="theme-light min-h-screen bg-white text-[#0d253d] relative overflow-hidden">
      <GradientMesh />

      <div className="relative max-w-[1200px] mx-auto px-6">
        {/* Nav */}
        <header className="h-16 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-[#533afd] text-white flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="text-[15px] font-normal tracking-[-0.2px]">Antigravity RAG</span>
        </header>

        <div className="grid lg:grid-cols-[1fr_420px] gap-12 lg:gap-20 items-center pt-10 lg:pt-20 pb-20">
          {/* Headline */}
          <div className="max-w-xl">
            <h1 className="text-[40px] sm:text-[56px] font-light leading-[1.03] tracking-[-1.4px]">
              Answers from your documents, in your language.
            </h1>
            <p className="mt-6 text-[18px] font-light leading-[1.4] text-[#273951] max-w-lg">
              Upload PDFs, Word files and scans. Ask questions and get grounded answers with page-level citations.
            </p>
            <ul className="mt-8 space-y-3">
              {features.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-[15px] text-[#273951]">
                  <span className="w-7 h-7 rounded-full bg-white/80 border border-[#e3e8ee] flex items-center justify-center">
                    <Icon className="w-3.5 h-3.5 text-[#533afd]" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          {/* Form card */}
          <div className="bg-white border border-[#e3e8ee] rounded-[12px] p-8 shadow-[0_8px_24px_rgba(0,55,112,0.08),0_2px_6px_rgba(0,55,112,0.04)]">
            <h2 className="text-[26px] font-light leading-[1.12] tracking-[-0.26px]">
              {isLogin ? 'Sign in to your account' : 'Create your account'}
            </h2>
            <p className="mt-1.5 text-[14px] text-[#61718a]">
              {isLogin ? 'Welcome back.' : 'Start asking your documents questions.'}
            </p>

            {DEMO && (
              <div className="mt-5 rounded-[8px] bg-[#f6f9fc] border border-[#e3e8ee] px-4 py-3 text-[13px] text-[#273951] leading-[1.5]">
                <span className="font-medium text-[#0d253d]">Live demo.</span> The sign-in is pre-filled; press Sign in.
                It runs in your browser on sample company documents, so nothing you type leaves the page.
              </div>
            )}

            {error && (
              <div className="mt-6 flex items-start gap-3 rounded-[8px] bg-[#fde8ef] text-[#c4164f] px-4 py-3 text-[13px]">
                <AlertCircle className="w-4 h-4 mt-px shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {!isLogin && (
                <div>
                  <label htmlFor="fullName" className="label">Full name</label>
                  <input
                    id="fullName"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="input"
                  />
                </div>
              )}

              <div>
                <label htmlFor="email" className="label">Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input"
                />
              </div>

              <div>
                <label htmlFor="password" className="label">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={isLogin ? undefined : 8}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input"
                />
                {!isLogin && <p className="micro text-[#61718a] mt-1.5">At least 8 characters.</p>}
              </div>

              <button type="submit" disabled={loading} className="btn-primary btn-lg w-full !mt-6">
                {loading ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <p className="mt-6 text-center text-[14px] text-[#61718a]">
              {isLogin ? 'New here? ' : 'Already have an account? '}
              <button
                type="button"
                onClick={() => {
                  setIsLogin(!isLogin);
                  setError('');
                }}
                className="text-[#533afd] hover:text-[#4434d4] font-normal"
              >
                {isLogin ? 'Create an account' : 'Sign in'}
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
