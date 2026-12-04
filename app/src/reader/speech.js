// Read-aloud for question banks: turns a parsed question into a short spoken script
// (with natural pauses) and picks the best installed voice for English and Assamese.
import * as Speech from 'expo-speech';
import { splitBilingual } from './parse';

const BN = /[ঀ-৿]/g;
const bnCount = (s) => (s.match(BN) || []).length;

// "English text / অসমীয়া text" → { en, as }. Stricter than the reader's splitter: the
// Assamese half may start with a Latin letter ("I আৰু II দুয়োটা সত্য", "DPI (প্ৰতি ইঞ্চিত…)").
function splitPair(text) {
  let from = 0;
  for (;;) {
    const i = text.indexOf(' / ', from);
    if (i === -1) break;
    const left = text.slice(0, i);
    const right = text.slice(i + 3);
    if (bnCount(left) === 0 && bnCount(right) > 0) return { en: left.trim(), as: right.trim() };
    from = i + 3;
  }
  return splitBilingual(text);
}
// A line with real Assamese in it is read by the Assamese voice, even if it quotes English words.
const isAssameseLine = (s) => bnCount(s) >= 3;

export const LANGS = {
  en: { label: 'English', note: 'Indian English voice' },
  as: { label: 'অসমীয়া', note: 'Assamese voice' },
  both: { label: 'English + অসমীয়া', note: 'Each question in both' },
};
export const SPEEDS = [0.8, 1, 1.2];

// Base rates sound a touch slower than the engine default, which suits study material.
const BASE_RATE = { en: 0.92, as: 0.88 };

// Pauses in milliseconds, tuned so it sounds like a teacher reading, not a machine.
const PAUSE = { afterNumber: 250, afterPrompt: 700, betweenOptions: 380, think: 2600, afterAnswer: 450, end: 1300 };

const AS_DIGITS = '০১২৩৪৫৬৭৮৯';
const asNumber = (n) => String(n).replace(/\d/g, (d) => AS_DIGITS[d]);
const AS_LETTER = { A: 'ক', B: 'খ', C: 'গ', D: 'ঘ', E: 'ঙ' };

/* ---------- Text clean-up for speech ---------- */
function clean(text, lang) {
  let s = String(text || '')
    .replace(/\\\[[^\]]*?\\\]/g, '') // source references like \[G1, S2\]
    .replace(/\[(?:[A-Z]{1,3}\d+(?:,\s*)?)+\]/g, '')
    .replace(/\*+/g, '')
    .replace(/(\w)\|(\w)/g, '$1$2') // "CA|TS" is said "CATS"
    .replace(/\s*\|\s*/g, ', ')
    .replace(/`/g, '')
    .replace(/\\(.)/g, '$1')
    .replace(/_{3,}|…{2,}|\.{4,}/g, lang === 'as' ? ', খালী ঠাই, ' : ', blank, ')
    .replace(/\s*→\s*/g, ', ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+\/\s+/g, ', ');
  if (lang === 'en') {
    s = s
      .replace(/\b([A-Z])-(\d)\b/g, '$1 $2') // matching answers like "P-3, Q-1"
      .replace(/(\d)\s*[–—-]\s*(\d)/g, '$1 to $2')
      .replace(/\s+&\s+/g, ' and ')
      .replace(/\s*±\s*/g, ' plus or minus ')
      .replace(/\be\.g\./gi, 'for example')
      .replace(/\bi\.e\./gi, 'that is')
      .replace(/\bvs\.?\s/gi, 'versus ');
  } else {
    s = s.replace(/\s+[–—]\s+/g, ', ');
  }
  s = s.replace(/\s{2,}/g, ' ').replace(/\s+([,.?!।])/g, '$1').trim();
  // A closing stop gives the voice a natural fall at the end of each sentence.
  if (s && !/[.?!।:;]$/.test(s)) s += lang === 'as' ? '।' : '.';
  return s;
}

// Splits a list of lines into English and Assamese parts.
function byLanguage(lines) {
  const out = { en: [], as: [], table: false };
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith('|')) {
      out.table = true;
      continue;
    }
    const { en, as } = splitPair(l);
    if (as) {
      out.en.push(en);
      out.as.push(as);
    } else if (isAssameseLine(l)) out.as.push(l);
    else out.en.push(l);
  }
  return out;
}

export function hasAssamese(q) {
  return byLanguage(q.prompt).as.length > 0 || q.options.some((o) => splitPair(o.text).as);
}

/* ---------- Script ---------- */
const part = (text, lang, pause) => ({ text: clean(text, lang), lang, pause });

// The question and its options, in one language. Falls back to English for any
// line that has no Assamese version, so nothing is skipped or misread.
function ask(q, lang) {
  const prompt = byLanguage(q.prompt);
  const lines = lang === 'as' && prompt.as.length ? prompt.as : prompt.en.length ? prompt.en : prompt.as;
  const pLang = lines === prompt.as ? 'as' : 'en';
  const tf = q.options.every((o) => o.letter === 'T' || o.letter === 'F');
  const out = [part(lang === 'as' ? `প্ৰশ্ন ${asNumber(q.num)}` : `Question ${q.num}`, lang, PAUSE.afterNumber)];
  lines.forEach((l, i) => out.push(part(l, pLang, i === lines.length - 1 && !prompt.table ? PAUSE.afterPrompt : 200)));
  if (prompt.table) {
    out.push(part(lang === 'as' ? 'স্ক্ৰীণত থকা তালিকাখন চাওক' : 'Look at the table on the screen', lang, PAUSE.afterPrompt));
  }
  if (tf) {
    out.push(part(lang === 'as' ? 'সত্য নে অসত্য?' : 'True or false?', lang, PAUSE.betweenOptions));
    return out;
  }
  for (const o of q.options) {
    const { en, as } = splitPair(o.text);
    if (lang === 'as' && as) out.push(part(`${AS_LETTER[o.letter] || o.letter}, ${as}`, 'as', PAUSE.betweenOptions));
    else out.push(part(`Option ${o.letter}, ${en || as}`, 'en', PAUSE.betweenOptions));
  }
  return out;
}

function answer(q, lang) {
  if (!q.answer) return [];
  const opt = q.options.find((o) => o.letter === q.answer);
  const { en, as } = splitPair(opt?.text || '');
  const tf = q.answer === 'T' || q.answer === 'F';
  const out = [];
  if (lang === 'as' && (tf || as)) {
    const said = tf ? (q.answer === 'T' ? 'সত্য' : 'অসত্য') : `${AS_LETTER[q.answer] || q.answer}, ${as}`;
    out.push(part(`শুদ্ধ উত্তৰ হ'ল ${said}`, 'as', PAUSE.afterAnswer));
  } else if (lang === 'as') {
    // English-only options (e.g. the English grammar book): keep the same "Option B" the
    // listener just heard, and let the English voice say the English words.
    out.push(part("শুদ্ধ উত্তৰ হ'ল:", 'as', 120));
    out.push(part(`option ${q.answer}, ${en}`, 'en', PAUSE.afterAnswer));
  } else {
    const said = tf ? (q.answer === 'T' ? 'True' : 'False') : `option ${q.answer}, ${en || as}`;
    out.push(part(`The answer is ${said}`, 'en', PAUSE.afterAnswer));
  }
  const ex = byLanguage(q.explanation);
  const lines = lang === 'as' && ex.as.length ? ex.as : ex.en.length ? ex.en : ex.as;
  const eLang = lines === ex.as ? 'as' : 'en';
  lines.forEach((l) => out.push(part(l, eLang, 300)));
  return out;
}

// Everything spoken for one question, in order, with the pause to leave after each part.
export function scriptFor(q, { lang, withAnswer }) {
  const bilingual = hasAssamese(q);
  const langs = lang === 'both' && bilingual ? ['en', 'as'] : [lang === 'as' && bilingual ? 'as' : 'en'];
  let out = langs.flatMap((l) => ask(q, l));
  if (withAnswer && q.answer) {
    out[out.length - 1].pause = PAUSE.think; // a moment to think before the answer
    out = out.concat(langs.flatMap((l) => answer(q, l)));
  }
  out = out.filter((p) => p.text && p.text !== '.' && p.text !== '।');
  if (out.length) out[out.length - 1].pause = PAUSE.end;
  return out;
}

/* ---------- Voices ---------- */
const isNetwork = (v) => /network/i.test(v.identifier);

function rank(voices, test, preferred) {
  return voices
    .filter((v) => test(v.language || ''))
    .map((v) => ({
      v,
      score:
        (preferred && preferred.test(v.language) ? 0 : 10) + // e.g. Indian English first
        (isNetwork(v) ? 3 : 0) + // on-device voices keep working without internet
        (v.quality === 'Enhanced' ? 0 : 1),
    }))
    .sort((a, b) => a.score - b.score || a.v.identifier.localeCompare(b.v.identifier))
    .map((x) => x.v);
}

// { en: [voices…best first], as: [...] }
export async function loadVoices() {
  let all = [];
  try {
    all = await Speech.getAvailableVoicesAsync();
  } catch {
    all = [];
  }
  return {
    en: rank(all, (l) => /^en\b/i.test(l), /^en[-_]IN/i).slice(0, 8),
    as: rank(all, (l) => /^as\b/i.test(l), /^as[-_]IN/i).slice(0, 8),
  };
}

export const voiceLabel = (v, i) => `Voice ${i + 1}${isNetwork(v) ? ' · online' : ''}`;

// Speaks one part; resolves true when finished (or stopped), false on an engine error.
export function say(text, { voice, lang, speed }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      resolve(ok);
    };
    // Some engines occasionally never report "done"; never let playback hang on that.
    const guard = setTimeout(() => finish(true), 8000 + text.length * 160);
    Speech.speak(text, {
      voice: voice?.identifier,
      language: voice?.language || (lang === 'as' ? 'as-IN' : 'en-IN'),
      rate: BASE_RATE[lang] * speed,
      pitch: 1,
      onDone: () => finish(true),
      onStopped: () => finish(true),
      onError: () => finish(false),
    });
  });
}

export const stopSpeaking = () => Speech.stop();

export const SAMPLE = {
  en: 'Question 1. Which river is known as the sorrow of Assam? Option A, Brahmaputra.',
  as: 'প্ৰশ্ন ১। কোনখন নদীক অসমৰ দুখ বুলি কোৱা হয়? ক, ব্ৰহ্মপুত্ৰ।',
};
