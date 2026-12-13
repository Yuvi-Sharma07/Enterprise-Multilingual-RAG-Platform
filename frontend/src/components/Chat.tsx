import React, { useState, useEffect, useRef } from 'react';
import { api, getToken, extractErrorMessage } from '../api';
import { Send, Sparkles, ThumbsUp, ThumbsDown, Database, Languages, X, BookOpen } from 'lucide-react';

export default function Chat() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [provider, setProvider] = useState('gemini');
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [selectedCitation, setSelectedCitation] = useState<any | null>(null);
  
  // Feedback states
  const [feedbackMsgId, setFeedbackMsgId] = useState<string | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(0);
  const [feedbackComment, setFeedbackComment] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchSessions = async () => {
    try {
      const data = await api.chat.listSessions();
      setSessions(data);
      if (data.length > 0 && !activeSession) {
        handleSelectSession(data[0]);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectSession = async (session: any) => {
    setActiveSession(session);
    setStreamingText('');
    try {
      const data = await api.chat.getMessages(session.id);
      setMessages(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionTitle.trim()) return;
    try {
      const session = await api.chat.createSession(newSessionTitle);
      setNewSessionTitle('');
      fetchSessions();
      handleSelectSession(session);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this conversation thread?")) return;
    try {
      await api.chat.deleteSession(sessionId);
      if (activeSession?.id === sessionId) {
        setActiveSession(null);
        setMessages([]);
      }
      fetchSessions();
    } catch (err) {
      console.error(err);
    }
  };

  // SSE Stream Message Handler
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !activeSession || loading) return;

    const queryText = input;
    setInput('');
    setLoading(true);
    setStreamingText('');

    // Append User Message to State
    const userMsg = {
      id: `temp_user_${Date.now()}`,
      sender: 'user',
      content: queryText,
      created_at: new Date().toISOString()
    };
    setMessages((prev) => [...prev, userMsg]);

    const token = getToken();
    const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

    try {
      const response = await fetch(`${API_URL}/chat/sessions/${activeSession.id}/message/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          content: queryText,
          llm_provider: provider
        })
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(extractErrorMessage(errBody) || `Streaming failed (${response.status})`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';
      // Network chunks don't align with SSE lines: keep the trailing partial line
      // in a buffer and only parse complete lines.
      let buffer = '';

      if (reader) {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const parsed = JSON.parse(line.substring(6));
                if (parsed.token) {
                  accumulated += parsed.token;
                  setStreamingText(accumulated);
                } else if (parsed.error) {
                  setStreamingText((prev) => prev + `\n[Stream Error: ${parsed.error}]`);
                }
              } catch (err) {
                // Ignore incomplete JSON chunks (normal in stream splitting)
              }
            }
          }
        }
      }

      // Re-fetch message logs to load the fully persisted DB entities (with chunks & metadata)
      const data = await api.chat.getMessages(activeSession.id);
      setMessages(data);
      setStreamingText('');
      fetchSessions(); // update session mod date
    } catch (err: any) {
      console.error(err);
      // Append fail log
      setMessages((prev) => [...prev, {
        id: `err_${Date.now()}`,
        sender: 'ai',
        content: `Error generating response: ${err.message || 'System unavailable'}`,
        created_at: new Date().toISOString()
      }]);
    } finally {
      setLoading(false);
    }
  };

  const openFeedbackModal = (msgId: string, initialRating: number) => {
    setFeedbackMsgId(msgId);
    setFeedbackRating(initialRating);
    setFeedbackComment('');
  };

  const handleFeedbackSubmit = async () => {
    if (!feedbackMsgId) return;
    try {
      await api.chat.submitFeedback(feedbackMsgId, feedbackRating, feedbackComment);
      
      // Inline update feedback rating inside messages list
      setMessages((prev) => prev.map((m) => {
        if (m.id === feedbackMsgId) {
          return { ...m, feedback_rating: feedbackRating };
        }
        return m;
      }));

      setFeedbackMsgId(null);
    } catch (err) {
      alert('Failed to submit feedback.');
    }
  };

  return (
    <div className="flex h-[calc(100vh-64px)] overflow-hidden bg-slate-50 dark:bg-slate-950">
      
      {/* Session Sidebar */}
      <div className="w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-col shrink-0">
        <form onSubmit={handleCreateSession} className="p-4 border-b border-slate-100 dark:border-slate-800 flex gap-2">
          <input
            type="text"
            required
            placeholder="New chat title..."
            value={newSessionTitle}
            onChange={(e) => setNewSessionTitle(e.target.value)}
            className="flex-1 px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs focus:border-blue-500 focus:outline-none text-slate-900 dark:text-slate-100 placeholder-slate-500"
          />
          <button 
            type="submit" 
            className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-500 transition-colors"
          >
            Create
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {sessions.map((sess) => (
            <div
              key={sess.id}
              onClick={() => handleSelectSession(sess)}
              className={`p-3 rounded-xl flex items-center justify-between cursor-pointer group transition-all ${
                activeSession?.id === sess.id
                  ? 'bg-blue-500/10 text-blue-500 border border-blue-500/20'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border border-transparent'
              }`}
            >
              <div className="truncate text-xs font-medium mr-2">{sess.title}</div>
              <button
                onClick={(e) => handleDeleteSession(sess.id, e)}
                className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 rounded transition-all"
                title="Delete Session"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative">
        
        {/* Model Toolbar */}
        <div className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex items-center justify-between px-6 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-500" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {activeSession ? activeSession.title : 'Select or Create a Chat Thread'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <label className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">LLM Provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-semibold px-2.5 py-1.5 focus:border-blue-500 focus:outline-none text-slate-700 dark:text-slate-300"
            >
              <option value="gemini">Google Gemini 1.5</option>
              <option value="openai">OpenAI GPT-4o</option>
              <option value="granite">IBM Granite-13b</option>
            </select>
          </div>
        </div>

        {/* Message Thread Scrollport */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!activeSession ? (
            <div className="h-full flex flex-col items-center justify-center text-center">
              <Database className="w-12 h-12 text-slate-300 dark:text-slate-800 mb-2" />
              <p className="text-slate-400 text-sm">Select a discussion session from the sidebar or click "Create" to start a new query.</p>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-3xl ${
                    msg.sender === 'user' ? 'ml-auto items-end' : 'mr-auto items-start'
                  }`}
                >
                  <div
                    className={`px-4 py-3 rounded-2xl text-sm ${
                      msg.sender === 'user'
                        ? 'bg-blue-600 text-white rounded-br-none shadow-md shadow-blue-500/10'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-none shadow-sm'
                    }`}
                  >
                    {/* Render text paragraphs */}
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>

                    {/* Metadata: translation banner and retrieved source tags */}
                    {msg.sender === 'ai' && (msg.query_translation || (msg.retrieved_chunks && msg.retrieved_chunks.length > 0)) && (
                      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/60 flex flex-wrap gap-2 items-center justify-between">
                        
                        {/* Translation Indicators */}
                        {msg.query_translation && (
                          <div className="flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
                            <Languages className="w-3.5 h-3.5" />
                            <span>Translated query matching: "{msg.query_translation}"</span>
                          </div>
                        )}

                        {/* Citation tags */}
                        {msg.retrieved_chunks && msg.retrieved_chunks.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <BookOpen className="w-3.5 h-3.5 text-blue-500" />
                            <span className="text-[10px] font-semibold text-slate-400">Sources:</span>
                            {msg.retrieved_chunks.map((chunk: any, idx: number) => (
                              <button
                                key={idx}
                                onClick={() => setSelectedCitation(chunk)}
                                className="px-1.5 py-0.5 bg-blue-500/10 dark:bg-blue-500/5 hover:bg-blue-500/20 text-blue-500 rounded text-[10px] font-bold border border-blue-500/20 hover:border-blue-500/30 transition-all cursor-pointer"
                              >
                                Page {chunk.page}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Message Action Footer (for AI messages only) */}
                  {msg.sender === 'ai' && (
                    <div className="flex items-center gap-2.5 mt-1.5 px-2">
                      <button
                        onClick={() => openFeedbackModal(msg.id, 1)}
                        className={`p-1.5 rounded-lg transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${
                          msg.feedback_rating === 1 ? 'text-emerald-500 bg-emerald-500/5 border border-emerald-500/10' : 'text-slate-400'
                        }`}
                        title="Thumb Up"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openFeedbackModal(msg.id, -1)}
                        className={`p-1.5 rounded-lg transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${
                          msg.feedback_rating === -1 ? 'text-red-500 bg-red-500/5 border border-red-500/10' : 'text-slate-400'
                        }`}
                        title="Thumb Down"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">
                        {msg.response_time_ms ? `${(msg.response_time_ms / 1000).toFixed(2)}s` : ''} 
                        {msg.tokens_used ? ` | ${msg.tokens_used} tokens` : ''}
                      </span>
                    </div>
                  )}
                </div>
              ))}

              {/* Streaming text placeholder */}
              {streamingText && (
                <div className="flex flex-col items-start max-w-3xl mr-auto">
                  <div className="px-4 py-3 rounded-2xl rounded-bl-none text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 shadow-sm">
                    <div className="whitespace-pre-wrap leading-relaxed">{streamingText}</div>
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5 animate-pulse flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-blue-500 animate-spin" /> Streaming response...
                  </span>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        {activeSession && (
          <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex gap-3 items-center shrink-0">
            <input
              type="text"
              required
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask documents in English, Hindi, or Punjabi..."
              className="flex-1 px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-500 focus:outline-none text-sm text-slate-950 dark:text-slate-50 placeholder-slate-400"
            />
            <button
              type="submit"
              disabled={loading}
              className="p-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl shadow-lg shadow-blue-500/10 hover:shadow-blue-500/20 transition-all shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>

      {/* Citation Overlay Panel */}
      {selectedCitation && (
        <div className="w-80 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-6 flex flex-col shrink-0 h-full relative">
          <button
            onClick={() => setSelectedCitation(null)}
            className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 mb-4">
            <BookOpen className="w-5 h-5 text-blue-500" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">Retrieved Citation</h3>
          </div>
          
          <div className="space-y-4 overflow-y-auto flex-1 pr-1 text-xs">
            <div>
              <span className="font-semibold text-slate-400 block mb-1">Page Reference</span>
              <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded font-bold">
                Page {selectedCitation.page}
              </span>
            </div>
            
            <div>
              <span className="font-semibold text-slate-400 block mb-1">Source Snippet</span>
              <p className="text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-100 dark:border-slate-800 leading-relaxed italic">
                "{selectedCitation.text}"
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Rating/Comment Modal */}
      {feedbackMsgId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              {feedbackRating > 0 ? (
                <ThumbsUp className="w-5 h-5 text-emerald-500" />
              ) : (
                <ThumbsDown className="w-5 h-5 text-red-500" />
              )}
              Submit Response Feedback
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Comment (Optional)</label>
              <textarea
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="What did you like or dislike about this response?"
                rows={3}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-500 focus:outline-none transition-colors text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500"
              />
            </div>

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setFeedbackMsgId(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold rounded-xl transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleFeedbackSubmit}
                className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-500 text-sm font-semibold rounded-xl transition-all shadow-md shadow-blue-500/10"
              >
                Submit Feedback
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
