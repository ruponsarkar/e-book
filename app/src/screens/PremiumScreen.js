// Premium: what it includes, the plans, buying (on a secure web page), and past payments.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { Button, C, Card, Empty, Pill, SERIF, day } from '../ui/kit';
import ExamPicker from '../components/ExamPicker';

export default function PremiumScreen({ navigation }) {
  const { user, refreshAccount } = useAuth();
  const [askExam, setAskExam] = useState(false); // buying needs at least one exam chosen
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pending = useRef(null); // order id while the payment page is open

  const load = useCallback(async () => {
    try {
      const d = await api('/premium');
      setData(d);
      setError('');
      setPlan((p) => p || d.plans.find((x) => x.badge)?.id || d.plans[d.plans.length - 1]?.id || null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Back from the browser: see whether the payment went through.
  const check = useCallback(async () => {
    const id = pending.current;
    if (!id) return;
    setChecking(true);
    try {
      for (let i = 0; i < 6; i++) {
        const r = await api(`/premium/orders/${id}`);
        if (r.status === 'paid') {
          pending.current = null;
          await refreshAccount().catch(() => {});
          await load();
          Alert.alert('⭐ Welcome to Premium', `Your Premium is active until ${day(r.endsAt)}. Everything is unlocked — enjoy!`);
          return;
        }
        if (r.status === 'failed') {
          pending.current = null;
          return;
        }
        await new Promise((res) => setTimeout(res, 2500));
      }
    } catch {
      // try again next time the app opens
    } finally {
      setChecking(false);
    }
  }, [load, refreshAccount]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [check]);

  const buy = async ({ examChosen = false } = {}) => {
    if (!plan) return;
    // An exam must be chosen before paying (the server checks this too).
    if (!examChosen && data && 'exam' in data && !data.exam && !user?.exam) return setAskExam(true);
    setBusy(true);
    try {
      const r = await api('/premium/order', { method: 'POST', body: { plan } });
      pending.current = r.id;
      await Linking.openURL(r.url);
    } catch (e) {
      if (e.code === 'NEED_EXAM') setAskExam(true);
      else Alert.alert('Can’t start the payment', e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return <View style={styles.center}>{error ? <Empty icon="alert-circle-outline" title="Couldn’t load" text={error} /> : <ActivityIndicator color={C.gold} size="large" />}</View>;
  }
  const s = data.status;
  const own = s.via === 'plan' && s.until;
  const chosen = data.plans.find((p) => p.id === plan);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await Promise.all([load(), refreshAccount().catch(() => {})]);
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroStar}>
          <Ionicons name="star" size={26} color={C.navy2} />
        </View>
        <Text style={styles.heroTitle}>ExamBook Premium</Text>
        <Text style={styles.heroText}>
          {s.via === 'admin'
            ? 'You have every feature as an admin.'
            : own
              ? `Active until ${day(s.until)}. Buying again adds time to the end.`
              : s.via === 'promo'
                ? `Free for everyone until ${day(s.promo.until)}. Buy a plan to keep Premium after that.`
                : 'Practise like the real exam, compete with friends, and get help faster.'}
        </Text>
        {s.active ? <Pill text={own ? 'ACTIVE' : s.via === 'promo' ? 'FREE OFFER' : 'ACTIVE'} icon="checkmark-circle" color={C.navy2} bg={C.gold} style={{ alignSelf: 'center', marginTop: 12 }} /> : null}
      </View>

      {checking ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
          <ActivityIndicator color={C.gold} />
          <Text style={{ marginLeft: 10, color: C.ink }}>Checking your payment…</Text>
        </Card>
      ) : null}

      <Text style={styles.h}>What you get</Text>
      {data.perks.map((p) => (
        <View key={p.feature} style={styles.perk}>
          <View style={styles.perkIcon}>
            <Ionicons name={p.icon} size={18} color={C.goldInk} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.perkTitle}>{p.title}</Text>
            <Text style={styles.perkText}>{p.text}</Text>
          </View>
        </View>
      ))}
      <View style={styles.perk}>
        <View style={[styles.perkIcon, { backgroundColor: C.greenSoft }]}>
          <Ionicons name="book" size={18} color={C.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.perkTitle}>Always free</Text>
          <Text style={styles.perkText}>Reading your books, chapter practice, and asking questions in the community.</Text>
        </View>
      </View>

      {s.via !== 'admin' && data.plans.length ? (
        <>
          <Text style={styles.h}>Choose a plan</Text>
          {data.plans.map((p) => {
            const on = p.id === plan;
            return (
              <Pressable key={p.id} onPress={() => setPlan(p.id)} style={[styles.plan, on && styles.planOn]}>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? C.navy : C.muted} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.planName}>{p.name}</Text>
                    {p.badge ? <Pill text={p.badge.toUpperCase()} color={C.navy2} bg={C.gold} style={{ marginLeft: 8 }} /> : null}
                  </View>
                  <Text style={styles.planSub}>
                    {p.days} days{p.days > 31 ? ` · ₹${p.perMonth}/month` : ''}
                  </Text>
                </View>
                <Text style={styles.price}>₹{p.price}</Text>
              </Pressable>
            );
          })}
          {data.paymentsReady ? (
            <>
              <Button title={chosen ? `${own ? 'Extend' : 'Get Premium'} · ₹${chosen.price}` : 'Choose a plan'} kind="gold" icon="lock-closed" onPress={() => buy()} busy={busy} disabled={!chosen} style={{ marginTop: 8 }} />
              <Text style={styles.note}>
                You pay on our secure page (UPI, cards, net banking) via Razorpay. Come back to the app afterwards; Premium starts at once. One-time payment — no auto-renewal.
              </Text>
            </>
          ) : (
            <Card style={{ marginTop: 8 }}>
              <Text style={{ color: C.ink, lineHeight: 20 }}>
                Online payment is being set up. To get Premium now, contact us{data.contact?.phone ? ` at ${data.contact.phone}` : ''}{data.contact?.email ? ` or ${data.contact.email}` : ''}.
              </Text>
            </Card>
          )}
        </>
      ) : null}

      {data.history.length ? (
        <>
          <Text style={styles.h}>Your payments</Text>
          {data.history.map((h) => (
            <View key={h.id} style={styles.hist}>
              <View style={{ flex: 1 }}>
                <Text style={styles.histTitle}>{h.planName || 'Premium'}{h.status === 'revoked' ? ' · cancelled' : ''}</Text>
                <Text style={styles.histSub}>
                  {h.via === 'admin' ? 'Given by ExamBook' : day(h.paidAt || h.createdAt)}
                  {h.startsAt && h.endsAt ? ` · ${day(h.startsAt)} – ${day(h.endsAt)}` : ''}
                </Text>
              </View>
              <Text style={styles.histAmount}>{h.amount ? `₹${h.amount}` : 'Free'}</Text>
            </View>
          ))}
        </>
      ) : null}
      <ExamPicker
        visible={askExam}
        exams={data?.exams}
        title="Choose your exam first"
        text="Pick at least one exam you are preparing for. Its mock and live tests come first in your Tests tab, and it is used for challenges. You can change it any time."
        action="Continue to payment"
        onClose={() => setAskExam(false)}
        onSaved={(exam) => {
          setAskExam(false);
          setData((d) => (d ? { ...d, exam } : d));
          buy({ examChosen: true });
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 },
  hero: { backgroundColor: C.navy, borderRadius: 22, padding: 22, alignItems: 'center' },
  heroStar: { width: 54, height: 54, borderRadius: 27, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: SERIF, color: '#fff', fontSize: 24, fontWeight: '700', marginTop: 12 },
  heroText: { color: '#c9d3e2', textAlign: 'center', marginTop: 6, lineHeight: 20 },
  h: { fontFamily: SERIF, fontSize: 19, fontWeight: '700', color: C.ink, marginTop: 24, marginBottom: 10 },
  perk: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  perkIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.goldSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  perkTitle: { fontWeight: '800', color: C.ink, fontSize: 15 },
  perkText: { color: C.muted, marginTop: 2, lineHeight: 18, fontSize: 13 },
  plan: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line, borderRadius: 16, padding: 14, marginBottom: 10 },
  planOn: { borderColor: C.navy, backgroundColor: '#f2f5fa' },
  planName: { fontWeight: '800', fontSize: 16, color: C.ink },
  planSub: { color: C.muted, marginTop: 2, fontSize: 12.5 },
  price: { fontSize: 20, fontWeight: '800', color: C.navy },
  note: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 10, textAlign: 'center' },
  hist: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  histTitle: { fontWeight: '700', color: C.ink },
  histSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  histAmount: { fontWeight: '800', color: C.ink },
});
