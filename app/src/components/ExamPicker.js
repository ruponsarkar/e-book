// Bottom sheet to choose one or more exams (at least one). Saves them as the student's test
// filter; the first becomes their exam (used for challenges). Used before buying Premium.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { Button, C, SERIF } from '../ui/kit';

export default function ExamPicker({ visible, exams, title = 'Which exams are you preparing for?', text, action = 'Save', onClose, onSaved }) {
  const insets = useSafeAreaInsets();
  const { user, updateUser } = useAuth();
  const [list, setList] = useState(exams || null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setError('');
    setPicked(user?.exam ? [user.exam] : []);
    if (exams) setList(exams);
    else api('/auth/signup-info').then((d) => setList(d.exams || [])).catch((e) => setError(e.message));
  }, [visible, exams, user?.exam]);

  const toggle = (key) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  const save = async () => {
    if (!picked.length) return setError('Choose at least one exam.');
    setBusy(true);
    setError('');
    try {
      const r = await api('/papers/exam', { method: 'PATCH', body: { exams: picked, exam: picked[0] } });
      updateUser({ exam: r.exam || picked[0] });
      onSaved?.(r.exam || picked[0]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal statusBarTranslucent navigationBarTranslucent visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]}>
        <View style={styles.grabber} />
        <Text style={styles.title}>{title}</Text>
        {text ? <Text style={styles.text}>{text}</Text> : null}
        {!list ? (
          error ? null : <ActivityIndicator color={C.gold} style={{ margin: 24 }} />
        ) : (
          <ScrollView style={{ flexShrink: 1 }}>
            {list.map((e) => {
              const on = picked.includes(e.key);
              return (
                <Pressable
                  key={e.key}
                  onPress={() => toggle(e.key)}
                  style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && { opacity: 0.8 }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                >
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? C.navy : C.muted} />
                  <Text style={styles.rowText}>{e.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title={action} icon="checkmark" busy={busy} disabled={!picked.length} onPress={save} style={{ marginTop: 12 }} />
        <Button title="Cancel" kind="ghost" onPress={onClose} style={{ marginTop: 8 }} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '85%', backgroundColor: C.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 },
  title: { fontFamily: SERIF, fontSize: 20, fontWeight: '700', color: C.ink },
  text: { color: C.muted, marginTop: 4, marginBottom: 6, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, marginTop: 8 },
  rowOn: { borderColor: C.navy, backgroundColor: C.blueSoft },
  rowText: { marginLeft: 12, fontSize: 15, fontWeight: '700', color: C.ink, flex: 1 },
  error: { color: C.red, marginTop: 10, textAlign: 'center' },
});
