import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

export const SocketContext = createContext(null);

export function useSocket() {
  return useContext(SocketContext);
}

/**
 * SocketProvider — single authenticated Socket.IO connection.
 *
 * Auth rides the HttpOnly `cc_access` cookie, which the browser attaches
 * to the same-origin handshake automatically (nginx/vite proxy) — no JWT
 * is readable from JavaScript. The connection is gated on AuthContext's
 * `user`: login connects, logout (or session loss) disconnects.
 * - One connection per app (no duplicate listeners; components subscribe
 *   via `subscribe(event, handler)` which cleans up automatically;
 *   handlers registered before connect are attached on connect).
 * - If the access cookie expired mid-session, a refresh is attempted on
 *   `connect_error` so the engine's automatic retry then succeeds with
 *   fresh cookies instead of failing forever.
 * - Gracefully stays offline if the server has no Socket.IO yet.
 */
export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const connectPendingRef = useRef(false);
  const handlersRef = useRef(new Map());

  const disconnect = useCallback(() => {
    try {
      socketRef.current?.disconnect();
    } catch {
      // ignore
    }
    socketRef.current = null;
    // Keep handlersRef entries so a later connect() re-attaches them.
    setConnected(false);
  }, []);

  const connect = useCallback(async () => {
    if (!user) return;
    // Avoid duplicate connections (StrictMode double-mount, polling).
    if (socketRef.current?.connected || connectPendingRef.current) return;
    connectPendingRef.current = true;
    try {
      const { io } = await import('socket.io-client');
      // User may have logged out while the import was loading.
      if (socketRef.current?.connected) return;

      const socket = io(import.meta.env.VITE_SOCKET_URL || undefined, {
        withCredentials: true,
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1500,
        timeout: 10000,
      });

      socket.on('connect', () => setConnected(true));
      socket.on('disconnect', () => setConnected(false));
      socket.on('connect_error', async () => {
        setConnected(false);
        // Access cookie may have expired — rotate it so the next
        // automatic retry authenticates. Failures are swallowed: the
        // engine keeps retrying and api failures surface via toasts.
        try {
          await api.post('/auth/refresh');
        } catch {
          // ignore (offline, logged out elsewhere, or revoked)
        }
      });

      // Attach all subscriptions registered via subscribe(), including
      // ones added before the socket existed (e.g. right after login).
      handlersRef.current.forEach((handlers, event) => {
        handlers.forEach((handler) => {
          try {
            socket.on(event, handler);
          } catch {
            // ignore
          }
        });
      });

      socketRef.current = socket;
    } catch {
      setConnected(false);
    } finally {
      connectPendingRef.current = false;
    }
  }, [user]);

  // Follow the session: connect on login/restore, disconnect on logout/expiry.
  useEffect(() => {
    if (user) {
      connect();
    } else {
      disconnect();
    }
  }, [user, connect, disconnect]);

  const subscribe = useCallback((event, handler) => {
    if (!handler) return () => {};
    const list = handlersRef.current.get(event) || new Set();
    list.add(handler);
    handlersRef.current.set(event, list);
    const socket = socketRef.current;
    if (socket) {
      try {
        socket.on(event, handler);
      } catch {
        // ignore
      }
    }
    return () => {
      list.delete(handler);
      try {
        socketRef.current?.off(event, handler);
      } catch {
        // ignore
      }
    };
  }, []);

  const emit = useCallback((event, payload, ack) => {
    socketRef.current?.emit(event, payload, ack);
  }, []);

  return (
    <SocketContext.Provider value={{ connected, subscribe, emit, disconnect }}>
      {children}
    </SocketContext.Provider>
  );
}
