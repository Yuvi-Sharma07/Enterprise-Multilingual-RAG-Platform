import { useState, useEffect } from 'react';
import { api } from '../api';
import { Users, FileText, ListOrdered, AlertCircle, RefreshCw } from 'lucide-react';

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

  const docStatusTag = (status: string) =>
    status === 'completed' ? 'tag-success' : status === 'failed' ? 'tag-danger' : 'tag-warning';
  const docStatusLabel = (status: string) =>
    status === 'completed' ? 'Ready' : status === 'failed' ? 'Failed' : 'Processing';

  const SectionHeader = ({ icon: Icon, title, count }: { icon: any; title: string; count: number }) => (
    <div className="flex items-center gap-2 px-4 sm:px-6 h-14 border-b border-hairline">
      <Icon className="w-4 h-4 text-ink-mute" strokeWidth={1.75} />
      <h3 className="heading-sm text-ink">{title}</h3>
      <span className="num micro text-ink-mute">({count})</span>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:px-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display-lg text-ink">Admin</h1>
          <p className="text-ink-mute mt-2">Users, documents and the audit trail across the whole platform.</p>
        </div>
        <button onClick={fetchAdminData} className="btn-secondary shrink-0">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert-danger" role="alert">
          <AlertCircle className="w-4 h-4 mt-px shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">

        {/* Users */}
        <div className="card overflow-hidden">
          <SectionHeader icon={Users} title="Users" count={users.length} />
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="hidden sm:table-cell">Email</th>
                  <th>Role</th>
                  <th className="text-right"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="!text-ink font-normal whitespace-nowrap">{u.full_name}</td>
                    <td className="hidden sm:table-cell truncate max-w-[160px]" title={u.email}>{u.email}</td>
                    <td>
                      <span className={u.role === 'admin' ? 'tag-soft capitalize' : 'tag-neutral capitalize'}>{u.role}</span>
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <button
                        onClick={() => handleRoleToggle(u.id, u.role)}
                        className="text-primary-text hover:underline text-[13px] font-normal"
                      >
                        {u.role === 'admin' ? 'Make user' : 'Make admin'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Documents */}
        <div className="card overflow-hidden">
          <SectionHeader icon={FileText} title="All documents" count={documents.length} />
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>File</th>
                  <th className="hidden sm:table-cell">Type</th>
                  <th>Status</th>
                  <th className="text-right">Version</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td className="!text-ink font-normal truncate max-w-[180px]" title={doc.name}>{doc.name}</td>
                    <td className="hidden sm:table-cell uppercase micro">{doc.file_type}</td>
                    <td><span className={docStatusTag(doc.status)}>{docStatusLabel(doc.status)}</span></td>
                    <td className="text-right num">v{doc.latest_version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Audit trail */}
      <div className="card overflow-hidden">
        <SectionHeader icon={ListOrdered} title="Audit trail" count={auditLogs.length} />
        <div className="overflow-auto max-h-96">
          <table className="table">
            <thead className="sticky top-0 bg-canvas">
              <tr>
                <th>Time</th>
                <th>Event</th>
                <th>User</th>
                <th className="text-right">Latency</th>
                <th className="text-right">Tokens</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="num whitespace-nowrap">{new Date(log.timestamp).toLocaleString()}</td>
                  <td><span className="tag-neutral">{log.event_type}</span></td>
                  <td className="font-mono text-[12px] truncate max-w-[110px]" title={log.user_id}>{log.user_id}</td>
                  <td className="num text-right whitespace-nowrap">{log.latency_ms ? `${log.latency_ms.toLocaleString()} ms` : '–'}</td>
                  <td className="num text-right">{log.token_count ? log.token_count.toLocaleString() : '–'}</td>
                  <td className="font-mono text-[12px] text-ink-mute truncate max-w-[240px]" title={JSON.stringify(log.metadata)}>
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
