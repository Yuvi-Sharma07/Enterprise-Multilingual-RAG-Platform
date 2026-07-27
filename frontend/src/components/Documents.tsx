import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import { Upload, Trash2, Calendar, FileText, Info, History, AlertCircle, RefreshCw } from 'lucide-react';

export default function Documents() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [description, setDescription] = useState('');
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

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20';
      case 'failed':
        return 'bg-red-500/10 text-red-500 border border-red-500/20';
      default:
        return 'bg-amber-500/10 text-amber-500 border border-amber-500/20';
    }
  };

  return (
    <div className="space-y-8 p-6 max-w-6xl mx-auto">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Document Intelligence Library</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Upload and manage documents. Files are automatically run through OCR, chunked, and vector-indexed.</p>
      </div>

      {error && (
        <div className="p-4 bg-red-500/15 border border-red-500/30 rounded-xl flex items-start gap-3 text-red-400 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Grid: Upload & List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Upload Column */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">Ingest New Document</h2>
          
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors relative">
              <input
                type="file"
                ref={fileInputRef}
                required
                accept=".pdf,.docx,.txt"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <Upload className="w-8 h-8 text-slate-400 dark:text-slate-500 mb-2" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Select Document</span>
              <span className="text-xs text-slate-400 mt-1">PDF, DOCX, TXT up to 15MB</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Description (Optional)</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe this document's contents..."
                rows={3}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-500 focus:outline-none transition-colors text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500"
              />
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-500/10 transition-all text-sm"
            >
              {uploading ? 'Processing File...' : 'Upload & Process'}
            </button>
          </form>
        </div>

        {/* List Column */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Processed Files</h2>
            <button 
              onClick={fetchDocuments}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {documents.length === 0 ? (
            <div className="text-center py-12 flex flex-col items-center">
              <FileText className="w-12 h-12 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-slate-500 dark:text-slate-400 text-sm">No documents found. Upload a file to get started.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {documents.map((doc) => (
                <div key={doc.id} className="p-4 border border-slate-100 dark:border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-blue-500/10 text-blue-500 rounded-lg mt-0.5">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 break-all">{doc.name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(doc.created_at).toLocaleDateString()}
                      </p>
                      {doc.error_message && (
                        <p className="text-xs text-red-500 mt-1 max-w-md break-words">{doc.error_message}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <span className={`px-2.5 py-1 text-xs font-medium rounded-full uppercase tracking-wider ${getStatusStyle(doc.status)}`}>
                      {doc.status}
                    </span>

                    <button
                      onClick={() => handleViewVersions(doc)}
                      className="p-2 text-slate-400 hover:text-blue-500 hover:bg-blue-500/5 rounded-lg transition-all"
                      title="View Version History"
                    >
                      <History className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => handleDelete(doc.id)}
                      className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-500/5 rounded-lg transition-all"
                      title="Delete Document"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Version History Modal */}
      {showVersions && selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <History className="w-5 h-5 text-blue-500" />
                Version History
              </h3>
              <button
                onClick={() => setShowVersions(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-medium"
              >
                Close
              </button>
            </div>
            
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing versions for <span className="font-semibold text-slate-700 dark:text-slate-300">{selectedDoc.name}</span>
            </p>

            <div className="space-y-3 max-h-80 overflow-y-auto">
              {versions.map((ver) => (
                <div key={ver.id} className="p-3 border border-slate-100 dark:border-slate-800 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-200">v{ver.version_number}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                      ({(ver.file_size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                    <p className="text-xs text-slate-400 mt-1">
                      Indexed Chunks: <span className="font-semibold text-slate-700 dark:text-slate-300">{ver.chunk_count}</span>
                    </p>
                  </div>
                  <span className="text-xs text-slate-400">
                    {new Date(ver.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
