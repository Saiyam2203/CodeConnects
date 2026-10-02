import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationService } from '../services/dataService';
import { useSocket } from '../context/SocketContext';
import Avatar from '../components/Avatar';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatDate } from '../utils/helpers';
import { notify } from '../utils/toast';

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

const PAGE_SIZE = 30;

export default function NotificationsPage() {
  const socket = useSocket();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const res = await notificationService.getNotifications({ limit: PAGE_SIZE });
      const list = res.data.notifications || [];
      setItems(list);
      setHasMore(list.length === PAGE_SIZE);
    } catch {
      notify.networkError();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Realtime arrivals while on this page.
  useEffect(() => {
    if (!socket) return;
    const off = socket.subscribe?.('notification:new', (n) => {
      if (!n?.id) return;
      setItems((prev) => (prev.some((x) => x.id === n.id) ? prev : [n, ...prev]));
    });
    return () => off?.();
  }, [socket]);

  const loadMore = async () => {
    if (loadingMore || !hasMore || items.length === 0) return;
    setLoadingMore(true);
    try {
      const oldest = items[items.length - 1].id;
      const res = await notificationService.getNotifications({ limit: PAGE_SIZE, before: oldest });
      const list = res.data.notifications || [];
      setItems((prev) => [...prev, ...list.filter((n) => !prev.some((x) => x.id === n.id))]);
      setHasMore(list.length === PAGE_SIZE);
    } catch {
      notify.networkError();
    } finally {
      setLoadingMore(false);
    }
  };

  const markOne = async (n) => {
    if (n.is_read) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    try {
      await notificationService.markAsRead(n.id);
    } catch {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: false } : x)));
      notify.networkError();
    }
  };

  const markAll = async () => {
    try {
      await notificationService.markAllAsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      notify.success('All notifications marked as read.');
    } catch {
      notify.networkError();
    }
  };

  if (loading) return <LoadingSpinner text="Loading notifications..." />;

  return (
    <div className="page-container" style={{ maxWidth: '720px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="page-subtitle">Follows, likes, comments and messages.</p>
        </div>
        {items.some((n) => !n.is_read) && (
          <button className="btn btn-secondary btn-sm" onClick={markAll}>
            Mark all as read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon="🔔" title="No notifications yet" description="When someone follows you, likes your post or comments, you'll see it here instantly." />
      ) : (
        <div className="notif-page-list">
          {items.map((n) => (
            <Link
              key={n.id}
              to={notifLink(n)}
              className={`notif-page-item ${n.is_read ? '' : 'unread'}`}
              onClick={() => markOne(n)}
            >
              <Avatar src={n.actor_profile_image} name={n.actor_name} />
              <div className="notif-item-body">
                <div className="notif-item-text">
                  <span className="notif-type">{typeIcon(n.type)}</span> {n.message || 'New activity.'}
                </div>
                <div className="notif-item-time">{formatDate(n.created_at)}</div>
              </div>
              {!n.is_read && <span className="notif-dot" />}
            </Link>
          ))}
          {hasMore && (
            <button className="btn btn-secondary btn-full" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
