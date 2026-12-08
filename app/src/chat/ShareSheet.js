// "Share this question" — to the community chat or one of your teams, with an optional note.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import KeyboardScreen, { useSheetBottom } from '../components/KeyboardScreen';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { GLOBAL, useChatCore } from './ChatContext';
import { C, askUpgrade, usePremium } from '../ui/kit';

export default function ShareSheet({ share, onClose, navigation }) {
  // share: { qid, source } or null
  const insets = useSafeAreaInsets();
  const sheetBottom = useSheetBottom(18);
  const core = useChatCore();
  const premium = usePremium();
  const [teams, setTeams] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');

  const locked = premium.isLocked('shareQuestion');
  useEffect(() => {
    if (!share) return;
    if (locked) {
      onClose();
      askUpgrade(navigation, 'Sharing questions with the community or your team is a Premium feature.');
      return;
    }
    setNote('');
    setTeams(null);
    api('/teams')
      .then((d) => setTeams(d.teams || []))
      .catch(() => setTeams([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share]);

  if (!share || locked) return null;

  const send = async (room, label, extra) => {
    setBusy(room);
    const r = await core.emit('send', { room, questionId: share.qid, source: share.source || '', text: note.trim() });
    setBusy('');
    if (r?.ok) {
      onClose();
      Alert.alert('Shared', `The question was posted in ${label}.`, [
        { text: 'OK', style: 'cancel' },
        {
          text: 'Open chat',
          onPress: () => (room === GLOBAL ? navigation.navigate('Home', { screen: 'Chat' }) : navigation.navigate('TeamChat', { room, ...extra })),
        },
      ]);
    } else if (r?.code === 'PREMIUM') {
      onClose();
      askUpgrade(navigation, r.message);
    } else Alert.alert('Not shared', r?.message || 'Try again.');
  };

  return (
    <Modal statusBarTranslucent navigationBarTranslucent visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardScreen>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: sheetBottom, marginTop: insets.top + 8 }]}>
        <View style={styles.grabber} />
        <Text style={styles.title}>Share this question</Text>
        <Text style={styles.sub}>Others can try it in the chat and see the answer.{share.source ? `\n${share.source}` : ''}</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Add a note (optional) — e.g. “Tricky one!”"
          placeholderTextColor="#a99b80"
          style={styles.input}
          maxLength={300}
        />
        <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        <Row icon="chatbubbles" color={C.navy} title="Community chat" sub="Everyone" busy={busy === GLOBAL} onPress={() => send(GLOBAL, 'the community chat')} />
        {teams === null ? (
          <ActivityIndicator color={C.gold} style={{ marginVertical: 12 }} />
        ) : (
          teams.map((t) => (
            <Row
              key={t.id}
              icon="people"
              color={t.color}
              title={t.name}
              sub={`Team · ${t.size} member${t.size === 1 ? '' : 's'}`}
              busy={busy === `team:${t.id}`}
              onPress={() => send(`team:${t.id}`, t.name, { name: t.name, color: t.color })}
            />
          ))
        )}
        </ScrollView>
        <Pressable onPress={onClose} style={styles.cancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
      </KeyboardScreen>
    </Modal>
  );
}

function Row({ icon, color, title, sub, onPress, busy }) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [styles.row, pressed && { backgroundColor: '#f3ecdc' }]}>
      <View style={[styles.rowIcon, { backgroundColor: color }]}>
        <Ionicons name={icon} size={18} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      {busy ? <ActivityIndicator color={C.navy} /> : <Ionicons name="send" size={18} color={C.navy} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 10, maxHeight: '80%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800', color: C.ink },
  sub: { color: C.muted, marginTop: 4, marginBottom: 10, lineHeight: 18 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: C.ink, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 6, borderRadius: 12 },
  rowIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  rowTitle: { fontSize: 15.5, fontWeight: '700', color: C.ink },
  rowSub: { fontSize: 12.5, color: C.muted, marginTop: 1 },
  cancel: { alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  cancelText: { color: C.muted, fontWeight: '700', fontSize: 15 },
});
