// Ranks for a mock or live test (first sittings only, so retakes can't climb the table).
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import Avatar from '../components/Avatar';
import { useProfileSheet } from '../chat/Sheets';
import { C, Card, Empty, SERIF, mins } from '../ui/kit';

const MEDALS = ['🥇', '🥈', '🥉'];

export default function LeaderboardScreen({ route, navigation }) {
  const { id, title } = route.params;
  const { user } = useAuth();
  const [openProfile, profileSheet] = useProfileSheet(navigation);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/papers/${id}/leaderboard`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

  if (!data) {
    return <View style={styles.center}>{error ? <Empty icon="alert-circle-outline" title="Couldn’t load" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }
  const me = String(user?.id || '');
  return (
    <>
    <FlatList
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      data={data.list}
      keyExtractor={(r) => r.user}
      ListHeaderComponent={
        <View style={{ marginBottom: 12 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.muted}>{data.total} student{data.total === 1 ? '' : 's'} · ranked by marks, then time</Text>
          {data.mine ? (
            <Card style={styles.mine}>
              <Text style={styles.mineRank}>#{data.mine.rank}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.mineTitle}>Your rank</Text>
                <Text style={styles.muted}>{data.mine.marks} marks · {mins(data.mine.seconds)}</Text>
              </View>
            </Card>
          ) : null}
        </View>
      }
      ListEmptyComponent={<Empty icon="podium-outline" title={data.hidden ? 'Ranks come later' : 'No one yet'} text={data.hidden ? data.message : 'Be the first to take this test.'} />}
      renderItem={({ item: r }) => (
        <Pressable onPress={() => openProfile(r.user)} accessibilityLabel={`Open ${r.name}'s profile`} style={[styles.row, r.user === me && { backgroundColor: C.goldSoft }]}>
          <Text style={styles.rank}>{MEDALS[r.rank - 1] || r.rank}</Text>
          <Avatar name={r.name} uri={r.avatar} size={32} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.name} numberOfLines={1}>{r.name}{r.user === me ? ' (you)' : ''}</Text>
            <Text style={styles.small}>{r.correct} right · {r.wrong} wrong · {mins(r.seconds)}</Text>
          </View>
          <Text style={styles.marks}>{r.marks}</Text>
        </Pressable>
      )}
    />
    {profileSheet}
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  title: { fontFamily: SERIF, fontSize: 21, fontWeight: '700', color: C.ink },
  muted: { color: C.muted, marginTop: 2 },
  mine: { flexDirection: 'row', alignItems: 'center', marginTop: 12, backgroundColor: C.navy, borderColor: C.navy },
  mineRank: { color: C.gold, fontSize: 26, fontWeight: '800', marginRight: 14 },
  mineTitle: { color: '#fff', fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rank: { width: 34, textAlign: 'center', fontWeight: '800', color: C.muted, fontSize: 15 },
  name: { fontWeight: '700', color: C.ink },
  small: { color: C.muted, fontSize: 12, marginTop: 1 },
  marks: { fontWeight: '800', fontSize: 17, color: C.navy, marginLeft: 8 },
});
