// A student's public profile, opened by tapping someone in search results or a team.
// Shows what helps tell people apart (photo, name, Student ID, exam, join date, teams), never
// their email or phone. With route.params.team (one of my teams) it also offers an invite.
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import Avatar from '../components/Avatar';
import { Button, C, Card, Empty, Pill, SERIF, SectionTitle, premiumAware } from '../ui/kit';
import { TeamBadge } from './TeamsScreen';

const monthYear = (d) => new Date(d).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export function shareStudentId(code, name) {
  if (!code) return;
  Share.share({ message: `${name ? `${name} on ExamBook` : 'Find me on ExamBook'} — Student ID ${code}` }).catch(() => {});
}

export default function PersonScreen({ route, navigation }) {
  const { id, team } = route.params;
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api(`/teams/people/${id}${team?.id ? `?team=${team.id}` : ''}`)
        .then((d) => {
          setP(d.person);
          setError('');
        })
        .catch((e) => setError(e.message)),
    [id, team?.id]
  );
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const invite = () =>
    premiumAware(navigation, async () => {
      setBusy(true);
      try {
        await api(`/teams/${team.id}/invite`, { method: 'POST', body: { user: id } });
        setP((x) => ({ ...x, status: 'invited' }));
      } finally {
        setBusy(false);
      }
    });

  if (!p) {
    return (
      <View style={styles.center}>
        {error ? <Empty icon="person-outline" title="Couldn’t open this profile" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.hero}>
        <View>
          <Avatar name={p.name} uri={p.avatar} size={96} ring />
          {p.online ? <View style={styles.online} /> : null}
        </View>
        <Text style={styles.name}>{p.name}</Text>
        {p.code ? (
          <Pressable onPress={() => shareStudentId(p.code, p.name)} style={styles.idChip} accessibilityLabel={`Student ID ${p.code}`}>
            <Text style={styles.idLabel}>STUDENT ID</Text>
            <Text style={styles.idValue}>{p.code}</Text>
          </Pressable>
        ) : null}
        <View style={styles.pills}>
          {p.role === 'admin' ? <Pill text="EXAMBOOK TEAM" color={C.navy} bg={C.blueSoft} /> : p.premium ? <Pill text="PREMIUM" icon="star" color={C.goldInk} bg={C.goldSoft} /> : null}
          {p.online ? <Pill text="ONLINE" color={C.green} bg={C.greenSoft} style={{ marginLeft: 6 }} /> : null}
          {p.me ? <Pill text="YOU" color={C.muted} style={{ marginLeft: 6 }} /> : null}
        </View>
      </View>

      <Card style={{ paddingVertical: 4 }}>
        <Row label="Preparing for" value={p.exam || 'Not chosen'} />
        <Row label="On ExamBook since" value={monthYear(p.memberSince)} divider />
        <Row label="Mock & live tests taken" value={String(p.tests)} divider />
      </Card>

      {team && !p.me ? (
        <View style={{ marginTop: 16 }}>
          {p.status === 'member' ? (
            <Text style={styles.note}>Already in {team.name}.</Text>
          ) : p.status === 'invited' ? (
            <Text style={styles.note}>Invited to {team.name} · waiting for them to accept.</Text>
          ) : p.status === 'asked' ? (
            <Text style={styles.note}>Has asked to join {team.name}. Accept it on the team page.</Text>
          ) : (
            <Button title={`Invite to ${team.name}`} icon="person-add" busy={busy} onPress={invite} />
          )}
        </View>
      ) : null}

      <SectionTitle title="Teams" />
      {p.teams.length ? (
        <Card style={{ paddingVertical: 4 }}>
          {p.teams.map((t, i) => (
            <Pressable key={t.id} onPress={() => navigation.navigate('Team', { id: t.id })} style={[styles.team, i > 0 && styles.divider]}>
              <TeamBadge color={t.color} name={t.name} size={34} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.teamName}>{t.name}</Text>
                <Text style={styles.small}>{t.size} member{t.size === 1 ? '' : 's'}</Text>
              </View>
              {t.captain ? <Pill text="CAPTAIN" color={C.goldInk} bg={C.goldSoft} /> : null}
            </Pressable>
          ))}
        </Card>
      ) : (
        <Text style={styles.small}>{p.me ? 'You are' : 'Not'} in any team yet.</Text>
      )}

      <Text style={[styles.small, { marginTop: 20, textAlign: 'center' }]}>
        Two students can share a name, but every Student ID is different. Ask a friend for theirs and search it to find them.
      </Text>
    </ScrollView>
  );
}

function Row({ label, value, divider }) {
  return (
    <View style={[styles.row, divider && styles.divider]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  hero: { alignItems: 'center', paddingTop: 8, paddingBottom: 20 },
  online: { position: 'absolute', right: 4, bottom: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: '#3f8f5a', borderWidth: 3, borderColor: C.paper },
  name: { fontFamily: SERIF, fontSize: 26, fontWeight: '700', color: C.ink, marginTop: 12, textAlign: 'center' },
  idChip: { flexDirection: 'row', alignItems: 'center', marginTop: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  idLabel: { color: C.muted, fontSize: 10.5, fontWeight: '800', letterSpacing: 1, marginRight: 8 },
  idValue: { color: C.navy, fontSize: 16, fontWeight: '800', letterSpacing: 2, fontVariant: ['tabular-nums'] },
  pills: { flexDirection: 'row', marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowLabel: { color: C.muted, fontSize: 14 },
  rowValue: { color: C.ink, fontWeight: '700', fontSize: 14, flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  team: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  teamName: { fontWeight: '700', color: C.ink, fontSize: 15 },
  small: { color: C.muted, fontSize: 12.5, marginTop: 2, lineHeight: 18 },
  note: { color: C.muted, textAlign: 'center', fontWeight: '600' },
});
