// Send a challenge from your team to a student or another team, with an auto-made paper or
// chosen subjects.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import Avatar from '../components/Avatar';
import { useProfileSheet } from '../chat/Sheets';
import { KeyboardScrollView } from '../components/KeyboardScreen';
import { Button, C, Card, Empty, SERIF, premiumAware } from '../ui/kit';
import { TeamBadge } from './TeamsScreen';

export default function NewChallengeScreen({ route, navigation }) {
  const preset = route.params || {};
  const [teams, setTeams] = useState(null);
  const [team, setTeam] = useState(preset.team || null);
  const [kind, setKind] = useState(preset.to?.kind || 'team');
  const [to, setTo] = useState(preset.to || null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState(null);
  const [exam, setExam] = useState('');
  const [mode, setMode] = useState('auto');
  const [count, setCount] = useState(20);
  const [minutes, setMinutes] = useState(20);
  const [picked, setPicked] = useState({}); // book → count
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [openProfile, profileSheet] = useProfileSheet(navigation);

  useEffect(() => {
    api('/teams')
      .then((d) => {
        setTeams(d.teams);
        setTeam((t) => t || d.teams[0]?.id || null);
      })
      .catch(() => setTeams([]));
  }, []);

  useEffect(() => {
    api(`/challenges/options${exam ? `?exam=${exam}` : ''}`)
      .then((d) => {
        setOptions(d);
        if (!exam && d.exam) setExam(d.exam);
      })
      .catch(() => setOptions({ exams: [], subjects: [], limits: { maxQuestions: 50 } }));
    setPicked({});
  }, [exam]);

  // Opponent search
  useEffect(() => {
    if (to || q.trim().length < (kind === 'user' ? 2 : 1)) return setFound([]);
    setSearching(true);
    const t = setTimeout(() => {
      const path = kind === 'team' ? `/teams/search?q=${encodeURIComponent(q.trim())}` : `/teams/people?q=${encodeURIComponent(q.trim())}`;
      api(path)
        .then((d) => setFound(kind === 'team' ? d.teams.filter((x) => x.id !== team && !x.role) : d.people))
        .catch(() => setFound([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, kind, to, team]);

  const max = options?.limits?.maxQuestions || 50;
  const total = mode === 'auto' ? count : Object.values(picked).reduce((s, n) => s + n, 0);
  const ready = team && to && total >= 5 && total <= max && minutes >= 5;
  const subjectRows = useMemo(() => options?.subjects || [], [options]);

  const send = async () => {
    setBusy(true);
    const r = await premiumAware(navigation, () =>
      api('/challenges', {
        method: 'POST',
        body: {
          team,
          to: { kind: to.kind, id: to.id },
          exam,
          mode,
          count,
          minutes,
          subjects: Object.entries(picked).map(([book, n]) => ({ book, count: n })),
          message: message.trim(),
        },
      })
    , 'Challenge not sent');
    setBusy(false);
    if (r?.challenge) navigation.replace('Challenge', { id: r.challenge.id });
  };

  if (!teams) return <View style={styles.center}><ActivityIndicator color={C.gold} size="large" /></View>;
  if (!teams.length) {
    return (
      <View style={styles.center}>
        <Empty icon="people-outline" title="You need a team" text="Challenges are sent by a team. Create or join a team first.">
          <Button title="Go to Teams" small onPress={() => navigation.navigate('Home', { screen: 'Teams' })} style={{ marginTop: 14 }} />
        </Empty>
      </View>
    );
  }

  return (
    <KeyboardScrollView style={{ backgroundColor: C.paper }} contentContainerStyle={{ padding: 16, paddingBottom: 50 }} safeBottom>
      {/* 1. my team */}
      <Step n={1} title="Your team" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {teams.map((t) => (
          <Pressable key={t.id} onPress={() => setTeam(t.id)} style={[styles.teamChip, team === t.id && styles.chipOn]}>
            <TeamBadge color={t.color} name={t.name} size={26} />
            <Text style={[styles.chipText, team === t.id && { color: '#fff' }]}>{t.name}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* 2. opponent */}
      <Step n={2} title="Challenge" />
      {to ? (
        <Card style={styles.picked}>
          {to.kind === 'team' ? <TeamBadge color={to.color} name={to.name} size={36} /> : (
            <Pressable onPress={() => openProfile(to.id)} hitSlop={8} accessibilityLabel={`Open ${to.name}'s profile`}>
              <Avatar name={to.name} uri={to.avatar} size={36} />
            </Pressable>
          )}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.pickedName}>{to.name}</Text>
            <Text style={styles.small}>{to.kind === 'team' ? 'Team' : 'Student'}</Text>
          </View>
          <Pressable onPress={() => setTo(null)} hitSlop={10}>
            <Text style={{ color: C.goldInk, fontWeight: '800' }}>Change</Text>
          </Pressable>
        </Card>
      ) : (
        <>
          <View style={styles.seg}>
            {[
              ['team', 'Another team'],
              ['user', 'A student'],
            ].map(([k, l]) => (
              <Pressable key={k} onPress={() => (setKind(k), setQ(''), setFound([]))} style={[styles.segBtn, kind === k && styles.segOn]}>
                <Text style={[styles.segText, kind === k && { color: '#fff' }]}>{l}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={kind === 'team' ? 'Search teams by name' : 'Name or Student ID'} placeholderTextColor="#a99b80" style={styles.searchInput} />
            {searching ? <ActivityIndicator color={C.gold} /> : null}
          </View>
          {found.map((x) => (
            <Pressable
              key={x.id}
              onPress={() => setTo({ kind, id: x.id, name: x.name, color: x.color, avatar: x.avatar })}
              style={({ pressed }) => [styles.result, pressed && { backgroundColor: '#f3ecdc' }]}
            >
              {kind === 'team' ? <TeamBadge color={x.color} name={x.name} size={32} /> : (
                // The picture opens their profile; the rest of the row picks them.
                <Pressable onPress={() => openProfile(x.id)} hitSlop={8} accessibilityLabel={`Open ${x.name}'s profile`}>
                  <Avatar name={x.name} uri={x.avatar} size={32} />
                </Pressable>
              )}
              <Text style={styles.resultName} numberOfLines={1}>{x.name}</Text>
              <Text style={styles.small}>{kind === 'team' ? `${x.size} members` : `${x.code ? `ID ${x.code}` : ''}${x.premium ? ' ⭐' : ''}`}</Text>
            </Pressable>
          ))}
          {kind === 'team' ? <Text style={styles.hint}>Only open teams appear here. To challenge an invite-only team, open its page from the ranking.</Text> : null}
        </>
      )}

      {/* 3. paper */}
      <Step n={3} title="The paper" />
      {options ? (
        <>
          {options.exams.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {options.exams.map((e) => (
                <Pressable key={e.key} onPress={() => setExam(e.key)} style={[styles.examChip, exam === e.key && styles.chipOn]}>
                  <Text style={[styles.chipText, { marginLeft: 0 }, exam === e.key && { color: '#fff' }]}>{e.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <View style={styles.seg}>
            {[
              ['auto', '✨ Auto-generate'],
              ['subjects', '📚 Choose subjects'],
            ].map(([k, l]) => (
              <Pressable key={k} onPress={() => setMode(k)} style={[styles.segBtn, mode === k && styles.segOn]}>
                <Text style={[styles.segText, mode === k && { color: '#fff' }]}>{l}</Text>
              </Pressable>
            ))}
          </View>
          {mode === 'auto' ? (
            <Card>
              <Row label="Questions" sub="A balanced mix across subjects, easy to hard">
                <Stepper value={count} min={5} max={max} step={5} onChange={setCount} />
              </Row>
            </Card>
          ) : (
            <Card style={{ paddingVertical: 6 }}>
              {subjectRows.length === 0 ? <Text style={styles.small}>No subjects available for this exam.</Text> : null}
              {subjectRows.map((s, i) => (
                <View key={s.book} style={[styles.subjRow, i > 0 && styles.subjBorder]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.subjName}>{s.name}</Text>
                    <Text style={styles.small}>{s.available} available</Text>
                  </View>
                  <Stepper
                    value={picked[s.book] || 0}
                    min={0}
                    max={Math.min(s.available, max)}
                    step={5}
                    onChange={(n) => setPicked((p) => ({ ...p, [s.book]: n }))}
                  />
                </View>
              ))}
              <Text style={[styles.total, total > max && { color: C.red }]}>
                Total {total} question{total === 1 ? '' : 's'} (5–{max})
              </Text>
            </Card>
          )}
          <Card style={{ marginTop: 10 }}>
            <Row label="Time" sub="For each player, once they start">
              <Stepper value={minutes} min={5} max={180} step={5} onChange={setMinutes} suffix=" min" />
            </Row>
          </Card>
          <Text style={styles.hint}>
            −{options.limits?.negative ?? 0.25} for each wrong answer. They have {options.limits?.acceptHours || 24} h to accept; then everyone has {options.limits?.hours || 24} h to play.
          </Text>
        </>
      ) : (
        <ActivityIndicator color={C.gold} />
      )}

      {/* 4. message */}
      <Step n={4} title="Message (optional)" />
      <TextInput value={message} onChangeText={setMessage} placeholder="Think you can beat us? 😄" placeholderTextColor="#a99b80" maxLength={200} style={styles.input} />

      <Button title="Send challenge" icon="flash" kind="live" onPress={send} busy={busy} disabled={!ready} style={{ marginTop: 20 }} />
      {profileSheet}
    </KeyboardScrollView>
  );
}

const Step = ({ n, title }) => (
  <View style={styles.step}>
    <View style={styles.stepNum}>
      <Text style={styles.stepNumText}>{n}</Text>
    </View>
    <Text style={styles.stepTitle}>{title}</Text>
  </View>
);

const Row = ({ label, sub, children }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
    <View style={{ flex: 1 }}>
      <Text style={styles.subjName}>{label}</Text>
      {sub ? <Text style={styles.small}>{sub}</Text> : null}
    </View>
    {children}
  </View>
);

function Stepper({ value, min, max, step, onChange, suffix = '' }) {
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => set(value - step)} disabled={value <= min} style={[styles.stepBtn, value <= min && { opacity: 0.35 }]} hitSlop={6}>
        <Ionicons name="remove" size={18} color={C.navy} />
      </Pressable>
      <Text style={styles.stepValue}>
        {value}
        {suffix}
      </Text>
      <Pressable onPress={() => set(value + step)} disabled={value >= max} style={[styles.stepBtn, value >= max && { opacity: 0.35 }]} hitSlop={6}>
        <Ionicons name="add" size={18} color={C.navy} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  step: { flexDirection: 'row', alignItems: 'center', marginTop: 20, marginBottom: 10 },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  stepNumText: { fontWeight: '800', color: C.navy2, fontSize: 12 },
  stepTitle: { fontFamily: SERIF, fontSize: 18, fontWeight: '700', color: C.ink },
  teamChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 999, paddingLeft: 5, paddingRight: 14, paddingVertical: 5, marginRight: 8 },
  examChip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8 },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontWeight: '700', color: C.ink, marginLeft: 8 },
  seg: { flexDirection: 'row', backgroundColor: '#efe6d3', borderRadius: 999, padding: 3, marginBottom: 10 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999 },
  segOn: { backgroundColor: C.navy },
  segText: { fontWeight: '800', color: C.ink, fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12 },
  searchInput: { flex: 1, paddingVertical: 11, marginLeft: 8, fontSize: 15, color: C.ink },
  result: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 6, borderRadius: 12 },
  resultName: { flex: 1, marginLeft: 10, fontWeight: '700', color: C.ink },
  picked: { flexDirection: 'row', alignItems: 'center' },
  pickedName: { fontWeight: '800', fontSize: 16, color: C.ink },
  small: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  hint: { color: C.muted, fontSize: 12, marginTop: 8, lineHeight: 17 },
  subjRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  subjBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  subjName: { fontWeight: '700', color: C.ink },
  total: { fontWeight: '800', color: C.navy, textAlign: 'right', paddingVertical: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  stepValue: { minWidth: 56, textAlign: 'center', fontWeight: '800', fontSize: 16, color: C.ink },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: C.ink, backgroundColor: C.card },
});
