import { useState, useEffect } from 'react';
import { api } from '../api';
import { 
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { Database, UserCheck, Activity, Key, Smile, AlertCircle, RefreshCw, Timer } from 'lucide-react';

export default function Analytics({ dark = false }: { dark?: boolean }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const res = await api.analytics.getDashboard();
      setData(res);
    } catch (err: any) {
      setError('Failed to fetch dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  if (loading && !data) {
    return (
      <div className="h-[50vh] flex items-center justify-center">
        <RefreshCw className="w-6 h-6 text-primary-text animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-6 sm:px-8 sm:py-10">
        <div className="alert-danger" role="alert">
          <AlertCircle className="w-4 h-4 mt-px shrink-0" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!data) return null;

  // Chart colors (Recharts needs concrete values rather than CSS variables)
  const c = dark
    ? { primary: '#8f86ff', axis: '#93a4bb', grid: '#1f3651', tipBg: '#0f2238', tipBorder: '#1f3651', tipText: '#f6f9fc', positive: '#8f86ff', negative: '#ff4f86' }
    : { primary: '#533afd', axis: '#61718a', grid: '#e3e8ee', tipBg: '#ffffff', tipBorder: '#e3e8ee', tipText: '#0d253d', positive: '#533afd', negative: '#ea2261' };

  const tooltipStyle = {
    backgroundColor: c.tipBg,
    border: `1px solid ${c.tipBorder}`,
    color: c.tipText,
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(0,55,112,0.08)',
    fontSize: 13,
    fontFeatureSettings: '"tnum"',
  };

  const cardStats = [
    { label: 'Users', value: data.total_users.toLocaleString(), icon: UserCheck },
    { label: 'Documents', value: data.total_documents.toLocaleString(), icon: Database },
    { label: 'Queries', value: data.total_queries.toLocaleString(), icon: Activity },
    { label: 'Daily active users', value: data.daily_active_users.toLocaleString(), icon: Smile },
    { label: 'Average latency', value: `${(data.avg_latency_ms / 1000).toFixed(2)}s`, icon: Timer },
    { label: 'Tokens used', value: data.total_tokens_consumed.toLocaleString(), icon: Key },
  ];

  const feedbackData = [
    { name: 'Helpful', value: data.feedback_summary.positive, color: c.positive },
    { name: 'Not helpful', value: data.feedback_summary.negative, color: c.negative }
  ].filter(f => f.value > 0);

  const chartData = data.activity_chart || [];
  // "2026-12-13" -> "Dec 13" (parsed as a local date, not UTC)
  const shortDay = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:px-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display-lg text-ink">Telemetry</h1>
          <p className="text-ink-mute mt-2">Usage, latency and token consumption across the platform.</p>
        </div>
        <button onClick={fetchAnalytics} className="btn-secondary shrink-0">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cardStats.map((stat) => (
          <div key={stat.label} className="card card-pad">
            <div className="flex items-center gap-2 text-ink-mute">
              <stat.icon className="w-4 h-4" strokeWidth={1.75} />
              <span className="caption">{stat.label}</span>
            </div>
            <div className="num text-[32px] font-light leading-[1.1] tracking-[-0.64px] text-ink mt-3">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        <div className="lg:col-span-2 card card-pad flex flex-col">
          <h3 className="heading-sm text-ink">Activity</h3>
          <p className="micro text-ink-mute mb-4">Events per day, last 7 days</p>

          {chartData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-ink-mute py-12">No activity recorded yet.</div>
          ) : (
            <div className="h-72 w-full num text-[12px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 28, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorEvents" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={c.primary} stopOpacity={0.18} />
                      <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={c.grid} vertical={false} />
                  <XAxis dataKey="day" tickFormatter={shortDay} stroke={c.axis} tickLine={false} axisLine={{ stroke: c.grid }} tickMargin={8} />
                  <YAxis stroke={c.axis} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => shortDay(String(d))} cursor={{ stroke: c.grid }} />
                  <Area type="monotone" dataKey="events" name="Events" stroke={c.primary} strokeWidth={2} fill="url(#colorEvents)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card card-pad flex flex-col">
          <h3 className="heading-sm text-ink">Answer ratings</h3>
          <p className="micro text-ink-mute mb-4">
            <span className="num">{data.feedback_summary.total.toLocaleString()}</span> ratings in total
          </p>

          {feedbackData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-ink-mute py-12">No ratings yet.</div>
          ) : (
            <div className="h-60 w-full num text-[13px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={feedbackData}
                    cx="50%"
                    cy="45%"
                    innerRadius={58}
                    outerRadius={80}
                    paddingAngle={3}
                    stroke="none"
                    dataKey="value"
                  >
                    {feedbackData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: c.tipText }} />
                  <Legend verticalAlign="bottom" height={28} iconType="circle" iconSize={8} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
