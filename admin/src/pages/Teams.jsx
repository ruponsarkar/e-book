import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { go } from '../nav';
import { ago, date, dateTime } from '../format';
import { Badge, Empty, Loading, Page, Stat, useAction, useLoad } from '../ui';

const CH_BADGE = { pending: 'blue', active: 'red', completed: 'green', declined: 'grey', cancelled: 'grey', expired: 'grey' };

// Teams and challenges: watch over them, close a team, remove a member, cancel a challenge.
export default function Teams({ id }) {
  if (id === 'challenges') return <Challenges />;
  if (id) return <TeamPage id={id} />;
  return <TeamList />;
}

function Tabs({ on }) {
  return (
    <div className="seg">
      <button className={on === 'teams' ? 'on' : ''} onClick={() => go('teams')}>Teams</button>
      <button className={on === 'challenges' ? 'on' : ''} onClick={() => go('teams', 'challenges')}>Challenges</button>
    </div>
  );
}

function TeamList() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, reload } = useLoad(`/admin/teams?status=${status}${term ? `&q=${encodeURIComponent(term)}` : ''}`, [term, status]);
  return (
    <Page title="Teams & challenges" sub="Premium students make study teams, chat in them and challenge each other.">
      <div className="toolbar">
        <Tabs on="teams" />
        <div className="row gap">
          <input className="search" placeholder="Search teams" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg">
            <button className={status === '' ? 'on' : ''} onClick={() => setStatus('')}>Active</button>
            <button className={status === 'disbanded' ? 'on' : ''} onClick={() => setStatus('disbanded')}>Closed</button>
          </div>
        </div>
      </div>
      {data ? (
        <div className="stats">
          <Stat label="Teams" value={data.summary.total} sub={`${data.summary.active} active this week`} />
          <Stat label="Open challenges" value={data.summary.challengesOpen} onClick={() => go('teams', 'challenges')} />
          <Stat label="Challenges played" value={data.summary.challengesDone} onClick={() => go('teams', 'challenges')} />
          <Stat label="Team chats" value={<a href="#/chat/teams">Read</a>} sub="all team messages" />
        </div>
      ) : null}
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : data.teams.length === 0 ? (
        <Empty>No teams yet.</Empty>
      ) : (
        <div className="card flush">
          <table className="table click">
            <thead>
              <tr>
                <th>Team</th>
                <th>Captain</th>
                <th className="num">Members</th>
                <th className="num">W / D / L</th>
                <th className="num">Points</th>
                <th>Last message</th>
              </tr>
            </thead>
            <tbody>
              {data.teams.map((t) => (
                <tr key={t.id} onClick={() => go('teams', t.id)}>
                  <td>
                    <div className="strong">
                      <span className="dot" style={{ background: t.color }} /> {t.name} {t.disbanded ? <Badge>Closed</Badge> : !t.open ? <Badge kind="grey">Invite only</Badge> : null}
                    </div>
                    <div className="muted small">{t.motto || `Created ${date(t.createdAt)}`}</div>
                  </td>
                  <td className="small">{t.captain ? <>{t.captain.name}<div className="muted">{t.captain.email}</div></> : '—'}</td>
                  <td className="num">{t.size}</td>
                  <td className="num">{t.stats.won} / {t.stats.drawn} / {t.stats.lost}</td>
                  <td className="num strong">{t.stats.points}</td>
                  <td className="small">{t.lastMessage ? `${ago(t.lastMessage)} · ${t.messages} msgs` : <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

function TeamPage({ id }) {
  const { data, error, reload } = useLoad(`/admin/teams/${id}`, [id]);
  const [run, busy] = useAction();
  if (!data) return <Page title="Team"><Loading error={error} onRetry={reload} /></Page>;
  const t = data.team;
  return (
    <Page
      title={t.name}
      sub={<>{t.motto || 'No motto'} · created {date(t.createdAt)} · {t.open ? 'anyone can ask to join' : 'invite only'} {t.disbanded ? <Badge kind="red">Closed by {t.disbandedBy}</Badge> : null}</>}
      actions={
        <>
          <button className="btn" onClick={() => go('teams')}>← All teams</button>
          <button className="btn" onClick={() => go('chat', data.room)}>Read team chat</button>
          {!t.disbanded ? (
            <button
              className="btn danger"
              disabled={busy}
              onClick={() => {
                const reason = prompt('Close this team for everyone? Members are told. Reason (optional):');
                if (reason !== null) run(() => api(`/admin/teams/${id}`, { method: 'DELETE', body: { reason } }), 'Team closed').then((r) => r && reload());
              }}
            >
              Close team
            </button>
          ) : null}
        </>
      }
    >
      <div className="stats">
        <Stat label="Played" value={t.stats.played} />
        <Stat label="Won" value={t.stats.won} />
        <Stat label="Lost" value={t.stats.lost} />
        <Stat label="Points" value={t.stats.points} sub="win 3 · draw 1" />
      </div>
      <div className="grid2">
        <section className="card">
          <h3>Members ({t.members.length})</h3>
          <table className="table compact">
            <tbody>
              {t.members.map((m) => (
                <tr key={m.id}>
                  <td>
                    <a href={`#/students/${m.id}`} className="strong">{m.name || m.email}</a> {m.role === 'captain' ? <Badge kind="gold">Captain</Badge> : null}
                    {m.premium ? <Badge kind="blue">Premium</Badge> : <Badge>Free</Badge>}
                    <div className="muted small">{m.email} · joined {date(m.joinedAt)}</div>
                  </td>
                  <td className="num">
                    {!t.disbanded ? (
                      <button className="link danger-text" disabled={busy} onClick={() => confirm(`Remove ${m.name || m.email} from the team?`) && run(() => api(`/admin/teams/${id}/members/${m.id}/remove`, { method: 'POST' }), 'Removed').then(reload)}>
                        Remove
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h3>Invitations & requests</h3>
          {data.requests.length === 0 ? <Empty>None.</Empty> : null}
          <ul className="feed">
            {data.requests.map((r) => (
              <li key={r.id}>
                <span>
                  {r.kind === 'invite' ? `${r.by.name} invited ${r.user.name}` : `${r.user.name} asked to join`}
                  {r.message ? <span className="muted"> · “{r.message}”</span> : null}
                </span>
                <Badge kind={r.status === 'accepted' ? 'green' : r.status === 'pending' ? 'blue' : 'grey'}>{r.status}</Badge>
                <span className="muted small nowrap">{ago(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="card flush">
        <ChallengeTable rows={data.challenges} onChange={reload} />
      </section>
    </Page>
  );
}

function ChallengeTable({ rows, onChange }) {
  const [run, busy] = useAction();
  if (!rows.length) return <Empty>No challenges yet.</Empty>;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Challenge</th>
          <th>Paper</th>
          <th>Status</th>
          <th className="num">Score</th>
          <th>When</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id}>
            <td>
              <a href={`#/teams/${c.from.id}`} className="strong">{c.from.name}</a> <span className="muted">vs</span>{' '}
              {c.to.kind === 'team' ? <a href={`#/teams/${c.to.id}`} className="strong">{c.to.name}</a> : <a href={`#/students/${c.to.id}`} className="strong">{c.to.name}</a>}
              <div className="muted small">{c.to.kind === 'user' ? 'Team vs student' : 'Team vs team'}</div>
            </td>
            <td className="small">
              {c.spec.count} Q · {c.spec.minutes} min
              <div className="muted">{c.spec.mode === 'subjects' ? 'Chosen subjects' : 'Auto'}{c.spec.examName ? ` · ${c.spec.examName}` : ''}</div>
            </td>
            <td>
              <Badge kind={CH_BADGE[c.status]}>{c.status}</Badge>
              {c.cancelledBy === 'admin' ? <div className="muted small">by admin</div> : null}
            </td>
            <td className="num small">
              {c.status === 'completed' ? (
                <>
                  <b>{c.from.score ?? '—'}</b> – <b>{c.to.score ?? '—'}</b>
                  <div className="muted">{c.winner === 'draw' ? 'Draw' : `${c.winner === 'from' ? c.from.name : c.to.name} won`}</div>
                </>
              ) : c.status === 'active' ? (
                <span className="muted">{c.from.sat}/{c.from.players} · {c.to.sat}/{c.to.players} sat</span>
              ) : (
                '—'
              )}
            </td>
            <td className="small nowrap">{dateTime(c.createdAt)}</td>
            <td className="num">
              {['pending', 'active'].includes(c.status) ? (
                <button className="link danger-text" disabled={busy} onClick={() => confirm('Cancel this challenge? Both sides are told.') && run(() => api(`/admin/challenges/${c.id}/cancel`, { method: 'POST' }), 'Cancelled').then(onChange)}>
                  Cancel
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Challenges() {
  const [status, setStatus] = useState('');
  const { data, error, reload } = useLoad(`/admin/challenges${status ? `?status=${status}` : ''}`, [status]);
  return (
    <Page title="Teams & challenges" sub="Each side's score is the average marks of its members who sat the paper.">
      <div className="toolbar">
        <Tabs on="challenges" />
        <div className="seg">
          {[['', 'All'], ['pending', 'Waiting'], ['active', 'Playing'], ['completed', 'Finished']].map(([k, l]) => (
            <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>
          ))}
        </div>
      </div>
      {!data ? <Loading error={error} onRetry={reload} /> : <section className="card flush"><ChallengeTable rows={data.challenges} onChange={reload} /></section>}
    </Page>
  );
}
