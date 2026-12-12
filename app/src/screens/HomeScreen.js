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
  const [filter, setFilter] = useState(null); // chosen chips: exam keys, or ['all'] / ['others']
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

  // Several exams can be chosen. "All" and "Others" both mean no preference: every test, newest
  // first. Nothing is ever hidden; tests for the chosen exams just move to the top.
  const toggle = (key) => {
    const current = filter ?? data?.filter ?? ['all'];
    let next;
    if (key === 'all' || key === 'others') next = [key];
    else {
      const exams = current.filter((k) => k !== 'all' && k !== 'others');
      next = exams.includes(key) ? exams.filter((k) => k !== key) : [...exams, key];
      if (!next.length) next = ['all'];
    }
    setFilter(next);
    setShowAll(false);
    // Remembered for next time; the first chosen exam also becomes the student's exam (challenges).
    // `exam` keeps the student's exam on servers that only know the single-exam version.
    const first = next.find((k) => k !== 'all' && k !== 'others');
    api('/papers/exam', { method: 'PATCH', body: { exams: next, exam: first || user?.exam || '' } })
      .then((r) => {
        setData((d) => (d ? { ...d, filter: r.filter, myExam: r.exam } : d));
        if (r.exam !== user?.exam) updateUser({ exam: r.exam });
      })
      .catch(() => {});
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
  const chosen = filter ?? data.filter ?? (data.myExam ? [data.myExam] : ['all']);
  const picked = chosen.filter((k) => k !== 'all' && k !== 'others' && data.exams.some((e) => e.key === k));
  // Who each test is for (set in the admin panel): 'exam' | 'all' | 'only' (see models/Paper.js).
  const audience = (p) => p.audience || (p.exam ? 'exam' : 'all');
  const isFor = (p) => picked.length > 0 && (audience(p) === 'all' || picked.includes(p.exam));
  // "Only for <exam>" tests appear only while that exam is ticked; everything else always shows.
  const visible = (p) => audience(p) !== 'only' || picked.includes(p.exam);
  // Tests for the chosen exams first (in the order the exams were chosen), then all the rest.
  const rank = (p) => (!isFor(p) ? picked.length + 1 : p.exam && picked.includes(p.exam) ? picked.indexOf(p.exam) : picked.length);
  const order = (list) => list.filter(visible).map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([p]) => p);
  const mocks = order(data.mocks);
  const live = order(data.live);
  const matching = mocks.filter(isFor).length;
  const shownMocks = showAll ? mocks : mocks.slice(0, Math.max(6, Math.min(matching, 12)));
  const names = picked.map((k) => data.exams.find((e) => e.key === k)?.name).filter(Boolean);
  const examName = names.length ? names.join(', ') : '';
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
          <Text style={styles.helloSub} numberOfLines={2}>{examName ? `Preparing for ${examName}` : 'Choose your exams to see their tests first'}</Text>
        </View>
        <Pressable onPress={() => navigation.navigate('Premium')}>
          {premium.active ? <Pill text={premium.via === 'promo' ? 'PREMIUM · FREE' : 'PREMIUM'} icon="star" color={C.goldInk} bg={C.goldSoft} /> : <Pill text="FREE PLAN" color={C.muted} />}
        </Pressable>
      </View>

      {/* exam chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14, marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {[{ key: 'all', name: 'All' }, ...data.exams, { key: 'others', name: 'Others' }].map((e) => {
          const on = chosen.includes(e.key);
          const multi = e.key !== 'all' && e.key !== 'others';
          return (
            <Pressable
              key={e.key}
              onPress={() => toggle(e.key)}
              style={[styles.chip, on && styles.chipOn]}
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: on }}
            >
              {multi && on ? <Ionicons name="checkmark" size={14} color={C.gold} style={{ marginRight: 4 }} /> : null}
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
      {live.length ? (
        <>
          <SectionTitle title="Live tests" sub="Everyone sits the same paper at the same time" />
          {live.map((p) => (
            <LiveCard key={p.id} p={p} now={now} onPress={() => navigation.navigate('Paper', { id: p.id })} />
          ))}
        </>
      ) : null}

      {/* mock tests */}
      <SectionTitle
        title="Mock tests"
        sub={
          mocks.length
            ? `${mocks.length} paper${mocks.length === 1 ? '' : 's'} · exam pattern, with ranks${picked.length ? ` · ${matching} for your exam${picked.length === 1 ? '' : 's'} first` : ''}`
            : null
        }
        action={mocks.length > 6 && !showAll ? 'See all' : null}
        onAction={() => setShowAll(true)}
      />
      {mocks.length === 0 ? (
        <Card>
          <Empty icon="document-text-outline" title="No mock tests yet" text="New papers for this exam are added regularly. Pull down to refresh." />
        </Card>
      ) : (
        shownMocks.map((p, i) => (
          <React.Fragment key={p.id}>
            {/* Where the tests for the chosen exams end. */}
            {picked.length > 0 && i > 0 && isFor(shownMocks[i - 1]) && !isFor(p) ? <Text style={styles.divider}>Tests for other exams</Text> : null}
            <MockCard p={p} onPress={() => navigation.navigate('Paper', { id: p.id })} />
          </React.Fragment>
        ))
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
        <Text style={styles.cardExam} numberOfLines={1}>{!p.examName ? 'All exams' : p.audience === 'all' ? `${p.examName} · all exams` : p.audience === 'only' ? `${p.examName} only` : p.examName}</Text>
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
  cardExam: { flex: 1, color: C.muted, fontSize: 12, fontWeight: '700', marginLeft: 8, marginRight: 8 },
  divider: { color: C.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 8, marginBottom: 10 },
  cardTitle: { fontFamily: SERIF, fontSize: 17, fontWeight: '700', color: C.ink, marginTop: 10 },
  cardSub: { color: C.muted, marginTop: 3, fontSize: 13 },
  cardMine: { color: C.goldInk, fontWeight: '700', marginTop: 8, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: { width: '48.5%', backgroundColor: C.card, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, padding: 14, marginBottom: 10 },
  tileIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { fontWeight: '800', color: C.ink, marginTop: 10, fontSize: 15 },
  tileText: { color: C.muted, fontSize: 12.5, marginTop: 2 },
});
