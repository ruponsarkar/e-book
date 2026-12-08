// Chat for the whole app: one live connection while signed in (paused when the app is in the
// background). The community chat ('global') is kept here all the time, for the tab badge;
// team chats ('team:<id>') use the same connection through useRoomChat(room).
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import * as ImageManipulator from 'expo-image-manipulator';
import { api, API_URL, getToken } from '../api';
import { useAuth } from '../auth/AuthContext';

const ChatContext = createContext(null);
export const useChat = () => useContext(ChatContext)?.global;
export const useChatCore = () => useContext(ChatContext)?.core;

export const REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '✅'];
export const GLOBAL = 'global';
const AUTH_ERRORS = ['NO_TOKEN', 'INVALID_TOKEN', 'ACCOUNT_DISABLED', 'SESSION_REPLACED'];

const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);
const roomOf = (m) => m.room || GLOBAL;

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

// Messages, paging, sending and reactions for one room, on the shared connection.
function useRoomState(room, core) {
  const { me, user, emit, subscribe, status } = core;
  const [messages, setMessages] = useState([]); // oldest → newest
  const [more, setMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [typing, setTyping] = useState(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState(null);
  const focused = useRef(false);
  const typingTimer = useRef(null);
  const messagesRef = useRef([]);
  messagesRef.current = messages;
  const q = `room=${encodeURIComponent(room)}`;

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
      const d = await api(`/chat/messages?${q}&limit=40`);
      setError(null);
      setMessages((list) => {
        const map = new Map(list.map((m) => [m.id, m]));
        for (const m of d.messages) map.set(m.id, m);
        return [...map.values()].sort(byTime);
      });
      setMore((prev) => prev || d.more);
    } catch (e) {
      setError(e.message);
    }
  }, [q]);

  // After a reconnect: fetch everything sent since the newest message we have.
  const catchUp = useCallback(async () => {
    const newest = [...messagesRef.current].reverse().find((m) => !m.pending && !m.failed && !String(m.id).startsWith('tmp-'));
    if (!newest) return loadLatest();
    try {
      let after = newest.id;
      for (let page = 0; page < 3; page++) {
        const d = await api(`/chat/messages?${q}&after=${after}&limit=60`);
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
  }, [q, loadLatest, merge]);

  useEffect(() => {
    if (!me) return undefined;
    setMessages([]);
    setMore(false);
    setUnread(0);
    loadLatest();
    const off = subscribe((event, data) => {
      if (event === 'connect') return catchUp();
      if (event === 'message' && roomOf(data) === room) {
        merge([data]);
        if (!focused.current && data.user !== me && !data.system) setUnread((n) => n + 1);
      } else if (event === 'update' && roomOf(data) === room) merge([data], { onlyExisting: true });
      else if (event === 'avatar') setMessages((list) => list.map((m) => (m.user === data.user ? { ...m, avatar: data.avatar } : m)));
      else if (event === 'typing' && (data.room || GLOBAL) === room) {
        setTyping(data.name);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(null), 3500);
      }
      return undefined;
    });
    return () => {
      off();
      clearTimeout(typingTimer.current);
    };
  }, [me, room, subscribe, loadLatest, catchUp, merge]);

  // Optimistic send: the message shows at once (greyed) and is swapped for the server copy.
  const send = useCallback(
    async ({ text, photo, doubt, replyTo, retryId, questionId, source, question }) => {
      const tempId = retryId || `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const draft = {
        id: tempId,
        room,
        user: me,
        name: user?.name || 'You',
        role: user?.role,
        avatar: user?.avatar || null,
        text: text || '',
        localPhoto: photo || null,
        image: null,
        question: question || null,
        doubt: Boolean(doubt),
        replyTo: replyTo ? { id: replyTo.id, name: replyTo.name, text: (replyTo.text || '').slice(0, 160), image: Boolean(replyTo.image) } : null,
        replies: 0,
        reactions: [],
        createdAt: new Date().toISOString(),
        pending: true,
        failed: false,
        retry: { text, photo, doubt, replyTo, questionId, source, question },
      };
      setMessages((list) => [...list.filter((m) => m.id !== tempId), draft].sort(byTime));
      const markFailed = (message, code) => {
        setMessages((list) => list.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true, error: message } : m)));
        return { ok: false, message, code };
      };
      let image = null;
      if (photo) {
        try {
          image = await uploadPhoto(photo);
        } catch (e) {
          return markFailed(e.message || 'The photo could not be uploaded.');
        }
      }
      const res = await emit('send', { room, text, image, doubt: Boolean(doubt), replyTo: replyTo?.id || null, questionId: questionId || null, source: source || '' });
      if (!res?.ok) {
        // A locked feature: take the draft away instead of leaving a failed bubble.
        if (res?.code === 'PREMIUM') setMessages((list) => list.filter((m) => m.id !== tempId));
        else markFailed(res?.message || 'Not sent.', res?.code);
        return res;
      }
      setMessages((list) => {
        const rest = list.filter((m) => m.id !== tempId && m.id !== res.message.id);
        return [...rest, res.message].sort(byTime);
      });
      return res;
    },
    [emit, me, user, room]
  );

  const discard = useCallback((id) => setMessages((list) => list.filter((m) => m.id !== id)), []);

  const react = useCallback(
    async (id, emoji) => {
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
    core.socketRef.current?.connected && core.socketRef.current.emit('typing', { room });
  }, [core.socketRef, room]);

  const loadOlder = useCallback(async () => {
    const oldest = messages.find((m) => !m.pending && !m.failed);
    if (!more || loadingOlder || !oldest) return;
    setLoadingOlder(true);
    try {
      const d = await api(`/chat/messages?${q}&before=${oldest.id}&limit=40`);
      merge(d.messages);
      setMore(d.more);
    } catch {
      // keep what we have; the user can scroll again
    } finally {
      setLoadingOlder(false);
    }
  }, [messages, more, loadingOlder, merge, q]);

  const setFocused = useCallback((v) => {
    focused.current = v;
    if (v) setUnread(0);
  }, []);

  return useMemo(
    () => ({ room, me, isAdmin: user?.role === 'admin', messages, more, loadingOlder, status, typing, unread, error, send, discard, react, edit, remove, report, loadOlder, notifyTyping, setFocused, reload: loadLatest }),
    [room, me, user, messages, more, loadingOlder, status, typing, unread, error, send, discard, react, edit, remove, report, loadOlder, notifyTyping, setFocused, loadLatest]
  );
}

export function ChatProvider({ children }) {
  const { user, updateUser, setUnread: setNoticeUnread } = useAuth();
  const me = user ? String(user.id) : null;
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [online, setOnline] = useState(0);
  const socketRef = useRef(null);
  const listeners = useRef(new Set());

  const fire = useCallback((event, data) => {
    for (const fn of listeners.current) fn(event, data);
  }, []);
  const subscribe = useCallback((fn) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  useEffect(() => {
    if (!me) return undefined;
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
      fire('connect');
    });
    socket.on('disconnect', () => setStatus('offline'));
    socket.on('connect_error', (err) => {
      setStatus('offline');
      if (AUTH_ERRORS.includes(err?.data?.code)) socket.disconnect(); // signed out: stop retrying
    });
    for (const ev of ['message', 'update', 'typing']) socket.on(ev, (d) => fire(ev, d));
    socket.on('online', setOnline);
    // Someone changed their profile picture: show it on all their messages.
    socket.on('avatar', (d) => {
      fire('avatar', d);
      if (d.user === me) updateUser({ avatar: d.avatar });
    });
    // Joined or left a team: start or stop getting its messages.
    socket.on('teams', () => {
      socket.emit('rooms', {}, () => {});
      fire('teams');
    });
    // A new notification (team invite, challenge, …): the bell updates at once.
    socket.on('notify', (n) => {
      setNoticeUnread?.((x) => x + 1);
      fire('notify', n);
    });

    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && !socket.connected) socket.connect();
      if (s === 'background') socket.disconnect();
    });
    return () => {
      sub.remove();
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [me, fire, updateUser, setNoticeUnread]);

  const emit = useCallback((event, payload) => {
    const socket = socketRef.current;
    if (!socket?.connected) return Promise.resolve({ ok: false, message: 'Not connected. Check your internet and try again.' });
    return new Promise((resolve) => {
      socket.timeout(12000).emit(event, payload, (err, res) => resolve(err ? { ok: false, message: 'No reply from the server. Try again.' } : res));
    });
  }, []);

  const core = useMemo(() => ({ me, user, emit, subscribe, status, socketRef }), [me, user, emit, subscribe, status]);
  const globalRoom = useRoomState(GLOBAL, core);
  const global = useMemo(() => ({ ...globalRoom, online }), [globalRoom, online]);
  const value = useMemo(() => ({ core, global }), [core, global]);
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

// A team chat (or any room other than the community chat), on the shared connection.
export function useRoomChat(room) {
  const core = useChatCore();
  return useRoomState(room, core);
}

// Listen to app-wide live events ('teams', 'notify', …) from any screen.
export function useChatEvents(handler) {
  const core = useChatCore();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => core?.subscribe((event, data) => ref.current(event, data)), [core]);
}
