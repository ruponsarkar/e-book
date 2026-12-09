// Tests tab: the student's exam, live tests, mock tests for their exam, and shortcuts.
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { vault } from '../cache/vault';
import OfflineBanner from '../components/OfflineBanner';
import { Bell, C, Card, Empty, LivePill, LockPill, Pill, SERIF, SectionTitle, UpgradeBanner, clock, day, until, useNow, when } from '../ui/kit';

const PATH = '/papers/home';

export default function HomeScreen({ navigation }) {
  const { user, updateUser } = useAuth();
  const [data, setData] = useState(null);
  const [exam, setExam] = useState(null); // chosen chip (defaults to the student's exam)
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const now = useNow(1000);

  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <View style={{ marginRight: 16 }}><Bell navigation={navigation} /></View> });
  }, [navigation]);

  const load = useCallback(async () => {
    const saved = await vault.get(PATH).catch(() => null);
    if (saved) setData((d) => d || saved.value);
    try {
      const d = await api(PATH);
      setData(d);
      setError('');
      setOffline(false);
      if (d.premium) updateUser({ premium: d.premium });
      vault.set(PATH, d).catch(() => {});
    } catch (e) {
      if (saved) setOffline(true);
      else setError(e.message);
    }
  }, [updateUser]);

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

  const chooseExam = (key) => {
    setExam(key);
    setShowAll(false);
    // Remembered as the student's exam (used for challenges and suggestions too).
    if (key && key !== data?.myExam) {
      api('/papers/exam', { method: 'PATCH', body: { exam: key } })
        .then(() => {
          setData((d) => (d ? { ...d, myExam: key } : d));
          updateUser({ exam: key });
        })
        .catch(() => {});
    }
  };

  if (!data) {
    return (
      <View style={styles.center}>
        {error ? (
          <Empty icon="cloud-offline-outline" title="Couldn’t load" text={error}>
            <Pressable onPress={load} style={{ marginTop: 14 }}>
              <Text style={{ color: C.goldInk, fontWeight: '800' }}>Try again</Text>
            </Pressable>
          </Empty>
        ) : (
          <ActivityIndicator color={C.gold} size="large" />
        )}
      </View>
    );
  }

  const premium = data.premium || user?.premium || {};
  const selected = exam ?? (data.myExam || data.exams[0]?.key || '');
  const mocks = data.mocks.filter((m) => !selected || m.exam === selected || !m.exam);
  const shownMocks = showAll ? mocks : mocks.slice(0, 6);
  const examName = data.exams.find((e) => e.key === selected)?.name;
  const first = (user?.name || '').split(' ')[0];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {offline ? <OfflineBanner /> : null}

      <View style={styles.hello}>
        <View style={{ flex: 1 }}>
          <Text style={styles.helloText}>Hello{first ? `, ${first}` : ''} 👋</Text>
          <Text style={styles.helloSub}>{examName ? `Preparing for ${examName}` : 'Choose your exam to see its tests'}</Text>
        </View>
        <Pressable onPress={() => navigation.navigate('Premium')}>
          {premium.active ? <Pill text={premium.via === 'promo' ? 'PREMIUM · FREE' : 'PREMIUM'} icon="star" color={C.goldInk} bg={C.goldSoft} /> : <Pill text="FREE PLAN" color={C.muted} />}
        </Pressable>
      </View>

      {/* exam chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14, marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {data.exams.map((e) => {
          const on = e.key === selected;
          return (
            <Pressable key={e.key} onPress={() => chooseExam(e.key)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{e.name}</Text>
              {e.mocks ? <Text style={[styles.chipCount, on && { color: C.gold }]}>{e.mocks}</Text> : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {premium.promo && premium.via === 'promo' ? (
        <Card style={[styles.promo]} accent={C.gold}>
          <Text style={styles.promoTitle}>🎉 Premium is free for everyone</Text>
          <Text style={styles.promoText}>
            Every Premium feature is unlocked{premium.promo.until ? ` until ${day(premium.promo.until)}` : ' for now'}. Enjoy!
          </Text>
        </Card>
      ) : !premium.active ? (
        <UpgradeBanner
          navigation={navigation}
          style={{ marginTop: 16 }}
          title="Get Premium"
          text="Mock & live tests with ranks, teams, challenges and full community chat."
        />
      ) : null}

      {/* live tests */}
      {data.live.length ? (
        <>
          <SectionTitle title="Live tests" sub="Everyone sits the same paper at the same time" />
          {data.live.map((p) => (
            <LiveCard key={p.id} p={p} now={now} onPress={() => navigation.navigate('Paper', { id: p.id })} />
          ))}
        </>
      ) : null}

      {/* mock tests */}
      <SectionTitle
        title={examName ? `${examName} mock tests` : 'Mock tests'}
        sub={mocks.length ? `${mocks.length} paper${mocks.length === 1 ? '' : 's'} · exam pattern, with ranks` : null}
        action={mocks.length > 6 && !showAll ? 'See all' : null}
        onAction={() => setShowAll(true)}
      />
      {mocks.length === 0 ? (
        <Card>
          <Empty icon="document-text-outline" title="No mock tests yet" text="New papers for this exam are added regularly. Pull down to refresh." />
        </Card>
      ) : (
        shownMocks.map((p) => <MockCard key={p.id} p={p} onPress={() => navigation.navigate('Paper', { id: p.id })} />)
      )}

      {/* shortcuts */}
      <SectionTitle title="Study together" />
      <View style={styles.grid}>
        <Tile icon="flash" color={C.red} title="Challenges" text="Play a paper against a team" onPress={() => navigation.navigate('Home', { screen: 'Teams' })} />
        <Tile icon="people" color={C.blue} title="Teams" text="Make a study team" onPress={() => navigation.navigate('Home', { screen: 'Teams' })} />
        <Tile icon="chatbubbles" color={C.green} title="Community" text="Ask a doubt" onPress={() => navigation.navigate('Home', { screen: 'Chat' })} />
        <Tile icon="time" color={C.goldInk} title="My results" text="Past tests and ranks" onPress={() => navigation.navigate('History')} />
      </View>
    </ScrollView>
  );
}

function LiveCard({ p, now, onPress }) {
  const start = p.startsAt ? new Date(p.startsAt).getTime() : 0;
  const end = p.endsAt ? new Date(p.endsAt).getTime() : 0;
  const state = now < start ? 'upcoming' : end && now > end ? 'closed' : 'open';
  const sat = p.mine?.first || p.mine?.inProgress;
  return (
    <Card onPress={onPress} accent={state === 'open' ? C.red : state === 'upcoming' ? C.blue : C.line} style={{ marginBottom: 10 }}>
      <View style={styles.cardTop}>
        {state === 'open' ? <LivePill /> : state === 'upcoming' ? <Pill text="UPCOMING" icon="time" color={C.blue} /> : <Pill text="FINISHED" color={C.muted} />}
        {p.locked ? <LockPill style={{ marginLeft: 6 }} /> : null}
        <View style={{ flex: 1 }} />
        <Text style={styles.cardMeta}>{p.count} Q · {p.minutes} min</Text>
      </View>
      <Text style={styles.cardTitle}>{p.title}</Text>
      <Text style={styles.cardSub}>
        {state === 'upcoming'
          ? start - now < 3600 * 1000
            ? `Starts in ${clock(start - now)}`
            : `Starts ${until(start - now)} · ${when(p.startsAt)}`
          : state === 'open'
            ? `Open now · closes in ${clock(end - now)}`
            : `Ended ${when(p.endsAt)}`}
        {p.examName ? ` · ${p.examName}` : ''}
      </Text>
      {sat ? (
        <Text style={styles.cardMine}>
          {p.mine.inProgress ? '▶ In progress — tap to continue' : state === 'closed' ? `Your marks: ${p.mine.first.marks} · see your rank` : '✓ Submitted · ranks when it ends'}
        </Text>
      ) : null}
    </Card>
  );
}

function MockCard({ p, onPress }) {
  return (
    <Card onPress={onPress} style={{ marginBottom: 10 }}>
      <View style={styles.cardTop}>
        {p.free ? <Pill text="FREE" color={C.green} /> : p.locked ? <LockPill /> : <Pill text="MOCK" color={C.navy} />}
        <View style={{ flex: 1 }} />
        <Text style={styles.cardMeta}>{p.count} Q · {p.minutes} min</Text>
      </View>
      <Text style={styles.cardTitle}>{p.title}</Text>
      <Text style={styles.cardSub} numberOfLines={1}>
        {p.subjects.map((s) => s.name).join(' · ') || p.description}
      </Text>
      {p.mine?.inProgress ? (
        <Text style={styles.cardMine}>▶ In progress — tap to continue</Text>
      ) : p.mine?.attempts ? (
        <Text style={styles.cardMine}>
          Best {p.mine.best} / {p.count} · {p.mine.attempts} attempt{p.mine.attempts === 1 ? '' : 's'}
        </Text>
      ) : null}
    </Card>
  );
}

function Tile({ icon, color, title, text, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}>
      <View style={[styles.tileIcon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <Text style={styles.tileTitle}>{title}</Text>
      <Text style={styles.tileText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  hello: { flexDirection: 'row', alignItems: 'center' },
  helloText: { fontFamily: SERIF, fontSize: 24, fontWeight: '700', color: C.ink },
  helloSub: { color: C.muted, marginTop: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8 },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontWeight: '700', color: C.ink, fontSize: 13.5 },
  chipCount: { marginLeft: 6, fontSize: 11, fontWeight: '800', color: C.muted },
  promo: { marginTop: 16, backgroundColor: C.goldSoft },
  promoTitle: { fontWeight: '800', color: C.ink, fontSize: 15 },
  promoText: { color: C.muted, marginTop: 4, lineHeight: 18 },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  cardMeta: { color: C.muted, fontSize: 12, fontWeight: '700' },
  cardTitle: { fontFamily: SERIF, fontSize: 17, fontWeight: '700', color: C.ink, marginTop: 10 },
  cardSub: { color: C.muted, marginTop: 3, fontSize: 13 },
  cardMine: { color: C.goldInk, fontWeight: '700', marginTop: 8, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: { width: '48.5%', backgroundColor: C.card, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, padding: 14, marginBottom: 10 },
  tileIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { fontWeight: '800', color: C.ink, marginTop: 10, fontSize: 15 },
  tileText: { color: C.muted, fontSize: 12.5, marginTop: 2 },
});
