// Question bank: every multiple-choice question in the books' chapters, read from their Markdown.
// Mock tests, live tests and challenge papers are built from it, and shared questions are
// looked up here by their ID.
//
// A chapter question looks like this (lines end with "\" for line breaks):
//   **12.** Question text …
//   (A) … (B) … (C) … (D) …
//   **Answer / উত্তৰ: (B) …**
//   Solution: …
//   *B10-C01-0002 · Word analogy · Easy · ADRE-IV-P1, SSC*
//
// The bank lives in memory (a few MB); it is rebuilt from the database when content changes.
const crypto = require('crypto');
const { Book, Section } = require('../models/Book');
const { parseTitle } = require('./catalog');

const Q_START = /^\*\*(\d+)\.\*\*/;
const META = /^\*([A-Z]\d+-C\d+-\d+) · (.+)\*$/;
const OPTION = /^\(([A-E])\)/;
const ANSWER = /^\*\*Answer[^:]*:\s*\(([A-E])\)/;
const LEVELS = ['Easy', 'Moderate', 'Hard'];

let bank = null; // { questions, byId, subjects }
let building = null;

function build(lines, meta, book, section) {
  const answerAt = lines.findIndex((l) => ANSWER.test(l.trim()));
  if (answerAt < 1) return null;
  const options = lines.slice(0, answerAt).filter((l) => OPTION.test(l.trim()));
  if (options.length < 2) return null;
  const q = lines.slice(0, answerAt);
  while (q.length && !q[q.length - 1].trim()) q.pop();
  q[q.length - 1] = q[q.length - 1].replace(/\\$/, '');
  const parts = meta[2].split(' · ').map((s) => s.trim());
  const level = LEVELS.find((l) => l.toLowerCase() === String(parts[1] || '').toLowerCase()) || 'Moderate';
  const exams = String(parts[2] || '')
    .split(',')
    .map((t) => t.replace(/\(.*?\)/g, '').trim())
    .filter(Boolean);
  return {
    id: meta[1],
    book,
    section,
    topic: parts[0] || '',
    level,
    exams,
    answer: lines[answerAt].trim().match(ANSWER)[1],
    q: q.join('\n'),
    full: lines.join('\n'),
  };
}

function extract(markdown, book, section) {
  const out = [];
  let cur = null;
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    if (Q_START.test(line)) {
      cur = [line];
      continue;
    }
    if (!cur) continue;
    if (/^#{1,6}\s/.test(line)) {
      cur = null;
      continue;
    }
    cur.push(line);
    const m = line.trim().match(META);
    if (m) {
      const q = build(cur, m, book, section);
      if (q) out.push(q);
      cur = null;
    }
  }
  return out;
}

async function rebuild() {
  const books = await Book.find({ published: true }).lean();
  const slugs = books.map((b) => b.slug);
  const sections = await Section.find({ bookSlug: { $in: slugs }, kind: 'chapter' }).select('bookSlug key markdown').lean();
  const questions = [];
  const byId = new Map();
  for (const s of sections) {
    for (const q of extract(s.markdown, s.bookSlug, s.key)) {
      if (byId.has(q.id)) continue;
      byId.set(q.id, q);
      questions.push(q);
    }
  }
  const subjects = {};
  for (const b of books) {
    const t = parseTitle(b.title);
    subjects[b.slug] = { slug: b.slug, name: t.title, assamese: t.assamese, count: 0 };
  }
  for (const q of questions) subjects[q.book].count++;
  bank = { questions, byId, subjects, builtAt: new Date() };
  return bank;
}

async function get() {
  if (bank) return bank;
  building ||= rebuild().finally(() => (building = null));
  return building;
}

const invalidate = () => (bank = null);

// ---- picking papers ------------------------------------------------------------------

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// About 40% easy, 45% moderate, 15% hard, topped up from whatever is left.
function mixLevels(pool, n) {
  const want = { Easy: Math.round(n * 0.4), Hard: Math.round(n * 0.15) };
  want.Moderate = n - want.Easy - want.Hard;
  const picked = [];
  const rest = [];
  for (const level of LEVELS) {
    const of = shuffle(pool.filter((q) => q.level === level));
    picked.push(...of.slice(0, want[level]));
    rest.push(...of.slice(want[level]));
  }
  return [...picked, ...shuffle(rest)].slice(0, n);
}

// How many questions each subject gets when the system decides: in proportion to how many
// questions it has for the exam, at least one each while there is room.
function split(sizes, n) {
  const total = Object.values(sizes).reduce((s, x) => s + x, 0);
  const keys = Object.keys(sizes).filter((k) => sizes[k] > 0);
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  if (!total || !n) return out;
  for (const k of keys) out[k] = Math.min(sizes[k], Math.floor((sizes[k] / total) * n));
  let left = n - Object.values(out).reduce((s, x) => s + x, 0);
  // Fill the remainder, smallest subjects first so every subject appears.
  const order = [...keys].sort((a, b) => out[a] - out[b] || sizes[b] - sizes[a]);
  while (left > 0) {
    let moved = false;
    for (const k of order) {
      if (left > 0 && out[k] < sizes[k]) {
        out[k]++;
        left--;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}

/**
 * Picks questions for a paper.
 *   tags:     exam tags; only questions tagged with one of them (empty = any question)
 *   subjects: [{ book, count }] to choose per subject ("manual" papers), or omit for automatic
 *   books:    limit automatic picking to these books
 *   count:    number of questions for automatic papers
 *   levels:   optional list of difficulty levels to allow
 * Returns questions grouped by subject, in the order of the subject list.
 */
async function pick({ tags = [], subjects = null, books = null, count = 25, levels = null, exclude = [] }) {
  const { questions } = await get();
  const skip = new Set(exclude);
  const tagSet = new Set(tags);
  let pool = questions.filter((q) => !skip.has(q.id) && (!tagSet.size || q.exams.some((t) => tagSet.has(t))));
  if (levels?.length) pool = pool.filter((q) => levels.includes(q.level));

  const perBook = {};
  for (const q of pool) (perBook[q.book] ||= []).push(q);

  let plan;
  if (subjects?.length) {
    plan = Object.fromEntries(subjects.filter((s) => perBook[s.book]).map((s) => [s.book, Math.min(Number(s.count) || 0, perBook[s.book].length)]));
  } else {
    const sizes = {};
    for (const [b, list] of Object.entries(perBook)) if (!books?.length || books.includes(b)) sizes[b] = list.length;
    plan = split(sizes, count);
  }
  const out = [];
  for (const [b, n] of Object.entries(plan)) if (n > 0) out.push(...mixLevels(perBook[b], n));
  return out;
}

// How many questions are available per subject for an exam (for the admin and the app's challenge form).
async function availability(tags = []) {
  const { questions, subjects } = await get();
  const tagSet = new Set(tags);
  const counts = {};
  for (const q of questions) if (!tagSet.size || q.exams.some((t) => tagSet.has(t))) counts[q.book] = (counts[q.book] || 0) + 1;
  return Object.values(subjects)
    .filter((s) => counts[s.slug])
    .map((s) => ({ book: s.slug, name: s.name, assamese: s.assamese, available: counts[s.slug] }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---- paper Markdown (rendered by the app's normal question cards) ------------------------

const renumber = (md, n) => md.replace(Q_START, `**${n}.**`);

// Copy kept inside a paper, so later edits to a book never change a paper already taken.
const snapshot = (q) => ({ qid: q.id, book: q.book, topic: q.topic, level: q.level, answer: q.answer, q: q.q, full: q.full });

// The questions without answers, with a heading where each subject starts.
function paperMarkdown(paperQuestions, subjectNames = {}, { full = false } = {}) {
  const out = [];
  let lastBook = null;
  paperQuestions.forEach((q, i) => {
    if (q.book !== lastBook) {
      lastBook = q.book;
      if (subjectNames[q.book]) out.push(`## ${subjectNames[q.book]}`);
    }
    out.push(renumber(full ? q.full : q.q, i + 1));
  });
  return out.join('\n\n');
}

async function subjectNames() {
  const { subjects } = await get();
  return Object.fromEntries(Object.values(subjects).map((s) => [s.slug, s.assamese ? `${s.name} / ${s.assamese}` : s.name]));
}

// Marks a sitting. Negative marking: `negative` marks off for each wrong answer.
function grade(paperQuestions, answers, negative = 0) {
  let correct = 0;
  let wrong = 0;
  paperQuestions.forEach((q, i) => {
    const pick = answers[String(i + 1)];
    if (!pick) return;
    if (pick === q.answer) correct++;
    else wrong++;
  });
  const total = paperQuestions.length;
  const marks = Math.round((correct - wrong * negative) * 100) / 100;
  return { total, correct, wrong, skipped: total - correct - wrong, marks, percent: total ? Math.round((Math.max(0, marks) / total) * 100) : 0 };
}

module.exports = { get, rebuild, invalidate, extract, pick, availability, snapshot, paperMarkdown, subjectNames, grade, shuffle };
