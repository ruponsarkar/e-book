// The exams students prepare for. Each exam maps to the tags printed under every chapter
// question ("… · Easy · ADRE-III-P3, SSC, APC"), so mock tests and auto-generated papers
// only use questions that matter for that exam. Edited in the admin panel (Mock tests → Exams).
const Setting = require('../models/Setting');

const KEY = 'exams';
const DEFAULTS = [
  { key: 'adre3', name: 'ADRE Grade III', tags: ['ADRE-III', 'ADRE-III-P3', 'ADRE-III-P4', 'ADRE-III-P5'], questions: 50, minutes: 60, active: true },
  { key: 'adre4', name: 'ADRE Grade IV', tags: ['ADRE-IV', 'ADRE-IV-P1', 'ADRE-IV-P2'], questions: 50, minutes: 60, active: true },
  { key: 'apc', name: 'Assam Police Constable', tags: ['APC'], questions: 50, minutes: 60, active: true },
  { key: 'apsi', name: 'Assam Police SI', tags: ['APSI'], questions: 50, minutes: 60, active: true },
  { key: 'ssc', name: 'SSC CGL / CHSL', tags: ['SSC', 'SSC-CGL-T2', 'SSC-CHSL-T2'], questions: 50, minutes: 60, active: true },
];

let saved = null;
let loadedAt = 0;

async function load() {
  const doc = await Setting.findOne({ key: KEY }).lean();
  saved = Array.isArray(doc?.value?.list) ? doc.value.list : null;
  loadedAt = Date.now();
}

function all() {
  if (Date.now() - loadedAt > 60 * 1000) {
    loadedAt = Date.now();
    load().catch(() => {});
  }
  return saved || DEFAULTS;
}

const active = () => all().filter((e) => e.active !== false);
const byKey = (key) => all().find((e) => e.key === key) || null;

async function save(list) {
  await Setting.updateOne({ key: KEY }, { $set: { value: { list } } }, { upsert: true });
  await load();
}

module.exports = { DEFAULTS, load, all, active, byKey, save };
