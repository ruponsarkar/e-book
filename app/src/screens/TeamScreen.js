// One team: members, chat, challenges, invitations and settings (captain), or "ask to join".
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import KeyboardScreen, { useSheetBottom } from '../components/KeyboardScreen';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { useChatEvents } from '../chat/ChatContext';
import Avatar from '../components/Avatar';
import { useProfileSheet } from '../chat/Sheets';
import { Button, C, Card, Empty, Pill, SERIF, SectionTitle, askUpgrade, premiumAware, usePremium } from '../ui/kit';
import { ChallengeCard, CreateTeam, TeamBadge } from './TeamsScreen';

export default function TeamScreen({ route, navigation }) {
  const { id } = route.params;
  const { user } = useAuth();
  const premium = usePremium();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [openProfile, profileSheet] = useProfileSheet(navigation, { onInvited: () => load() });
  const [editing, setEditing] = useState(false);
  const [colors, setColors] = useState([]);

  const load = useCallback(async () => {
    try {
      setData(await api(`/teams/${id}`));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  useChatEvents((event, n) => {
    if (event === 'teams' || (event === 'notify' && ['team', 'challenge'].includes(n?.kind))) load();
  });

  useEffect(() => {
    if (route.params?.fresh) setTimeout(() => setInviting(true), 400); // just created: invite friends
  }, [route.params?.fresh]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: data?.team?.name || 'Team' });
  }, [navigation, data]);

  if (!data) {
    return <View style={styles.center}>{error ? <Empty icon="alert-circle-outline" title="Team not available" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }
  const { team, member, captain } = data;
  const me = String(user?.id || '');

  const act = (fn, after = load) =>
    premiumAware(navigation, async () => {
      const r = await fn();
      await after(r);
      return r;
    });

  const openChat = () => navigation.navigate('TeamChat', { room: `team:${team.id}`, name: team.name, color: team.color });
  const challenge = () => {
    if (!data.canChallenge && member) return askUpgrade(navigation, 'Sending challenges is part of Premium.');
    if (member) return navigation.navigate('NewChallenge', { team: team.id });
    // Not my team: challenge it from one of mine.
    if (premium.isLocked('challenges')) return askUpgrade(navigation, 'Sending challenges is part of Premium.');
    navigation.navigate('NewChallenge', { to: { kind: 'team', id: team.id, name: team.name, color: team.color } });
  };

  const openPerson = (person) => openProfile(person.id, captain ? { id: team.id, name: team.name } : null);
  const memberMenu = (m) => {
    Alert.alert(m.name, m.code ? `Student ID ${m.code}` : 'Team member', [
      { text: 'Make captain', onPress: () => Alert.alert('Make captain?', `${m.name} will run the team. You stay as a member.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Make captain', onPress: () => act(() => api(`/teams/${id}/members/${m.id}/captain`, { method: 'POST', body: {} })) }]) },
      { text: 'Remove from team', style: 'destructive', onPress: () => Alert.alert('Remove?', `Remove ${m.name} from ${team.name}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => act(() => api(`/teams/${id}/members/${m.id}/remove`, { method: 'POST', body: {} })) }]) },
      { text: 'Close', style: 'cancel' },
    ]);
  };

  const leave = () =>
    Alert.alert(
      captain && team.members.length === 1 ? 'Delete the team?' : 'Leave the team?',
      captain && team.members.length === 1 ? 'You are the only member, so the team will be closed.' : captain ? 'Make someone else captain first.' : 'You can ask to join again later.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: captain && team.members.length === 1 ? 'Delete' : 'Leave',
          style: 'destructive',
          onPress: () => act(() => api(`/teams/${id}/leave`, { method: 'POST', body: {} }), () => navigation.goBack()),
        },
      ]
    );

  const del = () =>
    Alert.alert('Delete the team?', 'The team, its chat and open challenges are closed for every member. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => act(() => api(`/teams/${id}`, { method: 'DELETE' }), () => navigation.goBack()) },
    ]);

  const askJoin = () => {
    if (premium.isLocked('teams')) return askUpgrade(navigation, 'Joining a team is a Premium feature.');
    act(() => api(`/teams/${id}/join`, { method: 'POST', body: {} }), async () => {
      await load();
      Alert.alert('Request sent', 'The captain will see your request.');
    });
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await load(), setRefreshing(false))} />}
    >
      <View style={[styles.hero, { backgroundColor: team.color || C.navy }]}>
        <TeamBadge color="rgba(255,255,255,0.18)" name={team.name} size={64} />
        <Text style={styles.heroName}>{team.name}</Text>
        {team.motto ? <Text style={styles.heroMotto}>“{team.motto}”</Text> : null}
        <View style={styles.statRow}>
          <Stat label="Members" value={team.size} />
          <Stat label="Played" value={team.stats.played} />
          <Stat label="W / D / L" value={`${team.stats.won}/${team.stats.drawn}/${team.stats.lost}`} />
          <Stat label="Points" value={team.stats.points} />
        </View>
        <Text style={styles.heroNote}>{team.open ? 'Open team · anyone can ask to join' : 'Invite only'}</Text>
      </View>

      <View style={{ padding: 16 }}>
        {member ? (
          <View style={styles.actions}>
            <Action icon="chatbubbles" label="Team chat" onPress={openChat} />
            <Action icon="flash" label="Challenge" color={C.red} onPress={challenge} />
            {captain ? <Action icon="person-add" label="Invite" onPress={() => (data.full ? Alert.alert('Team is full', 'Remove a member to invite someone new.') : setInviting(true))} /> : null}
            {captain ? (
              <Action
                icon="settings"
                label="Settings"
                onPress={async () => {
                  if (!colors.length) setColors((await api('/teams').catch(() => ({}))).colors || [team.color]);
                  setEditing(true);
                }}
              />
            ) : null}
          </View>
        ) : (
          <>
            {data.myRequest ? (
              <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="hourglass-outline" size={20} color={C.blue} />
                <Text style={{ flex: 1, marginLeft: 10, color: C.ink }}>{data.myRequest.kind === 'invite' ? 'You have an invitation to this team.' : 'You asked to join. Waiting for the captain.'}</Text>
                {data.myRequest.kind === 'invite' ? (
                  <Button title="Accept" small onPress={() => act(() => api(`/teams/requests/${data.myRequest.id}/accept`, { method: 'POST', body: {} }))} />
                ) : (
                  <Pressable onPress={() => act(() => api(`/teams/requests/${data.myRequest.id}/cancel`, { method: 'POST', body: {} }))}>
                    <Text style={{ color: C.red, fontWeight: '800' }}>Cancel</Text>
                  </Pressable>
                )}
              </Card>
            ) : team.open && !data.full ? (
              <Button title="Ask to join" icon="hand-right" onPress={askJoin} />
            ) : (
              <Text style={styles.small}>{data.full ? 'This team is full.' : 'This team takes members by invitation only.'}</Text>
            )}
            <Button title="Challenge this team" icon="flash" kind="ghost" onPress={challenge} style={{ marginTop: 10 }} />
          </>
        )}

        {captain && data.requests.length ? (
          <>
            <SectionTitle title="Requests & invitations" />
            {data.requests.map((r) => (
              <Card key={r.id} style={styles.reqRow}>
                <Pressable onPress={() => r.user && openPerson(r.user)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} accessibilityLabel={`Open ${r.user?.name}'s profile`}>
                  <Avatar name={r.user?.name} uri={r.user?.avatar} size={36} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.memberName}>{r.user?.name}</Text>
                    <Text style={styles.small}>
                      {r.user?.code ? `ID ${r.user.code} · ` : ''}
                      {r.kind === 'join' ? 'wants to join' : 'invited · waiting for them'}
                    </Text>
                  </View>
                </Pressable>
                {r.kind === 'join' ? (
                  <>
                    <Pressable onPress={() => act(() => api(`/teams/requests/${r.id}/accept`, { method: 'POST', body: {} }))} style={[styles.round, { backgroundColor: C.greenSoft }]} accessibilityLabel="Accept">
                      <Ionicons name="checkmark" size={20} color={C.green} />
                    </Pressable>
                    <Pressable onPress={() => act(() => api(`/teams/requests/${r.id}/decline`, { method: 'POST', body: {} }))} style={[styles.round, { backgroundColor: C.redSoft }]} accessibilityLabel="Decline">
                      <Ionicons name="close" size={20} color={C.red} />
                    </Pressable>
                  </>
                ) : (
                  <Pressable onPress={() => act(() => api(`/teams/requests/${r.id}/cancel`, { method: 'POST', body: {} }))} hitSlop={8}>
                    <Text style={{ color: C.red, fontWeight: '800' }}>Cancel</Text>
                  </Pressable>
                )}
              </Card>
            ))}
          </>
        ) : null}

        <SectionTitle title="Members" sub={captain ? 'Tap a member to see their profile, or ⋯ to make them captain or remove them' : 'Tap a member to see their profile'} />
        <Card style={{ paddingVertical: 4 }}>
          {team.members.map((m, i) => (
            <Pressable key={m.id} onPress={() => openPerson(m)} style={[styles.member, i > 0 && styles.memberBorder]}>
              <View>
                <Avatar name={m.name} uri={m.avatar} size={38} />
                {m.online ? <View style={styles.online} /> : null}
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.memberName}>{m.name}{m.id === me ? ' (you)' : ''}</Text>
                <Text style={styles.small}>{m.online ? 'Online' : `Joined ${new Date(m.joinedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}</Text>
              </View>
              {m.role === 'captain' ? <Pill text="CAPTAIN" color={C.goldInk} bg={C.goldSoft} /> : null}
              {captain && m.id !== me ? (
                <Pressable onPress={() => memberMenu(m)} hitSlop={10} style={{ padding: 6, marginLeft: 6 }} accessibilityLabel={`Manage ${m.name}`}>
                  <Ionicons name="ellipsis-horizontal" size={20} color={C.muted} />
                </Pressable>
              ) : null}
            </Pressable>
          ))}
        </Card>

        {member ? (
          <>
            <SectionTitle title="Challenges" />
            {data.challenges.length ? data.challenges.map((c) => <ChallengeCard key={c.id} c={c} onPress={() => navigation.navigate('Challenge', { id: c.id })} />) : <Text style={styles.small}>No challenges yet. Tap Challenge to start one.</Text>}

            <View style={{ marginTop: 26 }}>
              <Button title={captain && team.members.length === 1 ? 'Close the team' : 'Leave team'} kind="danger" icon="exit-outline" onPress={leave} />
              {captain && team.members.length > 1 ? <Button title="Delete team" kind="danger" icon="trash-outline" onPress={del} style={{ marginTop: 10 }} /> : null}
            </View>
          </>
        ) : null}
      </View>

      {profileSheet}
      <InviteSheet visible={inviting} team={team} onClose={() => setInviting(false)} navigation={navigation} />
      <CreateTeam
        visible={editing}
        team={team}
        colors={colors}
        navigation={navigation}
        onClose={() => setEditing(false)}
        onCreated={() => {
          setEditing(false);
          load();
        }}
      />
    </ScrollView>
  );
}

const Stat = ({ label, value }) => (
  <View style={{ flex: 1, alignItems: 'center' }}>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const Action = ({ icon, label, onPress, color = C.navy }) => (
  <Pressable onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.8 }]}>
    <View style={[styles.actionIcon, { backgroundColor: `${color}16` }]}>
      <Ionicons name={icon} size={20} color={color} />
    </View>
    <Text style={styles.actionLabel}>{label}</Text>
  </Pressable>
);

// Search students by name and send an invitation (like a friend request).
function InviteSheet({ visible, team, onClose, navigation }) {
  const insets = useSafeAreaInsets();
  const sheetBottom = useSheetBottom(18);
  // Opens on top of this sheet, so the search results are still there when it closes.
  const [openProfile, profileSheet] = useProfileSheet(navigation, {
    onLeave: onClose,
    onInvited: (uid) => setPeople((list) => list.map((x) => (x.id === uid ? { ...x, status: 'invited' } : x))),
  });
  const [q, setQ] = useState('');
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!visible) {
      setQ('');
      setPeople([]);
    }
  }, [visible]);
  useEffect(() => {
    if (q.trim().length < 2) return setPeople([]);
    setLoading(true);
    const t = setTimeout(() => {
      api(`/teams/people?q=${encodeURIComponent(q.trim())}&team=${team.id}`)
        .then((d) => setPeople(d.people))
        .catch(() => setPeople([]))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, team.id]);

  const invite = (p) =>
    premiumAware(navigation, async () => {
      await api(`/teams/${team.id}/invite`, { method: 'POST', body: { user: p.id } });
      setPeople((list) => list.map((x) => (x.id === p.id ? { ...x, status: 'invited' } : x)));
    });

  return (
    <Modal statusBarTranslucent navigationBarTranslucent visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardScreen>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: sheetBottom, flexShrink: 1, marginTop: insets.top + 8 }]}>
        <View style={styles.grabber} />
        <Text style={styles.sheetTitle}>Invite to {team.name}</Text>
        <Text style={styles.small}>Search a name or a friend's Student ID, and tap someone to see their profile. They join when they accept; members need Premium.</Text>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Name or Student ID" placeholderTextColor="#a99b80" style={styles.searchInput} autoFocus />
          {loading ? <ActivityIndicator color={C.gold} /> : null}
        </View>
        <ScrollView style={{ maxHeight: 360, flexShrink: 1 }} keyboardShouldPersistTaps="handled">
          {q.trim().length >= 2 && !loading && people.length === 0 ? <Text style={[styles.small, { textAlign: 'center', marginTop: 16 }]}>No students found.</Text> : null}
          {people.map((p) => (
            <View key={p.id} style={styles.personRow}>
              {/* Tap the person to see their profile (Student ID, exam, teams) before inviting. */}
              <Pressable
                onPress={() => openProfile(p.id, { id: team.id, name: team.name })}
                style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center' }, pressed && { opacity: 0.6 }]}
                accessibilityLabel={`Open ${p.name}'s profile`}
              >
                <Avatar name={p.name} uri={p.avatar} size={38} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.memberName}>{p.name}</Text>
                  <Text style={styles.small}>
                    {p.code ? <Text style={styles.code}>ID {p.code}</Text> : null}
                    {p.code ? ' · ' : ''}
                    {p.premium ? <Text style={{ color: C.goldInk }}>⭐ Premium</Text> : 'Free plan'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.muted} style={{ marginRight: 8 }} />
              </Pressable>
              {p.status === 'member' ? <Pill text="MEMBER" color={C.green} /> : p.status === 'invited' ? <Pill text="INVITED" color={C.blue} /> : p.status === 'asked' ? <Pill text="ASKED TO JOIN" color={C.goldInk} /> : <Button title="Invite" small onPress={() => invite(p)} />}
            </View>
          ))}
        </ScrollView>
        <Button title="Done" kind="ghost" onPress={onClose} style={{ marginTop: 12 }} />
      </View>
      </KeyboardScreen>
      {profileSheet}
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  hero: { alignItems: 'center', paddingTop: 24, paddingBottom: 18, paddingHorizontal: 16 },
  heroName: { fontFamily: SERIF, color: '#fff', fontSize: 26, fontWeight: '700', marginTop: 10, textAlign: 'center' },
  heroMotto: { color: 'rgba(255,255,255,0.8)', fontStyle: 'italic', marginTop: 4, textAlign: 'center' },
  heroNote: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 12 },
  statRow: { flexDirection: 'row', alignSelf: 'stretch', marginTop: 18 },
  statValue: { color: '#fff', fontWeight: '800', fontSize: 18 },
  statLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', justifyContent: 'space-around', backgroundColor: C.card, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, paddingVertical: 12 },
  action: { alignItems: 'center', minWidth: 70 },
  actionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontWeight: '700', color: C.ink, fontSize: 12, marginTop: 6 },
  small: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  reqRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, paddingVertical: 10 },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  member: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  memberBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  memberName: { fontWeight: '700', color: C.ink, fontSize: 15 },
  code: { color: C.navy, fontWeight: '800', letterSpacing: 0.5 },
  online: { position: 'absolute', right: 0, bottom: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: '#3f8f5a', borderWidth: 2, borderColor: '#fff' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 },
  sheetTitle: { fontFamily: SERIF, fontSize: 21, fontWeight: '700', color: C.ink },
  search: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12, marginTop: 12, marginBottom: 8 },
  searchInput: { flex: 1, paddingVertical: 11, marginLeft: 8, fontSize: 15, color: C.ink },
  personRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9 },
});
