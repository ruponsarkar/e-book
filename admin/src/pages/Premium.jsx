import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { go } from '../nav';
import { ago, date, dateTime } from '../format';
import { Badge, Empty, Field, Loading, Page, Stat, useAction, useLoad } from '../ui';

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// Premium: what it costs, what it unlocks, who has it, and every purchase.
export default function Premium({ tab = 'settings' }) {
  const { data, error, reload } = useLoad('/admin/premium');
  if (!data) return <Page title="Premium"><Loading error={error} onRetry={reload} /></Page>;
  const s = data.summary;
  return (
    <Page title="Premium" sub="Free accounts read every book. Premium unlocks the features you choose below.">
      <div className="stats">
        <Stat label="Premium members" value={s.members} sub={s.expiringWeek ? `${s.expiringWeek} end this week` : 'none ending this week'} onClick={() => go('premium', 'members')} />
        <Stat label="Sales · 30 days" value={rupees(s.revenue30)} sub={`${s.sales30} payment${s.sales30 === 1 ? '' : 's'}`} onClick={() => go('premium', 'purchases')} />
        <Stat label="Sales today" value={s.salesToday} onClick={() => go('premium', 'purchases')} />
        <Stat label="All-time sales" value={rupees(s.revenue)} sub={`${s.sales} payments · before Razorpay fees`} />
      </div>
      {!data.paymentsReady ? (
        <p className="note warn">
          Razorpay keys are not set, so students can't pay in the app yet. Add them under <a href="#/settings">Settings</a>. You can still give Premium to a student from their page.
        </p>
      ) : null}
      {data.promo.active ? (
        <p className="note">
          <b>Premium is free for everyone</b> {data.promo.label ? `until ${data.promo.label}` : 'until you switch the offer off'}. Locks are hidden while the offer runs.
        </p>
      ) : null}
      <div className="toolbar">
        <div className="seg">
          {[
            ['settings', 'Plans & features'],
            ['purchases', 'Purchases'],
            ['members', 'Members'],
          ].map(([k, label]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => go('premium', ...(k === 'settings' ? [] : [k]))}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'purchases' ? <Purchases /> : tab === 'members' ? <Members /> : <SettingsForm data={data} onSaved={reload} />}
    </Page>
  );
}

function SettingsForm({ data, onSaved }) {
  const [f, setF] = useState(() => structuredClone(data.settings));
  const [run, busy] = useAction();
  useEffect(() => setF(structuredClone(data.settings)), [data]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setPlan = (i, k, v) => setF((x) => ({ ...x, plans: x.plans.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));
  const groups = useMemo(() => {
    const g = {};
    for (const ft of data.features) (g[ft.group] ||= []).push(ft);
    return g;
  }, [data.features]);
  const dirty = JSON.stringify(f) !== JSON.stringify(data.settings);

  const save = () =>
    run(
      () =>
        api('/admin/premium', {
          method: 'PUT',
          body: {
            ...f,
            plans: f.plans.map((p) => ({ ...p, days: Number(p.days), price: Number(p.price) })),
          },
        }),
      'Saved. The app picks this up within a minute.'
    ).then((r) => r && onSaved());

  return (
    <div className="settings">
      <section className="card">
        <div className="row between">
          <h3>Plans</h3>
          <button className="btn small" onClick={() => set('plans', [...f.plans, { id: '', name: '6 Months', days: 180, price: 249, badge: '', active: true }])}>
            + Add plan
          </button>
        </div>
        <p className="muted small">Shown in the app's Premium screen, in this order. Buying again adds the days on top of any time left.</p>
        <table className="table compact">
          <thead>
            <tr>
              <th>Name</th>
              <th style={{ width: 100 }}>Days</th>
              <th style={{ width: 120 }}>Price (₹)</th>
              <th style={{ width: 140 }}>Label</th>
              <th style={{ width: 90 }}>Per month</th>
              <th style={{ width: 70 }}>On sale</th>
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {f.plans.map((p, i) => (
              <tr key={i}>
                <td><input value={p.name} onChange={(e) => setPlan(i, 'name', e.target.value)} /></td>
                <td><input type="number" min="1" value={p.days} onChange={(e) => setPlan(i, 'days', e.target.value)} /></td>
                <td><input type="number" min="1" value={p.price} onChange={(e) => setPlan(i, 'price', e.target.value)} /></td>
                <td><input value={p.badge || ''} placeholder="e.g. Popular" onChange={(e) => setPlan(i, 'badge', e.target.value)} /></td>
                <td className="muted small">{p.days > 0 ? rupees(Math.round((p.price / p.days) * 30)) : ''}</td>
                <td><input type="checkbox" checked={p.active !== false} onChange={(e) => setPlan(i, 'active', e.target.checked)} /></td>
                <td>
                  <button className="icon-btn" title="Remove plan" onClick={() => set('plans', f.plans.filter((_, j) => j !== i))}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h3>What needs Premium</h3>
        <p className="muted small">Ticked = Premium members only. Unticked = free for every account. Free accounts see a lock and an "Upgrade" button.</p>
        <div className="settings-grid">
          {Object.entries(groups).map(([group, list]) => (
            <div key={group} className="mt">
              <div className="field-label">{group.toUpperCase()}</div>
              <div className="picker mt">
                {list.map((ft) => (
                  <label key={ft.key} className="check">
                    <input type="checkbox" checked={Boolean(f.features[ft.key])} onChange={(e) => set('features', { ...f.features, [ft.key]: e.target.checked })} />
                    {ft.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="muted small mt">Single mock or live tests can also be made a free sample from the test's own page.</p>
      </section>

      <div className="grid2">
        <section className="card">
          <h3>Premium for everyone (offer)</h3>
          <p className="muted small">Gives every account Premium without paying, until the end of the date below (India time). Leave the date empty to keep it on until you switch it off.</p>
          <label className="check">
            <input type="checkbox" checked={Boolean(f.promoEnabled)} onChange={(e) => set('promoEnabled', e.target.checked)} /> Offer is on
          </label>
          <Field label="Free until">
            <div className="row gap">
              <input type="date" value={f.promoUntil || ''} onChange={(e) => set('promoUntil', e.target.value)} style={{ maxWidth: 200 }} />
              {f.promoUntil ? <button className="link" onClick={() => set('promoUntil', '')}>Clear</button> : null}
            </div>
          </Field>
        </section>
        <section className="card">
          <h3>Accounts</h3>
          <label className="check">
            <input type="checkbox" checked={Boolean(f.signupOpen)} onChange={(e) => set('signupOpen', e.target.checked)} /> Students can create their own account in the app
          </label>
          <Field label="Books for free accounts" hint="'Every published book' means a new book is open to everyone as soon as you publish it.">
            <select value={f.freeBooks} onChange={(e) => set('freeBooks', e.target.value)}>
              <option value="all">Every published book</option>
              <option value="granted">Only books you give them (Students page)</option>
            </select>
          </Field>
        </section>
      </div>

      <section className="card">
        <h3>Teams, challenges and marking</h3>
        <div className="settings-grid">
          <Field label="Members per team"><input type="number" min="2" max="50" value={f.maxTeamMembers} onChange={(e) => set('maxTeamMembers', Number(e.target.value))} /></Field>
          <Field label="Teams a student can be in"><input type="number" min="1" max="10" value={f.maxTeamsPerUser} onChange={(e) => set('maxTeamsPerUser', Number(e.target.value))} /></Field>
          <Field label="Hours to accept a challenge"><input type="number" min="1" max="168" value={f.challengeAcceptHours} onChange={(e) => set('challengeAcceptHours', Number(e.target.value))} /></Field>
          <Field label="Hours to sit an accepted challenge"><input type="number" min="1" max="336" value={f.challengeHours} onChange={(e) => set('challengeHours', Number(e.target.value))} /></Field>
          <Field label="Most questions in a challenge"><input type="number" min="5" max="200" value={f.challengeMaxQuestions} onChange={(e) => set('challengeMaxQuestions', Number(e.target.value))} /></Field>
          <Field label="Negative marking (marks per wrong answer)" hint="Used for challenges and as the default for new mock tests. 0.25 is the usual for ADRE.">
            <input type="number" min="0" max="1" step="0.05" value={f.negativeMark} onChange={(e) => set('negativeMark', Number(e.target.value))} />
          </Field>
        </div>
      </section>

      <div className="row gap">
        <button className="btn primary" disabled={busy || !dirty} onClick={save}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        {dirty ? <button className="btn" onClick={() => setF(structuredClone(data.settings))}>Undo changes</button> : <span className="muted small">All changes saved.</span>}
      </div>
    </div>
  );
}

function Purchases() {
  const [status, setStatus] = useState('paid');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, reload } = useLoad(`/admin/subscriptions?status=${status}${term ? `&q=${encodeURIComponent(term)}` : ''}`, [status, term]);
  return (
    <>
      <div className="toolbar">
        <input className="search" placeholder="Search name, email, phone or payment ID" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {['paid', 'pending', 'failed', 'revoked'].map((s) => (
            <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : data.subscriptions.length === 0 ? (
        <Empty>Nothing here yet.</Empty>
      ) : (
        <div className="card flush">
          <table className="table click">
            <thead>
              <tr>
                <th>Student</th>
                <th>Plan</th>
                <th className="num">Amount</th>
                <th>Premium</th>
                <th>Payment</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {data.subscriptions.map((s) => (
                <tr key={s.id} onClick={() => s.user && go('students', s.user.id)}>
                  <td>
                    <div className="strong">{s.user?.name || 'Deleted account'}</div>
                    <div className="muted small">{s.user?.email}</div>
                  </td>
                  <td>
                    {s.planName}
                    <div className="muted small">{s.days ? `${s.days} days` : ''}</div>
                  </td>
                  <td className="num">{s.via === 'admin' ? <Badge kind="gold">Given</Badge> : rupees(s.amount)}</td>
                  <td className="small">{s.startsAt ? `${date(s.startsAt)} → ${date(s.endsAt)}` : <span className="muted">—</span>}</td>
                  <td className="small">
                    {s.via === 'admin' ? <span className="muted">{s.note || 'By the team'}</span> : s.paymentId ? <span className="mono">{s.paymentId}</span> : <span className="muted">{s.note || 'Not paid'}</span>}
                    {s.method ? <div className="muted">{s.method}</div> : null}
                  </td>
                  <td className="small nowrap">{dateTime(s.paidAt || s.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Members() {
  const { data, error, reload } = useLoad('/admin/premium/members');
  if (!data) return <Loading error={error} onRetry={reload} />;
  if (!data.members.length) return <Empty>No Premium members yet.</Empty>;
  return (
    <div className="card flush">
      <table className="table click">
        <thead>
          <tr>
            <th>Student</th>
            <th>Plan</th>
            <th>Premium until</th>
            <th>Last seen</th>
          </tr>
        </thead>
        <tbody>
          {data.members.map((m) => {
            const days = Math.ceil((new Date(m.until) - Date.now()) / 864e5);
            return (
              <tr key={m.id} onClick={() => go('students', m.id)}>
                <td>
                  <div className="strong">{m.name || m.email}</div>
                  <div className="muted small">{m.email}{m.phone ? ` · ${m.phone}` : ''}</div>
                </td>
                <td>{m.plan || '—'}</td>
                <td>
                  {date(m.until)} <Badge kind={days <= 7 ? 'red' : days <= 30 ? 'gold' : 'green'}>{days} day{days === 1 ? '' : 's'} left</Badge>
                </td>
                <td className="small">{ago(m.lastSeenAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Used on a student's page: their Premium, with give / end buttons.
export function PremiumCard({ user, history = [], onChanged }) {
  const [days, setDays] = useState(30);
  const [note, setNote] = useState('');
  const [run, busy] = useAction();
  const active = user.premiumUntil && new Date(user.premiumUntil) > new Date();
  const give = () =>
    run(() => api(`/admin/users/${user.id}/premium`, { method: 'POST', body: { days: Number(days), note } }), `${days} days of Premium given`).then((r) => {
      if (r) {
        setNote('');
        onChanged();
      }
    });
  const end = () =>
    confirm('End this student’s Premium now? (Money is not refunded automatically.)') &&
    run(() => api(`/admin/users/${user.id}/premium`, { method: 'DELETE' }), 'Premium ended').then((r) => r && onChanged());
  return (
    <section className="card">
      <h3>
        Premium {active ? <Badge kind="gold">Until {date(user.premiumUntil)}</Badge> : <Badge>Free account</Badge>}
      </h3>
      <div className="row gap wrap">
        <input type="number" min="1" max="3660" value={days} onChange={(e) => setDays(e.target.value)} style={{ width: 90 }} />
        <span className="muted">days</span>
        <input placeholder="Note (optional), e.g. paid by UPI" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
        <button className="btn primary" disabled={busy || !(Number(days) > 0)} onClick={give}>
          {active ? 'Add days' : 'Give Premium'}
        </button>
        {active ? <button className="btn danger" disabled={busy} onClick={end}>End now</button> : null}
      </div>
      {history.length ? (
        <table className="table compact mt">
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>
                  {h.planName} {h.via === 'admin' ? <Badge kind="gold">{h.status === 'revoked' ? 'Ended' : 'Given'}</Badge> : h.status !== 'paid' ? <Badge kind="grey">{h.status}</Badge> : null}
                  <div className="muted small">{h.startsAt ? `${date(h.startsAt)} → ${date(h.endsAt)}` : ''}{h.note ? ` · ${h.note}` : ''}</div>
                </td>
                <td className="num small">{h.via === 'razorpay' ? rupees(h.amount) : ''}</td>
                <td className="num muted small nowrap">{date(h.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
