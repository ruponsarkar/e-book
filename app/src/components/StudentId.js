// A Student ID that copies itself when tapped: only the ID (e.g. "K7P2QX"), so it can be pasted
// straight into the people search.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TurboModuleRegistry } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// React Native's built-in clipboard (already in every build of the app).
const clipboard = TurboModuleRegistry.get('Clipboard');

export default function StudentId({ code, label = 'ID', style }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!code) return null;

  const copy = () => {
    if (!clipboard) return;
    clipboard.setString(code);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Pressable
      onPress={copy}
      hitSlop={8}
      style={({ pressed }) => [styles.chip, copied && styles.done, pressed && { opacity: 0.7 }, style]}
      accessibilityRole="button"
      accessibilityLabel={copied ? 'Student ID copied' : `Copy Student ID ${code}`}
    >
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Text style={styles.code}>{code}</Text>
      <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={15} color={copied ? '#2f7d4f' : '#8a7a5c'} style={{ marginLeft: 8 }} />
      {copied ? <Text style={styles.copied}>Copied</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#e6dcc8', backgroundColor: '#fbf7ee', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  done: { borderColor: '#2f7d4f', backgroundColor: '#e1f1e6' },
  label: { color: '#8a7a5c', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginRight: 8 },
  code: { color: '#1f3a5f', fontSize: 16, fontWeight: '800', letterSpacing: 2 },
  copied: { color: '#2f7d4f', fontSize: 12, fontWeight: '800', marginLeft: 4 },
});
