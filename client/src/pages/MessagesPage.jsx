import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { messageService } from '../services/dataService';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../context/SocketContext';
import Avatar from '../components/Avatar';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatDate, truncateText } from '../utils/helpers';
import { notify } from '../utils/toast';

const MAX_LEN = 2000;

export default function MessagesPage() {
  const { user } = useAuth();
  const socket = useSocket();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [typingUser, setTypingUser] = useState(null);
  const bottomRef = useRef(null);
  const typingTimeout = useRef(null);
  const lastTypingSent = useRef(0);

  const active = conversations.find((c) => c.id === activeId) || null;

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }));
  }, []);

  const loadInbox = useCallback(async () => {
    try {
      const res = await messageService.getConversations();
      setConversations(res.data.conversations || []);
    } catch {
      notify.networkError();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  // Guards the deep-link open: this effect re-runs whenever `conversations`
  // changes, so without this a second POST could fire while the first is
  // still in flight (which used to create duplicate conversations).
  const openingUserRef = useRef(null);

  // Deep-link: /messages?user=<id> opens (or creates) that 1:1 conversation.
  useEffect(() => {
    const targetUser = searchParams.get('user');
    if (!targetUser || loading) return;
    const existing = conversations.find((c) => String(c.other_user_id) === String(targetUser));
    if (existing) {
      setActiveId(existing.id);
      setSearchParams({}, { replace: true });
      return;
    }
    if (openingUserRef.current === targetUser) return;
    openingUserRef.current = targetUser;
    (async () => {
      try {
        const res = await messageService.getOrCreateConversation(targetUser);
        const conv = res.data.conversation;
        setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
        setActiveId(conv.id);
      } catch (err) {
        notify.error(err.response?.data?.message || 'Unable to open conversation.');
      } finally {
        if (openingUserRef.current === targetUser) openingUserRef.current = null;
        setSearchParams({}, { replace: true });
      }
    })();
  }, [searchParams, conversations, loading, setSearchParams]);

  const loadMessages = useCallback(async (conversationId) => {
    setLoadingMessages(true);
    try {
      const res = await messageService.getMessages(conversationId);
      setMessages(res.data.messages || []);
      // Mark read (own view) and clear badge for this conversation.
      messageService.markConversationRead(conversationId).catch(() => {});
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
      scrollToBottom();
    } catch (err) {
      notify.error(err.response?.data?.message || 'Unable to load messages.');
    } finally {
      setLoadingMessages(false);
    }
  }, [scrollToBottom]);

  useEffect(() => {
    if (activeId) loadMessages(activeId);
    else setMessages([]);
  }, [activeId, loadMessages]);

  // Realtime inbound messages for any of my conversations.
  useEffect(() => {
    if (!socket) return;
    const offMsg = socket.subscribe?.('message:new', (msg) => {
      if (!msg?.conversation_id) return;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === msg.conversation_id);
        if (!exists) {
          // New conversation created by the other side — refresh inbox.
          loadInbox();
          return prev;
        }
        return prev
          .map((c) =>
            c.id === msg.conversation_id
              ? {
                  ...c,
                  last_message: msg.content,
                  last_message_created_at: msg.created_at,
                  unread_count: msg.conversation_id === activeId ? 0 : (c.unread_count || 0) + 1,
                }
              : c
          )
          .sort((a, b) => new Date(b.last_message_created_at || 0) - new Date(a.last_message_created_at || 0));
      });
      if (msg.conversation_id === activeId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        messageService.markConversationRead(msg.conversation_id).catch(() => {});
        scrollToBottom();
      }
    });
    const offTyping = socket.subscribe?.('message:typing', ({ conversationId: cid, userId: uid } = {}) => {
      if (cid !== activeId) return;
      setTypingUser(uid);
      clearTimeout(typingTimeout.current);
      typingTimeout.current = setTimeout(() => setTypingUser(null), 2500);
    });
    return () => {
      offMsg?.();
      offTyping?.();
      clearTimeout(typingTimeout.current);
    };
  }, [socket, activeId, loadInbox, scrollToBottom]);

  const handleSend = async (e) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || !activeId || sending) return;
    if (text.length > MAX_LEN) {
      notify.error(`Message is too long (max ${MAX_LEN} characters).`);
      return;
    }
    // Optimistic message with temp id.
    const tempId = `temp-${Date.now()}`;
    const optimistic = {
      id: tempId,
      conversation_id: activeId,
      sender_id: user.id,
      sender_name: user.name,
      sender_profile_image: user.profile_image || null,
      content: text,
      is_read: false,
      created_at: new Date().toISOString(),
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    setSending(true);
    scrollToBottom();
    try {
      const res = await messageService.sendMessage(activeId, text);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? res.data.data : m)));
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId ? { ...c, last_message: text, last_message_created_at: new Date().toISOString() } : c
        )
      );
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(text);
      notify.messageSentError(err);
    } finally {
      setSending(false);
    }
  };

  const handleTyping = (value) => {
    setDraft(value);
    // Throttled typing indicator (at most one event per 2s).
    const now = Date.now();
    if (socket && activeId && now - lastTypingSent.current > 2000 && value.trim()) {
      lastTypingSent.current = now;
      socket.emit?.('message:typing', { conversationId: activeId });
    }
  };

  const selectConversation = (id) => {
    setActiveId(id);
    setTypingUser(null);
  };

  if (loading) return <LoadingSpinner text="Loading messages..." />;

  return (
    <div className="page-container" style={{ maxWidth: '1000px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Messages</h1>
          <p className="page-subtitle">Private conversations with developers you&apos;re connected with.</p>
        </div>
      </div>

      {conversations.length === 0 ? (
        <EmptyState
          icon="💬"
          title="No conversations yet"
          description="Follow a developer (or get a follower), then open their profile and tap Message to start chatting."
        />
      ) : (
        <div className="messages-layout">
          {/* Conversation list */}
          <aside className={`conversations-list ${activeId ? 'hidden-mobile' : ''}`}>
            {conversations.map((c) => (
              <button
                key={c.id}
                className={`conversation-item ${c.id === activeId ? 'active' : ''}`}
                onClick={() => selectConversation(c.id)}
              >
                <Avatar src={c.other_user_profile_image} name={c.other_user_name} />
                <span className="conversation-item-body">
                  <span className="conversation-item-top">
                    <strong>{c.other_user_name}</strong>
                    {c.last_message_created_at && (
                      <span className="conversation-time">{formatDate(c.last_message_created_at)}</span>
                    )}
                  </span>
                  <span className="conversation-preview">
                    {truncateText(c.last_message || 'Say hello! 👋', 48)}
                  </span>
                </span>
                {c.unread_count > 0 && (
                  <span className="notif-badge conversation-badge">{c.unread_count > 99 ? '99+' : c.unread_count}</span>
                )}
              </button>
            ))}
          </aside>

          {/* Chat window */}
          <section className={`chat-window ${activeId ? '' : 'hidden-mobile'}`}>
            {!active ? (
              <div className="chat-empty">Select a conversation to start messaging.</div>
            ) : (
              <>
                <div className="chat-header">
                  <button className="btn btn-ghost btn-sm chat-back" onClick={() => setActiveId(null)}>
                    ← Back
                  </button>
                  <span
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}
                    onClick={() => navigate(`/profile/${active.other_user_id}`)}
                  >
                    <Avatar src={active.other_user_profile_image} name={active.other_user_name} size="sm" />
                    <strong>{active.other_user_name}</strong>
                  </span>
                  {typingUser && <span className="chat-typing">typing…</span>}
                </div>

                <div className="chat-messages">
                  {loadingMessages && <div className="chat-loading">Loading messages…</div>}
                  {!loadingMessages && messages.length === 0 && (
                    <div className="chat-empty">No messages yet. Say hello! 👋</div>
                  )}
                  {messages.map((m) => {
                    const mine = m.sender_id === user?.id;
                    return (
                      <div key={m.id} className={`chat-bubble-row ${mine ? 'mine' : 'theirs'}`} style={m.pending ? { opacity: 0.6 } : undefined}>
                        {!mine && <Avatar src={m.sender_profile_image} name={m.sender_name} size="sm" />}
                        <div className="chat-bubble">
                          <div className="chat-bubble-text">{m.content}</div>
                          <div className="chat-bubble-time">{formatDate(m.created_at)}</div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                <form className="chat-input" onSubmit={handleSend}>
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => handleTyping(e.target.value.slice(0, MAX_LEN))}
                    placeholder={`Message ${active.other_user_name?.split(' ')[0] || ''}…`}
                    disabled={sending}
                    aria-label="Write a message"
                    maxLength={MAX_LEN}
                  />
                  <button className="btn btn-primary btn-sm" type="submit" disabled={sending || !draft.trim()}>
                    {sending ? '…' : 'Send'}
                  </button>
                </form>
                <div className="chat-counter">{draft.length}/{MAX_LEN}</div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
