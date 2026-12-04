import React, { useEffect, useState } from 'react';
import { AppState, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANGS, SAMPLE, SPEEDS, loadVoices, say, stopSpeaking, voiceLabel } from './speech';
import { FAMILIES } from './theme';

// Opens Android's text-to-speech settings, where the Assamese voice can be downloaded.
export function openVoiceSettings() {
  if (Platform.OS === 'android') {
    Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings());
  } else Linking.openSettings();
}

// Installed voices, refreshed when the user comes back from the phone's settings.
export function useVoices(enabled) {
  const [voices, setVoices] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const load = () => loadVoices().then((v) => live && setVoices(v));
    load();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => {
      live = false;
      sub.remove();
    };
  }, [enabled]);
  return voices;
}

export function chosenVoice(voices, prefs, lang) {
  const list = voices?.[lang] || [];
  return list.find((v) => v.identifier === prefs.voice?.[lang]) || list[0] || null;
}

/* ---------- Set-up sheet ---------- */
export function ListenSheet({ visible, onClose, t, prefs, update, voices, questions, startNum, answersLocked, onStart }) {
  const insets = useSafeAreaInsets();
  const [num, setNum] = useState(String(startNum || questions[0]?.num || 1));
  const [sampling, setSampling] = useState(null);
  const [failed, setFailed] = useState(null);

  useEffect(() => {
    if (visible) {
      setNum(String(startNum || questions[0]?.num || 1));
      setFailed(null);
    } else {
      stopSpeaking();
      setSampling(null);
    }
  }, [visible, startNum, questions]);

  const hasAs = (voices?.as || []).length > 0;
  const lang = !hasAs && prefs.lang !== 'en' ? 'en' : prefs.lang;
  const nums = questions.map((q) => q.num);
  const first = nums[0] ?? 1;
  const last = nums[nums.length - 1] ?? 1;
  const stepNum = (d) => {
    const i = nums.indexOf(Number(num));
    const next = i === -1 ? first : nums[Math.max(0, Math.min(nums.length - 1, i + d))];
    setNum(String(next));
  };
  const startIndex = () => {
    const n = Number(num);
    const i = nums.findIndex((x) => x >= n);
    return i === -1 ? nums.length - 1 : i;
  };

  const sample = async (l) => {
    stopSpeaking();
    setFailed(null);
    setSampling(l);
    const ok = await say(SAMPLE[l], { voice: chosenVoice(voices, prefs, l), lang: l, speed: prefs.speed });
    setSampling((s) => (s === l ? null : s));
    if (!ok) setFailed(l);
  };

  const cycleVoice = (l) => {
    const list = voices?.[l] || [];
    if (list.length < 2) return;
    const cur = chosenVoice(voices, prefs, l);
    const next = list[(list.indexOf(cur) + 1) % list.length];
    update({ voice: { [l]: next.identifier } });
  };

  const voiceRows = lang === 'both' ? ['en', 'as'] : [lang];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: 20 + insets.bottom }]}>
        <View style={[styles.grabber, { backgroundColor: t.border }]} />
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: t.text }]}>Listen to questions</Text>
          <Text style={{ color: t.muted, marginBottom: 6 }}>Each question is read aloud, then its options, answer and explanation.</Text>

          <Text style={[styles.label, { color: t.muted }]}>LANGUAGE OF VOICE</Text>
          {Object.entries(LANGS).map(([key, L]) => {
            const disabled = key !== 'en' && !hasAs;
            const on = lang === key;
            return (
              <Pressable
                key={key}
                disabled={disabled}
                onPress={() => update({ lang: key })}
                style={[
                  styles.choice,
                  { borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accentSoft : 'transparent', opacity: disabled ? 0.45 : 1 },
                ]}
              >
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? t.accent : t.muted} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>{L.label}</Text>
                  <Text style={{ color: t.muted, fontSize: 12, marginTop: 1 }}>{disabled ? 'Assamese voice not installed on this phone' : L.note}</Text>
                </View>
              </Pressable>
            );
          })}

          {voices && !hasAs ? (
            <View style={[styles.help, { backgroundColor: t.accentSoft }]}>
              <Text style={{ color: t.text, fontWeight: '700' }}>Add the Assamese voice (free, one time)</Text>
              <Text style={{ color: t.muted, marginTop: 4, lineHeight: 19 }}>
                In the settings that open: choose <Text style={{ fontWeight: '700' }}>Speech Services by Google</Text> as the engine → tap its ⚙ →{' '}
                <Text style={{ fontWeight: '700' }}>Install voice data</Text> → <Text style={{ fontWeight: '700' }}>Assamese (India)</Text>. Then come back here.
              </Text>
              <Pressable onPress={openVoiceSettings} style={[styles.smallBtn, { borderColor: t.accent }]}>
                <Text style={{ color: t.accent, fontWeight: '700' }}>Open voice settings</Text>
              </Pressable>
            </View>
          ) : null}

          {voices && voices.en.length === 0 ? (
            <Text style={{ color: t.wrong, marginTop: 8 }}>No text-to-speech voice found on this phone. Install “Speech Services by Google” from the Play Store.</Text>
          ) : null}

          <Text style={[styles.label, { color: t.muted }]}>VOICE</Text>
          {voiceRows.map((l) => {
            const list = voices?.[l] || [];
            const v = chosenVoice(voices, prefs, l);
            if (!v) return null;
            return (
              <View key={l} style={[styles.voiceRow, { borderColor: t.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600' }}>{l === 'as' ? 'অসমীয়া' : 'English'}</Text>
                  <Text style={{ color: failed === l ? t.wrong : t.muted, fontSize: 12 }}>
                    {failed === l ? 'This voice is not ready. Download it in voice settings, or try another.' : `${voiceLabel(v, list.indexOf(v))} of ${list.length}`}
                  </Text>
                </View>
                <Pressable onPress={() => sample(l)} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Play a sample">
                  <Ionicons name={sampling === l ? 'volume-high' : 'play-circle-outline'} size={26} color={t.accent} />
                </Pressable>
                {list.length > 1 ? (
                  <Pressable onPress={() => cycleVoice(l)} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Try another voice">
                    <Ionicons name="swap-horizontal" size={22} color={t.text} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}

          <Text style={[styles.label, { color: t.muted }]}>SPEED</Text>
          <View style={[styles.segment, { borderColor: t.border }]}>
            {SPEEDS.map((s) => {
              const on = prefs.speed === s;
              return (
                <Pressable key={s} onPress={() => update({ speed: s })} style={[styles.segItem, on && { backgroundColor: t.accent }]}>
                  <Text style={{ color: on ? '#fff' : t.text, fontWeight: '700' }}>{s === 1 ? 'Normal' : s < 1 ? 'Slow' : 'Fast'}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: t.muted }]}>START FROM QUESTION</Text>
          <View style={styles.startRow}>
            <Pressable onPress={() => stepNum(-1)} style={[styles.round, { borderColor: t.border }]} hitSlop={6}>
              <Ionicons name="remove" size={20} color={t.text} />
            </Pressable>
            <TextInput
              value={num}
              onChangeText={(x) => setNum(x.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              style={[styles.numInput, { color: t.text, borderColor: t.border }]}
              selectTextOnFocus
            />
            <Pressable onPress={() => stepNum(1)} style={[styles.round, { borderColor: t.border }]} hitSlop={6}>
              <Ionicons name="add" size={20} color={t.text} />
            </Pressable>
            <Text style={{ color: t.muted, marginLeft: 12 }}>
              of {first}–{last}
            </Text>
          </View>

          <View style={[styles.switchRow, { borderColor: t.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontWeight: '600' }}>Read answers and explanations</Text>
              <Text style={{ color: t.muted, fontSize: 12 }}>
                {answersLocked ? 'Answers are read after you submit this test.' : 'A short pause to think, then the answer.'}
              </Text>
            </View>
            <Switch
              value={!answersLocked && prefs.answers}
              disabled={answersLocked}
              onValueChange={(v) => update({ answers: v })}
              trackColor={{ true: t.accent }}
            />
          </View>

          <Pressable
            disabled={!voices || voices.en.length === 0}
            onPress={() => {
              stopSpeaking();
              onStart(startIndex(), lang);
            }}
            style={({ pressed }) => [styles.start, { backgroundColor: t.accent, opacity: !voices || voices.en.length === 0 ? 0.4 : pressed ? 0.85 : 1 }]}
          >
            <Ionicons name="play" size={18} color="#fff" />
            <Text style={styles.startText}>{voices ? 'Start listening' : 'Checking voices…'}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

/* ---------- Mini player ---------- */
export function ListenBar({ t, player, questions, langLabel, bottom, onOpen }) {
  if (!player.active) return null;
  const q = questions[player.index];
  return (
    <View style={[styles.bar, { bottom, backgroundColor: t.text, shadowColor: '#000' }]}>
      <Pressable onPress={onOpen} style={{ flex: 1 }} hitSlop={6}>
        <Text style={{ color: t.bg, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>
          {player.done ? 'Finished' : `Question ${q?.num ?? ''}`}
          <Text style={{ fontWeight: '400', opacity: 0.7 }}> of {questions.length}</Text>
        </Text>
        <Text style={{ color: t.bg, opacity: 0.7, fontSize: 12, fontFamily: FAMILIES.serif }} numberOfLines={1}>
          {langLabel} · tap for options
        </Text>
      </Pressable>
      <BarBtn icon="play-skip-back" color={t.bg} onPress={() => player.skip(-1)} disabled={player.index === 0} label="Previous question" />
      <Pressable
        onPress={player.playing ? player.pause : player.resume}
        style={[styles.playBtn, { backgroundColor: t.accent }]}
        accessibilityLabel={player.playing ? 'Pause' : 'Play'}
      >
        <Ionicons name={player.playing ? 'pause' : 'play'} size={22} color="#fff" />
      </Pressable>
      <BarBtn icon="play-skip-forward" color={t.bg} onPress={() => player.skip(1)} disabled={player.index >= questions.length - 1} label="Next question" />
      <BarBtn icon="close" color={t.bg} onPress={player.close} label="Stop listening" />
    </View>
  );
}

function BarBtn({ icon, color, onPress, disabled, label }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} style={[styles.barBtn, { opacity: disabled ? 0.35 : 1 }]} accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  title: { fontFamily: FAMILIES.serif, fontSize: 22, fontWeight: '700', marginBottom: 4 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginTop: 18, marginBottom: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 8 },
  help: { borderRadius: 12, padding: 12, marginTop: 4 },
  smallBtn: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, marginTop: 10 },
  voiceRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
  iconBtn: { marginLeft: 12 },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  startRow: { flexDirection: 'row', alignItems: 'center' },
  round: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  numInput: { width: 70, height: 40, borderWidth: 1, borderRadius: 10, marginHorizontal: 10, textAlign: 'center', fontSize: 17, fontWeight: '700', padding: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 18, paddingTop: 14 },
  start: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 999, paddingVertical: 14, marginTop: 20, marginBottom: 6 },
  startText: { color: '#fff', fontWeight: '800', fontSize: 16, marginLeft: 8 },

  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 10,
    elevation: 10,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  barBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  playBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
});
