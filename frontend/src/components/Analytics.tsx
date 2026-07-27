import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { 
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, 
  PieChart, Pie, Cell, Legend, BarChart, Bar
} from 'recharts';
import { Database, UserCheck, Activity, Key, Smile, AlertCircle, RefreshCw } from 'lucide-react';

export default function Analytics() {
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
        <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="p-4 bg-red-500/15 border border-red-500/30 rounded-xl flex items-start gap-3 text-red-400 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const cardStats = [
    { label: 'Total Users', value: data.total_users, icon: UserCheck, color: 'text-blue-500 bg-blue-500/10' },
    { label: 'Total Documents', value: data.total_documents, icon: Database, color: 'text-indigo-500 bg-indigo-500/10' },
    { label: 'Total User Queries', value: data.total_queries, icon: Activity, color: 'text-purple-500 bg-purple-500/10' },
    { label: 'Daily Active Users (DAU)', value: data.daily_active_users, icon: Smile, color: 'text-emerald-500 bg-emerald-500/10' },
    { label: 'Avg Latency', value: `${(data.avg_latency_ms / 1000).toFixed(2)}s`, icon: Activity, color: 'text-amber-500 bg-amber-500/10' },
    { label: 'Total Tokens Used', value: data.total_tokens_consumed.toLocaleString(), icon: Key, color: 'text-pink-500 bg-pink-500/10' }
  ];

  // Feedback Pie Chart Mapping
  const feedbackData = [
    { name: 'Positive Feedback', value: data.feedback_summary.positive, color: '#10b981' },
    { name: 'Negative Feedback', value: data.feedback_summary.negative, color: '#ef4444' }
  ].filter(f => f.value > 0);

  // Daily Query Activity mapping
  const chartData = data.activity_chart || [];

  return (
    <div className="space-y-8 p-6 max-w-6xl mx-auto">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Telemetry & Performance Insights</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Real-time metrics auditing response latencies, user interactions, and LLM token usage.</p>
        </div>
        <button 
          onClick={fetchAnalytics}
          className="p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-sm"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Numerical Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {cardStats.map((stat, idx) => (
          <div key={idx} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block mb-1">{stat.label}</span>
              <span className="text-2xl font-bold text-slate-800 dark:text-slate-100">{stat.value}</span>
            </div>
            <div className={`p-3.5 rounded-xl ${stat.color}`}>
              <stat.icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Visual Chart Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Daily Query Activity Area Chart */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col">
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4">Query Activity Trend</h3>
          
          {chartData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 text-sm py-12">No event records found.</div>
          ) : (
            <div className="h-72 w-full text-xs">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorEvents" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="day" stroke="#64748b" />
                  <YAxis stroke="#64748b" />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'rgba(15, 23, 42, 0.95)', 
                      borderColor: '#334155',
                      color: '#f8fafc',
                      borderRadius: '8px'
                    }} 
                  />
                  <Area type="monotone" dataKey="events" stroke="#3b82f6" strokeWidth={2} fillOpacity={1} fill="url(#colorEvents)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Feedback Ratio Pie Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col">
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4">Response Ratings Summary</h3>
          
          {feedbackData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 text-sm py-12">No rating reviews received yet.</div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center">
              <div className="h-56 w-full text-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={feedbackData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {feedbackData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="text-center mt-3 text-xs text-slate-500 dark:text-slate-400">
                Total Ratings: <span className="font-semibold text-slate-800 dark:text-slate-200">{data.feedback_summary.total}</span>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
