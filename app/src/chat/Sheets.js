// Bottom sheets for the community chat: a student's public profile, and who reacted to a message.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { GOLD, SERIF } from '../components/BookCover';
import Avatar from '../components/Avatar';

export { Avatar };

const NAVY = '#1f3a5f';
const INK = '#2b2418';
const MUTED = '#8a7a5c';
const LINE = '#e6dcc8';
const DOUBT = '#b4532a';

function Sheet({ visible, onClose, children }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.grabber} />
        {children}
      </View>
    </Modal>
  );
}

const since = (d) => new Date(d).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const shortDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/* ---------- Public profile ---------- */
export function ProfileSheet({ userId, me, onClose, onOpenMessage }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    setProfile(null);
    setError(null);
    api(`/chat/users/${userId}`)
      .then((d) => live && setProfile(d.profile))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [userId]);

  const team = profile?.role === 'admin';
  return (
    <Sheet visible={Boolean(userId)} onClose={onClose}>
      {!profile ? (
        error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={GOLD} style={{ marginVertical: 40 }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={styles.profileHead}>
            <Avatar name={profile.name} uri={profile.avatar} size={84} team={team} ring />
            <View style={styles.nameRow}>
              <Text style={styles.profileName} numberOfLines={2}>
                {profile.name}
              </Text>
              {team ? (
                <View style={styles.teamBadge}>
                  <Text style={styles.teamText}>TEAM</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.sub}>
              {userId === me ? 'This is you · ' : ''}
              {team ? 'Exam Books team' : 'Student'} · joined {since(profile.joined)}
            </Text>
            {profile.online ? (
              <View style={styles.onlinePill}>
                <View style={styles.onlineDot} />
                <Text style={styles.onlineText}>Online now</Text>
              </View>
            ) : null}
            {!profile.active ? <Text style={[styles.sub, { color: DOUBT }]}>This account is no longer active</Text> : null}
          </View>

          <View style={styles.stats}>
            <Stat value={profile.stats.messages} label="Messages" />
            <Stat value={profile.stats.doubts} label="Doubts asked" />
            <Stat value={profile.stats.answers} label="Doubts answered" />
            <Stat value={profile.stats.reactions} label="Reactions" />
          </View>

          {profile.recentDoubts.length ? (
            <>
              <Text style={styles.label}>RECENT DOUBTS</Text>
              {profile.recentDoubts.map((d) => (
                <Pressable
                  key={d.id}
                  onPress={() => onOpenMessage(d.id)}
                  style={({ pressed }) => [styles.doubtRow, pressed && { backgroundColor: '#f3ecdc' }]}
                >
                  <Text style={styles.doubtText} numberOfLines={2}>
                    ❓ {d.text || (d.image ? '📷 Photo' : '')}
                  </Text>
                  <Text style={styles.doubtMeta}>
                    {shortDate(d.createdAt)} · {d.replies} {d.replies === 1 ? 'answer' : 'answers'}
                  </Text>
                </Pressable>
              ))}
            </>
          ) : null}
        </ScrollView>
      )}
    </Sheet>
  );
}

function Stat({ value, label }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{Number(value || 0).toLocaleString('en-IN')}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/* ---------- Who reacted ---------- */
export function ReactionsSheet({ message, me, onClose, onRemoveMine, onProfile }) {
  const [list, setList] = useState(null);
  const [tab, setTab] = useState('all');
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!message) return undefined;
    let live = true;
    setList(null);
    setError(null);
    setTab('all');
    api(`/chat/messages/${message.id}/reactions`)
      .then((d) => live && setList(d.reactions))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
    // Reload when the counts change (someone reacts while the sheet is open).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message?.id, JSON.stringify(message?.reactions)]);

  const rows = (list || []).flatMap((r) => r.users.map((u) => ({ ...u, emoji: r.emoji }))).filter((r) => tab === 'all' || r.emoji === tab);
  const total = (list || []).reduce((n, r) => n + r.users.length, 0);

  return (
    <Sheet visible={Boolean(message)} onClose={onClose}>
      <Text style={styles.title}>Reactions</Text>
      {!list ? (
        error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={GOLD} style={{ marginVertical: 30 }} />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 8 }}>
            <Tab on={tab === 'all'} onPress={() => setTab('all')} label={`All ${total}`} />
            {list.map((r) => (
              <Tab key={r.emoji} on={tab === r.emoji} onPress={() => setTab(r.emoji)} label={`${r.emoji} ${r.users.length}`} />
            ))}
          </ScrollView>
          <ScrollView style={{ maxHeight: 360 }}>
            {rows.length === 0 ? <Text style={styles.error}>No reactions yet.</Text> : null}
            {rows.map((u) => {
              const mine = u.id === me;
              return (
                <Pressable
                  key={`${u.id}${u.emoji}`}
                  onPress={() => (mine ? onRemoveMine(u.emoji) : onProfile(u.id))}
                  style={({ pressed }) => [styles.person, pressed && { backgroundColor: '#f3ecdc' }]}
                >
                  <Avatar name={u.name} uri={u.avatar} size={36} team={u.role === 'admin'} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.personName} numberOfLines={1}>
                      {mine ? 'You' : u.name}
                      {u.role === 'admin' ? <Text style={{ color: DOUBT, fontSize: 11, fontWeight: '800' }}>  TEAM</Text> : null}
                    </Text>
                    <Text style={styles.personHint}>{mine ? 'Tap to remove' : 'Tap to see profile'}</Text>
                  </View>
                  <Text style={{ fontSize: 22 }}>{u.emoji}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}
    </Sheet>
  );
}

function Tab({ on, onPress, label }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, on && styles.tabOn]}>
      <Text style={[styles.tabText, on && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '85%', backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: LINE, marginBottom: 12 },
  error: { color: MUTED, textAlign: 'center', marginVertical: 30 },
  title: { fontFamily: SERIF, fontSize: 20, fontWeight: '700', color: INK, marginBottom: 10 },


  profileHead: { alignItems: 'center', paddingBottom: 14 },
  nameRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingHorizontal: 20 },
  profileName: { fontFamily: SERIF, fontSize: 22, fontWeight: '700', color: INK, textAlign: 'center', flexShrink: 1 },
  teamBadge: { backgroundColor: DOUBT, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, marginLeft: 8 },
  teamText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  sub: { color: MUTED, marginTop: 4, fontSize: 13, textAlign: 'center' },
  onlinePill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#e3f3e8', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 8 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#3f8f5a', marginRight: 6 },
  onlineText: { color: '#2f6f45', fontSize: 12, fontWeight: '700' },

  stats: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: LINE, paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: SERIF, fontSize: 20, fontWeight: '700', color: NAVY },
  statLabel: { fontSize: 11, color: MUTED, marginTop: 2, textAlign: 'center' },

  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: MUTED, marginTop: 16, marginBottom: 6 },
  doubtRow: { borderWidth: 1, borderColor: LINE, borderRadius: 12, padding: 10, marginBottom: 8 },
  doubtText: { color: INK, fontSize: 14 },
  doubtMeta: { color: MUTED, fontSize: 11, marginTop: 4 },

  tab: { borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginRight: 6 },
  tabOn: { backgroundColor: NAVY, borderColor: NAVY },
  tabText: { fontWeight: '700', color: INK },
  person: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10 },
  personName: { fontSize: 15, fontWeight: '700', color: INK },
  personHint: { fontSize: 11, color: MUTED, marginTop: 1 },
});
