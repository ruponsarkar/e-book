import React, { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import KeyboardScreen from '../components/KeyboardScreen';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { API_URL, getToken } from '../api';
import { GLOBAL, REACTIONS, useChat, useRoomChat } from '../chat/ChatContext';
import SharedQuestion from '../chat/SharedQuestion';
import { askUpgrade, usePremium } from '../ui/kit';
import { ProfileSheet, ReactionsSheet } from '../chat/Sheets';
import Avatar from '../components/Avatar';
import { GOLD, PAPER, SERIF } from '../components/BookCover';

const NAVY = '#1f3a5f';
const INK = '#2b2418';
const MUTED = '#8a7a5c';
const LINE = '#e6dcc8';
const DOUBT = '#b4532a';

const time = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
function dayLabel(d) {
  const date = new Date(d);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === y.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
const imageSource = (url) => ({ uri: `${API_URL}${url}`, headers: { Authorization: `Bearer ${getToken()}` } });

// The community chat (a tab) and team chats (route param `room`, e.g. 'team:<id>') share this screen.
export default function ChatScreen({ navigation, route }) {
  const room = route?.params?.room;
  return room && room !== GLOBAL ? <TeamChat navigation={navigation} route={route} room={room} /> : <GlobalChat navigation={navigation} />;
}

function GlobalChat({ navigation }) {
  const chat = useChat();
  return <ChatView navigation={navigation} chat={chat} />;
}

function TeamChat({ navigation, route, room }) {
  const chat = useRoomChat(room);
  const name = route.params?.name;
  const color = route.params?.color;
  const team = useMemo(() => ({ id: room.slice(5), name: name || 'Team chat', color }), [room, name, color]);
  return <ChatView navigation={navigation} chat={chat} team={team} />;
}

function ChatView({ navigation, chat, team }) {
  const premium = usePremium();
  // Premium locks apply to the community chat only; a team chat is already a Premium space.
  const replyLocked = !team && premium.isLocked('chatReply');
  const postLocked = !team && premium.isLocked('chatPost');
  const [picks, setPicks] = useState({}); // answers tapped on shared questions, by message id
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const [doubt, setDoubt] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null); // own message being edited
  const [profileId, setProfileId] = useState(null);
  const [reactionsId, setReactionsId] = useState(null);
  const draftBeforeEdit = useRef('');
  const [menuFor, setMenuFor] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [flash, setFlash] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useFocusEffect(
    useCallback(() => {
      chat.setFocused(true);
      return () => chat.setFocused(false);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chat.setFocused])
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <View>
          <Text style={styles.headerTitle} numberOfLines={1}>{team ? team.name : 'Community'}</Text>
          <Text style={styles.headerSub}>
            {chat.status === 'online' ? (team ? '● Team chat' : `● ${chat.online} online`) : chat.status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
          </Text>
        </View>
      ),
      ...(team
        ? {
            headerRight: () => (
              <Pressable onPress={() => navigation.navigate('Team', { id: team.id })} hitSlop={10} accessibilityLabel="Team page">
                <Ionicons name="people-circle-outline" size={28} color={NAVY} />
              </Pressable>
            ),
          }
        : {}),
    });
  }, [navigation, chat.status, chat.online, team]);

  // A send refused for Premium: offer the upgrade (the draft is put back in the box).
  const sendChecked = async (payload) => {
    const r = await chat.send(payload);
    if (r?.code === 'PREMIUM') {
      if (payload.text) setText((cur) => cur || payload.text);
      if (payload.replyTo) setReplyTo(payload.replyTo);
      askUpgrade(navigation, r.message);
    }
    return r;
  };

  // The list is inverted (newest at the bottom), so data runs newest → oldest.
  const data = useMemo(() => [...chat.messages].reverse(), [chat.messages]);

  const pickPhoto = () => {
    const open = async (camera) => {
      // The gallery uses Android's photo picker, which needs no permission; only the camera asks.
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        return Alert.alert('Permission needed', 'Allow camera access in your phone settings to take a photo.');
      }
      const opts = { mediaTypes: ['images'], quality: 1, allowsEditing: true };
      let res;
      try {
        res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      } catch {
        // e.g. a tablet or Chromebook without a camera
        return Alert.alert(camera ? 'Camera not available' : 'Could not open your photos', camera ? 'Choose a photo from your gallery instead.' : 'Please try again.');
      }
      if (!res.canceled && res.assets?.[0]) {
        const a = res.assets[0];
        setPhoto({ uri: a.uri, width: a.width, height: a.height });
      }
    };
    Alert.alert('Send a photo', 'A question from your book, your working, a diagram…', [
      { text: 'Take photo', onPress: () => open(true) },
      { text: 'Choose from gallery', onPress: () => open(false) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const startEdit = (m) => {
    setMenuFor(null);
    draftBeforeEdit.current = editing ? draftBeforeEdit.current : text;
    setReplyTo(null);
    setEditing(m);
    setText(m.text || '');
    setTimeout(() => inputRef.current?.focus(), 50);
  };
  const cancelEdit = () => {
    setEditing(null);
    setText(draftBeforeEdit.current);
    draftBeforeEdit.current = '';
  };

  const submit = () => {
    const body = text.trim();
    if (editing) {
      const m = editing;
      if (!body && !m.image) return Alert.alert('Message is empty', 'Write something, or delete the message instead.');
      cancelEdit();
      if (body === (m.text || '').trim()) return;
      chat.edit(m.id, body).then((r) => !r?.ok && Alert.alert('Not edited', r?.message || 'Try again.'));
      return;
    }
    if (!body && !photo) return;
    if (replyTo && replyLocked) return askUpgrade(navigation, 'Replying in the community chat is a Premium feature. Upgrade to join the conversation.');
    sendChecked({ text: body, photo, doubt, replyTo });
    setText('');
    setPhoto(null);
    setDoubt(false);
    setReplyTo(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const startReply = (m) => {
    setMenuFor(null);
    if (replyLocked) return askUpgrade(navigation, 'Replying in the community chat is a Premium feature. Upgrade to join the conversation.');
    setReplyTo(m);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const jumpTo = (id) => {
    const index = data.findIndex((m) => m.id === id);
    if (index === -1) return Alert.alert('Older message', 'Scroll up to load older messages to see it.');
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setFlash(id);
    setTimeout(() => setFlash(null), 1600);
  };

  const confirmDelete = (m) => {
    setMenuFor(null);
    Alert.alert('Delete message?', 'It will be removed for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const r = await chat.remove(m.id);
          if (!r?.ok) Alert.alert('Not deleted', r?.message || 'Try again.');
        },
      },
    ]);
  };

  const doReport = async (m) => {
    setMenuFor(null);
    const r = await chat.report(m.id);
    Alert.alert(r?.ok ? 'Reported' : 'Not reported', r?.ok ? 'Thanks. The team will review this message.' : r?.message || 'Try again.');
  };

  const renderItem = useCallback(
    ({ item, index }) => {
      const older = data[index + 1];
      const newer = data[index - 1];
      const newDay = !older || new Date(older.createdAt).toDateString() !== new Date(item.createdAt).toDateString();
      const showName = newDay || !older || older.user !== item.user || older.deleted || older.system || Boolean(item.question);
      const lastInRun = !newer || newer.user !== item.user;
      const dayRow = newDay ? (
        <View style={styles.dayWrap}>
          <Text style={styles.day}>{dayLabel(item.createdAt)}</Text>
        </View>
      ) : null;
      if (item.system) {
        return (
          <View>
            {dayRow}
            <View style={styles.systemWrap}>
              <Text style={styles.systemText} textBreakStrategy="simple">{item.text}</Text>
            </View>
          </View>
        );
      }
      return (
        <View>
          {dayRow}
          <Message
            pick={picks[item.id]}
            onPick={(id, letter) => setPicks((p) => ({ ...p, [id]: letter }))}
            m={item}
            mine={item.user === chat.me}
            me={chat.me}
            showName={showName}
            tail={lastInRun}
            flash={flash === item.id}
            onLongPress={setMenuFor}
            onReact={chat.react}
            onJump={jumpTo}
            onImage={setViewer}
            onRetry={(m) => sendChecked({ ...m.retry, retryId: m.id })}
            onProfile={setProfileId}
            onReactions={(m) => setReactionsId(m.id)}
          />
        </View>
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, chat.me, flash, chat.react, chat.send, picks]
  );

  const canSend = editing ? text.trim().length > 0 || Boolean(editing.image) : text.trim().length > 0 || photo;

  return (
    <KeyboardScreen style={{ backgroundColor: PAPER }} safeBottom={Boolean(team)}>
      {chat.status !== 'online' && chat.messages.length ? (
        <View style={styles.offline}>
          <Text style={styles.offlineText}>{chat.status === 'connecting' ? 'Connecting…' : 'No connection. Reconnecting…'}</Text>
        </View>
      ) : null}

      {data.length === 0 ? (
        // Shown outside the list: an inverted FlatList also flips its empty placeholder on Android.
        <ScrollView contentContainerStyle={styles.emptyWrap} keyboardShouldPersistTaps="handled">
          {chat.error ? (
            <Text style={styles.empty}>{chat.error}</Text>
          ) : chat.status === 'connecting' ? (
            <ActivityIndicator color={GOLD} style={{ marginTop: 40 }} />
          ) : (
            <Welcome team={Boolean(team)} />
          )}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          inverted
          data={data}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 12 }}
          onEndReached={chat.loadOlder}
          onEndReachedThreshold={0.4}
          onScrollToIndexFailed={({ index }) => setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5 }), 300)}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            chat.loadingOlder ? <ActivityIndicator color={GOLD} style={{ marginVertical: 12 }} /> : !chat.more ? <Welcome small team={Boolean(team)} /> : null
          }
        />
      )}

      {chat.typing ? <Text style={styles.typing} numberOfLines={1} textBreakStrategy="simple">{chat.typing} is typing…</Text> : null}

      {postLocked ? (
        <Pressable onPress={() => navigation.navigate('Premium')} style={[styles.composer, styles.lockedBar]}>
          <Ionicons name="lock-closed" size={16} color="#8a6a24" />
          <Text style={styles.lockedText}>Posting in the community is part of Premium. Tap to see plans.</Text>
        </Pressable>
      ) : (
      <View style={[styles.composer, { paddingBottom: 8 }]}>
        {editing ? (
          <View style={styles.replyBar}>
            <Ionicons name="create-outline" size={18} color={GOLD} style={{ marginRight: 8 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyName}>Editing message</Text>
              <Text style={styles.replyText} numberOfLines={1}>
                {editing.text || '📷 Photo'}
              </Text>
            </View>
            <Pressable onPress={cancelEdit} hitSlop={10} accessibilityLabel="Cancel editing">
              <Ionicons name="close" size={20} color={MUTED} />
            </Pressable>
          </View>
        ) : null}

        {replyTo ? (
          <View style={styles.replyBar}>
            <View style={styles.replyStripe} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyName}>Replying to {replyTo.user === chat.me ? 'yourself' : replyTo.name}</Text>
              <Text style={styles.replyText} numberOfLines={1}>
                {replyTo.text || (replyTo.image ? '📷 Photo' : '')}
              </Text>
            </View>
            <Pressable onPress={() => setReplyTo(null)} hitSlop={10}>
              <Ionicons name="close" size={20} color={MUTED} />
            </Pressable>
          </View>
        ) : null}

        {photo ? (
          <View style={styles.photoPreview}>
            <Image source={{ uri: photo.uri }} style={styles.photoThumb} />
            <Text style={{ flex: 1, color: MUTED, marginLeft: 10 }}>Photo attached</Text>
            <Pressable onPress={() => setPhoto(null)} hitSlop={10}>
              <Ionicons name="close-circle" size={22} color={MUTED} />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          {editing ? (
            <View style={styles.roundBtn} />
          ) : (
            <Pressable onPress={pickPhoto} hitSlop={8} style={styles.roundBtn} accessibilityLabel="Attach a photo">
              <Ionicons name="image-outline" size={24} color={NAVY} />
            </Pressable>
          )}
          <View style={styles.inputBox}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={(v) => {
                setText(v);
                if (v) chat.notifyTyping();
              }}
              placeholder={editing ? 'Edit your message…' : doubt ? 'Describe your doubt…' : replyTo ? 'Write your reply…' : team ? 'Message your team…' : 'Message everyone…'}
              placeholderTextColor="#a99b80"
              multiline
              maxLength={2000}
              style={styles.input}
            />
            {editing ? null : (
              <Pressable
                onPress={() => setDoubt((d) => !d)}
                style={[styles.doubtChip, doubt && { backgroundColor: DOUBT, borderColor: DOUBT }]}
                accessibilityLabel="Mark as a doubt"
              >
                <Text style={[styles.doubtChipText, doubt && { color: '#fff' }]}>❓ Doubt</Text>
              </Pressable>
            )}
          </View>
          <Pressable
            onPress={submit}
            disabled={!canSend}
            style={[styles.sendBtn, { opacity: canSend ? 1 : 0.4 }]}
            accessibilityLabel={editing ? 'Save edit' : 'Send'}
          >
            <Ionicons name={editing ? 'checkmark' : 'send'} size={editing ? 22 : 18} color="#fff" />
          </Pressable>
        </View>
      </View>
      )}

      <ActionMenu
        replyLocked={replyLocked}
        m={menuFor}
        mine={menuFor?.user === chat.me}
        isAdmin={chat.isAdmin}
        me={chat.me}
        onClose={() => setMenuFor(null)}
        onReact={(e) => {
          chat.react(menuFor.id, e);
          setMenuFor(null);
        }}
        onReply={() => startReply(menuFor)}
        onEdit={() => startEdit(menuFor)}
        onDelete={() => confirmDelete(menuFor)}
        onReport={() => doReport(menuFor)}
        onDiscard={() => {
          chat.discard(menuFor.id);
          setMenuFor(null);
        }}
      />

      <ReactionsSheet
        message={reactionsId ? chat.messages.find((x) => x.id === reactionsId && !x.deleted) || null : null}
        me={chat.me}
        onClose={() => setReactionsId(null)}
        onRemoveMine={(emoji) => {
          chat.react(reactionsId, emoji);
          setReactionsId(null);
        }}
        onProfile={(id) => {
          setReactionsId(null);
          setTimeout(() => setProfileId(id), 300); // one sheet at a time
        }}
      />

      <ProfileSheet
        userId={profileId}
        me={chat.me}
        navigation={navigation}
        onClose={() => setProfileId(null)}
        onOpenMessage={(id) => {
          setProfileId(null);
          setTimeout(() => jumpTo(id), 300);
        }}
      />

      <Modal visible={Boolean(viewer)} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewer(null)}>
          {viewer ? <Image source={viewer} style={{ width: '100%', height: '80%' }} resizeMode="contain" /> : null}
          <Text style={styles.viewerHint}>Tap anywhere to close</Text>
        </Pressable>
      </Modal>
    </KeyboardScreen>
  );
}

function Welcome({ small, team }) {
  if (team) {
    return (
      <View style={[styles.welcome, small && { marginTop: 4, padding: 14 }]}>
        {!small ? <Text style={{ fontSize: 34 }}>🤝</Text> : null}
        <Text style={styles.welcomeTitle}>{small ? 'Start of the team chat' : 'Your team’s room'}</Text>
        <Text style={styles.welcomeText}>
          Only team members can read this. Plan challenges, share questions from your books, and help each other.
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.welcome, small && { marginTop: 4, padding: 14 }]}>
      {!small ? <Text style={{ fontSize: 34 }}>💬</Text> : null}
      <Text style={styles.welcomeTitle}>{small ? 'Start of the community chat' : 'Ask, answer, learn together'}</Text>
      <Text style={styles.welcomeText}>
        Ask a doubt (tap ❓ Doubt), send a photo of a question, or answer someone. Long-press any message to react or reply. Be kind; messages that break the
        rules are removed.
      </Text>
    </View>
  );
}

function MessageBody({ nested, m, mine, me, showName, tail, flash, onLongPress, onReact, onJump, onImage, onRetry, onProfile, onReactions, pick, onPick }) {
  if (m.deleted) {
    return (
      <View style={[styles.row, mine && styles.rowMine]}>
        {/* Icon + plain (non-italic) text: on some Android phones an emoji or italic text is measured
            narrower than it draws, which cut the last word off ("This message was"). */}
        <View style={[styles.bubble, styles.deleted]}>
          <Ionicons name="ban-outline" size={14} color={MUTED} style={styles.deletedIcon} />
          <Text style={styles.deletedText} textBreakStrategy="simple">
            {m.deletedBy === 'admin' ? 'Removed by the team' : 'This message was deleted'}
          </Text>
        </View>
      </View>
    );
  }
  const team = m.role === 'admin';
  const img = m.localPhoto ? { uri: m.localPhoto.uri } : m.image ? imageSource(m.image.url) : null;
  const ratio = m.localPhoto ? m.localPhoto.width / m.localPhoto.height : m.image?.w && m.image?.h ? m.image.w / m.image.h : 4 / 3;
  return (
    <View style={[styles.row, mine && styles.rowMine, { marginTop: nested ? 0 : showName ? 10 : 2 }]}>
      <Pressable
        onLongPress={() => onLongPress(m)}
        onPress={m.failed ? () => onLongPress(m) : undefined}
        delayLongPress={250}
        style={[
          styles.bubble,
          mine ? styles.bubbleMine : styles.bubbleOther,
          m.question && styles.bubbleWide,
          m.doubt && !mine && { borderColor: DOUBT, borderWidth: 1.5 },
          tail && (mine ? { borderBottomRightRadius: 4 } : { borderBottomLeftRadius: 4 }),
          flash && { borderColor: GOLD, borderWidth: 2 },
          (m.pending || m.failed) && { opacity: 0.7 },
        ]}
      >
        {showName && !mine ? (
          <Pressable onPress={() => onProfile(m.user)} hitSlop={6} style={styles.nameRow} accessibilityLabel={`Open ${m.name}'s profile`}>
            <Text style={[styles.name, team && { color: DOUBT }]} numberOfLines={1}>
              {m.name}
            </Text>
            {team ? (
              <View style={styles.teamBadge}>
                <Text style={styles.teamText}>TEAM</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}

        {m.doubt ? (
          <View style={[styles.doubtTag, mine && { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
            <Text style={[styles.doubtTagText, mine && { color: '#ffd9c4' }]}>❓ DOUBT</Text>
          </View>
        ) : null}

        {m.replyTo ? (
          <Pressable onPress={() => onJump(m.replyTo.id)} style={[styles.quote, mine && styles.quoteMine]}>
            <Text style={[styles.quoteName, mine && { color: GOLD }]} numberOfLines={1}>
              {m.replyTo.name}
            </Text>
            <Text style={[styles.quoteText, mine && { color: '#d6dde8' }, m.replyTo.removed && !mine && { color: MUTED }]} numberOfLines={2} textBreakStrategy="simple">
              {m.replyTo.removed ? '🚫 Deleted message' : m.replyTo.text || (m.replyTo.image ? '📷 Photo' : '')}
            </Text>
          </Pressable>
        ) : null}

        {img ? (
          <Pressable onPress={() => onImage(img)} onLongPress={() => onLongPress(m)}>
            <Image source={img} style={[styles.photo, { aspectRatio: Math.max(0.6, Math.min(1.8, ratio || 1)) }]} resizeMode="cover" />
          </Pressable>
        ) : null}

        {m.question ? <SharedQuestion question={m.question} mine={mine} pick={pick} onPick={(letter) => onPick(m.id, letter)} /> : null}

        {m.text ? <Text style={[styles.text, mine && { color: '#fff' }, m.question && { marginTop: 6 }]}>{m.text}</Text> : null}

        <View style={styles.metaRow}>
          {m.doubt && m.replies ? (
            <Text style={[styles.meta, { marginRight: 'auto' }, mine && { color: '#c9d3e2' }]}>
              💬 {m.replies} {m.replies === 1 ? 'answer' : 'answers'}
            </Text>
          ) : null}
          <Text style={[styles.meta, mine && { color: '#c9d3e2' }]}>
            {m.failed ? '' : m.pending ? 'Sending…' : `${m.editedAt ? 'edited · ' : ''}${time(m.createdAt)}`}
          </Text>
        </View>
        {m.failed ? (
          <Pressable onPress={() => onRetry(m)} style={styles.failRow}>
            <Ionicons name="alert-circle" size={14} color="#ffb4a8" />
            <Text style={styles.failText}>{m.error || 'Not sent'} · Tap to retry</Text>
          </Pressable>
        ) : null}
      </Pressable>

      {m.reactions?.length ? (
        <View style={[styles.reactions, mine && { justifyContent: 'flex-end' }]}>
          {m.reactions.map((r) => {
            const on = r.users.includes(me);
            return (
              <Pressable
                key={r.emoji}
                onPress={() => onReactions(m)}
                style={[styles.reaction, on && styles.reactionOn]}
                accessibilityLabel={`${r.users.length} reacted ${r.emoji}. Show who reacted`}
              >
                <Text style={{ fontSize: 13 }}>{r.emoji}</Text>
                <Text style={[styles.reactionCount, on && { color: NAVY }]}>{r.users.length}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

// Other people's messages get their picture on the left, on the first message of each run
// (later ones in the run line up under it). Tapping it opens their profile.
const Message = memo(function Message(props) {
  const { m, mine, showName, onProfile } = props;
  if (mine) return <MessageBody {...props} />;
  const first = showName && !m.deleted;
  return (
    <View style={[styles.line, { marginTop: first ? 10 : 2 }]}>
      <View style={styles.avatarCol}>
        {first ? (
          <Pressable onPress={() => onProfile(m.user)} hitSlop={4} accessibilityLabel={`Open ${m.name}'s profile`}>
            <Avatar name={m.name} uri={m.avatar} size={30} team={m.role === 'admin'} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <MessageBody {...props} nested />
      </View>
    </View>
  );
});

const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000; // same as the server

function ActionMenu({ replyLocked, m, mine, isAdmin, me, onClose, onReact, onReply, onEdit, onDelete, onReport, onDiscard }) {
  const insets = useSafeAreaInsets();
  if (!m) return null;
  const sent = !m.pending && !m.failed;
  const myEmoji = m.reactions?.find((r) => r.users.includes(me))?.emoji;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.grabber} />
        <Text style={styles.sheetPreview} numberOfLines={2}>
          {m.text || (m.image || m.localPhoto ? '📷 Photo' : m.question ? '📝 Shared question' : '')}
        </Text>
        {sent ? (
          <View style={styles.emojiRow}>
            {REACTIONS.map((e) => (
              <Pressable key={e} onPress={() => onReact(e)} style={[styles.emojiBtn, myEmoji === e && styles.emojiOn]}>
                <Text style={{ fontSize: 26 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {sent && !m.system ? <MenuItem icon={replyLocked ? 'lock-closed-outline' : 'arrow-undo-outline'} label={`${m.doubt ? 'Answer this doubt' : 'Reply'}${replyLocked ? ' · Premium' : ''}`} onPress={onReply} /> : null}
        {sent && mine && Date.now() - new Date(m.createdAt).getTime() < EDIT_WINDOW_MS ? <MenuItem icon="create-outline" label="Edit" onPress={onEdit} /> : null}
        {sent && !mine ? <MenuItem icon="flag-outline" label="Report to the team" onPress={onReport} /> : null}
        {sent && (mine || isAdmin) ? <MenuItem icon="trash-outline" label={mine ? 'Delete for everyone' : 'Remove (admin)'} danger onPress={onDelete} /> : null}
        {m.failed ? <MenuItem icon="trash-outline" label="Discard unsent message" danger onPress={onDiscard} /> : null}
      </View>
    </Modal>
  );
}

function MenuItem({ icon, label, onPress, danger }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: '#f3ecdc' }]}>
      <Ionicons name={icon} size={21} color={danger ? '#c0392b' : NAVY} />
      <Text style={[styles.menuLabel, danger && { color: '#c0392b' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerTitle: { fontFamily: SERIF, fontSize: 19, fontWeight: '700', color: INK },
  headerSub: { fontSize: 12, color: '#3f8f5a', marginTop: 1 },
  offline: { backgroundColor: '#fff3cd', paddingVertical: 6, alignItems: 'center' },
  offlineText: { color: '#7a5d00', fontSize: 12, fontWeight: '600' },
  emptyWrap: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 10, paddingBottom: 40 },
  empty: { color: MUTED, textAlign: 'center', marginTop: 40, paddingHorizontal: 30 },

  dayWrap: { alignItems: 'center', marginVertical: 10 },
  day: { fontSize: 11, fontWeight: '700', color: MUTED, backgroundColor: '#efe6d3', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },

  line: { flexDirection: 'row', alignItems: 'flex-start' },
  avatarCol: { width: 36, paddingTop: 2 },
  row: { alignItems: 'flex-start', maxWidth: '100%' },
  rowMine: { alignItems: 'flex-end' },
  bubble: { maxWidth: '86%', borderRadius: 16, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6 },
  bubbleMine: { backgroundColor: NAVY },
  bubbleOther: { backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: LINE },
  bubbleWide: { width: '90%', maxWidth: 420 },
  systemWrap: { alignItems: 'center', marginVertical: 8, paddingHorizontal: 24 },
  systemText: { fontSize: 12, color: MUTED, textAlign: 'center', backgroundColor: '#efe6d3', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, overflow: 'hidden', lineHeight: 17 },
  lockedBar: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16 },
  lockedText: { flex: 1, marginLeft: 8, color: '#8a6a24', fontWeight: '700', fontSize: 13 },
  deleted: { backgroundColor: 'transparent', borderWidth: 1, borderColor: LINE, borderStyle: 'dashed', marginTop: 4, flexDirection: 'row', alignItems: 'center' },
  deletedIcon: { marginRight: 6 },
  deletedText: { color: MUTED, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 3 },
  name: { fontWeight: '800', fontSize: 13, color: NAVY, flexShrink: 1 },
  teamBadge: { backgroundColor: DOUBT, borderRadius: 4, paddingHorizontal: 5, marginLeft: 6 },
  teamText: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  doubtTag: { alignSelf: 'flex-start', backgroundColor: '#fbe9df', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, marginBottom: 4 },
  doubtTagText: { color: DOUBT, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  quote: { borderLeftWidth: 3, borderLeftColor: GOLD, backgroundColor: '#f6f1e7', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 6 },
  quoteMine: { backgroundColor: 'rgba(255,255,255,0.12)' },
  quoteName: { fontWeight: '800', fontSize: 12, color: NAVY },
  quoteText: { fontSize: 12, color: MUTED, marginTop: 1 },
  photo: { width: 230, borderRadius: 10, marginBottom: 6, backgroundColor: '#e9e2d2' },
  text: { fontSize: 15.5, lineHeight: 21, color: INK },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 3 },
  meta: { fontSize: 10.5, color: MUTED },
  failRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  failText: { color: '#ffb4a8', fontSize: 11, marginLeft: 4, flexShrink: 1 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: -4, paddingHorizontal: 6 },
  reaction: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, marginRight: 4, marginTop: 2 },
  reactionOn: { borderColor: NAVY, backgroundColor: '#e8eef6' },
  reactionCount: { fontSize: 11, fontWeight: '700', color: MUTED, marginLeft: 3 },

  welcome: { alignItems: 'center', backgroundColor: '#fffaf0', borderWidth: 1, borderColor: LINE, borderRadius: 16, padding: 22, marginTop: 30, marginHorizontal: 8 },
  welcomeTitle: { fontFamily: SERIF, fontSize: 17, fontWeight: '700', color: INK, marginTop: 6 },
  welcomeText: { color: MUTED, textAlign: 'center', marginTop: 6, lineHeight: 19, fontSize: 13 },

  typing: { color: MUTED, fontSize: 12, paddingHorizontal: 16, paddingBottom: 4 },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE, backgroundColor: '#fbf7ee', paddingHorizontal: 8, paddingTop: 8 },
  replyBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 8, marginBottom: 6 },
  replyStripe: { width: 3, alignSelf: 'stretch', backgroundColor: GOLD, borderRadius: 2, marginRight: 8 },
  replyName: { fontWeight: '800', fontSize: 12, color: NAVY },
  replyText: { fontSize: 12, color: MUTED },
  photoPreview: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 6, marginBottom: 6 },
  photoThumb: { width: 44, height: 44, borderRadius: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end' },
  roundBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  inputBox: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: LINE, paddingLeft: 14, paddingRight: 6, minHeight: 44 },
  input: { flex: 1, fontSize: 15.5, color: INK, maxHeight: 120, paddingTop: Platform.OS === 'ios' ? 12 : 10, paddingBottom: Platform.OS === 'ios' ? 12 : 10 },
  doubtChip: { borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 8, marginLeft: 6 },
  doubtChipText: { fontSize: 11, fontWeight: '800', color: DOUBT },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: NAVY, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },

  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: LINE, marginBottom: 10 },
  sheetPreview: { color: MUTED, fontSize: 13, marginBottom: 10, paddingHorizontal: 4 },
  emojiRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  emojiBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f6f1e7' },
  emojiOn: { backgroundColor: '#e8eef6', borderWidth: 1.5, borderColor: NAVY },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6, borderRadius: 10 },
  menuLabel: { fontSize: 16, color: INK, marginLeft: 14, fontWeight: '500' },

  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center' },
  viewerHint: { color: '#aaa', marginTop: 14, fontSize: 12 },
});
