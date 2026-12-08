// The student's past mock, live and challenge sittings.
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { C, Card, Empty, Pill, SERIF, day, mins } from '../ui/kit';

const KIND = { mock: ['MOCK', C.navy], live: ['LIVE', C.red], challenge: ['CHALLENGE', C.goldInk] };

export default function HistoryScreen({ navigation }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useFocusEffect(
    useCallback(() => {
      api('/papers/history')
        .then((d) => setRows(d.history))
        .catch((e) => setError(e.message));
    }, [])
  );
  if (!rows) {
    return <View style={styles.center}>{error ? <Empty icon="alert-circle-outline" title="Couldn’t load" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + (r.percent || 0), 0) / rows.length) : 0;
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      data={rows}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={
        rows.length ? (
          <View style={styles.summary}>
            <View style={styles.sumBox}>
              <Text style={styles.sumValue}>{rows.length}</Text>
              <Text style={styles.sumLabel}>tests taken</Text>
            </View>
            <View style={styles.sumBox}>
              <Text style={styles.sumValue}>{avg}%</Text>
              <Text style={styles.sumLabel}>average score</Text>
            </View>
          </View>
        ) : null
      }
      ListEmptyComponent={<Empty icon="document-text-outline" title="No tests yet" text="Your mock tests, live tests and challenges will be listed here with your marks." />}
      renderItem={({ item: r }) => {
        const [label, color] = KIND[r.kind] || KIND.mock;
        return (
          <Card style={{ marginBottom: 10 }} onPress={() => navigation.navigate('Paper', { id: r.paper, attempt: r.id })}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Pill text={label} color={color} />
              <View style={{ flex: 1 }} />
              <Text style={styles.small}>{day(r.submittedAt)}</Text>
            </View>
            <Text style={styles.title}>{r.title}{r.n > 1 ? ` · attempt ${r.n}` : ''}</Text>
            <Text style={styles.small}>
              {r.marks} / {r.total} marks · {r.correct} right · {r.wrong} wrong · {mins(r.seconds)}
            </Text>
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  summary: { flexDirection: 'row', marginBottom: 14 },
  sumBox: { flex: 1, backgroundColor: C.navy, borderRadius: 16, padding: 14, marginRight: 8 },
  sumValue: { color: '#fff', fontSize: 24, fontWeight: '800' },
  sumLabel: { color: '#c9d3e2', fontSize: 12 },
  title: { fontFamily: SERIF, fontSize: 16, fontWeight: '700', color: C.ink, marginTop: 8 },
  small: { color: C.muted, fontSize: 12.5, marginTop: 2 },
});
