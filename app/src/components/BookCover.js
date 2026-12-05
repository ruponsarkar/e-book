import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';

export const SERIF = Platform.select({ ios: 'Georgia', android: 'serif' });
export const GOLD = '#d4b36a';
export const PAPER = '#f6f1e7';
const GOLD_LIGHT = '#ecd49a';
const CREAM = '#f3e9d2';
const IMPRINT = Constants.expoConfig?.name ?? '';
const ASPECT = 1.48;

// Deep bookcloth colours; each book always gets the same one.
const CLOTH = ['#1f3a5f', '#6b1f2a', '#1f4d3a', '#43284f', '#3b3024', '#1d4b55', '#5a2a1c', '#2c2f5e', '#4a3a1a', '#5b2341', '#22303f'];
function hash(str = '') {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
const clothFor = (slug) => CLOTH[hash(slug) % CLOTH.length];

// Subject → emblem + small label shown at the top of the cover. First match wins.
const SUBJECTS = [
  [/current affairs|news/i, 'newspaper', 'Current Affairs'],
  [/general knowledge|\bg\.?k\b|general studies|\bg\.?s\b|general awareness/i, 'earth', 'General Knowledge'],
  [/math|arithmetic|algebra|geometry|quant|numerical/i, 'calculator', 'Mathematics'],
  [/reason|aptitude|logic|mental ability|puzzle/i, 'bulb', 'Reasoning'],
  [/social stud|sociology/i, 'people', 'Social Studies'],
  [/biology|botany|zoology|environment|ecology/i, 'leaf', 'Life Science'],
  [/physics|chemistry|science/i, 'flask', 'Science'],
  [/history|heritage|culture/i, 'hourglass', 'History'],
  [/geograph/i, 'compass', 'Geography'],
  [/polity|constitution|law|legal|governance|civics/i, 'scale', 'Polity'],
  [/econom|finance|bank|commerce|account/i, 'trending-up', 'Economy'],
  [/english|grammar|vocabulary|language|literature|assamese|hindi|bengali/i, 'language', 'Language'],
  [/computer|software|programming|digital/i, 'laptop', 'Computer'],
  [/health|medical|nursing|anatomy/i, 'medkit', 'Health'],
  [/railway|rrb/i, 'train', 'Railway'],
  [/police|defence|army|navy|constable/i, 'shield-checkmark', 'Defence'],
  [/teacher|tet|education|pedagogy/i, 'school', 'Teaching'],
];
function subjectFor(book) {
  const text = `${book.title || ''} ${book.subtitle || ''} ${book.slug || ''}`;
  const hit = SUBJECTS.find(([re]) => re.test(text));
  return hit ? { icon: hit[1], label: hit[2] } : { icon: 'book', label: 'Study Guide' };
}

// "Social Studies — ADRE Complete Guide / সমাজ অধ্যয়ন" → { main, tagline, assamese }.
// The Assamese name can follow the title or the tagline, so it's picked out by script.
const BENGALI = /[\u0980-\u09FF]/;
export function splitTitle(title = '') {
  const parts = title.split(/\s+\/\s+/);
  const en = parts.filter((p) => !BENGALI.test(p)).join(' / ');
  const as = parts.find((p) => BENGALI.test(p)) || '';
  const [main, tagline = ''] = en.split(/\s+[—–]\s+/);
  return { main: main.trim(), tagline: tagline.trim(), assamese: as.split(/\s+[—–]\s+/)[0].trim() };
}

// Outer width including the page block that peeks out on the right.
export function coverOuterWidth(width) {
  return width + pageBlockWidth(width);
}
function pageBlockWidth(width) {
  return Math.max(4, Math.round(width * 0.035));
}

/* ---------- Title layout ----------
 * We wrap the title ourselves, word by word, and render each line as its own
 * single-line Text. That way a word can never be split across lines; at worst a
 * line shrinks slightly (adjustsFontSizeToFit) to fit. Widths are deliberately
 * generous so they hold for Android's wider bold serif. */
function charEm(ch) {
  if (ch === ' ') return 0.28;
  if (/[MW]/.test(ch)) return 0.95;
  if (/[A-Z]/.test(ch)) return 0.74;
  if (/[mw]/.test(ch)) return 0.88;
  if (/[iljtfr.,:;'!|()-]/.test(ch)) return 0.36;
  if (/[a-z]/.test(ch)) return 0.57;
  if (/[0-9]/.test(ch)) return 0.6;
  return 0.65;
}
const textEm = (s) => [...s].reduce((sum, ch) => sum + charEm(ch), 0);

function wrap(words, capacityEm) {
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textEm(next) > capacityEm) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function layoutTitle(text, boxWidth, maxLines, maxSize, minSize) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const longest = Math.max(...words.map(textEm), 1);
  const usable = boxWidth * 0.92;
  const fits = (fs) => longest * fs <= usable && wrap(words, usable / fs).length <= maxLines;
  let size = minSize;
  for (let fs = maxSize; fs >= minSize; fs -= 0.5) {
    if (fits(fs)) {
      size = fs;
      break;
    }
  }
  // A slightly smaller size that saves a whole line usually reads better.
  const linesAt = (fs) => wrap(words, usable / fs).length;
  for (let fs = size - 0.5; fs >= Math.max(minSize, size * 0.88); fs -= 0.5) {
    if (fits(fs) && linesAt(fs) < linesAt(size)) {
      size = fs;
      break;
    }
  }
  // Balance the lines: narrow the measure while the line count stays the same,
  // so we get "Assam General / Knowledge" rather than a lonely last word.
  let capacity = usable / size;
  const count = wrap(words, capacity).length;
  while (capacity > longest && wrap(words, capacity - 0.25).length === count) capacity -= 0.25;
  return { size, lines: wrap(words, capacity) };
}

/* ---------- Drawing helpers (no native gradient/SVG dependency) ---------- */
function Gradient({ from, to, steps = 14, horizontal = false, style }) {
  const bands = [];
  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const c = from.map((v, k) => (k < 3 ? Math.round(v + (to[k] - v) * t) : +(v + (to[k] - v) * t).toFixed(3)));
    bands.push(<View key={i} style={{ flex: 1, backgroundColor: `rgba(${c[0]},${c[1]},${c[2]},${c[3]})` }} />);
  }
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', flexDirection: horizontal ? 'row' : 'column' }, style]}>
      {bands}
    </View>
  );
}

// Fine diagonal gold lattice, like a quilted/tooled cloth.
function Lattice({ width, height, spacing, thickness, opacity }) {
  const diag = Math.ceil(Math.sqrt(width * width + height * height));
  const count = Math.ceil(diag / spacing);
  const layer = (deg) => (
    <View
      style={{
        position: 'absolute',
        width: diag,
        height: diag,
        left: (width - diag) / 2,
        top: (height - diag) / 2,
        flexDirection: 'row',
        justifyContent: 'space-between',
        transform: [{ rotate: deg }],
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: thickness, height: '100%', backgroundColor: GOLD }} />
      ))}
    </View>
  );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      {layer('45deg')}
      {layer('-45deg')}
    </View>
  );
}

function Diamond({ size, color = GOLD, style }) {
  return <View style={[{ width: size, height: size, backgroundColor: color, transform: [{ rotate: '45deg' }] }, style]} />;
}

function Rule({ width, thickness, diamond, gap, children }) {
  return (
    <View style={[styles.row, { width }]}>
      <View style={{ flex: 1, height: thickness, backgroundColor: GOLD, opacity: 0.85 }} />
      {children || <Diamond size={diamond} style={{ marginHorizontal: gap }} />}
      <View style={{ flex: 1, height: thickness, backgroundColor: GOLD, opacity: 0.85 }} />
    </View>
  );
}

function Medallion({ size, icon, ring, hair, cloth }) {
  const glow = [2.3, 1.8, 1.4];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {glow.map((g) => (
        <View
          key={g}
          style={{
            position: 'absolute',
            width: size * g,
            height: size * g,
            borderRadius: (size * g) / 2,
            backgroundColor: 'rgba(255,236,190,0.045)',
          }}
        />
      ))}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring,
          borderColor: GOLD,
          backgroundColor: cloth,
          padding: Math.max(1.5, size * 0.06),
        }}
      >
        <View style={[styles.medallionInner, { borderRadius: size / 2, borderWidth: hair }]}>
          <Ionicons name={icon} size={Math.round(size * 0.46)} color={GOLD_LIGHT} style={styles.emboss} />
        </View>
      </View>
    </View>
  );
}

export default function BookCover({ book, width }) {
  const height = Math.round(width * ASPECT);
  const cloth = clothFor(book.slug);
  const subject = subjectFor(book);
  const { main, tagline, assamese } = splitTitle(book.title);
  const pages = pageBlockWidth(width);
  const u = (n) => width * n; // sizes are fractions of the cover width
  const hair = Math.max(StyleSheet.hairlineWidth, width / 260);
  const compact = width < 200;

  // Geometry: the hinge sits at the left; the frame is inset evenly from the board to
  // its right, so the artwork is centred on the part of the cover you actually see.
  const hingeW = Math.round(u(0.075));
  const inset = Math.round(u(0.055));
  const frameGap = Math.max(2, Math.round(u(0.018)));
  const outerRule = Math.max(1, u(0.008));
  const padX = Math.round(u(0.045));
  const padY = Math.round(u(0.05));
  const contentW = width - hingeW - inset * 2 - (outerRule + frameGap + hair) * 2 - padX * 2;

  const title = layoutTitle(main, contentW, assamese ? 3 : 4, u(0.125), u(0.072));
  const asSize = Math.max(7, u(0.056));
  const lineH = Math.round(title.size * 1.18);
  const taglineSize = Math.max(8, Math.min(14, u(0.058)));
  const labelSize = Math.max(6, Math.min(10, u(0.038)));
  const track = u(0.012);
  // Long subject labels ("GENERAL KNOWLEDGE") get tighter, slightly smaller type so they fit.
  const longLabel = subject.label.length > 13;
  const subjSize = longLabel ? Math.max(6, Math.min(9, u(0.034))) : labelSize;
  const subjTrack = longLabel ? u(0.006) : track;
  const corner = Math.max(4, u(0.03));
  const medallion = Math.round(u(title.lines.length > 3 ? 0.2 : 0.24));
  const radius = u(0.02);

  return (
    <View style={{ width: width + pages, height }}>
      {/* Page block — sits slightly inside the boards like a real hardback. */}
      <View
        style={[
          styles.pages,
          { top: u(0.022), bottom: u(0.022), width: pages + u(0.03), borderTopRightRadius: u(0.012), borderBottomRightRadius: u(0.012) },
        ]}
      >
        <Gradient horizontal steps={6} from={[232, 222, 200, 1]} to={[250, 246, 236, 1]} style={StyleSheet.absoluteFill} />
        {[0.3, 0.5, 0.7, 0.85].map((p) => (
          <View key={p} style={[styles.pageLine, { right: pages * (1 - p) }]} />
        ))}
      </View>

      {/* Board — the shadow lives on this wrapper so iOS doesn't clip it with overflow:hidden. */}
      <View
        style={[
          styles.shadow,
          {
            width,
            height,
            backgroundColor: cloth,
            borderTopRightRadius: radius,
            borderBottomRightRadius: radius,
            shadowRadius: compact ? 7 : 12,
            shadowOffset: { width: compact ? 2 : 4, height: compact ? 5 : 9 },
            elevation: compact ? 7 : 12,
          },
        ]}
      >
        <View style={[styles.board, { backgroundColor: cloth, borderTopRightRadius: radius, borderBottomRightRadius: radius }]}>
          {/* Cloth texture + lighting. */}
          <Lattice width={width} height={height} spacing={u(0.085)} thickness={hair} opacity={0.07} />
          <Gradient from={[255, 255, 255, 0.12]} to={[255, 255, 255, 0]} style={{ top: 0, left: 0, right: 0, height: '42%' }} />
          <Gradient from={[0, 0, 0, 0]} to={[0, 0, 0, 0.3]} style={{ bottom: 0, left: 0, right: 0, height: '45%' }} />
          <Gradient horizontal from={[0, 0, 0, 0]} to={[0, 0, 0, 0.16]} style={{ top: 0, bottom: 0, right: 0, width: '20%' }} />

          {/* Spine edge and hinge groove. */}
          <Gradient horizontal steps={8} from={[0, 0, 0, 0.55]} to={[0, 0, 0, 0.2]} style={{ top: 0, bottom: 0, left: 0, width: hingeW }} />
          <View style={[styles.vline, { left: Math.max(1, u(0.012)), width: hair, backgroundColor: 'rgba(255,255,255,0.14)' }]} />
          <View style={[styles.vline, { left: hingeW, width: Math.max(1, hair), backgroundColor: 'rgba(255,255,255,0.24)' }]} />
          <Gradient horizontal steps={6} from={[0, 0, 0, 0.32]} to={[0, 0, 0, 0]} style={{ top: 0, bottom: 0, left: hingeW + 1, width: u(0.04) }} />

          {/* Gold-tooled double frame. */}
          <View
            style={{
              position: 'absolute',
              top: inset,
              bottom: inset,
              left: hingeW + inset,
              right: inset,
              borderWidth: outerRule,
              borderColor: GOLD,
              padding: frameGap,
            }}
          >
            <View style={[styles.innerFrame, { borderWidth: hair, paddingHorizontal: padX, paddingVertical: padY }]}>
              {/* Subject label. paddingLeft offsets the trailing letter-spacing so it centres exactly. */}
              <Rule width="100%" thickness={hair}>
                <Text
                  style={[styles.label, { fontSize: subjSize, letterSpacing: subjTrack, paddingLeft: subjTrack, marginHorizontal: u(longLabel ? 0.018 : 0.025) }]}
                  numberOfLines={1}
                >
                  {subject.label.toUpperCase()}
                </Text>
              </Rule>

              {/* Emblem + title block, vertically centred in the remaining space. */}
              <View style={styles.titleBlock}>
                <View style={{ marginBottom: u(0.05) }}>
                  <Medallion size={medallion} icon={subject.icon} ring={outerRule} hair={hair} cloth={cloth} />
                </View>

                {title.lines.map((line, i) => (
                  <Text
                    key={i}
                    style={[styles.title, { fontSize: title.size, lineHeight: lineH, width: contentW }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                  >
                    {line}
                  </Text>
                ))}

                {assamese ? (
                  <Text
                    style={[styles.assamese, { fontSize: asSize, lineHeight: Math.round(asSize * 1.45), width: contentW, marginTop: u(0.015) }]}
                    numberOfLines={2}
                  >
                    {assamese}
                  </Text>
                ) : null}

                <View style={{ marginVertical: u(0.04) }}>
                  <Rule width={contentW * 0.6} thickness={hair} diamond={u(0.028)} gap={u(0.028)} />
                </View>

                {tagline ? (
                  <Text
                    style={[styles.tagline, { fontSize: taglineSize, lineHeight: Math.round(taglineSize * 1.3), width: contentW }]}
                    numberOfLines={compact ? 2 : 3}
                  >
                    {tagline}
                  </Text>
                ) : null}
              </View>

              {IMPRINT ? (
                <Text style={[styles.imprint, { fontSize: labelSize, letterSpacing: track, paddingLeft: track }]} numberOfLines={1}>
                  {IMPRINT.toUpperCase()}
                </Text>
              ) : (
                <Rule width="30%" thickness={hair} diamond={u(0.02)} gap={u(0.018)} />
              )}
            </View>

            {/* Corner fleurons on the inner frame's corners. */}
            {[
              { top: frameGap, left: frameGap },
              { top: frameGap, right: frameGap },
              { bottom: frameGap, left: frameGap },
              { bottom: frameGap, right: frameGap },
            ].map((pos, i) => (
              <Diamond
                key={i}
                size={corner}
                color={GOLD_LIGHT}
                style={{
                  position: 'absolute',
                  ...Object.fromEntries(Object.entries(pos).map(([k, v]) => [k, v - corner / 2])),
                }}
              />
            ))}
          </View>

          {/* Fine edge highlight along the top of the board. */}
          <View style={[styles.hline, { top: 0, height: hair, backgroundColor: 'rgba(255,255,255,0.2)' }]} />
        </View>
      </View>
    </View>
  );
}

const textBase = Platform.select({ android: { includeFontPadding: false, textAlignVertical: 'center' }, default: {} });
const foil = {
  textShadowColor: 'rgba(0,0,0,0.5)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 1.5,
};

const styles = StyleSheet.create({
  pages: {
    position: 'absolute',
    right: 0,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#cfc3a6',
  },
  pageLine: { position: 'absolute', top: 1, bottom: 1, width: StyleSheet.hairlineWidth, backgroundColor: '#d8ccb0' },

  shadow: {
    borderTopLeftRadius: 2,
    borderBottomLeftRadius: 2,
    shadowColor: '#000',
    shadowOpacity: 0.4,
  },
  board: {
    flex: 1,
    overflow: 'hidden',
    borderTopLeftRadius: 2,
    borderBottomLeftRadius: 2,
  },
  vline: { position: 'absolute', top: 0, bottom: 0 },
  hline: { position: 'absolute', left: 0, right: 0 },

  innerFrame: {
    flex: 1,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  titleBlock: { flex: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  medallionInner: {
    flex: 1,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  emboss: foil,

  label: { ...textBase, ...foil, fontFamily: SERIF, color: GOLD, fontWeight: '700', textAlign: 'center' },
  title: {
    ...textBase,
    ...foil,
    fontFamily: SERIF,
    fontWeight: '700',
    color: GOLD,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  tagline: {
    ...textBase,
    fontFamily: SERIF,
    fontStyle: 'italic',
    color: CREAM,
    opacity: 0.92,
    textAlign: 'center',
  },
  assamese: { ...textBase, color: CREAM, opacity: 0.95, fontWeight: '600', textAlign: 'center' },
  imprint: { ...textBase, ...foil, fontFamily: SERIF, color: GOLD, fontWeight: '700', textAlign: 'center' },
});
