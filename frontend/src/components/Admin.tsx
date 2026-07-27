import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { Shield, Users, FileText, ListOrdered, UserCheck, AlertCircle, RefreshCw } from 'lucide-react';

export default function Admin() {
  const [users, setUsers] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchAdminData = async () => {
    setLoading(true);
    setError('');
    try {
      const [u, d, l] = await Promise.all([
        api.admin.listUsers(),
        api.admin.listDocuments(),
        api.admin.getAuditLogs()
      ]);
      setUsers(u);
      setDocuments(d);
      setAuditLogs(l);
    } catch (err: any) {
      setError(err.message || 'Failed to load system control logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
  }, []);

  const handleRoleToggle = async (userId: string, currentRole: string) => {
    const nextRole = currentRole === 'admin' ? 'user' : 'admin';
    if (!confirm(`Change user role to ${nextRole.toUpperCase()}?`)) return;
    try {
      await api.admin.updateUserRole(userId, nextRole);
      fetchAdminData();
    } catch (err: any) {
      setError('Failed to update user role.');
    }
  };

  return (
    <div className="space-y-8 p-6 max-w-6xl mx-auto">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Shield className="w-6 h-6 text-blue-500" />
            Administration Center
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Manage global system settings, user credentials, document registries, and operations auditing.</p>
        </div>
        <button 
          onClick={fetchAdminData}
          className="p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-sm"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-500/15 border border-red-500/30 rounded-xl flex items-start gap-3 text-red-400 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Grid Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* User Account Registry */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col">
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-500" />
            User Registry
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold">
                  <th className="py-3 px-2">Name</th>
                  <th className="py-3 px-2">Email</th>
                  <th className="py-3 px-2">Role</th>
                  <th className="py-3 px-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50 text-slate-700 dark:text-slate-300">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-2 font-medium">{u.full_name}</td>
                    <td className="py-3 px-2 truncate max-w-[120px]">{u.email}</td>
                    <td className="py-3 px-2">
                      <span className={`px-2 py-0.5 rounded font-semibold text-[10px] uppercase ${
                        u.role === 'admin' ? 'bg-purple-500/10 text-purple-500' : 'bg-slate-500/10 text-slate-500'
                      }`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-right">
                      <button
                        onClick={() => handleRoleToggle(u.id, u.role)}
                        className="text-blue-500 hover:text-blue-600 font-semibold"
                      >
                        Toggle Role
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Global Files Registry */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col">
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-500" />
            Global Documents Registry
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold">
                  <th className="py-3 px-2">File Name</th>
                  <th className="py-3 px-2">Type</th>
                  <th className="py-3 px-2">Status</th>
                  <th className="py-3 px-2">Version</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50 text-slate-700 dark:text-slate-300">
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td className="py-3 px-2 font-medium truncate max-w-[150px]">{doc.name}</td>
                    <td className="py-3 px-2 uppercase">{doc.file_type}</td>
                    <td className="py-3 px-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                        doc.status === 'completed' 
                          ? 'bg-emerald-500/10 text-emerald-500' 
                          : doc.status === 'failed' 
                          ? 'bg-red-500/10 text-red-500' 
                          : 'bg-amber-500/10 text-amber-500'
                      }`}>
                        {doc.status}
                      </span>
                    </td>
                    <td className="py-3 px-2 font-bold text-slate-400">v{doc.latest_version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Historical Operations Audit Trail */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col">
        <h3 className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
          <ListOrdered className="w-4 h-4 text-purple-500" />
          Operations Audit Trail
        </h3>

        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold sticky top-0 bg-white dark:bg-slate-900">
                <th className="py-3 px-2">Time</th>
                <th className="py-3 px-2">User ID</th>
                <th className="py-3 px-2">Event</th>
                <th className="py-3 px-2">Latency</th>
                <th className="py-3 px-2">Tokens</th>
                <th className="py-3 px-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50 text-slate-600 dark:text-slate-400">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-2 text-slate-400 whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="py-3 px-2 truncate max-w-[100px]">{log.user_id}</td>
                  <td className="py-3 px-2">
                    <span className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded font-semibold">
                      {log.event_type}
                    </span>
                  </td>
                  <td className="py-3 px-2">{log.latency_ms ? `${log.latency_ms}ms` : '-'}</td>
                  <td className="py-3 px-2 font-semibold text-slate-500">{log.token_count || '-'}</td>
                  <td className="py-3 px-2 truncate max-w-[180px] font-mono text-[10px] text-slate-400">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
