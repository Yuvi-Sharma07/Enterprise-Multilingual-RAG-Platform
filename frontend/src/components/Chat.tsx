import React, { useState, useEffect, useRef } from 'react';
import { api, getToken, extractErrorMessage, DEMO } from '../api';
import { SUGGESTED_QUESTIONS } from '../demo/data';
import { Send, Sparkles, ThumbsUp, ThumbsDown, Database, Languages, X, BookOpen, PanelLeft } from 'lucide-react';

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
  // Below lg the conversation list is a drawer
  const [listOpen, setListOpen] = useState(false);
  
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
    setListOpen(false);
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

  useEffect(() => {
    if (!listOpen && !selectedCitation) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setListOpen(false);
      setSelectedCitation(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listOpen, selectedCitation]);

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
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const sendQuestion = async (queryText: string) => {
    if (!queryText.trim() || !activeSession || loading) return;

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
      if (DEMO) {
        const { demoStream } = await import('../demo/mockApi');
        let accumulated = '';
        for await (const token of demoStream(activeSession.id, queryText, provider)) {
          accumulated += token;
          setStreamingText(accumulated);
        }
      } else {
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

  const providerLabels: Record<string, string> = {
    gemini: 'Google Gemini',
    openai: 'OpenAI GPT-4o',
    granite: 'IBM Granite',
  };

  return (
    <div className="flex h-full overflow-hidden">

      {/* Backdrop for the conversation drawer / source panel below lg */}
      <div
        onClick={() => { setListOpen(false); setSelectedCitation(null); }}
        aria-hidden="true"
        className={`lg:hidden fixed inset-0 z-40 bg-[rgba(13,37,61,0.45)] transition-opacity duration-200 ${
          listOpen || selectedCitation ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Conversation list: static from lg up, drawer below */}
      <div
        id="conversation-list"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-2 lg:shadow-none lg:static lg:z-auto lg:w-64 lg:translate-x-0 lg:visible
          border-r border-hairline bg-canvas flex flex-col shrink-0 transition-[transform,visibility] duration-200 ease-out ${
          listOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'
        }`}
      >
        <div className="h-14 lg:h-16 px-4 flex items-center justify-between border-b border-hairline">
          <h2 className="heading-sm text-ink">Conversations</h2>
          <button onClick={() => setListOpen(false)} className="icon-btn lg:hidden -mr-2" aria-label="Close conversations">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleCreateSession} className="p-3 border-b border-hairline flex gap-2">
          <input
            type="text"
            required
            aria-label="New conversation title"
            placeholder="New conversation"
            value={newSessionTitle}
            onChange={(e) => setNewSessionTitle(e.target.value)}
            className="input !min-h-9 !py-1.5 !text-[14px]"
          />
          <button type="submit" className="btn-primary shrink-0" title="Create conversation">
            New
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {sessions.length === 0 && (
            <p className="micro text-ink-mute px-3 py-4">No conversations yet.</p>
          )}
          {sessions.map((sess) => {
            const active = activeSession?.id === sess.id;
            return (
              <div
                key={sess.id}
                onClick={() => handleSelectSession(sess)}
                className={`h-9 pl-3 pr-1 rounded-md flex items-center justify-between cursor-pointer group transition-colors ${
                  active
                    ? 'bg-primary-tint text-primary-text'
                    : 'text-ink-secondary hover:bg-canvas-soft hover:text-ink'
                }`}
              >
                <div className={`truncate text-[14px] mr-2 ${active ? 'font-normal' : ''}`}>{sess.title}</div>
                <button
                  onClick={(e) => handleDeleteSession(sess.id, e)}
                  className="icon-btn !w-7 !h-7 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:!text-danger"
                  title="Delete conversation"
                  aria-label={`Delete ${sess.title}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Chat workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full">

        {/* Toolbar */}
        <div className="h-14 lg:h-16 border-b border-hairline bg-canvas flex items-center justify-between px-3 sm:px-6 shrink-0 gap-2 sm:gap-4">
          <div className="flex items-center gap-1 min-w-0">
            <button
              onClick={() => setListOpen(true)}
              className="icon-btn lg:hidden shrink-0"
              aria-label="Show conversations"
              aria-expanded={listOpen}
              aria-controls="conversation-list"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <h1 className="heading-md text-ink truncate">
              {activeSession ? activeSession.title : 'Chat'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="provider" className="caption text-ink-mute hidden sm:block">Model</label>
            <select
              id="provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="input !w-auto max-w-[8.5rem] sm:max-w-none !min-h-9 !py-1.5 !text-[14px] pr-8"
            >
              {Object.entries(providerLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
            {!activeSession ? (
              <div className="py-24 flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-full bg-primary-tint text-primary-text flex items-center justify-center mb-4">
                  <Database className="w-5 h-5" />
                </div>
                <h2 className="display-md text-ink">Ask your documents</h2>
                <p className="text-ink-mute mt-2 max-w-sm">
                  Pick a conversation, or create a new one to start asking questions.
                </p>
                <button onClick={() => setListOpen(true)} className="btn-secondary mt-6 lg:hidden">
                  <PanelLeft className="w-4 h-4" />
                  Conversations
                </button>
              </div>
            ) : (
              <>
                {messages.length === 0 && !streamingText && (
                  <div className="py-16 text-center">
                    <p className="text-ink-mute">Ask a question in English, Hindi or Punjabi.</p>
                    {DEMO && (
                      <div className="mt-6 flex flex-wrap justify-center gap-2">
                        {SUGGESTED_QUESTIONS.map((q) => (
                          <button key={q} type="button" onClick={() => sendQuestion(q)} className="btn-secondary !text-[14px] !min-h-9">
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={
                        msg.sender === 'user'
                          ? 'max-w-[85%] px-4 py-2.5 rounded-[12px] rounded-br-[4px] bg-navy text-white'
                          : 'max-w-full w-full card px-5 py-4'
                      }
                    >
                      <div className="whitespace-pre-wrap leading-[1.55] text-[15px]">{msg.content}</div>

                      {/* Translation + sources */}
                      {msg.sender === 'ai' && (msg.query_translation || (msg.retrieved_chunks && msg.retrieved_chunks.length > 0)) && (
                        <div className="mt-4 pt-3 border-t border-hairline flex flex-col gap-2">
                          {msg.query_translation && (
                            <div className="flex items-center gap-1.5 micro text-ink-mute">
                              <Languages className="w-3.5 h-3.5 shrink-0" />
                              <span>Searched as: “{msg.query_translation}”</span>
                            </div>
                          )}

                          {msg.retrieved_chunks && msg.retrieved_chunks.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <BookOpen className="w-3.5 h-3.5 text-ink-mute" />
                              <span className="micro text-ink-mute mr-0.5">Sources</span>
                              {msg.retrieved_chunks.map((chunk: any, idx: number) => (
                                <button
                                  key={idx}
                                  onClick={() => setSelectedCitation(chunk)}
                                  className="tag-soft num hover:opacity-80 transition-opacity"
                                >
                                  p. {chunk.page}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Feedback + stats (AI messages) */}
                    {msg.sender === 'ai' && (
                      <div className="flex items-center gap-1 mt-1.5">
                        <button
                          onClick={() => openFeedbackModal(msg.id, 1)}
                          className={`icon-btn !w-7 !h-7 ${msg.feedback_rating === 1 ? '!text-success bg-success-bg' : ''}`}
                          title="Helpful"
                          aria-label="Mark as helpful"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => openFeedbackModal(msg.id, -1)}
                          className={`icon-btn !w-7 !h-7 ${msg.feedback_rating === -1 ? '!text-danger bg-danger-bg' : ''}`}
                          title="Not helpful"
                          aria-label="Mark as not helpful"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                        <span className="micro num text-ink-mute ml-1.5">
                          {msg.response_time_ms ? `${(msg.response_time_ms / 1000).toFixed(2)}s` : ''}
                          {msg.tokens_used ? ` · ${msg.tokens_used.toLocaleString()} tokens` : ''}
                        </span>
                      </div>
                    )}
                  </div>
                ))}

                {/* Streaming answer */}
                {streamingText && (
                  <div className="flex flex-col items-start">
                    <div className="w-full card px-5 py-4">
                      <div className="whitespace-pre-wrap leading-[1.55] text-[15px]">{streamingText}</div>
                    </div>
                    <span className="micro text-ink-mute mt-1.5 flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-primary-text animate-pulse" /> Writing answer…
                    </span>
                  </div>
                )}
              </>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Composer */}
        {activeSession && (
          <div className="border-t border-hairline bg-canvas shrink-0">
            <form onSubmit={handleSendMessage} className="max-w-3xl mx-auto px-3 sm:px-6 py-3 sm:py-4 flex gap-2 sm:gap-3 items-center">
              <input
                type="text"
                required
                aria-label="Message"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask in English, Hindi or Punjabi…"
                className="input flex-1"
              />
              <button type="submit" disabled={loading} className="btn-primary btn-lg shrink-0" aria-label="Send">
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Citation panel */}
      {selectedCitation && (
        <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-80 shadow-2 lg:shadow-none lg:static lg:z-auto border-l border-hairline bg-canvas flex flex-col shrink-0 h-full">
          <div className="h-14 lg:h-16 px-5 flex items-center justify-between border-b border-hairline">
            <h3 className="heading-sm text-ink">Source</h3>
            <button onClick={() => setSelectedCitation(null)} className="icon-btn" aria-label="Close source">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-5 overflow-y-auto flex-1">
            <div>
              <span className="eyebrow block mb-2">Page</span>
              <span className="tag-soft num">p. {selectedCitation.page}</span>
            </div>
            <div>
              <span className="eyebrow block mb-2">Excerpt</span>
              <p className="text-[14px] text-ink-secondary bg-canvas-soft border border-hairline rounded-md p-3 leading-[1.55]">
                {selectedCitation.text}
              </p>
            </div>
          </div>
        </aside>
      )}

      {/* Feedback modal */}
      {feedbackMsgId && (
        <div className="modal-backdrop" onClick={() => setFeedbackMsgId(null)}>
          <div
            className="modal max-w-md space-y-5"
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <span className={`w-9 h-9 rounded-full flex items-center justify-center ${
                feedbackRating > 0 ? 'bg-success-bg text-success' : 'bg-danger-bg text-danger'
              }`}>
                {feedbackRating > 0 ? <ThumbsUp className="w-4 h-4" /> : <ThumbsDown className="w-4 h-4" />}
              </span>
              <h3 id="feedback-title" className="heading-md text-ink">
                {feedbackRating > 0 ? 'What was helpful?' : 'What went wrong?'}
              </h3>
            </div>

            <div>
              <label htmlFor="feedback-comment" className="label">Comment (optional)</label>
              <textarea
                id="feedback-comment"
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Tell us about this answer"
                rows={3}
                className="input resize-none"
              />
            </div>

            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setFeedbackMsgId(null)} className="btn-ghost">
                Cancel
              </button>
              <button type="button" onClick={handleFeedbackSubmit} className="btn-primary">
                Submit feedback
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
