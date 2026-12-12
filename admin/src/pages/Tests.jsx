import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { go } from '../nav';
import { dateTime } from '../format';
import { Badge, Empty, Field, Loading, Modal, Page, Stat, useAction, useLoad } from '../ui';

const STATE_BADGE = { draft: ['grey', 'Draft'], published: ['green', 'Published'], archived: ['grey', 'Archived'] };
const LIVE_BADGE = { upcoming: ['blue', 'Upcoming'], open: ['red', 'Live now'], closed: ['grey', 'Finished'] };
const toLocalInput = (d) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const secs = (s) => (s == null ? '—' : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`);

// Mock tests and live tests, the exams they are made for, and the question bank behind them.
export default function Tests({ id }) {
  if (id === 'exams') return <Exams />;
  if (id) return <PaperPage id={id} />;
  return <TestList />;
}

function Tabs({ on }) {
  return (
    <div className="seg">
      <button className={on === 'tests' ? 'on' : ''} onClick={() => go('tests')}>Tests</button>
      <button className={on === 'exams' ? 'on' : ''} onClick={() => go('tests', 'exams')}>Exams & question bank</button>
    </div>
  );
}

function TestList() {
  const [kind, setKind] = useState('');
  const { data, error, reload } = useLoad(`/admin/papers${kind ? `?kind=${kind}` : ''}`, [kind]);
  const [creating, setCreating] = useState(null);
  const counts = useMemo(() => {
    const c = { live: 0, open: 0, attempts: 0 };
    for (const p of data?.papers || []) {
      if (p.kind === 'live' && p.status === 'published' && p.state !== 'closed') c.live++;
      if (p.status === 'published') c.open++;
      c.attempts += p.attempts;
    }
    return c;
  }, [data]);

  return (
    <Page
      title="Mock & live tests"
      sub="Papers are built from the chapter questions, matched to each exam by the tags under every question."
      actions={
        <>
          <button className="btn" onClick={() => setCreating('mock')}>+ Mock test</button>
          <button className="btn primary" onClick={() => setCreating('live')}>+ Live test</button>
        </>
      }
    >
      <div className="toolbar">
        <Tabs on="tests" />
        <div className="seg">
          {[['', 'All'], ['mock', 'Mock tests'], ['live', 'Live tests']].map(([k, l]) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
      </div>
      {data ? (
        <div className="stats">
          <Stat label="Published tests" value={counts.open} />
          <Stat label="Live tests coming up" value={counts.live} />
          <Stat label="Sittings" value={counts.attempts} sub="all tests below" />
          <Stat label="Drafts" value={data.papers.filter((p) => p.status === 'draft').length} />
        </div>
      ) : null}
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : data.papers.length === 0 ? (
        <Empty>
          No tests yet. Create a mock test: choose an exam and the system picks a balanced paper from the books, or choose the subjects yourself.
        </Empty>
      ) : (
        <div className="card flush">
          <table className="table click">
            <thead>
              <tr>
                <th>Test</th>
                <th>Exam</th>
                <th>Status</th>
                <th className="num">Questions</th>
                <th className="num">Students</th>
                <th className="num">Average</th>
              </tr>
            </thead>
            <tbody>
              {data.papers.map((p) => (
                <tr key={p.id} onClick={() => go('tests', p.id)}>
                  <td>
                    <div className="strong">
                      {p.title} {p.free ? <Badge kind="gold">Free sample</Badge> : null}
                    </div>
                    <div className="muted small">
                      {p.kind === 'live' ? `Live · ${dateTime(p.startsAt)}` : 'Mock test'} · {p.minutes} min · −{p.negative} per wrong
                    </div>
                  </td>
                  <td className="small">
                    {p.examName || <span className="muted">Any</span>}
                    {p.examName && p.audience && p.audience !== 'exam' ? <div className="muted">{audienceLabel(p)}</div> : null}
                  </td>
                  <td>
                    <Badge kind={STATE_BADGE[p.status][0]}>{STATE_BADGE[p.status][1]}</Badge>
                    {p.kind === 'live' && p.status === 'published' ? <Badge kind={LIVE_BADGE[p.state][0]}>{LIVE_BADGE[p.state][1]}</Badge> : null}
                  </td>
                  <td className="num">{p.count}</td>
                  <td className="num">{p.students}</td>
                  <td className="num">{p.average == null ? '—' : `${p.average} / ${p.count}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating ? <CreatePaper kind={creating} onClose={() => setCreating(null)} onDone={(p) => go('tests', p.id)} /> : null}
    </Page>
  );
}

// Where a test shows in the app's test list. Students pick exams in a filter there.
const AUDIENCE = {
  exam: ['First for {exam}', 'Everyone can see it; students who picked {exam} get it at the top.'],
  all: ['First for everyone', 'Everyone can see it; it comes near the top for every student.'],
  only: ['Only for {exam}', 'Shown only while a student has {exam} ticked in the filter. Hidden under All and Others.'],
};
const audienceLabel = (p) => (p.examName ? AUDIENCE[p.audience || 'exam'][0].replace('{exam}', p.examName) : 'Everyone (any exam)');

function AudienceField({ exam, examName, value, onChange }) {
  if (!exam) return <p className="muted small">Made from questions of every exam, so it is listed for all students.</p>;
  const name = examName || 'this exam';
  return (
    <Field label="Who is it for?" hint={AUDIENCE[value || 'exam'][1].replaceAll('{exam}', name)}>
      <div className="seg">
        {Object.entries(AUDIENCE).map(([k, [label]]) => (
          <button key={k} type="button" className={(value || 'exam') === k ? 'on' : ''} onClick={() => onChange(k)}>
            {label.replace('{exam}', name)}
          </button>
        ))}
      </div>
    </Field>
  );
}

function SubjectPicker({ exam, value, onChange }) {
  const { data } = useLoad(`/admin/bank/availability?exam=${exam || ''}`, [exam]);
  const subjects = data?.subjects || [];
  const count = (book) => value.find((s) => s.book === book)?.count || 0;
  const set = (book, n) => onChange([...value.filter((s) => s.book !== book), ...(n > 0 ? [{ book, count: n }] : [])]);
  if (!data) return <div className="spinner" />;
  return (
    <div className="picker scroll">
      {subjects.map((s) => (
        <div key={s.book} className="row gap between">
          <span>
            {s.name} <span className="muted small">· {s.available} available</span>
          </span>
          <input type="number" min="0" max={s.available} value={count(s.book) || ''} placeholder="0" style={{ width: 80 }} onChange={(e) => set(s.book, Math.min(s.available, Number(e.target.value) || 0))} />
        </div>
      ))}
      <div className="muted small">Total: {value.reduce((n, s) => n + s.count, 0)} questions</div>
    </div>
  );
}

function CreatePaper({ kind, onClose, onDone }) {
  const exams = useLoad('/admin/exams');
  const [f, setF] = useState({ title: '', exam: '', audience: 'exam', mode: 'auto', count: 50, minutes: 60, negative: 0.25, subjects: [], levels: [], startsAt: '', free: false });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const list = exams.data?.exams.filter((e) => e.active !== false) || [];

  useEffect(() => {
    if (!f.exam && list.length) {
      const e = list[0];
      setF((x) => ({ ...x, exam: e.key, count: e.questions, minutes: e.minutes, title: x.title || `${e.name} · ${kind === 'live' ? 'Live test' : 'Mock test'} 1` }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  const pickExam = (key) => {
    const e = list.find((x) => x.key === key);
    setF((x) => ({ ...x, exam: key, subjects: [], ...(e ? { count: e.questions, minutes: e.minutes } : {}) }));
  };
  const submit = (e) => {
    e.preventDefault();
    run(
      () =>
        api('/admin/papers', {
          method: 'POST',
          body: { ...f, kind, count: Number(f.count), minutes: Number(f.minutes), negative: Number(f.negative), startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null },
        }),
      'Test created as a draft'
    ).then((r) => r && onDone(r.paper));
  };

  return (
    <Modal title={kind === 'live' ? 'New live test' : 'New mock test'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="settings-grid">
          <Field label="Exam" hint="Only questions tagged for this exam are used.">
            <select value={f.exam} onChange={(e) => pickExam(e.target.value)}>
              {list.map((e) => (
                <option key={e.key} value={e.key}>{e.name} ({e.available} questions)</option>
              ))}
              <option value="">Any exam</option>
            </select>
          </Field>
          <Field label="Title"><input value={f.title} onChange={set('title')} required maxLength={120} /></Field>
        </div>
        <AudienceField exam={f.exam} examName={list.find((e) => e.key === f.exam)?.name} value={f.audience} onChange={set('audience')} />
        <Field label="Questions">
          <div className="seg">
            <button type="button" className={f.mode === 'auto' ? 'on' : ''} onClick={() => set('mode')('auto')}>Auto: balanced across subjects</button>
            <button type="button" className={f.mode === 'subjects' ? 'on' : ''} onClick={() => set('mode')('subjects')}>Choose subjects</button>
          </div>
        </Field>
        {f.mode === 'auto' ? (
          <Field label="Number of questions" hint="Spread over the subjects in proportion to the questions available, about 40% easy, 45% moderate, 15% hard.">
            <input type="number" min="5" max="200" value={f.count} onChange={set('count')} style={{ maxWidth: 120 }} />
          </Field>
        ) : (
          <Field label="Questions per subject">
            <SubjectPicker exam={f.exam} value={f.subjects} onChange={set('subjects')} />
          </Field>
        )}
        <div className="settings-grid">
          <Field label="Time (minutes)"><input type="number" min="5" max="300" value={f.minutes} onChange={set('minutes')} /></Field>
          <Field label="Negative marking per wrong answer"><input type="number" min="0" max="1" step="0.05" value={f.negative} onChange={set('negative')} /></Field>
          {kind === 'live' ? (
            <Field label="Starts at" hint="Students can join until the end of the test time. You can widen the window later.">
              <input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} required />
            </Field>
          ) : null}
        </div>
        <label className="check">
          <input type="checkbox" checked={f.free} onChange={set('free')} /> Free sample: open to free accounts too
        </label>
        <div className="row gap mt">
          <button className="btn primary" disabled={busy}>{busy ? 'Building…' : 'Build the paper'}</button>
          <span className="muted small">It is saved as a draft. Check the questions, then publish.</span>
        </div>
      </form>
    </Modal>
  );
}

function PaperPage({ id }) {
  const { data, error, reload, setData } = useLoad(`/admin/papers/${id}`, [id]);
  const [tab, setTab] = useState('questions');
  const [run, busy] = useAction();
  const [edit, setEdit] = useState(false);
  const [qid, setQid] = useState('');
  if (!data) return <Page title="Test"><Loading error={error} onRetry={reload} /></Page>;
  const p = data.paper;
  const act = (path, opts, msg) => run(() => api(path, opts), msg).then((r) => r?.paper && setData({ paper: r.paper }));
  const status = (s, notify = true) => act(`/admin/papers/${id}`, { method: 'PATCH', body: { status: s, notify } }, s === 'published' ? 'Published' : s === 'archived' ? 'Archived' : 'Moved back to draft');
  const locked = p.attempts > 0;

  return (
    <Page
      title={p.title}
      sub={
        <>
          {p.kind === 'live' ? 'Live test' : 'Mock test'} · {p.examName ? `${p.examName} · ${audienceLabel(p)}` : 'any exam'} · {p.count} questions · {p.minutes} min · −{p.negative} per wrong{' '}
          <Badge kind={STATE_BADGE[p.status][0]}>{STATE_BADGE[p.status][1]}</Badge>
          {p.kind === 'live' && p.status === 'published' ? <Badge kind={LIVE_BADGE[p.state][0]}>{LIVE_BADGE[p.state][1]}</Badge> : null}
          {p.free ? <Badge kind="gold">Free sample</Badge> : null}
        </>
      }
      actions={
        <>
          <button className="btn" onClick={() => go('tests')}>← All tests</button>
          <button className="btn" onClick={() => setEdit(true)}>Edit details</button>
          {p.status === 'draft' ? (
            <button className="btn primary" disabled={busy} onClick={() => confirm('Publish this test? Every student gets a notification.') && status('published')}>
              Publish
            </button>
          ) : p.status === 'published' ? (
            <button className="btn" disabled={busy} onClick={() => status(locked ? 'archived' : 'draft')}>{locked ? 'Archive' : 'Unpublish'}</button>
          ) : (
            <button className="btn" disabled={busy} onClick={() => status('published', false)}>Publish again</button>
          )}
        </>
      }
    >
      {p.kind === 'live' ? (
        <p className="note">
          Open from <b>{dateTime(p.startsAt)}</b> to <b>{dateTime(p.endsAt)}</b>. Each student gets {p.minutes} minutes (less if they join late). Answers and ranks are shown when the window closes.
        </p>
      ) : null}
      <div className="stats">
        <Stat label="Students" value={p.students} sub={`${p.attempts} sitting${p.attempts === 1 ? '' : 's'}`} />
        <Stat label="Average marks" value={p.average == null ? '—' : p.average} sub={`out of ${p.count}`} />
        <Stat label="Best" value={p.best ?? '—'} />
        <Stat label="Built" value={p.spec?.mode === 'subjects' ? 'By subject' : 'Auto'} sub={p.spec?.levels?.length ? p.spec.levels.join(', ') : 'all levels'} />
      </div>
      <div className="toolbar">
        <div className="seg">
          <button className={tab === 'questions' ? 'on' : ''} onClick={() => setTab('questions')}>Questions</button>
          <button className={tab === 'results' ? 'on' : ''} onClick={() => setTab('results')}>Results</button>
        </div>
        {tab === 'questions' && !locked ? (
          <div className="row gap">
            <input placeholder="Add by ID, e.g. B10-C01-0002" value={qid} onChange={(e) => setQid(e.target.value)} style={{ width: 230 }} />
            <button className="btn" disabled={busy || !qid.trim()} onClick={() => act(`/admin/papers/${id}/questions`, { method: 'POST', body: { qid } }, 'Question added').then(() => setQid(''))}>
              Add
            </button>
            <button className="btn" disabled={busy} onClick={() => confirm('Pick a completely new set of questions?') && act(`/admin/papers/${id}/regenerate`, { method: 'POST' }, 'New questions picked')}>
              ↻ New questions
            </button>
          </div>
        ) : null}
      </div>
      {tab === 'results' ? (
        <Results id={id} paper={p} />
      ) : (
        <>
          {locked ? <p className="note">Students have taken this test, so its questions are fixed now. Make a new test for changes.</p> : null}
          <div className="card flush">
            <table className="table">
              <tbody>
                {p.questions.map((q) => (
                  <tr key={q.qid}>
                    <td style={{ width: 40 }} className="muted">{q.n}</td>
                    <td>
                      <div className="pre small">{q.q.replace(/\\$/gm, '').replace(/^\*\*\d+\.\*\*\s*/, '').replace(/\*\*/g, '')}</div>
                      <div className="muted small">
                        {q.subject} · {q.topic} · {q.level} · <span className="mono">{q.qid}</span> · answer <b>{q.answer}</b>
                      </div>
                    </td>
                    <td style={{ width: 110 }} className="nowrap">
                      {!locked ? (
                        <>
                          <button className="icon-btn" title="Swap for another question" disabled={busy} onClick={() => act(`/admin/papers/${id}/questions/${q.n}/replace`, { method: 'POST' }, 'Question swapped')}>↻</button>
                          <button className="icon-btn" title="Remove" disabled={busy} onClick={() => act(`/admin/papers/${id}/questions/${q.n}`, { method: 'DELETE' }, 'Question removed')}>×</button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="danger-zone">
            <button
              className="btn danger"
              disabled={busy}
              onClick={() => confirm(locked ? 'Archive this test? Students keep their results.' : 'Delete this test?') && run(() => api(`/admin/papers/${id}`, { method: 'DELETE' }), 'Done').then((r) => r && go('tests'))}
            >
              {locked ? 'Archive test' : 'Delete test'}
            </button>
          </div>
        </>
      )}
      {edit ? <EditPaper paper={p} onClose={() => setEdit(false)} onSaved={(np) => { setData({ paper: np }); setEdit(false); }} /> : null}
    </Page>
  );
}

function EditPaper({ paper, onClose, onSaved }) {
  const exams = useLoad('/admin/exams');
  const [f, setF] = useState({ title: paper.title, description: paper.description, exam: paper.exam, audience: paper.audience || 'exam', minutes: paper.minutes, negative: paper.negative, free: paper.free, startsAt: toLocalInput(paper.startsAt), endsAt: toLocalInput(paper.endsAt) });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const submit = (e) => {
    e.preventDefault();
    const body = { ...f, minutes: Number(f.minutes), negative: Number(f.negative) };
    if (paper.kind === 'live') {
      body.startsAt = f.startsAt ? new Date(f.startsAt).toISOString() : null;
      body.endsAt = f.endsAt ? new Date(f.endsAt).toISOString() : null;
    } else {
      delete body.startsAt;
      delete body.endsAt;
    }
    run(() => api(`/admin/papers/${paper.id}`, { method: 'PATCH', body }), 'Saved').then((r) => r && onSaved(r.paper));
  };
  return (
    <Modal title="Edit test" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Title"><input value={f.title} onChange={set('title')} required /></Field>
        <Field label="Description (shown before starting)"><textarea rows={3} value={f.description} onChange={set('description')} /></Field>
        <Field label="Exam">
          <select value={f.exam} onChange={set('exam')}>
            <option value="">Any exam</option>
            {(exams.data?.exams || []).map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}
          </select>
        </Field>
        <AudienceField exam={f.exam} examName={(exams.data?.exams || []).find((e) => e.key === f.exam)?.name} value={f.audience} onChange={(v) => setF((x) => ({ ...x, audience: v }))} />
        <div className="settings-grid">
          <Field label="Minutes"><input type="number" value={f.minutes} onChange={set('minutes')} /></Field>
          <Field label="Negative marking"><input type="number" step="0.05" value={f.negative} onChange={set('negative')} /></Field>
        </div>
        {paper.kind === 'live' ? (
          <div className="settings-grid">
            <Field label="Opens at"><input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field>
            <Field label="Closes at" hint="Students can start until then."><input type="datetime-local" value={f.endsAt} onChange={set('endsAt')} /></Field>
          </div>
        ) : null}
        <label className="check">
          <input type="checkbox" checked={f.free} onChange={set('free')} /> Free sample: open to free accounts too
        </label>
        <div className="row gap mt">
          <button className="btn primary" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

function Results({ id, paper }) {
  const { data, error, reload } = useLoad(`/admin/papers/${id}/results`, [id]);
  if (!data) return <Loading error={error} onRetry={reload} />;
  if (!data.sat) return <Empty>Nobody has finished this test yet.</Empty>;
  const hardest = [...data.perQuestion].filter((q) => q.answered >= 3).sort((a, b) => a.right / a.answered - b.right / b.answered).slice(0, 5);
  return (
    <div className="grid2">
      <section className="card flush">
        <table className="table click">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Student</th>
              <th className="num">Marks</th>
              <th className="num">Time</th>
            </tr>
          </thead>
          <tbody>
            {data.leaderboard.map((r) => (
              <tr key={r.user} onClick={() => go('students', r.user)}>
                <td>{r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</td>
                <td>
                  <div className="strong">{r.name}</div>
                  <div className="muted small">{r.email} · {r.correct} right, {r.wrong} wrong</div>
                </td>
                <td className="num">{r.marks} / {paper.count}</td>
                <td className="num small">{secs(r.seconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h3>Questions most got wrong</h3>
        <p className="muted small">Worth checking for a wrong answer key or an unclear question.</p>
        {hardest.length === 0 ? <Empty>Needs at least 3 students per question.</Empty> : null}
        <table className="table compact">
          <tbody>
            {hardest.map((q) => (
              <tr key={q.qid}>
                <td>Q{q.n} <span className="mono muted small">{q.qid}</span></td>
                <td className="num">{Math.round((q.right / q.answered) * 100)}% right <span className="muted small">({q.answered} answered)</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Exams() {
  const { data, error, reload } = useLoad('/admin/exams');
  const bank = useLoad('/admin/bank');
  const [list, setList] = useState(null);
  const [run, busy] = useAction();
  // (Braces matter: an effect must return nothing or a cleanup function. Returning `null` while
  // loading made React call null() later and blanked the page.)
  useEffect(() => {
    if (data) setList(data.exams.map((e) => ({ ...e, tags: e.tags.join(', ') })));
  }, [data]);
  const set = (i, k, v) => setList((l) => l.map((e, j) => (j === i ? { ...e, [k]: v } : e)));
  const move = (i, d) =>
    setList((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const next = [...l];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const remove = (i) => {
    const e = list[i];
    const used = [e.students ? `${e.students} student${e.students === 1 ? ' has' : 's have'} chosen it` : '', e.papers ? `${e.papers} test${e.papers === 1 ? ' is' : 's are'} made for it` : '']
      .filter(Boolean)
      .join(' and ');
    const effects = [e.students ? 'those students will have no exam chosen' : '', e.papers ? 'those tests will count as "Any exam"' : ''].filter(Boolean).join(', and ');
    const warn = used ? `\n\n${used}. If you remove it, ${effects}. To hide it from students instead, untick "On".` : '';
    if (list.length === 1) return window.alert('Keep at least one exam.');
    if (window.confirm(`Remove "${e.name}"?${warn}\n\nNothing changes until you press Save exams.`)) setList((l) => l.filter((_, j) => j !== i));
  };
  const save = () => run(() => api('/admin/exams', { method: 'PUT', body: { exams: list } }), 'Exams saved').then((r) => r && reload());

  return (
    <Page title="Exams & question bank" sub="Students pick their exams in the app (at sign-up and in the Tests filter). Each exam's tests use the questions tagged for it. The order here is the order of the exam filter in the app.">
      <div className="toolbar"><Tabs on="exams" /></div>
      {bank.data ? (
        <div className="stats">
          <Stat label="Questions in the bank" value={bank.data.total.toLocaleString('en-IN')} sub="multiple-choice questions from the chapters" />
          {['Easy', 'Moderate', 'Hard'].map((l) => <Stat key={l} label={l} value={(bank.data.levels[l] || 0).toLocaleString('en-IN')} />)}
        </div>
      ) : null}
      {!list ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <section className="card">
          <div className="row between">
            <h3>Exams</h3>
            <button className="btn small" onClick={() => setList((l) => [...l, { key: '', name: 'New exam', tags: '', questions: 50, minutes: 60, active: true, available: 0 }])}>+ Add exam</button>
          </div>
          <table className="table compact">
            <thead>
              <tr>
                <th>Name</th>
                <th>Question tags (comma separated)</th>
                <th style={{ width: 90 }}>Questions</th>
                <th style={{ width: 90 }}>Minutes</th>
                <th style={{ width: 60 }}>On</th>
                <th style={{ width: 90 }} className="num">Questions in bank</th>
                <th style={{ width: 80 }} className="num">Students</th>
                <th style={{ width: 70 }} className="num">Tests</th>
                <th style={{ width: 120 }} />
              </tr>
            </thead>
            <tbody>
              {list.map((e, i) => (
                <tr key={i}>
                  <td><input value={e.name} onChange={(x) => set(i, 'name', x.target.value)} /></td>
                  <td><input value={e.tags} onChange={(x) => set(i, 'tags', x.target.value)} placeholder="ADRE-III-P3, ADRE-III-P4" /></td>
                  <td><input type="number" value={e.questions} onChange={(x) => set(i, 'questions', x.target.value)} /></td>
                  <td><input type="number" value={e.minutes} onChange={(x) => set(i, 'minutes', x.target.value)} /></td>
                  <td><input type="checkbox" checked={e.active !== false} onChange={(x) => set(i, 'active', x.target.checked)} /></td>
                  <td className="num">{e.available ?? '—'}</td>
                  <td className="num">{e.students ?? '—'}</td>
                  <td className="num">{e.papers ?? '—'}</td>
                  <td className="num nowrap">
                    <button type="button" className="btn small" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className="btn small" style={{ marginLeft: 4 }} title="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button type="button" className="btn small danger" style={{ marginLeft: 4 }} title="Remove" onClick={() => remove(i)}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small mt">
            Tags found in the books: {data.tags.map((t) => `${t.tag} (${t.count})`).join(' · ')}
          </p>
          <p className="muted small">Untick “On” to hide an exam from students without losing it. New questions need one of the exam's tags to be used in its tests.</p>
          <button className="btn primary" disabled={busy} onClick={save}>Save exams</button>
        </section>
      )}
      {bank.data ? (
        <section className="card">
          <h3>Questions per subject</h3>
          <table className="table compact">
            <tbody>
              {bank.data.subjects.map((s) => (
                <tr key={s.slug}>
                  <td>{s.name} <span className="muted small">{s.assamese}</span></td>
                  <td className="num">{s.count.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">New chapter questions are added automatically when you import or edit a book. Each question needs its ID line (e.g. <code>*B10-C01-0002 · Topic · Easy · ADRE-III-P3, SSC*</code>).</p>
        </section>
      ) : null}
    </Page>
  );
}
