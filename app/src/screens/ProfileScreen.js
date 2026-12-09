import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { syncAll } from '../cache/sync';
import { vault } from '../cache/vault';
import OfflineBanner from '../components/OfflineBanner';
import { KeyboardScrollView } from '../components/KeyboardScreen';
import { useAuth } from '../auth/AuthContext';
import Avatar, { chooseAndUploadAvatar, removeAvatar } from '../components/Avatar';
import { GOLD, PAPER, SERIF, splitTitle } from '../components/BookCover';
import { day as fmtDay, usePremium } from '../ui/kit';
import { shareStudentId } from './PersonScreen';

const NAVY_ID = '#1f3a5f';

const INK = '#2a2418';
const MUTED = '#8a7a5c';
const LINE = '#e6dcc8';
const CARD = '#fffdf8';
const NAVY = '#1f3a5f';

function initials(name, email) {
  const src = (name || email.split('@')[0]).trim();
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

function fmtDate(d) {
  if (!d) return '';
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return new Date(d).toDateString();
  }
}

function scoreColor(p) {
  return p >= 75 ? '#2f7d4f' : p >= 50 ? '#8a6a24' : '#b3402f';
}

export default function ProfileScreen({ navigation }) {
  const { logout, updateUser, unread } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);

  // Saved copy first, then the server's.
  const load = useCallback(async () => {
    const saved = await vault.get('/progress/profile');
    if (saved) setData((d) => d || saved.value);
    try {
      const fresh = await api('/progress/profile');
      setData(fresh);
      setError('');
      setOffline(false);
      vault.set('/progress/profile', fresh).catch(() => {});
    } catch (e) {
      if (saved) setOffline(true);
      else setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!data) {
    return (
      <View style={[styles.center, { backgroundColor: PAPER }]}>
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator size="large" color={GOLD} />}
      </View>
    );
  }

  const { user, stats, books, recent } = data;

  return (
    <KeyboardScrollView
      style={{ backgroundColor: PAPER }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {offline ? <OfflineBanner /> : null}
      <Header
        user={user}
        onRenamed={(name) => {
          setData((d) => ({ ...d, user: { ...d.user, name } }));
          updateUser({ name });
        }}
      />

      <View style={styles.stats}>
        <Stat label="Tests done" value={`${stats.papersDone}`} sub={`of ${stats.papersTotal}`} />
        <Stat label="Average" value={stats.average == null ? '—' : `${stats.average}%`} sub={`${stats.attempts} attempt${stats.attempts === 1 ? '' : 's'}`} />
        <Stat label="Best" value={stats.best == null ? '—' : `${stats.best}%`} sub={stats.inProgress ? `${stats.inProgress} in progress` : ' '} />
      </View>

      <PremiumCard onPress={() => navigation.navigate('Premium')} />

      <SectionTitle>Mock tests & teams</SectionTitle>
      <View style={styles.card}>
        <ExamRow />
        <LinkRow icon="trophy-outline" label="My test results" sub="Mock, live and challenge papers" onPress={() => navigation.navigate('History')} divider />
        <LinkRow icon="people-outline" label="Teams & challenges" onPress={() => navigation.navigate('Home', { screen: 'Teams' })} divider />
      </View>

      <SectionTitle>Your books</SectionTitle>
      <View style={styles.card}>
        {books.length === 0 ? <Text style={styles.empty}>No books on your account yet.</Text> : null}
        {books.map((b, i) => {
          const pct = b.papersTotal ? b.papersDone / b.papersTotal : 0;
          return (
            <Pressable
              key={b.slug}
              onPress={() => navigation.navigate('Book', { slug: b.slug, title: b.title })}
              style={({ pressed }) => [styles.bookRow, i > 0 && styles.divider, pressed && styles.pressed]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.bookTitle} numberOfLines={1}>
                  {splitTitle(b.title).main}
                </Text>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${pct * 100}%` }]} />
                </View>
                <Text style={styles.small}>
                  {b.papersDone} of {b.papersTotal} test papers
                  {b.average != null ? ` · average ${b.average}%` : ''}
                </Text>
              </View>
              <Text style={styles.chev}>›</Text>
            </Pressable>
          );
        })}
      </View>

      <SectionTitle>Recent tests</SectionTitle>
      <View style={styles.card}>
        {recent.length === 0 ? (
          <Text style={styles.empty}>No tests submitted yet. Open a test paper from any book to begin.</Text>
        ) : null}
        {recent.map((a, i) => (
          <Pressable
            key={a.id}
            onPress={() => navigation.navigate('Reader', { slug: a.bookSlug, key: a.sectionKey, title: a.title })}
            style={({ pressed }) => [styles.recentRow, i > 0 && styles.divider, pressed && styles.pressed]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.recentTitle} numberOfLines={1}>
                {a.title}
              </Text>
              <Text style={styles.small} numberOfLines={1}>
                {a.bookTitle.split(/\s+[—–]\s+/)[0]} · {fmtDate(a.submittedAt)}
              </Text>
            </View>
            <View style={[styles.scorePill, { borderColor: scoreColor(a.percent) }]}>
              <Text style={[styles.scoreText, { color: scoreColor(a.percent) }]}>{a.percent}%</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <SectionTitle>Help</SectionTitle>
      <View style={styles.card}>
        <LinkRow
          icon="notifications-outline"
          label="Notifications"
          right={unread ? <View style={styles.countPill}><Text style={styles.countText}>{unread}</Text></View> : null}
          onPress={() => navigation.navigate('Notifications')}
        />
        <LinkRow
          icon="chatbubbles-outline"
          label="Help & feedback"
          sub="Report a problem or a mistake, ask a question"
          onPress={() => navigation.navigate('Help')}
          divider
        />
      </View>

      <SectionTitle>Account</SectionTitle>
      <View style={styles.card}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Email</Text>
          <Text style={styles.infoValue} numberOfLines={1}>
            {user.email}
          </Text>
        </View>
        {user.code ? (
          <View style={[styles.infoRow, styles.divider]}>
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.infoLabel}>Student ID</Text>
              <Text style={styles.idHint}>Friends can search it to find you</Text>
            </View>
            <Pressable onPress={() => shareStudentId(user.code, user.name)} hitSlop={8} style={styles.idChip} accessibilityLabel={`Share your Student ID ${user.code}`}>
              <Text style={styles.idValue}>{user.code}</Text>
              <Ionicons name="share-social-outline" size={16} color={NAVY_ID} style={{ marginLeft: 8 }} />
            </Pressable>
          </View>
        ) : null}
        {user.memberSince ? (
          <View style={[styles.infoRow, styles.divider]}>
            <Text style={styles.infoLabel}>Member since</Text>
            <Text style={styles.infoValue}>{fmtDate(user.memberSince)}</Text>
          </View>
        ) : null}
        {user.device ? (
          <View style={[styles.infoRow, styles.divider]}>
            <Text style={styles.infoLabel}>This phone</Text>
            <Text style={styles.infoValue} numberOfLines={1}>
              {user.device}
            </Text>
          </View>
        ) : null}
        <ChangePassword />
      </View>
      <Text style={styles.note}>Your account can be used on one phone at a time.</Text>

      <SyncCard onProfile={setData} onOnline={() => setOffline(false)} />

      <Pressable
        onPress={() =>
          Alert.alert('Log out?', 'Your test results stay saved to your account.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Log out', style: 'destructive', onPress: logout },
          ])
        }
        style={({ pressed }) => [styles.logout, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.logoutText}>Log out</Text>
      </Pressable>
    </KeyboardScrollView>
  );
}

function timeAgo(t) {
  if (!t) return 'Never synced';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'Synced just now';
  if (m < 60) return `Synced ${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `Synced ${h} hour${h === 1 ? '' : 's'} ago`;
  return `Synced on ${fmtDate(t)}`;
}

function summary(r) {
  const parts = [];
  if (r.newBooks) parts.push(`${r.newBooks} new book${r.newBooks === 1 ? '' : 's'}`);
  if (r.updated) parts.push(`${r.updated} chapter${r.updated === 1 ? '' : 's'} updated`);
  if (r.removed) parts.push(`${r.removed} removed`);
  return parts.length ? parts.join(' · ') : 'Everything is up to date';
}

// "Sync latest": fetches every change from the server and refreshes saved chapters.
function SyncCard({ onProfile, onOnline }) {
  const { refreshAccount } = useAuth();
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [result, setResult] = useState('');
  const [failed, setFailed] = useState('');

  useFocusEffect(
    useCallback(() => {
      vault.get('sync.last').then((e) => setLast(e?.value || null));
    }, [])
  );

  const run = async () => {
    setBusy(true);
    setFailed('');
    setResult('');
    try {
      const r = await syncAll({
        refreshAccount,
        onProgress: ({ done, total }) => setStep(total ? `Checking book ${Math.min(done + 1, total)} of ${total}…` : ''),
      });
      if (r.profile) onProfile(r.profile);
      onOnline();
      setLast(Date.now());
      setResult(summary(r) + (r.failed ? ` · ${r.failed} book${r.failed === 1 ? '' : 's'} could not be checked` : ''));
    } catch (e) {
      setFailed(e.message || 'Sync failed. Try again.');
    } finally {
      setBusy(false);
      setStep('');
    }
  };

  return (
    <View style={[styles.card, styles.syncCard]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.syncTitle}>Latest content</Text>
        <Text style={[styles.small, failed && { color: '#b3402f' }]} numberOfLines={2}>
          {busy ? step || 'Connecting…' : failed || result || timeAgo(last)}
        </Text>
      </View>
      <Pressable
        onPress={run}
        disabled={busy}
        style={({ pressed }) => [styles.syncBtn, (pressed || busy) && { opacity: 0.75 }]}
      >
        {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.syncBtnText}>↻  Sync</Text>}
      </Pressable>
    </View>
  );
}

function Header({ user, onRenamed }) {
  const { user: me, updateUser } = useAuth();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name || '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const r = await api('/progress/profile', { method: 'PATCH', body: { name } });
      onRenamed(r.name);
      setEditing(false);
    } catch (e) {
      Alert.alert('Could not save', e.message);
    } finally {
      setSaving(false);
    }
  };

  // Change, take or remove the profile picture (shown next to your chat messages).
  // A bottom sheet, not Alert.alert: Android alerts show at most 3 buttons, so with
  // "Remove picture" the Cancel button was dropped and there was no way back.
  const runPhoto = (fn) => {
    setPhotoSheet(false);
    // Let the sheet finish closing before the camera/gallery opens (iOS refuses to
    // present it over a closing modal).
    setTimeout(async () => {
      setPhotoBusy(true);
      try {
        const avatar = await fn();
        if (avatar !== undefined) updateUser({ avatar });
      } catch (e) {
        Alert.alert('Could not update your picture', e.message);
      } finally {
        setPhotoBusy(false);
      }
    }, 350);
  };

  return (
    <View style={styles.header}>
      <Pressable onPress={() => setPhotoSheet(true)} disabled={photoBusy} style={styles.avatarRing} accessibilityLabel="Change profile picture">
        <Avatar name={user.name || user.email} uri={me?.avatar} size={92} />
        {photoBusy ? (
          <View style={styles.avatarBusy}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
        <View style={styles.cameraBadge}>
          <Ionicons name="camera" size={15} color="#fff" />
        </View>
      </Pressable>
      {editing ? (
        <View style={styles.editRow}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor={MUTED}
            autoFocus
            maxLength={80}
            style={styles.nameInput}
            onSubmitEditing={save}
            returnKeyType="done"
          />
          <Pressable onPress={save} disabled={saving} style={styles.smallBtn}>
            {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.smallBtnText}>Save</Text>}
          </Pressable>
        </View>
      ) : (
        <>
          <Text style={styles.name}>{user.name || 'Add your name'}</Text>
          <Pressable onPress={() => setEditing(true)} hitSlop={8}>
            <Text style={styles.editLink}>Edit name</Text>
          </Pressable>
        </>
      )}
      {user.role === 'admin' ? (
        <View style={styles.roleChip}>
          <Text style={styles.roleText}>ADMIN</Text>
        </View>
      ) : null}
      <PhotoSheet
        visible={photoSheet}
        hasPhoto={Boolean(me?.avatar)}
        onClose={() => setPhotoSheet(false)}
        onCamera={() => runPhoto(() => chooseAndUploadAvatar({ camera: true }))}
        onGallery={() => runPhoto(() => chooseAndUploadAvatar())}
        onRemove={() => runPhoto(removeAvatar)}
      />
    </View>
  );
}

function PhotoSheet({ visible, hasPhoto, onClose, onCamera, onGallery, onRemove }) {
  const insets = useSafeAreaInsets();
  const Row = ({ icon, label, onPress, danger }) => (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}>
      <Ionicons name={icon} size={21} color={danger ? '#b3402f' : NAVY} style={{ width: 30 }} />
      <Text style={[styles.sheetRowText, danger && { color: '#b3402f' }]}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetScrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 14 + insets.bottom }]}>
        <View style={styles.sheetGrabber} />
        <Text style={styles.sheetTitle}>Profile picture</Text>
        <Text style={styles.sheetSub}>Shown next to your messages in the community chat.</Text>
        <Row icon="camera-outline" label="Take photo" onPress={onCamera} />
        <Row icon="images-outline" label="Choose from gallery" onPress={onGallery} />
        {hasPhoto ? <Row icon="trash-outline" label="Remove picture" onPress={onRemove} danger /> : null}
        <Pressable onPress={onClose} style={({ pressed }) => [styles.sheetCancel, pressed && styles.pressed]}>
          <Text style={styles.sheetCancelText}>Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (next.length < 8) return Alert.alert('Too short', 'The new password needs at least 8 characters.');
    setSaving(true);
    try {
      await api('/progress/profile/password', { method: 'POST', body: { current, next } });
      setOpen(false);
      setCurrent('');
      setNext('');
      Alert.alert('Password changed', 'Use your new password next time you log in.');
    } catch (e) {
      Alert.alert('Could not change password', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [styles.infoRow, styles.divider, pressed && styles.pressed]}>
        <Text style={[styles.infoLabel, { color: INK }]}>Change password</Text>
        <Text style={styles.chev}>›</Text>
      </Pressable>
    );
  }
  return (
    <View style={[styles.divider, { paddingVertical: 12 }]}>
      <TextInput
        value={current}
        onChangeText={setCurrent}
        placeholder="Current password"
        placeholderTextColor={MUTED}
        secureTextEntry
        style={styles.input}
      />
      <TextInput
        value={next}
        onChangeText={setNext}
        placeholder="New password (8+ characters)"
        placeholderTextColor={MUTED}
        secureTextEntry
        style={[styles.input, { marginTop: 8 }]}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
        <Pressable onPress={() => setOpen(false)} style={[styles.smallBtn, styles.ghost]}>
          <Text style={[styles.smallBtnText, { color: INK }]}>Cancel</Text>
        </Pressable>
        <Pressable onPress={save} disabled={saving || !current || !next} style={[styles.smallBtn, { opacity: current && next ? 1 : 0.5 }]}>
          {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.smallBtnText}>Update</Text>}
        </Pressable>
      </View>
    </View>
  );
}

// Premium status at the top of the profile.
function PremiumCard({ onPress }) {
  const p = usePremium();
  const own = p.via === 'plan' && p.until;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.premium, p.active && styles.premiumOn, pressed && { opacity: 0.9 }]}>
      <View style={styles.premiumStar}>
        <Ionicons name="star" size={18} color={p.active ? '#162b47' : GOLD} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.premiumTitle, p.active && { color: '#fff' }]}>
          {p.via === 'admin' ? 'Premium (admin)' : own ? 'Premium' : p.via === 'promo' ? 'Premium — free offer' : 'Free plan'}
        </Text>
        <Text style={[styles.small, p.active && { color: '#c9d3e2' }]}>
          {own ? `Active until ${fmtDay(p.until)}` : p.via === 'promo' && p.promo ? `Free for everyone until ${fmtDay(p.promo.until)}` : p.via === 'admin' ? 'Every feature unlocked' : 'Unlock mock & live tests, teams and challenges'}
        </Text>
      </View>
      <Text style={[styles.chev, p.active && { color: GOLD }]}>›</Text>
    </Pressable>
  );
}

// The exam the student is preparing for (sets the mock tests on Home and challenge defaults).
function ExamRow() {
  const { user, updateUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [exams, setExams] = useState(null);
  const insets = useSafeAreaInsets();
  const show = async () => {
    setOpen(true);
    if (!exams) api('/auth/signup-info').then((d) => setExams(d.exams || [])).catch(() => setExams([]));
  };
  const choose = async (key) => {
    setOpen(false);
    try {
      await api('/papers/exam', { method: 'PATCH', body: { exam: key } });
      updateUser({ exam: key });
    } catch (e) {
      Alert.alert('Not saved', e.message);
    }
  };
  const current = user?.exam ? exams?.find((e) => e.key === user.exam)?.name || user.exam.toUpperCase() : 'Not chosen';
  return (
    <>
      <LinkRow icon="school-outline" label="My exam" sub={current} onPress={show} />
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.sheetScrim} onPress={() => setOpen(false)} />
        <View style={[styles.examSheet, { paddingBottom: 18 + insets.bottom }]}>
          <Text style={styles.examSheetTitle}>Which exam are you preparing for?</Text>
          {!exams ? <ActivityIndicator color={GOLD} style={{ margin: 20 }} /> : null}
          {(exams || []).map((e) => (
            <Pressable key={e.key} onPress={() => choose(e.key)} style={({ pressed }) => [styles.examOption, pressed && styles.pressed]}>
              <Ionicons name={user?.exam === e.key ? 'radio-button-on' : 'radio-button-off'} size={20} color={NAVY} />
              <Text style={styles.examOptionText}>{e.name}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setOpen(false)} style={styles.examCancel}>
            <Text style={{ color: MUTED, fontWeight: '700', fontSize: 15 }}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

function LinkRow({ icon, label, sub, right, onPress, divider }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.linkRow, divider && styles.divider, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={NAVY} style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.linkLabel}>{label}</Text>
        {sub ? <Text style={styles.small}>{sub}</Text> : null}
      </View>
      {right}
      <Text style={styles.chev}>›</Text>
    </Pressable>
  );
}

function Stat({ label, value, sub }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label.toUpperCase()}</Text>
      <Text style={styles.statSub}>{sub}</Text>
    </View>
  );
}

function SectionTitle({ children }) {
  return <Text style={styles.sectionTitle}>{String(children).toUpperCase()}</Text>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  error: { color: '#b3402f', textAlign: 'center' },
  content: { padding: 16, paddingBottom: 48 },

  header: { alignItems: 'center', paddingTop: 12, paddingBottom: 20 },
  avatarRing: { padding: 3, borderRadius: 52, borderWidth: 1.5, borderColor: GOLD },
  avatarBusy: { position: 'absolute', top: 3, left: 3, width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  cameraBadge: { position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: NAVY, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 92, height: 92, borderRadius: 46, backgroundColor: NAVY, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: SERIF, color: GOLD, fontSize: 34, fontWeight: '700', letterSpacing: 1 },
  name: { fontFamily: SERIF, fontSize: 24, color: INK, marginTop: 14, fontWeight: '700' },
  editLink: { color: '#8a6a24', fontWeight: '700', marginTop: 6, fontSize: 13 },
  editRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, alignSelf: 'stretch' },
  nameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: CARD,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    fontFamily: SERIF,
    fontSize: 17,
    color: INK,
  },
  roleChip: { marginTop: 10, borderWidth: 1, borderColor: GOLD, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  roleText: { color: '#8a6a24', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },

  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
    paddingVertical: 14,
    alignItems: 'center',
  },
  statValue: { fontFamily: SERIF, fontSize: 26, color: INK, fontWeight: '700' },
  statLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, color: MUTED, marginTop: 4 },
  statSub: { fontSize: 11, color: MUTED, marginTop: 2 },

  syncCard: { flexDirection: 'row', alignItems: 'center', marginTop: 26, paddingVertical: 14 },
  syncTitle: { fontFamily: SERIF, fontSize: 16, color: INK },
  syncBtn: {
    backgroundColor: NAVY,
    borderRadius: 999,
    paddingHorizontal: 18,
    height: 40,
    minWidth: 92,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  syncBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },

  sectionTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: MUTED, marginTop: 26, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: CARD, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: LINE, paddingHorizontal: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  pressed: { backgroundColor: '#f1e8d6' },
  empty: { color: MUTED, paddingVertical: 16, textAlign: 'center' },

  bookRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  bookTitle: { fontFamily: SERIF, fontSize: 16, color: INK },
  track: { height: 5, borderRadius: 3, backgroundColor: LINE, marginTop: 8, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: GOLD },
  small: { fontSize: 12, color: MUTED, marginTop: 6 },
  chev: { fontSize: 22, color: '#b8a77f', marginLeft: 10 },

  recentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  recentTitle: { fontFamily: SERIF, fontSize: 15, color: INK },
  scorePill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginLeft: 10 },
  scoreText: { fontWeight: '800', fontSize: 13 },

  linkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  linkLabel: { color: INK, fontSize: 15, fontWeight: '600' },
  countPill: { backgroundColor: '#c0392b', borderRadius: 999, minWidth: 22, paddingHorizontal: 7, height: 22, alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  infoLabel: { color: MUTED, fontSize: 14 },
  infoValue: { color: INK, fontSize: 14, flexShrink: 1, marginLeft: 12 },
  idHint: { color: MUTED, fontSize: 11.5, marginTop: 2 },
  idChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#e6dcc8', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginLeft: 12 },
  idValue: { color: NAVY_ID, fontWeight: '800', fontSize: 15, letterSpacing: 2 },
  input: {
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    color: INK,
  },
  smallBtn: {
    backgroundColor: NAVY,
    borderRadius: 999,
    paddingHorizontal: 18,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: LINE },
  smallBtnText: { color: '#fff', fontWeight: '700' },
  note: { color: MUTED, fontSize: 12, marginTop: 8, marginLeft: 4 },

  logout: {
    marginTop: 28,
    borderWidth: 1,
    borderColor: '#e3c1b9',
    backgroundColor: '#fbefec',
    borderRadius: 14,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutText: { color: '#b3402f', fontWeight: '800', fontSize: 15 },

  sheetScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10 },
  sheetGrabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: LINE, marginBottom: 12 },
  sheetTitle: { fontFamily: SERIF, fontSize: 20, fontWeight: '700', color: INK },
  sheetSub: { color: MUTED, fontSize: 13, marginTop: 2, marginBottom: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 4, borderRadius: 10 },
  sheetRowText: { fontSize: 16, fontWeight: '600', color: INK },
  sheetCancel: { marginTop: 8, borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  sheetCancelText: { fontSize: 15, fontWeight: '800', color: NAVY },
  premium: { flexDirection: 'row', alignItems: 'center', backgroundColor: CARD, borderWidth: 1, borderColor: GOLD, borderRadius: 16, padding: 14, marginTop: 16 },
  premiumOn: { backgroundColor: NAVY, borderColor: NAVY },
  premiumStar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#f6ecd3', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  premiumTitle: { fontWeight: '800', fontSize: 15.5, color: INK },
  sheetScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  examSheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 18 },
  examSheetTitle: { fontFamily: SERIF, fontSize: 19, fontWeight: '700', color: INK, marginBottom: 8 },
  examOption: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 4, borderRadius: 10 },
  examOptionText: { marginLeft: 12, fontSize: 16, color: INK },
  examCancel: { alignItems: 'center', paddingVertical: 14 },
});
