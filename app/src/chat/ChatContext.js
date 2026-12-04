// Community chat state for the whole app: one live connection while signed in (paused when
// the app is in the background), the loaded messages, and the unread count for the tab badge.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import * as ImageManipulator from 'expo-image-manipulator';
import { api, API_URL, getToken } from '../api';
import { useAuth } from '../auth/AuthContext';

const ChatContext = createContext(null);
export const useChat = () => useContext(ChatContext);

export const REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '✅'];
const AUTH_ERRORS = ['NO_TOKEN', 'INVALID_TOKEN', 'ACCOUNT_DISABLED', 'SESSION_REPLACED'];

const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);

// Shrinks a photo to at most 1280px and uploads it; returns { file, w, h } for the message.
async function uploadPhoto(local) {
  const resize = local.width >= local.height ? { width: Math.min(1200, local.width || 1200) } : { height: Math.min(1200, local.height || 1200) };
  const out = await ImageManipulator.manipulateAsync(local.uri, [{ resize }], {
    compress: 0.6, // ~150–400 KB: readable text, and well under proxy upload limits
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  return api('/chat/images', { method: 'POST', body: { data: out.base64, w: out.width, h: out.height } });
}

export function ChatProvider({ children }) {
  const { user, updateUser } = useAuth();
  const me = user ? String(user.id) : null;
  const [messages, setMessages] = useState([]); // oldest → newest
  const [more, setMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [online, setOnline] = useState(0);
  const [typing, setTyping] = useState(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState(null);
  const socketRef = useRef(null);
  const focused = useRef(false);
  const typingTimer = useRef(null);
  const messagesRef = useRef([]);
  messagesRef.current = messages;

  // Adds or replaces messages by id, keeping order by time.
  const merge = useCallback((incoming, { onlyExisting = false } = {}) => {
    setMessages((list) => {
      const map = new Map(list.map((m) => [m.id, m]));
      for (const m of incoming) {
        if (onlyExisting && !map.has(m.id)) continue;
        map.set(m.id, { ...map.get(m.id), ...m, pending: false, failed: false });
      }
      return [...map.values()].sort(byTime);
    });
  }, []);

  const loadLatest = useCallback(async () => {
    try {
      const d = await api('/chat/messages?limit=40');
      setError(null);
      setMessages((list) => {
        // Keep unsent messages, plus anything older already loaded; refresh the rest.
        const map = new Map(list.map((m) => [m.id, m]));
        for (const m of d.messages) map.set(m.id, m);
        return [...map.values()].sort(byTime);
      });
      setMore((prev) => prev || d.more);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  // After a reconnect: fetch everything sent since the newest message we have, so nothing in
  // between goes missing. If a lot was missed, start again from the latest page instead.
  const catchUp = useCallback(async () => {
    const newest = [...messagesRef.current].reverse().find((m) => !m.pending && !m.failed && !String(m.id).startsWith('tmp-'));
    if (!newest) return loadLatest();
    try {
      let after = newest.id;
      for (let page = 0; page < 3; page++) {
        const d = await api(`/chat/messages?after=${after}&limit=60`);
        merge(d.messages);
        if (!d.more) return;
        after = d.messages[d.messages.length - 1].id;
      }
      setMessages((list) => list.filter((m) => m.pending || m.failed)); // too far behind: reset
      setMore(false);
      await loadLatest();
    } catch {
      loadLatest();
    }
  }, [loadLatest, merge]);

  useEffect(() => {
    if (!me) return undefined;
    setMessages([]);
    setMore(false);
    setUnread(0);
    loadLatest();

    const socket = io(API_URL, {
      // WebSocket first, with long-polling as a fallback for proxies that don't pass WebSockets.
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      auth: (cb) => cb({ token: getToken() }),
      reconnectionDelay: 1500,
      reconnectionDelayMax: 15000,
    });
    socketRef.current = socket;
    socket.on('connect', () => {
      setStatus('online');
      catchUp(); // fill in anything missed while disconnected
    });
    socket.on('disconnect', () => setStatus('offline'));
    socket.on('connect_error', (err) => {
      setStatus('offline');
      if (AUTH_ERRORS.includes(err?.data?.code)) socket.disconnect(); // signed out: stop retrying
    });
    socket.on('message', (m) => {
      merge([m]);
      if (!focused.current && m.user !== me) setUnread((n) => n + 1);
    });
    socket.on('update', (m) => merge([m], { onlyExisting: true }));
    socket.on('online', setOnline);
    // Someone changed their profile picture: show it on all their messages.
    socket.on('avatar', ({ user: uid, avatar }) => {
      setMessages((list) => list.map((m) => (m.user === uid ? { ...m, avatar } : m)));
      if (uid === me) updateUser({ avatar });
    });
    socket.on('typing', ({ name }) => {
      setTyping(name);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(null), 3500);
    });

    // No live connection while the app is in the background.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && !socket.connected) socket.connect();
      if (s === 'background') socket.disconnect();
    });
    return () => {
      sub.remove();
      clearTimeout(typingTimer.current);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [me, loadLatest, merge, catchUp, updateUser]);

  const emit = useCallback((event, payload) => {
    const socket = socketRef.current;
    if (!socket?.connected) return Promise.resolve({ ok: false, message: 'Not connected. Check your internet and try again.' });
    return new Promise((resolve) => {
      socket.timeout(12000).emit(event, payload, (err, res) => resolve(err ? { ok: false, message: 'No reply from the server. Try again.' } : res));
    });
  }, []);

  // Optimistic send: the message shows at once (greyed) and is swapped for the server copy.
  const send = useCallback(
    async ({ text, photo, doubt, replyTo, retryId }) => {
      const tempId = retryId || `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const draft = {
        id: tempId,
        user: me,
        name: user?.name || 'You',
        role: user?.role,
        avatar: user?.avatar || null,
        text: text || '',
        localPhoto: photo || null,
        image: null,
        doubt: Boolean(doubt),
        replyTo: replyTo ? { id: replyTo.id, name: replyTo.name, text: (replyTo.text || '').slice(0, 160), image: Boolean(replyTo.image) } : null,
        replies: 0,
        reactions: [],
        createdAt: new Date().toISOString(),
        pending: true,
        failed: false,
        retry: { text, photo, doubt, replyTo },
      };
      setMessages((list) => [...list.filter((m) => m.id !== tempId), draft].sort(byTime));

      const markFailed = (message) =>
        setMessages((list) => list.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true, error: message } : m)));

      let image = null;
      if (photo) {
        try {
          image = await uploadPhoto(photo);
        } catch (e) {
          return markFailed(e.message || 'The photo could not be uploaded.');
        }
      }
      const res = await emit('send', { text, image, doubt: Boolean(doubt), replyTo: replyTo?.id || null });
      if (!res?.ok) return markFailed(res?.message || 'Not sent.');
      setMessages((list) => {
        const rest = list.filter((m) => m.id !== tempId && m.id !== res.message.id);
        return [...rest, res.message].sort(byTime);
      });
    },
    [emit, me, user]
  );

  const discard = useCallback((id) => setMessages((list) => list.filter((m) => m.id !== id)), []);

  const react = useCallback(
    async (id, emoji) => {
      // Show the change at once; the server's 'update' confirms (or corrects) it.
      setMessages((list) =>
        list.map((m) => {
          if (m.id !== id) return m;
          const had = m.reactions.some((r) => r.emoji === emoji && r.users.includes(me));
          let reactions = m.reactions.map((r) => ({ ...r, users: r.users.filter((u) => u !== me) }));
          if (!had) {
            const r = reactions.find((x) => x.emoji === emoji);
            if (r) r.users = [...r.users, me];
            else reactions = [...reactions, { emoji, users: [me] }];
          }
          return { ...m, reactions: reactions.filter((r) => r.users.length) };
        })
      );
      const res = await emit('react', { id, emoji });
      if (res?.ok) merge([res.message], { onlyExisting: true });
      else loadLatest();
      return res;
    },
    [emit, me, merge, loadLatest]
  );

  // Shows the new text at once; puts the old one back if the server refuses.
  const edit = useCallback(
    async (id, text) => {
      const before = messagesRef.current.find((m) => m.id === id);
      setMessages((list) => list.map((m) => (m.id === id ? { ...m, text, editedAt: new Date().toISOString() } : m)));
      const res = await emit('edit', { id, text });
      if (res?.ok) merge([res.message], { onlyExisting: true });
      else if (before) setMessages((list) => list.map((m) => (m.id === id ? before : m)));
      return res;
    },
    [emit, merge]
  );

  const remove = useCallback((id) => emit('delete', { id }), [emit]);
  const report = useCallback((id) => emit('report', { id }), [emit]);

  const lastTyping = useRef(0);
  const notifyTyping = useCallback(() => {
    if (Date.now() - lastTyping.current < 2500) return;
    lastTyping.current = Date.now();
    socketRef.current?.connected && socketRef.current.emit('typing');
  }, []);

  const loadOlder = useCallback(async () => {
    const oldest = messages.find((m) => !m.pending && !m.failed);
    if (!more || loadingOlder || !oldest) return;
    setLoadingOlder(true);
    try {
      const d = await api(`/chat/messages?before=${oldest.id}&limit=40`);
      merge(d.messages);
      setMore(d.more);
    } catch {
      // keep what we have; the user can scroll again
    } finally {
      setLoadingOlder(false);
    }
  }, [messages, more, loadingOlder, merge]);

  const setFocused = useCallback((v) => {
    focused.current = v;
    if (v) setUnread(0);
  }, []);

  const value = useMemo(
    () => ({ me, isAdmin: user?.role === 'admin', messages, more, loadingOlder, status, online, typing, unread, error, send, discard, react, edit, remove, report, loadOlder, notifyTyping, setFocused, reload: loadLatest }),
    [me, user, messages, more, loadingOlder, status, online, typing, unread, error, send, discard, react, edit, remove, report, loadOlder, notifyTyping, setFocused, loadLatest]
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
