// Teams tab: my teams and invitations, challenges, finding a team, and the team ranking.
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import KeyboardScreen, { useSheetBottom } from '../components/KeyboardScreen';
import { api } from '../api';
import { useChatEvents } from '../chat/ChatContext';
import Avatar from '../components/Avatar';
import { useProfileSheet } from '../chat/Sheets';
import { Bell, Button, C, Card, Empty, Pill, SERIF, SectionTitle, UpgradeBanner, askUpgrade, premiumAware, until } from '../ui/kit';

const TABS = [
  ['mine', 'My teams'],
  ['challenges', 'Challenges'],
  ['find', 'Find'],
  ['ranking', 'Ranking'],
];

export default function TeamsScreen({ navigation, route }) {
  const [tab, setTab] = useState(route?.params?.tab || 'mine');
  const [data, setData] = useState(null);
  const [ch, setCh] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [openProfile, profileSheet] = useProfileSheet(navigation);

  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <View style={{ marginRight: 16 }}><Bell navigation={navigation} /></View> });
  }, [navigation]);

  useEffect(() => {
    if (route?.params?.tab) setTab(route.params.tab);
  }, [route?.params?.tab]);

  const load = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([api('/teams'), api('/challenges')]);
      setData(t);
      setCh(c);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  // Live updates: an invite, an accepted request, a challenge…
  useChatEvents((event, n) => {
    if (event === 'teams' || (event === 'notify' && ['team', 'challenge'].includes(n?.kind))) load();
  });

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const answer = (r, action) =>
    premiumAware(navigation, async () => {
      await api(`/teams/requests/${r.id}/${action}`, { method: 'POST', body: {} });
      if (action === 'accept' && r.kind === 'invite') navigation.navigate('Team', { id: r.team.id });
      load();
    });

  if (!data) {
    return <View style={styles.center}>{error ? <Empty icon="cloud-offline-outline" title="Couldn’t load" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }

  const badge = { mine: data.received.length + data.toApprove.length, challenges: ch?.incoming.length || 0 };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={styles.tabs}>
        {TABS.map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[styles.tab, tab === k && styles.tabOn]}>
            <Text style={[styles.tabText, tab === k && { color: '#fff' }]}>{l}</Text>
            {badge[k] ? (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{badge[k]}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>

      {tab === 'find' ? (
        <FindTeams navigation={navigation} locked={data.locked} onChange={load} />
      ) : tab === 'ranking' ? (
        <Ranking navigation={navigation} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
          {tab === 'mine' ? (
            <>
              {data.locked ? (
                <UpgradeBanner navigation={navigation} title="Teams are part of Premium" text="Make a study team with friends, chat privately and challenge other teams." style={{ marginBottom: 6 }} />
              ) : null}

              {data.received.length ? <SectionTitle title="Invitations for you" style={{ marginTop: 6 }} /> : null}
              {data.received.map((r) => (
                <RequestCard key={r.id} r={r} who={`${r.by?.name || 'The captain'} invited you to join`} onAccept={() => answer(r, 'accept')} onDecline={() => answer(r, 'decline')} />
              ))}

              {data.toApprove.length ? <SectionTitle title="Asking to join your team" /> : null}
              {data.toApprove.map((r) => (
                <RequestCard key={r.id} r={r} person={r.user} onPerson={() => openProfile(r.user?.id, r.team)} who={`${r.user?.name || 'A student'} wants to join ${r.team?.name}`} onAccept={() => answer(r, 'accept')} onDecline={() => answer(r, 'decline')} />
              ))}

              <SectionTitle
                title="My teams"
                sub={`${data.teams.length} of ${data.limits.maxTeams} · up to ${data.limits.maxMembers} members each`}
                action={data.teams.length < data.limits.maxTeams ? '+ New team' : null}
                onAction={() => (data.locked ? askUpgrade(navigation, 'Creating a team is a Premium feature.') : setCreating(true))}
              />
              {data.teams.length === 0 ? (
                <Card>
                  <Empty icon="people-outline" title="No team yet" text="Create a team and invite friends, or find an open team and ask to join.">
                    <View style={{ flexDirection: 'row', marginTop: 14 }}>
                      <Button title="Create team" small icon="add" onPress={() => (data.locked ? askUpgrade(navigation, 'Creating a team is a Premium feature.') : setCreating(true))} style={{ marginRight: 8 }} />
                      <Button title="Find teams" small kind="ghost" icon="search" onPress={() => setTab('find')} />
                    </View>
                  </Empty>
                </Card>
              ) : (
                data.teams.map((t) => <TeamCard key={t.id} t={t} onPress={() => navigation.navigate('Team', { id: t.id })} onChat={() => navigation.navigate('TeamChat', { room: `team:${t.id}`, name: t.name, color: t.color })} />)
              )}

              {data.sent.length ? <SectionTitle title="Waiting for an answer" /> : null}
              {data.sent.map((r) => (
                <Card key={r.id} style={styles.sentRow}>
                  <Ionicons name="hourglass-outline" size={18} color={C.muted} />
                  <Text style={styles.sentText} numberOfLines={2}>
                    {r.kind === 'join' ? `You asked to join ${r.team?.name}` : `${r.team?.name} invited ${r.user?.name}`}
                  </Text>
                  <Pressable onPress={() => answer(r, 'cancel')} hitSlop={8}>
                    <Text style={styles.cancel}>Cancel</Text>
                  </Pressable>
                </Card>
              ))}
            </>
          ) : (
            <ChallengeLists navigation={navigation} ch={ch} teams={data.teams} locked={data.locked} onChange={load} />
          )}
        </ScrollView>
      )}

      {profileSheet}
      <CreateTeam
        visible={creating}
        colors={data.colors}
        onClose={() => setCreating(false)}
        onCreated={(team) => {
          setCreating(false);
          load();
          navigation.navigate('Team', { id: team.id, fresh: true });
        }}
        navigation={navigation}
      />
    </View>
  );
}

export function TeamBadge({ color, name, size = 42 }) {
  return (
    <View style={[styles.teamBadge, { backgroundColor: color || C.navy, width: size, height: size, borderRadius: size * 0.3 }]}>
      <Text style={[styles.teamBadgeText, { fontSize: size * 0.4 }]}>{(name || '?').trim()[0]?.toUpperCase()}</Text>
    </View>
  );
}

function TeamCard({ t, onPress, onChat }) {
  return (
    <Card onPress={onPress} style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center' }}>
      <TeamBadge color={t.color} name={t.name} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={styles.teamName} numberOfLines={1}>{t.name}</Text>
          {t.role === 'captain' ? <Pill text="CAPTAIN" color={C.goldInk} bg={C.goldSoft} style={{ marginLeft: 6 }} /> : null}
        </View>
        <Text style={styles.small}>
          {t.size} member{t.size === 1 ? '' : 's'} · {t.stats?.won || 0}W {t.stats?.drawn || 0}D {t.stats?.lost || 0}L · {t.stats?.points || 0} pts
        </Text>
      </View>
      {onChat ? (
        <Pressable onPress={onChat} hitSlop={8} style={styles.chatBtn} accessibilityLabel="Team chat">
          <Ionicons name="chatbubbles" size={18} color={C.navy} />
        </Pressable>
      ) : null}
    </Card>
  );
}

function RequestCard({ r, who, person, onPerson, onAccept, onDecline }) {
  return (
    <Card style={{ marginBottom: 10 }} accent={r.team?.color}>
      <Pressable onPress={onPerson} disabled={!onPerson} style={{ flexDirection: 'row', alignItems: 'center' }}>
        {person ? <Avatar name={person.name} uri={person.avatar} size={40} /> : <TeamBadge color={r.team?.color} name={r.team?.name} size={40} />}
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.reqTitle}>{who}</Text>
          {person?.code ? <Text style={styles.small}>ID {person.code} · tap to see profile</Text> : null}
          {r.team ? <Text style={styles.small}>{r.team.name} · {r.team.size} member{r.team.size === 1 ? '' : 's'}{r.team.motto ? ` · ${r.team.motto}` : ''}</Text> : null}
        </View>
      </Pressable>
      {r.message ? <Text style={styles.reqMsg}>“{r.message}”</Text> : null}
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <Button title="Accept" small icon="checkmark" onPress={onAccept} style={{ flex: 1, marginRight: 8 }} />
        <Button title="Decline" small kind="ghost" onPress={onDecline} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

// ---- challenges ---------------------------------------------------------------------------------

export function ChallengeCard({ c, onPress }) {
  const vs = (s) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      {s.kind === 'team' ? <TeamBadge color={s.color} name={s.name} size={34} /> : <Avatar name={s.name} size={34} />}
      <Text style={styles.vsName} numberOfLines={1}>{s.name}</Text>
      {c.status === 'completed' ? <Text style={styles.vsScore}>{s.score ?? '—'}</Text> : null}
    </View>
  );
  const status = {
    pending: c.canAnswer ? ['ANSWER NEEDED', C.red] : ['WAITING', C.blue],
    active: c.canPlay ? ['YOUR TURN', C.red] : ['PLAYING', C.green],
    completed: c.result === 'won' ? ['WON 🏆', C.green] : c.result === 'lost' ? ['LOST', C.muted] : c.result === 'draw' ? ['DRAW', C.goldInk] : ['FINISHED', C.muted],
    declined: ['DECLINED', C.muted],
    cancelled: ['CANCELLED', C.muted],
    expired: ['EXPIRED', C.muted],
  }[c.status] || [c.status.toUpperCase(), C.muted];
  return (
    <Card onPress={onPress} style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pill text={status[0]} color={status[1]} />
        <View style={{ flex: 1 }} />
        <Text style={styles.small}>{c.spec.count} Q · {c.spec.minutes} min</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
        {vs(c.from)}
        <Text style={styles.vs}>VS</Text>
        {vs(c.to)}
      </View>
      {c.status === 'pending' && c.acceptBy ? <Text style={[styles.small, { textAlign: 'center', marginTop: 8 }]}>Answer {until(new Date(c.acceptBy) - Date.now())}</Text> : null}
      {c.status === 'active' && c.endsAt ? <Text style={[styles.small, { textAlign: 'center', marginTop: 8 }]}>Closes {until(new Date(c.endsAt) - Date.now())} · {c.from.sat + c.to.sat} sat so far</Text> : null}
    </Card>
  );
}

function ChallengeLists({ navigation, ch, teams, locked }) {
  if (!ch) return <ActivityIndicator color={C.gold} style={{ marginTop: 30 }} />;
  const open = (c) => navigation.navigate('Challenge', { id: c.id });
  const canSend = teams.length > 0;
  return (
    <>
      <Button
        title="New challenge"
        icon="flash"
        kind="live"
        onPress={() =>
          locked
            ? askUpgrade(navigation, 'Sending challenges is part of Premium.')
            : canSend
              ? navigation.navigate('NewChallenge', {})
              : Alert.alert('Join a team first', 'Challenges are sent by a team. Create a team or join one, then challenge a student or another team.')
        }
      />
      <Text style={[styles.small, { textAlign: 'center', marginTop: 8 }]}>Your team vs a student or another team — same paper, best average marks wins.</Text>

      {ch.incoming.length ? <SectionTitle title="Challenges for you" /> : null}
      {ch.incoming.map((c) => <ChallengeCard key={c.id} c={c} onPress={() => open(c)} />)}

      <SectionTitle title="In play" />
      {ch.active.length ? ch.active.map((c) => <ChallengeCard key={c.id} c={c} onPress={() => open(c)} />) : <Text style={styles.small}>Nothing in play right now.</Text>}

      {ch.past.length ? <SectionTitle title="Finished" /> : null}
      {ch.past.map((c) => <ChallengeCard key={c.id} c={c} onPress={() => open(c)} />)}
    </>
  );
}

// ---- find & ranking ------------------------------------------------------------------------------

function FindTeams({ navigation, locked, onChange }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => {
      api(`/teams/search?q=${encodeURIComponent(q.trim())}`)
        .then((d) => setRows(d.teams))
        .catch(() => setRows([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const join = (t) => {
    if (locked) return askUpgrade(navigation, 'Joining a team is a Premium feature.');
    Alert.alert(`Ask to join ${t.name}?`, 'The captain will see your request and can accept it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send request',
        onPress: () =>
          premiumAware(navigation, async () => {
            await api(`/teams/${t.id}/join`, { method: 'POST', body: {} });
            setRows((list) => list.map((x) => (x.id === t.id ? { ...x, requested: true } : x)));
            onChange();
          }),
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search open teams by name" placeholderTextColor="#a99b80" style={styles.searchInput} />
      </View>
      {rows === null ? (
        <ActivityIndicator color={C.gold} style={{ marginTop: 20 }} />
      ) : rows.length === 0 ? (
        <Empty icon="search-outline" title="No teams found" text="Try another name, or create your own team." />
      ) : (
        rows.map((t) => (
          <Card key={t.id} onPress={() => navigation.navigate('Team', { id: t.id })} style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center' }}>
            <TeamBadge color={t.color} name={t.name} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.teamName} numberOfLines={1}>{t.name}</Text>
              <Text style={styles.small} numberOfLines={1}>
                {t.size} member{t.size === 1 ? '' : 's'} · {t.stats?.points || 0} pts{t.motto ? ` · ${t.motto}` : ''}
              </Text>
            </View>
            {t.role ? (
              <Pill text="MEMBER" color={C.green} />
            ) : t.requested ? (
              <Pill text="ASKED" color={C.blue} />
            ) : t.full ? (
              <Pill text="FULL" color={C.muted} />
            ) : (
              <Button title="Join" small onPress={() => join(t)} />
            )}
          </Card>
        ))
      )}
    </ScrollView>
  );
}

function Ranking({ navigation }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    api('/teams/leaderboard')
      .then((d) => setRows(d.teams))
      .catch(() => setRows([]));
  }, []);
  if (!rows) return <ActivityIndicator color={C.gold} style={{ marginTop: 30 }} />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Text style={[styles.small, { marginBottom: 12 }]}>Win 3 points · draw 1 point. Only teams that have played a challenge are ranked.</Text>
      {rows.length === 0 ? <Empty icon="podium-outline" title="No ranked teams yet" text="Play a challenge to get on the board." /> : null}
      {rows.map((t) => (
        <Pressable key={t.id} onPress={() => navigation.navigate('Team', { id: t.id })} style={[styles.rankRow, t.role && { backgroundColor: C.goldSoft }]}>
          <Text style={styles.rankNum}>{['🥇', '🥈', '🥉'][t.rank - 1] || t.rank}</Text>
          <TeamBadge color={t.color} name={t.name} size={32} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.teamName} numberOfLines={1}>{t.name}</Text>
            <Text style={styles.small}>{t.stats.played} played · {t.stats.won}W {t.stats.drawn}D {t.stats.lost}L</Text>
          </View>
          <Text style={styles.points}>{t.stats.points}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

// ---- create a team -------------------------------------------------------------------------------

export function CreateTeam({ visible, colors = [], onClose, onCreated, navigation, team }) {
  // team: when given, edits that team instead (captain)
  const insets = useSafeAreaInsets();
  const sheetBottom = useSheetBottom(18);
  const [name, setName] = useState('');
  const [motto, setMotto] = useState('');
  const [color, setColor] = useState(colors[0]);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(team?.name || '');
    setMotto(team?.motto || '');
    setColor(team?.color || colors[0]);
    setOpen(team ? team.open : true);
  }, [visible, team, colors]);

  const save = async () => {
    setBusy(true);
    const r = await premiumAware(navigation, () =>
      api(team ? `/teams/${team.id}` : '/teams', { method: team ? 'PATCH' : 'POST', body: { name: name.trim(), motto: motto.trim(), color, open } })
    );
    setBusy(false);
    if (r?.team) onCreated(r.team);
  };

  return (
    <Modal statusBarTranslucent navigationBarTranslucent visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardScreen>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: sheetBottom, flexShrink: 1, marginTop: insets.top + 8 }]}>
        <View style={styles.grabber} />
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={{ flexShrink: 1 }}>
        <Text style={styles.sheetTitle}>{team ? 'Team settings' : 'Create a team'}</Text>
        <Text style={styles.label}>Team name</Text>
        <TextInput value={name} onChangeText={setName} placeholder="e.g. ADRE Toppers" placeholderTextColor="#a99b80" maxLength={40} style={styles.input} />
        <Text style={styles.label}>Motto (optional)</Text>
        <TextInput value={motto} onChangeText={setMotto} placeholder="e.g. One question at a time" placeholderTextColor="#a99b80" maxLength={120} style={styles.input} />
        <Text style={styles.label}>Colour</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {colors.map((c) => (
            <Pressable key={c} onPress={() => setColor(c)} style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchOn]}>
              {color === c ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
            </Pressable>
          ))}
        </View>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Anyone can ask to join</Text>
            <Text style={styles.small}>{open ? 'Your team shows up in search. You approve each request.' : 'Invite only. Your team is hidden from search.'}</Text>
          </View>
          <Switch value={open} onValueChange={setOpen} trackColor={{ true: C.navy }} />
        </View>
        <Button title={team ? 'Save' : 'Create team'} onPress={save} busy={busy} disabled={name.trim().length < 3} style={{ marginTop: 16 }} />
        </ScrollView>
      </View>
      </KeyboardScreen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  tabs: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, backgroundColor: '#fbf7ee' },
  tab: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, marginRight: 6 },
  tabOn: { backgroundColor: C.navy },
  tabText: { fontWeight: '800', color: C.ink, fontSize: 13 },
  tabBadge: { backgroundColor: C.red, borderRadius: 9, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', marginLeft: 5, paddingHorizontal: 4 },
  tabBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  teamBadge: { alignItems: 'center', justifyContent: 'center' },
  teamBadgeText: { color: '#fff', fontWeight: '800', fontFamily: SERIF },
  teamName: { fontWeight: '800', fontSize: 15.5, color: C.ink, flexShrink: 1 },
  small: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  chatBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  reqTitle: { fontWeight: '700', color: C.ink, lineHeight: 19 },
  reqMsg: { color: C.ink, fontStyle: 'italic', marginTop: 8 },
  sentRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, paddingVertical: 12 },
  sentText: { flex: 1, color: C.ink, marginHorizontal: 10 },
  cancel: { color: C.red, fontWeight: '800' },
  vs: { fontWeight: '800', color: C.goldInk, marginHorizontal: 8, fontSize: 13 },
  vsName: { fontWeight: '700', color: C.ink, marginTop: 6, fontSize: 13 },
  vsScore: { fontWeight: '800', color: C.navy, fontSize: 18, marginTop: 2 },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12, marginBottom: 14 },
  searchInput: { flex: 1, paddingVertical: 11, marginLeft: 8, fontSize: 15, color: C.ink },
  rankRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rankNum: { width: 32, textAlign: 'center', fontWeight: '800', color: C.muted },
  points: { fontWeight: '800', fontSize: 18, color: C.navy },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 },
  sheetTitle: { fontFamily: SERIF, fontSize: 21, fontWeight: '700', color: C.ink, marginBottom: 6 },
  label: { fontWeight: '800', color: C.muted, fontSize: 12, marginTop: 12, marginBottom: 6, letterSpacing: 0.5 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15.5, color: C.ink },
  swatch: { width: 36, height: 36, borderRadius: 18, marginRight: 8, marginBottom: 8, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 3, borderColor: C.gold },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  switchTitle: { fontWeight: '700', color: C.ink },
});
