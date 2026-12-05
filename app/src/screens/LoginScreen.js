import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import KeyboardScreen from '../components/KeyboardScreen';
import { SERIF } from '../components/BookCover';
import { useAuth } from '../auth/AuthContext';
import { api, API_URL } from '../api';

// Light and dark palettes; the screen follows the phone's appearance setting.
const THEMES = {
  light: {
    bg: '#f6f1e7',
    heroTop: [31, 58, 95],
    heroBottom: [22, 42, 70],
    card: '#ffffff',
    cardBorder: '#ece3d0',
    text: '#22303f',
    muted: '#6a5e4c',
    label: '#5d5140',
    field: '#fbf8f2',
    fieldBorder: '#e2d8c4',
    focus: '#b48a3c',
    icon: '#9a8b70',
    button: '#1f3a5f',
    buttonText: '#ffffff',
    link: '#1f3a5f',
    errorBg: '#fdecea',
    errorText: '#a4281b',
    noteBg: '#f3ecdc',
    shadow: 0.1,
  },
  dark: {
    bg: '#0e1520',
    heroTop: [23, 40, 66],
    heroBottom: [14, 21, 32],
    card: '#172130',
    cardBorder: '#243246',
    text: '#ece6d8',
    muted: '#98a2b3',
    label: '#c2b9a6',
    field: '#111a27',
    fieldBorder: '#2a3a52',
    focus: '#d4b36a',
    icon: '#7f8ba0',
    button: '#d4b36a',
    buttonText: '#14202f',
    link: '#d4b36a',
    errorBg: '#3a1f1f',
    errorText: '#ffb3a8',
    noteBg: '#1d293a',
    shadow: 0.35,
  },
};
const GOLD = '#d4b36a';

// Vertical colour blend for the hero, made of thin bands (no native gradient module needed).
function Gradient({ from, to, steps = 18, style }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {Array.from({ length: steps }, (_, i) => {
        const t = i / (steps - 1);
        const c = from.map((v, k) => Math.round(v + (to[k] - v) * t));
        return <View key={i} style={{ flex: 1, backgroundColor: `rgb(${c[0]},${c[1]},${c[2]})` }} />;
      })}
    </View>
  );
}

export default function LoginScreen() {
  const { login } = useAuth();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const t = THEMES[scheme];
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(null); // contact details for the help links
  const passwordRef = useRef(null);

  useEffect(() => {
    api('/public/info')
      .then(setInfo)
      .catch(() => {});
  }, []);

  const canSubmit = email.trim().length > 3 && password.length > 0 && !busy;

  async function onSubmit() {
    if (!canSubmit) return;
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('That email address doesn’t look right. Check it and try again.');
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const phoneDigits = String(info?.contactPhone || '').replace(/\D/g, '');
  const contact = (subject) => {
    const options = [];
    if (phoneDigits) {
      options.push({ text: 'WhatsApp us', onPress: () => Linking.openURL(`https://wa.me/${phoneDigits}?text=${encodeURIComponent(subject)}`) });
    }
    if (info?.contactEmail) {
      options.push({ text: 'Email us', onPress: () => Linking.openURL(`mailto:${info.contactEmail}?subject=${encodeURIComponent(subject)}`) });
    }
    options.push({ text: 'Close', style: 'cancel' });
    return options;
  };
  const forgot = () =>
    Alert.alert(
      'Forgot your password?',
      'Message us from the WhatsApp number or email you registered with, and we’ll reset it for you.',
      contact('Please reset my ExamBook password')
    );
  const getAccess = () => Linking.openURL(`${(info?.url || API_URL).replace(/\/+$/, '')}/#register`).catch(() => {});

  return (
    <KeyboardScreen style={{ backgroundColor: t.bg }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 + insets.bottom }} keyboardShouldPersistTaps="handled" bounces={false}>
        {/* ---- Hero ---- */}
        <View style={[styles.hero, { paddingTop: insets.top + 36 }]}>
          <Gradient from={t.heroTop} to={t.heroBottom} />
          {/* soft gold glow behind the logo */}
          <View style={[styles.glow, { width: 260, height: 260, borderRadius: 130, top: insets.top - 10 }]} />
          <View style={[styles.glow, { width: 180, height: 180, borderRadius: 90, top: insets.top + 30 }]} />
          <View style={styles.logoWrap}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} />
          </View>
          <Text style={styles.brand}>ExamBook</Text>
          <View style={styles.ruleRow}>
            <View style={styles.rule} />
            <View style={styles.diamond} />
            <View style={styles.rule} />
          </View>
          <Text style={styles.tagline}>{'Assam & India competitive exam series'}</Text>
          <Text style={styles.taglineAs}>অসম আৰু ভাৰতৰ প্ৰতিযোগিতামূলক পৰীক্ষা</Text>
        </View>

        {/* ---- Sign-in card ---- */}
        <View style={[styles.card, { backgroundColor: t.card, borderColor: t.cardBorder, shadowOpacity: t.shadow }]}>
          <Text style={[styles.welcome, { color: t.text }]}>Welcome back</Text>
          <Text style={[styles.sub, { color: t.muted }]}>Sign in with the email and password we sent you.</Text>

          <Text style={[styles.label, { color: t.label }]}>Email</Text>
          <View style={[styles.field, { backgroundColor: t.field, borderColor: focused === 'email' ? t.focus : t.fieldBorder }]}>
            <Ionicons name="mail-outline" size={19} color={focused === 'email' ? t.focus : t.icon} />
            <TextInput
              style={[styles.input, { color: t.text }]}
              placeholder="you@gmail.com"
              placeholderTextColor={t.icon}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              keyboardType="email-address"
              returnKeyType="next"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                if (error) setError('');
              }}
              onFocus={() => setFocused('email')}
              onBlur={() => setFocused(null)}
              onSubmitEditing={() => passwordRef.current?.focus()}
              blurOnSubmit={false}
            />
          </View>

          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: t.label, marginTop: 0 }]}>Password</Text>
            <Pressable onPress={forgot} hitSlop={10}>
              <Text style={[styles.linkSmall, { color: t.link }]}>Forgot password?</Text>
            </Pressable>
          </View>
          <View style={[styles.field, { backgroundColor: t.field, borderColor: focused === 'password' ? t.focus : t.fieldBorder }]}>
            <Ionicons name="lock-closed-outline" size={19} color={focused === 'password' ? t.focus : t.icon} />
            <TextInput
              ref={passwordRef}
              style={[styles.input, { color: t.text }]}
              placeholder="Your password"
              placeholderTextColor={t.icon}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                if (error) setError('');
              }}
              onFocus={() => setFocused('password')}
              onBlur={() => setFocused(null)}
              onSubmitEditing={onSubmit}
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={10} accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}>
              <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={t.icon} />
            </Pressable>
          </View>

          {error ? (
            <View style={[styles.error, { backgroundColor: t.errorBg }]}>
              <Ionicons name="alert-circle" size={18} color={t.errorText} />
              <Text style={[styles.errorText, { color: t.errorText }]}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={onSubmit}
            disabled={!canSubmit}
            style={({ pressed }) => [styles.button, { backgroundColor: t.button, opacity: !canSubmit ? 0.45 : pressed ? 0.88 : 1 }]}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={t.buttonText} />
            ) : (
              <>
                <Text style={[styles.buttonText, { color: t.buttonText }]}>Sign in</Text>
                <Ionicons name="arrow-forward" size={18} color={t.buttonText} style={{ marginLeft: 8 }} />
              </>
            )}
          </Pressable>

          <View style={[styles.note, { backgroundColor: t.noteBg }]}>
            <Ionicons name="phone-portrait-outline" size={16} color={t.muted} />
            <Text style={[styles.noteText, { color: t.muted }]}>Your account works on one phone at a time. Signing in here signs out any other phone.</Text>
          </View>
        </View>

        {/* ---- Footer ---- */}
        <View style={styles.footer}>
          <Text style={{ color: t.muted }}>New here? </Text>
          <Pressable onPress={getAccess} hitSlop={8}>
            <Text style={[styles.footerLink, { color: t.link }]}>Get full access</Text>
          </Pressable>
        </View>
        {phoneDigits || info?.contactEmail ? (
          <Pressable onPress={() => Alert.alert('Need help?', 'We usually reply within a few hours.', contact('Help with ExamBook login'))} style={styles.helpRow} hitSlop={8}>
            <Ionicons name="logo-whatsapp" size={15} color={t.muted} />
            <Text style={[styles.helpText, { color: t.muted }]}>Need help signing in?</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingBottom: 64, overflow: 'hidden', borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  glow: { position: 'absolute', alignSelf: 'center', backgroundColor: 'rgba(212,179,106,0.09)' },
  logoWrap: {
    borderRadius: 26,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  logo: { width: 92, height: 92, borderRadius: 24, borderWidth: 1.5, borderColor: 'rgba(212,179,106,0.55)' },
  brand: { fontFamily: SERIF, fontSize: 34, fontWeight: '700', color: '#fff', marginTop: 18, letterSpacing: 0.5 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', width: 150, marginVertical: 10 },
  rule: { flex: 1, height: 1, backgroundColor: GOLD, opacity: 0.7 },
  diamond: { width: 7, height: 7, backgroundColor: GOLD, transform: [{ rotate: '45deg' }], marginHorizontal: 10 },
  tagline: { color: '#e9dfc8', fontSize: 14, letterSpacing: 0.3 },
  taglineAs: { color: 'rgba(233,223,200,0.7)', fontSize: 12.5, marginTop: 3 },

  card: {
    marginHorizontal: 18,
    marginTop: -36,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    shadowColor: '#000',
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  welcome: { fontFamily: SERIF, fontSize: 24, fontWeight: '700' },
  sub: { fontSize: 14, marginTop: 4, marginBottom: 6, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '700', marginTop: 16, marginBottom: 7, letterSpacing: 0.2 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 7 },
  linkSmall: { fontSize: 13, fontWeight: '700' },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, height: 52 },
  input: { flex: 1, fontSize: 16, marginLeft: 10, paddingVertical: 0, height: '100%' },
  error: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, padding: 12, marginTop: 14 },
  errorText: { flex: 1, marginLeft: 8, fontSize: 13.5, lineHeight: 19 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 54, borderRadius: 14, marginTop: 20 },
  buttonText: { fontSize: 16.5, fontWeight: '800', letterSpacing: 0.3 },
  note: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, padding: 12, marginTop: 16 },
  noteText: { flex: 1, marginLeft: 8, fontSize: 12.5, lineHeight: 18 },

  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 22 },
  footerLink: { fontWeight: '800' },
  helpRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 12 },
  helpText: { marginLeft: 6, fontSize: 13 },
});
