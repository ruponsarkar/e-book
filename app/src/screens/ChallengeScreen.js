// One challenge: who vs who, the paper, accept/decline, play, and the result.
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { useChatEvents } from '../chat/ChatContext';
import Avatar from '../components/Avatar';
import { useProfileSheet } from '../chat/Sheets';
import { Button, C, Card, Empty, Pill, SERIF, clock, mins, premiumAware, until, useNow, when } from '../ui/kit';
import { TeamBadge } from './TeamsScreen';

const STATUS = {
  pending: 'Waiting for an answer',
  active: 'In play',
  completed: 'Finished',
  declined: 'Declined',
  cancelled: 'Cancelled',
  expired: 'Expired',
};
const PLAYER = { not_started: ['Not started', C.muted], in_progress: ['Playing…', C.blue], submitted: ['Done', C.green] };

export default function ChallengeScreen({ route, navigation }) {
  const { id } = route.params;
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [openProfile, profileSheet] = useProfileSheet(navigation);
  const [refreshing, setRefreshing] = useState(false);
  const now = useNow(1000);

  const load = useCallback(async () => {
    try {
      const d = await api(`/challenges/${id}`);
      setC(d.challenge);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, 20000); // others sitting the paper
      return () => clearInterval(t);
    }, [load])
  );
  useChatEvents((event, n) => event === 'notify' && n?.kind === 'challenge' && load());

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'Challenge' });
  }, [navigation]);

  if (!c) {
    return <View style={styles.center}>{error ? <Empty icon="alert-circle-outline" title="Challenge not available" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }

  const run = async (key, fn) => {
    setBusy(key);
    await premiumAware(navigation, fn);
    setBusy('');
    load();
  };
  const accept = () =>
    Alert.alert(
      'Accept the challenge?',
      `${c.spec.count} questions · ${c.spec.minutes} minutes. The paper opens for both sides at once${c.to.kind === 'team' ? ' and every team member can play' : ''}.`,
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Accept', onPress: () => run('accept', () => api(`/challenges/${id}/accept`, { method: 'POST', body: {} })) },
      ]
    );
  const decline = () =>
    Alert.alert('Decline the challenge?', '', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => run('decline', () => api(`/challenges/${id}/decline`, { method: 'POST', body: {} })) },
    ]);
  const cancel = () =>
    Alert.alert('Cancel the challenge?', '', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel it', style: 'destructive', onPress: () => run('cancel', () => api(`/challenges/${id}/cancel`, { method: 'POST', body: {} })) },
    ]);

  const winnerSide = c.winner === 'from' || c.winner === 'to' ? c.winner : null;
  const endsIn = c.endsAt ? new Date(c.endsAt).getTime() - now : 0;
  const players = c.players || [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await load(), setRefreshing(false))} />}
    >
      <View style={styles.versus}>
        <Side s={c.from} won={winnerSide === 'from'} done={c.status === 'completed'} onPress={c.from.kind === 'team' ? () => navigation.navigate('Team', { id: c.from.id }) : () => openProfile(c.from.id)} />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.vs}>VS</Text>
          {c.status === 'completed' ? <Text style={styles.result}>{c.result === 'won' ? 'You won! 🏆' : c.result === 'lost' ? 'You lost' : c.result === 'draw' ? 'Draw' : ''}</Text> : null}
        </View>
        <Side s={c.to} won={winnerSide === 'to'} done={c.status === 'completed'} onPress={c.to.kind === 'team' ? () => navigation.navigate('Team', { id: c.to.id }) : () => openProfile(c.to.id)} />
      </View>

      <Card style={{ marginTop: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pill text={STATUS[c.status]?.toUpperCase() || c.status} color={c.status === 'active' ? C.red : c.status === 'completed' ? C.green : c.status === 'pending' ? C.blue : C.muted} />
          <View style={{ flex: 1 }} />
          <Text style={styles.small}>{when(c.createdAt)}</Text>
        </View>
        <Text style={styles.paperLine}>
          {c.spec.count} questions · {c.spec.minutes} minutes{c.spec.examName ? ` · ${c.spec.examName}` : ''}
        </Text>
        <Text style={styles.small}>
          {c.spec.mode === 'subjects' ? c.spec.subjects.map((s) => `${s.name} ${s.count}`).join(' · ') : 'Questions picked by ExamBook from all subjects'}
        </Text>
        {c.message ? <Text style={styles.message}>“{c.message}”</Text> : null}
        {c.status === 'pending' ? <Text style={styles.when}>Must be accepted {until(new Date(c.acceptBy).getTime() - now)}.</Text> : null}
        {c.status === 'active' && c.endsAt ? (
          <Text style={styles.when}>
            <Ionicons name="timer-outline" size={13} /> Paper closes in {endsIn < 24 * 3600 * 1000 ? clock(endsIn) : until(endsIn).replace('in ', '')}
          </Text>
        ) : null}
        {c.status === 'completed' ? <Text style={styles.when}>Score = average marks of the members who sat the paper.</Text> : null}
      </Card>

      <View style={{ marginTop: 16 }}>
        {c.canAnswer ? (
          <View style={{ flexDirection: 'row' }}>
            <Button title="Accept" icon="checkmark" onPress={accept} busy={busy === 'accept'} style={{ flex: 1, marginRight: 8 }} />
            <Button title="Decline" kind="ghost" onPress={decline} busy={busy === 'decline'} style={{ flex: 1 }} />
          </View>
        ) : null}
        {c.canCancel ? <Button title="Cancel challenge" kind="danger" onPress={cancel} busy={busy === 'cancel'} /> : null}
        {c.canPlay && c.paper ? <Button title={c.my?.status === 'in_progress' ? 'Continue the paper' : 'Play now'} icon="play" kind="live" onPress={() => navigation.navigate('Paper', { id: c.paper })} /> : null}
        {c.paper && c.my?.status === 'submitted' ? (
          <Button title={c.status === 'completed' ? 'See my answers' : `My marks: ${c.my.marks}`} icon="document-text-outline" kind="ghost" onPress={() => navigation.navigate('Paper', { id: c.paper })} style={{ marginTop: 8 }} />
        ) : null}
        {c.status === 'active' && !c.canPlay && !c.my ? <Text style={[styles.small, { textAlign: 'center' }]}>Only the players listed when the challenge was accepted can sit this paper.</Text> : null}
      </View>

      {players.length ? (
        <>
          <Text style={styles.h}>Players</Text>
          {['from', 'to'].map((side) => (
            <Card key={side} style={{ marginBottom: 10 }}>
              <Text style={styles.sideHead}>
                {c[side].name} · {c[side].sat}/{c[side].players} sat{c.status === 'completed' && c[side].score != null ? ` · score ${c[side].score}` : ''}
              </Text>
              {players
                .filter((p) => p.side === side)
                .map((p) => (
                  <Pressable key={p.id} onPress={() => openProfile(p.id)} style={styles.player} accessibilityLabel={`Open ${p.name}'s profile`}>
                    <Avatar name={p.name} uri={p.avatar} size={30} />
                    <Text style={styles.playerName} numberOfLines={1}>{p.name}</Text>
                    {p.marks != null ? <Text style={styles.marks}>{p.marks}{p.seconds ? ` · ${mins(p.seconds)}` : ''}</Text> : <Text style={[styles.small, { color: PLAYER[p.status]?.[1] }]}>{PLAYER[p.status]?.[0]}</Text>}
                  </Pressable>
                ))}
            </Card>
          ))}
        </>
      ) : null}
      {profileSheet}
    </ScrollView>
  );
}

function Side({ s, won, done, onPress }) {
  return (
    <Pressable style={{ flex: 1, alignItems: 'center' }} onPress={onPress || undefined} disabled={!onPress}>
      <View style={[won && styles.winRing]}>{s.kind === 'team' ? <TeamBadge color={s.color} name={s.name} size={58} /> : <Avatar name={s.name} size={58} />}</View>
      <Text style={styles.sideName} numberOfLines={2}>{s.name}</Text>
      <Text style={styles.sideKind}>{s.kind === 'team' ? 'Team' : 'Student'}</Text>
      {done ? <Text style={[styles.score, won && { color: C.gold }]}>{s.score ?? '—'}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  versus: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.navy, borderRadius: 20, paddingVertical: 20, paddingHorizontal: 10 },
  vs: { color: C.gold, fontWeight: '800', fontSize: 20, marginHorizontal: 6 },
  result: { color: '#fff', fontWeight: '800', marginTop: 6, fontSize: 12 },
  winRing: { borderWidth: 3, borderColor: C.gold, borderRadius: 22, padding: 2 },
  sideName: { color: '#fff', fontWeight: '800', marginTop: 8, textAlign: 'center' },
  sideKind: { color: '#c9d3e2', fontSize: 11, marginTop: 1 },
  score: { color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 6 },
  paperLine: { fontFamily: SERIF, fontSize: 17, fontWeight: '700', color: C.ink, marginTop: 10 },
  small: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  message: { color: C.ink, fontStyle: 'italic', marginTop: 10 },
  when: { color: C.goldInk, fontWeight: '700', marginTop: 10, fontSize: 13 },
  h: { fontFamily: SERIF, fontSize: 19, fontWeight: '700', color: C.ink, marginTop: 22, marginBottom: 10 },
  sideHead: { fontWeight: '800', color: C.ink, marginBottom: 6 },
  player: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  playerName: { flex: 1, marginLeft: 10, color: C.ink, fontWeight: '600' },
  marks: { fontWeight: '800', color: C.navy },
});
