// One test paper (mock, live or challenge): intro → timed sitting → result with review.
// The server keeps the clock; answers are saved every few seconds, so a closed app or a lost
// connection never loses work, and an unfinished sitting is submitted when time runs out.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { parseSection } from '../reader/parse';
import QuestionCard from '../reader/QuestionCard';
import { FAMILIES, THEMES, useReaderPrefs } from '../reader/theme';
import ShareSheet from '../chat/ShareSheet';
import { MdBlock, markdownRules, markdownStyles } from './ReaderScreen';
import { Button, C, Card, Empty, LivePill, LockPill, Pill, SERIF, UpgradeBanner, askUpgrade, clock, mins, until, useNow, when } from '../ui/kit';

const SAVE_EVERY_MS = 15000;

export default function PaperScreen({ route, navigation }) {
  const { id, attempt: attemptParam } = route.params;
  const [phase, setPhase] = useState(attemptParam ? 'result' : 'intro');
  const [resultId, setResultId] = useState(attemptParam || null);
  const [sitting, setSitting] = useState(null); // { attempt, markdown, offset }

  const begin = (s) => {
    setSitting(s);
    setPhase('sitting');
  };
  const finish = (aid) => {
    setResultId(aid);
    setSitting(null);
    setPhase('result');
  };

  if (phase === 'sitting' && sitting) return <Sitting navigation={navigation} sitting={sitting} onDone={finish} />;
  if (phase === 'result' && resultId) return <Result navigation={navigation} paperId={id} aid={resultId} onRetake={() => setPhase('intro')} />;
  return <Intro navigation={navigation} id={id} onStart={begin} onResult={finish} />;
}

// ---- intro -------------------------------------------------------------------------------------

function Intro({ navigation, id, onStart, onResult }) {
  const [paper, setPaper] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const now = useNow(1000);

  const load = useCallback(() => {
    api(`/papers/${id}`)
      .then((d) => {
        setPaper(d.paper);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: paper ? (paper.kind === 'live' ? 'Live test' : paper.kind === 'challenge' ? 'Challenge paper' : 'Mock test') : '' });
  }, [navigation, paper]);

  if (!paper) {
    return (
      <View style={styles.center}>
        {error ? <Empty icon="alert-circle-outline" title="Couldn’t open the test" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}
      </View>
    );
  }

  const start = async () => {
    setBusy(true);
    try {
      const d = await api(`/papers/${id}/start`, { method: 'POST', body: {} });
      onStart({ attempt: d.attempt, markdown: d.markdown, offset: new Date(d.attempt.now).getTime() - Date.now(), paper });
    } catch (e) {
      if (e.code === 'PREMIUM') askUpgrade(navigation, e.message);
      else Alert.alert('Can’t start', e.message);
      load();
    } finally {
      setBusy(false);
    }
  };

  const confirmStart = () => {
    if (paper.mine?.inProgress) return start();
    Alert.alert(
      'Start the test?',
      `${paper.count} questions · ${paper.minutes} minutes${paper.negative ? ` · −${paper.negative} for each wrong answer` : ''}.\n\nThe timer starts now and keeps running even if you leave the app.`,
      [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Start', onPress: start },
      ]
    );
  };

  const startsAt = paper.startsAt ? new Date(paper.startsAt).getTime() : 0;
  const endsAt = paper.endsAt ? new Date(paper.endsAt).getTime() : 0;
  const state = paper.kind !== 'live' ? 'open' : now < startsAt ? 'upcoming' : endsAt && now > endsAt ? 'closed' : 'open';
  const first = paper.mine?.first;
  const taken = Boolean(first);
  const canRetake = paper.retake;
  const inProgress = paper.mine?.inProgress;

  let action = null;
  if (paper.locked) {
    action = <UpgradeBanner navigation={navigation} title="Unlock this test with Premium" text={paper.lockMessage || 'Mock and live tests are part of Premium.'} />;
  } else if (inProgress) {
    action = <Button title="Continue the test" icon="play" onPress={start} busy={busy} />;
  } else if (state === 'upcoming') {
    action = (
      <Card style={{ alignItems: 'center', backgroundColor: C.blueSoft }}>
        <Text style={styles.countLabel}>STARTS IN</Text>
        <Text style={styles.countdown}>{startsAt - now < 24 * 3600 * 1000 ? clock(startsAt - now) : until(startsAt - now).replace('in ', '')}</Text>
        <Text style={styles.muted}>{when(paper.startsAt)} · come back then</Text>
      </Card>
    );
  } else if (state === 'closed' && !taken) {
    action = <Card style={{ backgroundColor: '#f3ecdc' }}><Text style={styles.muted}>This live test is over. You can still see the ranks.</Text></Card>;
  } else if (taken && !canRetake) {
    action = <Button title="See your result" icon="trophy" onPress={() => onResult(first.id)} />;
  } else if (paper.kind === 'challenge' && paper.challenge?.status !== 'active') {
    action = <Card style={{ backgroundColor: '#f3ecdc' }}><Text style={styles.muted}>This challenge is not open for play.</Text></Card>;
  } else {
    action = <Button title={taken ? 'Take it again' : 'Start the test'} icon="play" kind={state === 'open' && paper.kind === 'live' ? 'live' : 'primary'} onPress={confirmStart} busy={busy} />;
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {paper.kind === 'live' ? (state === 'open' ? <LivePill /> : state === 'upcoming' ? <Pill text="UPCOMING" icon="time" color={C.blue} /> : <Pill text="FINISHED" color={C.muted} />) : paper.kind === 'challenge' ? <Pill text="CHALLENGE" icon="flash" color={C.red} /> : <Pill text="MOCK TEST" color={C.navy} />}
        {paper.locked ? <LockPill style={{ marginLeft: 6 }} /> : paper.free && paper.kind !== 'challenge' ? <Pill text="FREE" color={C.green} style={{ marginLeft: 6 }} /> : null}
      </View>
      <Text style={styles.title}>{paper.title}</Text>
      {paper.examName ? <Text style={styles.muted}>{paper.examName}</Text> : null}
      {paper.description ? <Text style={styles.desc}>{paper.description}</Text> : null}

      <View style={styles.facts}>
        <Fact icon="help-circle-outline" value={paper.count} label="questions" />
        <Fact icon="timer-outline" value={paper.minutes} label="minutes" />
        <Fact icon="remove-circle-outline" value={paper.negative ? `−${paper.negative}` : '0'} label="per wrong" />
      </View>

      {paper.subjects?.length ? (
        <Card style={{ marginTop: 12 }}>
          <Text style={styles.cardLabel}>SUBJECTS</Text>
          {paper.subjects.map((s) => (
            <View key={s.book} style={styles.subjectRow}>
              <Text style={styles.subjectName}>{s.name}</Text>
              <Text style={styles.subjectCount}>{s.count}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      {paper.kind === 'live' && endsAt ? (
        <Text style={[styles.muted, { marginTop: 12 }]}>
          Open {when(paper.startsAt)} – {when(paper.endsAt)}. One sitting only. Answers and ranks are published when it ends.
        </Text>
      ) : null}

      {first ? (
        <Card style={{ marginTop: 12 }} onPress={() => onResult(first.id)}>
          <Text style={styles.cardLabel}>YOUR FIRST SITTING</Text>
          <Text style={styles.mineLine}>
            {first.marks} marks · {first.correct} right · {first.wrong} wrong · {mins(first.seconds)}
          </Text>
          {paper.mine.attempts > 1 ? <Text style={styles.muted}>Best {paper.mine.best} in {paper.mine.attempts} attempts</Text> : null}
          <Text style={styles.link}>See result & answers ›</Text>
        </Card>
      ) : null}

      <View style={{ marginTop: 18 }}>{action}</View>

      {paper.kind !== 'challenge' ? (
        <Button title="Leaderboard" icon="podium-outline" kind="ghost" style={{ marginTop: 10 }} onPress={() => navigation.navigate('Leaderboard', { id, title: paper.title })} />
      ) : null}

      <View style={styles.tips}>
        <Tip text="Tap an option to choose it; tap it again to clear. Change answers any time before you submit." />
        <Tip text="Use the grid button to jump to any question and see what's left." />
        <Tip text={`Each right answer is +1${paper.negative ? `, each wrong one −${paper.negative}` : ''}. Skipped questions are 0.`} />
      </View>
    </ScrollView>
  );
}

const Fact = ({ icon, value, label }) => (
  <View style={styles.fact}>
    <Ionicons name={icon} size={18} color={C.goldInk} />
    <Text style={styles.factValue}>{value}</Text>
    <Text style={styles.factLabel}>{label}</Text>
  </View>
);
const Tip = ({ text }) => (
  <View style={styles.tip}>
    <Ionicons name="checkmark-circle" size={15} color={C.green} style={{ marginTop: 2 }} />
    <Text style={styles.tipText}>{text}</Text>
  </View>
);

// ---- sitting -----------------------------------------------------------------------------------

function useLook() {
  const [prefs] = useReaderPrefs();
  const t = THEMES[prefs.theme] || THEMES.paper;
  const size = Math.min(prefs.size, 19);
  const font = FAMILIES[prefs.family];
  const md = useMemo(() => markdownStyles(t, size, font), [t, size, font]);
  const rules = useMemo(() => markdownRules(t), [t]);
  const renderTable = useCallback((text) => <MdBlock text={text} md={md} rules={rules} />, [md, rules]);
  return { t, size, font, renderTable };
}

function Sitting({ navigation, sitting, onDone }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { t, size, font, renderTable } = useLook();
  const { attempt, offset, paper } = sitting;
  const blocks = useMemo(() => parseSection(sitting.markdown).blocks, [sitting.markdown]);
  const questions = useMemo(() => blocks.filter((b) => b.type === 'question'), [blocks]);
  const [answers, setAnswers] = useState(attempt.answers || {});
  const [palette, setPalette] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveState, setSaveState] = useState('saved'); // saved | saving | offline
  const dirty = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const done = useRef(false);
  const scroll = useRef(null);
  const qY = useRef({});
  const now = useNow(1000) + offset;
  const deadline = new Date(attempt.deadline).getTime();
  const left = deadline - now;

  const save = useCallback(async () => {
    if (!dirty.current || done.current) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      await api(`/papers/attempts/${attempt.id}`, { method: 'PUT', body: { answers: answersRef.current } });
      setSaveState('saved');
    } catch (e) {
      if (e.code === 'TIME_UP' || e.code === 'SUBMITTED') {
        done.current = true;
        onDone(attempt.id);
        return;
      }
      dirty.current = true;
      setSaveState('offline');
    }
  }, [attempt.id, onDone]);

  useEffect(() => {
    const timer = setInterval(save, SAVE_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && save());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [save]);

  const submit = useCallback(
    async (auto = false) => {
      if (done.current) return;
      done.current = true;
      setSubmitting(true);
      for (let i = 0; i < 3; i++) {
        try {
          await api(`/papers/attempts/${attempt.id}/submit`, { method: 'POST', body: { answers: answersRef.current } });
          onDone(attempt.id);
          return;
        } catch (e) {
          if (e.status && e.status < 500 && e.code !== 'NETWORK') break;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
      // Could not reach the server: the server submits saved answers itself when time is up.
      setSubmitting(false);
      done.current = false;
      if (!auto) Alert.alert('Not submitted', 'Check your internet and tap Submit again. Your saved answers are safe.');
      else onDone(attempt.id);
    },
    [attempt.id, onDone]
  );

  // Time up: submit what we have.
  useEffect(() => {
    if (left <= 0 && !done.current) submit(true);
  }, [left, submit]);

  // Leaving mid-test: the clock keeps running on the server.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (done.current) return;
        e.preventDefault();
        Alert.alert('Leave the test?', 'Your answers are saved, but the timer keeps running. You can come back and continue before time runs out.', [
          { text: 'Stay', style: 'cancel' },
          {
            text: 'Leave',
            style: 'destructive',
            onPress: async () => {
              dirty.current = true;
              await save();
              done.current = true;
              navigation.dispatch(e.data.action);
            },
          },
        ]);
      }),
    [navigation, save]
  );

  const answered = Object.keys(answers).length;
  const pick = useCallback((num, letter) => {
    setAnswers((a) => {
      const next = { ...a };
      if (next[String(num)] === letter) delete next[String(num)];
      else next[String(num)] = letter;
      return next;
    });
    dirty.current = true;
    setSaveState('saving');
  }, []);

  const confirmSubmit = () => {
    const skipped = questions.length - answered;
    Alert.alert(
      'Submit the test?',
      skipped ? `You have ${skipped} unanswered question${skipped === 1 ? '' : 's'}. You can’t change answers after submitting.` : 'You have answered every question. You can’t change answers after submitting.',
      [
        { text: 'Keep going', style: 'cancel' },
        { text: 'Submit', style: 'destructive', onPress: () => submit(false) },
      ]
    );
  };

  const jump = (num) => {
    setPalette(false);
    const y = qY.current[num];
    if (y != null) setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - 10), animated: true }), 150);
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      title: paper?.title || 'Test',
      headerRight: () => (
        <View style={[styles.timer, left < 5 * 60 * 1000 && { backgroundColor: C.red }]}>
          <Ionicons name="timer-outline" size={15} color="#fff" />
          <Text style={styles.timerText}>{clock(left)}</Text>
        </View>
      ),
    });
  }, [navigation, left, paper]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 14, paddingBottom: 30 }}>
        {blocks.map((b, i) => {
          if (b.type === 'question') {
            return (
              <View key={i} onLayout={(e) => (qY.current[b.num] = e.nativeEvent.layout.y)}>
                <QuestionCard q={b} t={t} size={size} font={font} mode="test" pick={answers[String(b.num)]} submitted={false} onPick={pick} renderTable={renderTable} />
              </View>
            );
          }
          if (b.type === 'h2') {
            return (
              <Text key={i} style={[styles.subjectHead, { color: t.accent, borderBottomColor: t.border }]}>
                {b.en}
                {b.as ? <Text style={{ color: t.muted, fontWeight: '500' }}>{`  ${b.as}`}</Text> : null}
              </Text>
            );
          }
          return b.text ? <View key={i}>{renderTable(b.text)}</View> : null;
        })}
        <Button title="Submit test" icon="checkmark-done" onPress={confirmSubmit} busy={submitting} style={{ marginTop: 16 }} />
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: 10 + insets.bottom, backgroundColor: t.surface, borderTopColor: t.border }]}>
        <Pressable onPress={() => setPalette(true)} style={styles.barBtn} accessibilityLabel="All questions">
          <Ionicons name="grid-outline" size={20} color={t.text} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: 10 }}>
          <Text style={[styles.barText, { color: t.text }]}>
            {answered} / {questions.length} answered
          </Text>
          <Text style={[styles.barSub, { color: saveState === 'offline' ? C.red : t.muted }]}>
            {saveState === 'saving' ? 'Saving…' : saveState === 'offline' ? 'Offline — will save when back' : 'All answers saved'}
          </Text>
        </View>
        <Button title="Submit" small onPress={confirmSubmit} busy={submitting} />
      </View>

      <Modal visible={palette} transparent animationType="slide" onRequestClose={() => setPalette(false)}>
        <Pressable style={styles.scrim} onPress={() => setPalette(false)} />
        <View style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]}>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle}>Questions</Text>
          <Text style={styles.muted}>
            {answered} answered · {questions.length - answered} left · {clock(left)} remaining
          </Text>
          <ScrollView style={{ maxHeight: 360, marginTop: 12 }}>
            <View style={styles.paletteGrid}>
              {questions.map((q) => {
                const on = Boolean(answers[String(q.num)]);
                return (
                  <Pressable key={q.num} onPress={() => jump(q.num)} style={[styles.cell, on && styles.cellOn]}>
                    <Text style={[styles.cellText, on && { color: '#fff' }]}>{q.num}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <Button title="Submit test" onPress={() => (setPalette(false), confirmSubmit())} style={{ marginTop: 14 }} />
        </View>
      </Modal>
    </View>
  );
}

// ---- result ------------------------------------------------------------------------------------

function Result({ navigation, paperId, aid, onRetake }) {
  const { t, size, font, renderTable } = useLook();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [sharing, setSharing] = useState(null);

  useEffect(() => {
    api(`/papers/attempts/${aid}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [aid]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'Result', headerRight: undefined });
  }, [navigation]);

  const blocks = useMemo(() => (data?.review ? parseSection(data.review).blocks : []), [data]);

  if (!data) {
    return <View style={styles.center}>{error ? <Empty icon="alert-circle-outline" title="Couldn’t load the result" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }
  const a = data.attempt;
  const p = data.paper;
  const answers = a.answers || {};
  const keep = (q) => {
    const mine = answers[String(q.num)];
    if (filter === 'wrong') return mine && mine !== q.answer;
    if (filter === 'skipped') return !mine;
    return true;
  };
  const pct = a.total ? Math.max(0, Math.round((a.marks / a.total) * 100)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <View style={styles.scoreCard}>
          <Text style={styles.scoreLabel}>{p.title.toUpperCase()}</Text>
          <Text style={styles.score}>
            {a.marks}
            <Text style={styles.scoreOf}> / {a.total}</Text>
          </Text>
          <View style={styles.meter}>
            <View style={[styles.meterFill, { width: `${pct}%` }]} />
          </View>
          <View style={styles.scoreRow}>
            <Stat label="Right" value={a.correct} color="#8fd3a6" />
            <Stat label="Wrong" value={a.wrong} color="#f2a99b" />
            <Stat label="Skipped" value={a.skipped} color="#c9d3e2" />
            <Stat label="Time" value={mins(a.seconds)} color="#fff" />
          </View>
          {data.rank ? (
            <View style={styles.rankPill}>
              <Ionicons name="trophy" size={15} color={C.navy2} />
              <Text style={styles.rankText}>Rank #{data.rank.rank}</Text>
            </View>
          ) : null}
          {a.auto ? <Text style={styles.autoNote}>Submitted automatically when time ran out.</Text> : null}
        </View>

        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          {p.kind !== 'challenge' ? (
            <Button title="Leaderboard" icon="podium-outline" kind="ghost" small style={{ flex: 1, marginRight: 8 }} onPress={() => navigation.navigate('Leaderboard', { id: paperId, title: p.title })} />
          ) : null}
          {p.kind === 'mock' ? <Button title="Take again" icon="refresh" kind="ghost" small style={{ flex: 1 }} onPress={onRetake} /> : null}
          {p.kind === 'challenge' ? <Button title="Back to the challenge" icon="flash" kind="ghost" small style={{ flex: 1 }} onPress={() => navigation.goBack()} /> : null}
        </View>

        {data.review ? (
          <>
            <View style={styles.filterRow}>
              {[
                ['all', `All ${a.total}`],
                ['wrong', `Wrong ${a.wrong}`],
                ['skipped', `Skipped ${a.skipped}`],
              ].map(([k, l]) => (
                <Pressable key={k} onPress={() => setFilter(k)} style={[styles.filter, filter === k && styles.filterOn]}>
                  <Text style={[styles.filterText, filter === k && { color: '#fff' }]}>{l}</Text>
                </Pressable>
              ))}
            </View>
            {blocks.map((b, i) => {
              if (b.type !== 'question') return null;
              if (!keep(b)) return null;
              const qid = data.qids?.[b.num - 1];
              return (
                <QuestionCard
                  key={i}
                  q={{ ...b, qid }}
                  t={t}
                  size={size}
                  font={font}
                  mode="test"
                  pick={answers[String(b.num)]}
                  submitted
                  onPick={() => {}}
                  renderTable={renderTable}
                  onShare={(id) => setSharing({ qid: id, source: p.title })}
                />
              );
            })}
          </>
        ) : data.reviewNote ? (
          <Card style={{ marginTop: 14 }}>
            <Text style={{ color: C.ink, lineHeight: 20 }}>🔒 {data.reviewNote}</Text>
          </Card>
        ) : null}
      </ScrollView>
      <ShareSheet share={sharing} onClose={() => setSharing(null)} navigation={navigation} />
    </View>
  );
}

const Stat = ({ label, value, color }) => (
  <View style={{ alignItems: 'center', flex: 1 }}>
    <Text style={{ color, fontSize: 19, fontWeight: '800' }}>{value}</Text>
    <Text style={{ color: '#c9d3e2', fontSize: 11, marginTop: 2 }}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  title: { fontFamily: SERIF, fontSize: 24, fontWeight: '700', color: C.ink, marginTop: 12 },
  desc: { color: C.ink, marginTop: 8, lineHeight: 20 },
  muted: { color: C.muted, marginTop: 3, lineHeight: 19 },
  facts: { flexDirection: 'row', marginTop: 16 },
  fact: { flex: 1, alignItems: 'center', backgroundColor: C.card, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, paddingVertical: 12, marginHorizontal: 3 },
  factValue: { fontSize: 20, fontWeight: '800', color: C.ink, marginTop: 4 },
  factLabel: { fontSize: 11.5, color: C.muted },
  cardLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.2, color: C.goldInk, marginBottom: 6 },
  subjectRow: { flexDirection: 'row', paddingVertical: 4 },
  subjectName: { flex: 1, color: C.ink },
  subjectCount: { color: C.muted, fontWeight: '700' },
  mineLine: { color: C.ink, fontWeight: '700' },
  link: { color: C.goldInk, fontWeight: '800', marginTop: 8 },
  countLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: C.blue },
  countdown: { fontSize: 34, fontWeight: '800', color: C.navy, marginVertical: 4, fontVariant: ['tabular-nums'] },
  tips: { marginTop: 22 },
  tip: { flexDirection: 'row', marginBottom: 8 },
  tipText: { flex: 1, color: C.muted, marginLeft: 8, lineHeight: 19, fontSize: 13 },

  timer: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.navy, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  timerText: { color: '#fff', fontWeight: '800', marginLeft: 5, fontVariant: ['tabular-nums'] },
  subjectHead: { fontFamily: SERIF, fontSize: 18, fontWeight: '700', marginTop: 18, marginBottom: 4, paddingBottom: 6, borderBottomWidth: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  barBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  barText: { fontWeight: '800', fontSize: 14 },
  barSub: { fontSize: 11.5, marginTop: 1 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: 46, height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', margin: 4 },
  cellOn: { backgroundColor: C.navy, borderColor: C.navy },
  cellText: { fontWeight: '800', color: C.ink },

  scoreCard: { backgroundColor: C.navy, borderRadius: 20, padding: 20, alignItems: 'center' },
  scoreLabel: { color: C.gold, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center' },
  score: { color: '#fff', fontSize: 48, fontWeight: '800', marginTop: 6 },
  scoreOf: { color: '#c9d3e2', fontSize: 22, fontWeight: '700' },
  meter: { alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)', marginTop: 10, overflow: 'hidden' },
  meterFill: { height: 6, backgroundColor: C.gold },
  scoreRow: { flexDirection: 'row', alignSelf: 'stretch', marginTop: 16 },
  rankPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, marginTop: 16 },
  rankText: { color: C.navy2, fontWeight: '800', marginLeft: 6 },
  autoNote: { color: '#c9d3e2', fontSize: 12, marginTop: 10 },
  filterRow: { flexDirection: 'row', marginTop: 18, marginBottom: 4 },
  filter: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginRight: 8, backgroundColor: C.card },
  filterOn: { backgroundColor: C.navy, borderColor: C.navy },
  filterText: { fontWeight: '700', color: C.ink, fontSize: 12.5 },
});
