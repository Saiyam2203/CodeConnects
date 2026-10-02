import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationService } from '../services/dataService';
import { useSocket } from '../context/SocketContext';
import { formatDate } from '../utils/helpers';
import { notify } from '../utils/toast';
import Avatar from './Avatar';

function typeIcon(type) {
  if (type === 'follow') return '👥';
  if (type === 'like') return '❤️';
  if (type === 'comment') return '💬';
  if (type === 'message') return '✉️';
  return '🔔';
}

function notifLink(n) {
  if (n.post_id) return `/feed#post-${n.post_id}`;
  if (n.type === 'message') return '/messages';
  if (n.actor_id) return `/profile/${n.actor_id}`;
  return '/notifications';
}

/**
 * NotificationBell — header bell with unread badge + dropdown.
 * DB is the source of truth; Socket.IO only pushes new arrivals.
 */
export default function NotificationBell() {
  const socket = useSocket();
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const wrapRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const [countRes, listRes] = await Promise.all([
        notificationService.getUnreadCount(),
        notificationService.getNotifications({ limit: 10 }),
      ]);
      setUnread(countRes.data.unread_count || 0);
      setItems(listRes.data.notifications || []);
    } catch {
      // Leave silently — bell just stays empty when offline.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime arrivals: prepend (dedupe by id), bump badge, toast once.
  useEffect(() => {
    if (!socket) return;
    const off = socket.subscribe?.('notification:new', (n) => {
      if (!n?.id) return;
      setItems((prev) => (prev.some((x) => x.id === n.id) ? prev : [n, ...prev].slice(0, 10)));
      setUnread((u) => u + 1);
      notify.success(n.message || 'New notification.');
    });
    return () => off?.();
  }, [socket]);

  // Close dropdown on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open ]);

  const markAll = async (e) => {
    e.stopPropagation();
    try {
      await notificationService.markAllAsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnread(0);
    } catch {
      notify.networkError();
    }
  };

  const openItem = async (n) => {
    setOpen(false);
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      try {
        await notificationService.markAsRead(n.id);
      } catch {
        // Non-critical; list page will reconcile.
      }
    }
  };

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        className="icon-btn notif-bell"
        onClick={() => setOpen((v) => !v)}
        title="Notifications"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="notif-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && (
        <div className="notif-dropdown">
          <div className="notif-dropdown-head">
            <strong>Notifications</strong>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {unread > 0 && (
                <button className="link-blue" onClick={markAll}>Mark all read</button>
              )}
              <Link className="link-blue" to="/notifications" onClick={() => setOpen(false)}>View all</Link>
            </div>
          </div>
          <div className="notif-list">
            {loading && <div className="notif-empty">Loading…</div>}
            {!loading && items.length === 0 && (
              <div className="notif-empty">No notifications yet. <br />Likes, comments and follows will show up here.</div>
            )}
            {items.map((n) => (
              <Link
                key={n.id}
                to={notifLink(n)}
                className={`notif-item ${n.is_read ? '' : 'unread'}`}
                onClick={() => openItem(n)}
              >
                <Avatar src={n.actor_profile_image} name={n.actor_name} size="sm" />
                <div className="notif-item-body">
                  <div className="notif-item-text">
                    <span className="notif-type">{typeIcon(n.type)}</span> {n.message || 'New activity.'}
                  </div>
                  <div className="notif-item-time">{formatDate(n.created_at)}</div>
                </div>
                {!n.is_read && <span className="notif-dot" />}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
