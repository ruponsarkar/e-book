// Book covers for the website: a direct port of the app's cover (app/src/components/BookCover.js)
// so a book looks the same on the site and in the app. Same cloth colour per book, same Ionicons
// emblem, same geometry (all sizes are fractions of the cover width), and the same word-by-word
// title layout, so a word is never split across lines. Keep the two in step.
const ICONS = require('./coverIcons');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CLOTH = ['#1f3a5f', '#6b1f2a', '#1f4d3a', '#43284f', '#3b3024', '#1d4b55', '#5a2a1c', '#2c2f5e', '#4a3a1a', '#5b2341', '#22303f'];
function hash(str = '') {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

// Subject → emblem + small label. First match wins (same list as the app).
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
  // The app matches on the raw title and slug; do the same.
  const hit = SUBJECTS.find(([re]) => re.test(`${book.raw || book.title} ${book.slug}`));
  return hit ? { icon: hit[1], label: hit[2] } : { icon: 'book', label: 'Study Guide' };
}

/* ---------- Title layout: identical to the app ---------- */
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
  const linesAt = (fs) => wrap(words, usable / fs).length;
  for (let fs = size - 0.5; fs >= Math.max(minSize, size * 0.88); fs -= 0.5) {
    if (fits(fs) && linesAt(fs) < linesAt(size)) {
      size = fs;
      break;
    }
  }
  let capacity = usable / size;
  const count = wrap(words, capacity).length;
  while (capacity > longest && wrap(words, capacity - 0.25).length === count) capacity -= 0.25;
  return { size, lines: wrap(words, capacity) };
}

// Sizes are in "u" = 1/100 of the cover board's width (CSS var --u). The app works in
// pixels for a given width; at 100 units wide the numbers come out the same.
const W = 100;
const u = (n) => W * n;
const CONTENT_W = W - u(0.075) - u(0.055) * 2 - (u(0.008) + u(0.018) + W / 260) * 2 - u(0.045) * 2;
const r2 = (x) => Math.round(x * 100) / 100;

function coverHtml(book, imprint) {
  const cloth = CLOTH[hash(book.slug) % CLOTH.length];
  const subject = subjectFor(book);
  const title = layoutTitle(book.title, CONTENT_W, book.assamese ? 3 : 4, u(0.125), u(0.072));
  const medal = u(title.lines.length > 3 ? 0.2 : 0.24);
  const aria = esc(`${book.title}${book.tagline ? ` — ${book.tagline}` : ''} book cover`);
  return `<div class="tome" style="--cloth:${cloth}" role="img" aria-label="${aria}">
  <div class="pages"><i style="right:calc(2.45 * var(--u))"></i><i style="right:calc(1.75 * var(--u))"></i><i style="right:calc(1.05 * var(--u))"></i><i style="right:calc(0.53 * var(--u))"></i></div>${
    book.listen ? '\n  <span class="cover-pill">🎧 Listen</span>' : ''
  }
  <div class="board">
    <div class="frame">
      <div class="inner">
        <div class="lbl${subject.label.length > 13 ? ' long' : ''}"><span>${esc(subject.label)}</span></div>
        <div class="tblock" style="--ts:${r2(title.size)};--cw:${r2(CONTENT_W)}">
          <div class="medal" style="--m:${r2(medal)}"><div class="medal-in"><svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">${ICONS[subject.icon]}</svg></div></div>
          ${title.lines.map((l) => `<div class="tline">${esc(l)}</div>`).join('')}
          ${book.assamese ? `<div class="cas" lang="as">${esc(book.assamese)}</div>` : ''}
          <div class="crule"><b></b></div>
          ${book.tagline ? `<div class="ctag">${esc(book.tagline)}</div>` : ''}
        </div>
        <div class="imprint">${esc(imprint)}</div>
      </div>
      <i class="cn tl"></i><i class="cn tr"></i><i class="cn bl"></i><i class="cn br"></i>
    </div>
  </div>
</div>`;
}

module.exports = { coverHtml };
