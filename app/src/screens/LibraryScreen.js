import React, { useCallback, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCached } from '../cache/useCached';
import OfflineBanner from '../components/OfflineBanner';
import { useAuth } from '../auth/AuthContext';
import BookCover, { PAPER, SERIF } from '../components/BookCover';
import Avatar from '../components/Avatar';
import { C, usePremium } from '../ui/kit';

// Shortcuts under the books: the rest of the app, one tap away.
// `tab` opens a bottom tab, `screen` a full screen.
const SHORTCUTS = [
  { icon: 'document-text', color: C.navy, title: 'Mock tests', text: 'Exam-pattern papers with ranks', tab: 'Today' },
  { icon: 'time', color: C.goldInk, title: 'My results', text: 'Past tests and ranks', screen: 'History' },
  { icon: 'chatbubbles', color: C.green, title: 'Community', text: 'Ask a doubt', tab: 'Chat' },
  { icon: 'flash', color: C.red, title: 'Teams & challenges', text: 'Study and compete together', tab: 'Teams' },
  { icon: 'star', color: C.gold, title: 'Premium', text: 'Plans and what you get', screen: 'Premium' },
  { icon: 'help-buoy', color: C.blue, title: 'Help & feedback', text: 'Report a problem or ask', screen: 'Help' },
];

const PADDING = 16;
const GAP = 20;

function initials(user) {
  const src = (user.name || user.email.split('@')[0]).trim();
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

export default function LibraryScreen({ navigation }) {
  const { user, unread } = useAuth();
  const { width } = useWindowDimensions();
  const { data, error, offline, loading, reload } = useCached('/books');
  const books = data?.books || [];
  const [refreshing, setRefreshing] = useState(false);
  const premium = usePremium();

  // Two covers per row; the 6px leaves room for the page edges beside each cover.
  const coverWidth = Math.floor((width - PADDING * 2 - GAP) / 2) - 6;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerRight}>
          <Pressable onPress={() => navigation.navigate('Notifications')} hitSlop={10} style={styles.bell} accessibilityLabel="Notifications">
            <Ionicons name={unread ? 'notifications' : 'notifications-outline'} size={23} color="#1f3a5f" />
            {unread ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Profile')} hitSlop={10} accessibilityLabel="Profile">
            <Avatar name={user.name || user.email.split('@')[0]} uri={user.avatar} size={34} ring />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, user, unread]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return (
    <FlatList
      style={{ backgroundColor: PAPER }}
      contentContainerStyle={{ padding: PADDING, paddingBottom: 40 }}
      data={books}
      numColumns={2}
      columnWrapperStyle={{ gap: GAP }}
      keyExtractor={(b) => b.slug}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View>
          {offline ? <OfflineBanner /> : null}
          <Text style={styles.hello}>Signed in as {user.email}</Text>
        </View>
      }
      ListFooterComponent={
        loading && !data ? null : (
          <View style={styles.shortcuts}>
            <Text style={styles.shortcutsTitle}>Shortcuts</Text>
            <View style={styles.grid}>
              {SHORTCUTS.map((t) => (
                <Pressable
                  key={t.title}
                  onPress={() => (t.tab ? navigation.navigate('Home', { screen: t.tab }) : navigation.navigate(t.screen))}
                  style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t.title}
                >
                  <View style={[styles.tileIcon, { backgroundColor: `${t.color}1c` }]}>
                    <Ionicons name={t.icon} size={20} color={t.color} />
                  </View>
                  <Text style={styles.tileTitle} numberOfLines={1}>{t.title}</Text>
                  <Text style={styles.tileText} numberOfLines={2}>
                    {t.screen === 'Premium' && premium?.active ? (premium.via === 'promo' ? 'Free for everyone right now' : 'Your plan and renewal') : t.text}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )
      }
      ListEmptyComponent={
        loading && !data ? (
          <ActivityIndicator style={{ marginTop: 40 }} color="#d4b36a" />
        ) : (
          <Text style={styles.empty}>{error?.message || 'No books on your account yet. Contact the publisher to get access.'}</Text>
        )
      }
      renderItem={({ item }) => (
        <Pressable
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] }]}
          onPress={() => navigation.navigate('Book', { slug: item.slug, title: item.title })}
        >
          <BookCover book={item} width={coverWidth} />
          {item.edition ? (
            <Text style={[styles.edition, { width: coverWidth }]} numberOfLines={1}>
              {item.edition}
            </Text>
          ) : null}
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  bell: { padding: 2 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#c0392b',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1f3a5f',
    borderWidth: 1.5,
    borderColor: '#d4b36a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#d4b36a', fontWeight: '800', fontSize: 13, fontFamily: SERIF },
  hello: { color: '#8a7a5c', marginBottom: 16 },
  empty: { color: '#667', textAlign: 'center', marginTop: 40 },
  item: { marginBottom: 24 },
  shortcuts: { marginTop: 8 },
  shortcutsTitle: { fontFamily: SERIF, fontSize: 19, fontWeight: '700', color: C.ink, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: { width: '48.5%', backgroundColor: C.card, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, padding: 14, marginBottom: 10 },
  tileIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { fontWeight: '800', color: C.ink, marginTop: 10, fontSize: 15 },
  tileText: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  edition: { fontFamily: SERIF, fontStyle: 'italic', fontSize: 12, color: '#8a7a5c', marginTop: 10, textAlign: 'center' },
});
