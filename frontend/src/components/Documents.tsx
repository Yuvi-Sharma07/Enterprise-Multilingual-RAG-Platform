import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import { Upload, Trash2, Calendar, FileText, History, AlertCircle, RefreshCw, X } from 'lucide-react';

export default function Documents() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [description, setDescription] = useState('');
  const [fileName, setFileName] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const data = await api.documents.list();
      setDocuments(data);
    } catch (err: any) {
      setError('Failed to fetch documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
    // Poll for document status updates every 7 seconds
    const interval = setInterval(fetchDocuments, 7000);
    return () => clearInterval(interval);
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    const files = fileInputRef.current?.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    setError('');
    try {
      await api.documents.upload(files[0], description);
      setDescription('');
      setFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      fetchDocuments();
    } catch (err: any) {
      setError(err.message || 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this document? This will remove all chunks and vector embeddings.')) return;
    try {
      await api.documents.delete(id);
      fetchDocuments();
    } catch (err: any) {
      setError('Failed to delete document.');
    }
  };

  const handleViewVersions = async (doc: any) => {
    setSelectedDoc(doc);
    try {
      const data = await api.documents.getVersions(doc.id);
      setVersions(data);
      setShowVersions(true);
    } catch (err: any) {
      setError('Failed to load version history.');
    }
  };

  const statusTag = (status: string) => {
    switch (status) {
      case 'completed':
        return 'tag-success';
      case 'failed':
        return 'tag-danger';
      default:
        return 'tag-warning';
    }
  };

  const statusLabel = (status: string) =>
    status === 'completed' ? 'Ready' : status === 'failed' ? 'Failed' : 'Processing';

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:px-8 sm:py-10 space-y-8">
      {/* Header */}
      <div>
        <h1 className="display-lg text-ink">Documents</h1>
        <p className="text-ink-mute mt-2 max-w-2xl">
          Uploaded files are run through OCR, split into chunks and indexed for search automatically.
        </p>
      </div>

      {error && (
        <div className="alert-danger" role="alert">
          <AlertCircle className="w-4 h-4 mt-px shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">

        {/* Upload */}
        <div className="card card-pad">
          <h2 className="heading-sm text-ink mb-4">Upload a document</h2>

          <form onSubmit={handleUpload} className="space-y-4">
            <label className="relative flex flex-col items-center justify-center text-center rounded-[12px] border border-dashed border-hairline-input bg-canvas-soft hover:border-primary hover:bg-primary-tint transition-colors px-4 py-8 cursor-pointer">
              <input
                type="file"
                ref={fileInputRef}
                required
                accept=".pdf,.docx,.txt"
                onChange={(e) => setFileName(e.target.files?.[0]?.name ?? '')}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <span className="w-10 h-10 rounded-full bg-canvas border border-hairline text-primary-text flex items-center justify-center mb-3">
                <Upload className="w-4 h-4" />
              </span>
              <span className="text-[14px] font-normal text-ink break-all">
                {fileName || 'Choose a file'}
              </span>
              <span className="micro text-ink-mute mt-1">PDF, DOCX or TXT · up to 15 MB</span>
            </label>

            <div>
              <label htmlFor="doc-description" className="label">Description (optional)</label>
              <textarea
                id="doc-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this document about?"
                rows={3}
                className="input resize-none"
              />
            </div>

            <button type="submit" disabled={uploading} className="btn-primary w-full">
              {uploading ? 'Uploading…' : 'Upload and index'}
            </button>
          </form>
        </div>

        {/* Library */}
        <div className="lg:col-span-2 card">
          <div className="flex items-center justify-between px-4 sm:px-6 h-16 border-b border-hairline">
            <h2 className="heading-sm text-ink">
              Library <span className="num text-ink-mute">({documents.length})</span>
            </h2>
            <button onClick={fetchDocuments} className="icon-btn" aria-label="Refresh documents" title="Refresh">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {documents.length === 0 ? (
            <div className="text-center py-16 px-6 flex flex-col items-center">
              <FileText className="w-8 h-8 text-ink-mute mb-3" strokeWidth={1.5} />
              <p className="text-ink-mute">No documents yet. Upload a file to get started.</p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {documents.map((doc) => (
                <li key={doc.id} className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-md bg-primary-tint text-primary-text flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-normal text-ink break-all">{doc.name}</h3>
                      <p className="micro num text-ink-mute mt-0.5 flex items-center gap-1.5">
                        <Calendar className="w-3 h-3" />
                        {new Date(doc.created_at).toLocaleDateString()}
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{doc.file_type}</span>
                        <span aria-hidden="true">·</span>
                        v{doc.latest_version}
                      </p>
                      {doc.error_message && (
                        <p className="micro text-danger mt-1 max-w-md break-words">{doc.error_message}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                    <span className={`${statusTag(doc.status)} mr-2`}>{statusLabel(doc.status)}</span>
                    <button
                      onClick={() => handleViewVersions(doc)}
                      className="icon-btn"
                      title="Version history"
                      aria-label={`Version history for ${doc.name}`}
                    >
                      <History className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(doc.id)}
                      className="icon-btn hover:!text-danger hover:!bg-danger-bg"
                      title="Delete document"
                      aria-label={`Delete ${doc.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Version history modal */}
      {showVersions && selectedDoc && (
        <div className="modal-backdrop" onClick={() => setShowVersions(false)}>
          <div
            className="modal max-w-lg"
            role="dialog"
            aria-modal="true"
            aria-labelledby="versions-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-1">
              <h3 id="versions-title" className="heading-md text-ink">Version history</h3>
              <button onClick={() => setShowVersions(false)} className="icon-btn -mr-2 -mt-1" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="micro text-ink-mute mb-5 break-all">{selectedDoc.name}</p>

            <div className="border border-hairline rounded-[12px] max-h-80 overflow-y-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th className="text-right">Size</th>
                    <th className="text-right">Chunks</th>
                    <th className="text-right">Uploaded</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {versions.map((ver) => (
                    <tr key={ver.id}>
                      <td className="!text-ink font-normal">v{ver.version_number}</td>
                      <td className="text-right">{(ver.file_size / (1024 * 1024)).toFixed(2)} MB</td>
                      <td className="text-right">{ver.chunk_count}</td>
                      <td className="text-right">{new Date(ver.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
