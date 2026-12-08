// A question shared into a chat from a book or a test: anyone can tap an option to try it,
// and the answer with its explanation opens straight away (practice mode).
import React, { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { parseSection } from '../reader/parse';
import QuestionCard from '../reader/QuestionCard';
import { THEMES, FAMILIES } from '../reader/theme';
import { MdBlock, markdownRules, markdownStyles } from '../screens/ReaderScreen';

const T = THEMES.paper;
const SIZE = 15;

export function parseOne(markdown) {
  try {
    return parseSection(markdown).blocks.find((b) => b.type === 'question') || null;
  } catch {
    return null;
  }
}

export default function SharedQuestion({ question, mine, pick, onPick }) {
  const q = useMemo(() => parseOne(question.full || question.q), [question.full, question.q]);
  const md = useMemo(() => markdownStyles(T, SIZE - 1, FAMILIES.serif), []);
  const rules = useMemo(() => markdownRules(T), []);
  const renderTable = useCallback((text) => <MdBlock text={text} md={md} rules={rules} />, [md, rules]);
  return (
    <View>
      <Text style={[styles.label, mine && { color: '#d4b36a' }]} numberOfLines={1}>
        📝 SHARED QUESTION{question.source ? ` · ${question.source}` : ''}
      </Text>
      {q ? (
        <QuestionCard
          q={{ ...q, num: q.num || 1 }}
          t={T}
          size={SIZE}
          font={FAMILIES.serif}
          mode="practice"
          pick={pick ?? null}
          onPick={(_, letter) => onPick(letter)}
          renderTable={renderTable}
        />
      ) : (
        <Text style={[styles.fallback, mine && { color: '#fff' }]}>{question.q}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: '#8a6a24', marginBottom: -4 },
  fallback: { fontSize: 14, lineHeight: 20, color: '#2b2418', marginTop: 6 },
});
