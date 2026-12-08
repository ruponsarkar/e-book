// Shared look for the newer screens (home, tests, teams, Premium): colours, cards, buttons,
// lock badges, countdowns and the Premium helpers.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../auth/AuthContext';
import { SERIF } from '../components/BookCover';

export const C = {
  navy: '#1f3a5f',
  navy2: '#162b47',
  gold: '#d4b36a',
  goldInk: '#8a6a24',
  goldSoft: '#f6ecd3',
  paper: '#f6f1e7',
  card: '#fffdf8',
  ink: '#2b2418',
  muted: '#8a7a5c',
  line: '#e6dcc8',
  red: '#c0392b',
  redSoft: '#fbe4df',
  green: '#2f7d4f',
  greenSoft: '#e1f1e6',
  blue: '#2c5d93',
  blueSoft: '#e3ecf7',
};
export { SERIF };

// ---- Premium ---------------------------------------------------------------------------

export function usePremium() {
  const { user } = useAuth();
  const p = user?.premium || { active: false, locked: {} };
  return { ...p, isLocked: (feature) => Boolean(p.locked?.[feature]) };
}

// "This is a Premium feature" with a button to the Premium screen.
export function askUpgrade(navigation, message = 'This is a Premium feature.') {
  Alert.alert('⭐ Premium', message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'See Premium', onPress: () => navigation.navigate('Premium') },
  ]);
}

// Runs an API call; when the server says "Premium needed", offers the upgrade instead of an error.
export async function premiumAware(navigation, fn, errorTitle = 'Something went wrong') {
  try {
    return await fn();
  } catch (e) {
    if (e.code === 'PREMIUM' || e.status === 402) askUpgrade(navigation, e.message);
    else Alert.alert(errorTitle, e.message);
    return undefined;
  }
}

// ---- building blocks -----------------------------------------------------------------------

export function Card({ children, style, onPress, accent }) {
  const body = [styles.card, accent && { borderLeftWidth: 4, borderLeftColor: accent }, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [...body, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>
      {children}
    </Pressable>
  );
}

export function Button({ title, onPress, kind = 'primary', icon, busy, disabled, style, small }) {
  const k = {
    primary: { bg: C.navy, fg: '#fff', border: C.navy },
    gold: { bg: C.gold, fg: C.navy2, border: C.gold },
    ghost: { bg: 'transparent', fg: C.navy, border: C.line },
    danger: { bg: '#fbefec', fg: C.red, border: '#ecc8c0' },
    live: { bg: C.red, fg: '#fff', border: C.red },
  }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: k.bg, borderColor: k.border, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}
      accessibilityRole="button"
    >
      {busy ? (
        <ActivityIndicator color={k.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 15 : 18} color={k.fg} style={{ marginRight: 7 }} /> : null}
          <Text style={[styles.btnText, small && { fontSize: 13 }, { color: k.fg }]} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction, sub, style }) {
  return (
    <View style={[styles.sectionRow, style]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {sub ? <Text style={styles.sectionSub}>{sub}</Text> : null}
      </View>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Pill({ text, color = C.navy, bg, icon, style }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg || `${color}18` }, style]}>
      {icon ? <Ionicons name={icon} size={11} color={color} style={{ marginRight: 4 }} /> : null}
      <Text style={[styles.pillText, { color }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

export const LockPill = ({ style }) => <Pill text="PREMIUM" icon="lock-closed" color={C.goldInk} bg={C.goldSoft} style={style} />;
export const LivePill = ({ style }) => <Pill text="LIVE" icon="radio" color="#fff" bg={C.red} style={style} />;

export function Empty({ icon = 'sparkles-outline', title, text, children }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={26} color={C.gold} />
      </View>
      {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
      {children}
    </View>
  );
}

// The "upgrade" banner shown on locked screens.
export function UpgradeBanner({ navigation, title = 'Unlock with Premium', text, style }) {
  return (
    <Pressable onPress={() => navigation.navigate('Premium')} style={({ pressed }) => [styles.upgrade, pressed && { opacity: 0.9 }, style]}>
      <View style={styles.upgradeStar}>
        <Ionicons name="star" size={18} color={C.navy2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.upgradeTitle}>{title}</Text>
        {text ? <Text style={styles.upgradeText}>{text}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={C.gold} />
    </Pressable>
  );
}

// ---- time ----------------------------------------------------------------------------------

// Re-renders every `ms` (for countdowns).
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

// "in 2 h 5 min", "in 3 days"
export function until(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `in ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
  const d = Math.round(h / 24);
  return `in ${d} day${d === 1 ? '' : 's'}`;
}

export const when = (d) =>
  new Date(d).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const mins = (s) => (s == null ? '—' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`);

const styles = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, padding: 16 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 1, paddingHorizontal: 18, height: 48 },
  btnSmall: { height: 36, paddingHorizontal: 14 },
  btnText: { fontWeight: '800', fontSize: 15 },
  sectionRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 22, marginBottom: 10 },
  sectionTitle: { fontFamily: SERIF, fontSize: 19, fontWeight: '700', color: C.ink },
  sectionSub: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  sectionAction: { color: C.goldInk, fontWeight: '800', fontSize: 13 },
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  empty: { alignItems: 'center', padding: 26 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.goldSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: SERIF, fontSize: 17, fontWeight: '700', color: C.ink, marginTop: 12, textAlign: 'center' },
  emptyText: { color: C.muted, textAlign: 'center', marginTop: 6, lineHeight: 19, fontSize: 13.5 },
  upgrade: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.navy, borderRadius: 16, padding: 14 },
  upgradeStar: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  upgradeTitle: { color: '#fff', fontWeight: '800', fontSize: 15 },
  upgradeText: { color: '#c9d3e2', fontSize: 12.5, marginTop: 2, lineHeight: 17 },
});

// ---- notification links ----------------------------------------------------------------------

const TAB_SCREENS = ['Today', 'Library', 'Chat', 'Teams', 'Profile'];
const KIND_ICON = { reply: 'chatbubble-ellipses', team: 'people', challenge: 'flash', live: 'radio', premium: 'star' };
export const noticeIcon = (n) => KIND_ICON[n.kind] || 'megaphone';

// Where a notification leads: a support reply, a team, a challenge, a test, Premium…
export function openNotice(navigation, n) {
  if (n.kind === 'reply' && n.queryId) return navigation.navigate('Query', { id: n.queryId }), true;
  const screen = n.link?.screen;
  if (!screen) return false;
  if (TAB_SCREENS.includes(screen)) navigation.navigate('Home', { screen });
  else navigation.navigate(screen, n.link.params || {});
  return true;
}

// The bell in the header, with the unread count.
export function Bell({ navigation }) {
  const { unread } = useAuth();
  return (
    <Pressable onPress={() => navigation.navigate('Notifications')} hitSlop={10} style={{ padding: 2 }} accessibilityLabel="Notifications">
      <Ionicons name={unread ? 'notifications' : 'notifications-outline'} size={23} color={C.navy} />
      {unread ? (
        <View style={bellStyles.bellBadge}>
          <Text style={bellStyles.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const bellStyles = StyleSheet.create({
  bellBadge: { position: 'absolute', top: -4, right: -6, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  bellBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
