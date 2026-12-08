import React, { useEffect, useState } from 'react';
import { api, auth } from '../api';
import { go } from '../nav';
import { ago } from '../format';
import { Badge, Empty, Loading, Page, useAction, useLoad } from '../ui';

// Community chat moderation: read the latest messages, review reports, remove messages, mute students.
export default function Chat({ room = '' }) {
  const [filter, setFilter] = useState('all'); // all | reported | removed | edited
  // room: '' (everything) | 'global' | 'teams' | 'team:<id>' (from the URL: #/chat/<room>)
  const q = [filter === 'all' ? '' : `filter=${filter}`, room ? `room=${encodeURIComponent(room)}` : ''].filter(Boolean).join('&');
  const { data, error, reload, setData } = useLoad(`/admin/chat${q ? `?${q}` : ''}`, [filter, room]);
  const [run, busy] = useAction();
  const [loadingMore, setLoadingMore] = useState(false);

  if (!data) return <Page title="Community chat"><Loading error={error} onRetry={reload} /></Page>;
  const { messages, counts, more } = data;

  const older = async () => {
    setLoadingMore(true);
    try {
      const last = messages[messages.length - 1];
      const d = await api(`/admin/chat?before=${last.id}${q ? `&${q}` : ''}`);
      setData((x) => ({ ...x, messages: [...x.messages, ...d.messages], more: d.more }));
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = (m) =>
    confirm('Remove this message for everyone?') && run(() => api(`/admin/chat/${m.id}`, { method: 'DELETE' }), 'Message removed').then(reload);
  const restore = (m) =>
    confirm('Put this message back in the chat for everyone?') && run(() => api(`/admin/chat/${m.id}/restore`, { method: 'POST' }), 'Message restored').then(reload);
  const removePicture = (m) =>
    confirm(`Remove ${m.name}'s profile picture? They can upload a new one.`) &&
    run(() => api(`/admin/users/${m.user}/avatar`, { method: 'DELETE' }), 'Picture removed').then(reload);
  const keep = (m) => run(() => api(`/admin/chat/${m.id}/keep`, { method: 'POST' }), 'Reports cleared').then(reload);
  const mute = (m) =>
    (m.muted || confirm(`Mute ${m.name}? They can still read the chat but can't post.`)) &&
    run(() => api(`/admin/users/${m.user}/chat-mute`, { method: 'POST', body: { muted: !m.muted } }), m.muted ? 'Unmuted' : 'Muted').then(reload);

  return (
    <Page
      title="Community chat"
      sub={
        <>
          {counts.total.toLocaleString('en-IN')} messages · {counts.reported ? <Badge kind="red">{counts.reported} reported</Badge> : 'no open reports'} ·{' '}
          {counts.removed.toLocaleString('en-IN')} removed
        </>
      }
      actions={<button className="btn" onClick={reload}>Refresh</button>}
    >
      <p className="note">
        Students see this chat live in the app's <b>Chat</b> tab. You can also post and remove messages from your own phone (signed in as admin, your messages show a <b>TEAM</b> badge).
      </p>

      <div className="toolbar">
        <div className="seg">
          <button className={!room ? 'on' : ''} onClick={() => go('chat')}>All rooms</button>
          <button className={room === 'global' ? 'on' : ''} onClick={() => go('chat', 'global')}>Community</button>
          <button className={room === 'teams' || room.startsWith('team:') ? 'on' : ''} onClick={() => go('chat', 'teams')}>
            {room.startsWith('team:') && messages[0]?.roomName ? messages[0].roomName : 'Team chats'}
          </button>
        </div>
        <div className="seg">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>Latest</button>
          <button className={filter === 'reported' ? 'on' : ''} onClick={() => setFilter('reported')}>Reported{counts.reported ? ` (${counts.reported})` : ''}</button>
          <button className={filter === 'removed' ? 'on' : ''} onClick={() => setFilter('removed')}>Removed{counts.removed ? ` (${counts.removed})` : ''}</button>
          <button className={filter === 'edited' ? 'on' : ''} onClick={() => setFilter('edited')}>Edited{counts.edited ? ` (${counts.edited})` : ''}</button>
        </div>
      </div>

      {messages.length === 0 ? (
        <Empty>{filter === 'reported' ? 'No reported messages.' : filter === 'removed' ? 'No removed messages.' : filter === 'edited' ? 'No edited messages.' : 'No messages yet.'}</Empty>
      ) : (
        <div className="card flush">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 190 }}>From</th>
                <th>Message</th>
                <th style={{ width: 110 }}>When</th>
                <th style={{ width: 210 }} />
              </tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={m.id} style={m.deleted ? { background: '#fbf3ef' } : null}>
                  <td>
                    <div className="strong" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {m.avatar ? <AuthImage url={m.avatar} size={32} round /> : null}
                      {m.name}
                      {m.role === 'admin' ? <Badge kind="gold">team</Badge> : null}
                    </div>
                    {m.email ? (
                      <a className="small muted" href={`#/students/${m.user}`} onClick={(e) => (e.preventDefault(), go('students', m.user))}>
                        {m.email}
                      </a>
                    ) : null}
                    {m.muted ? <div><Badge kind="red">muted</Badge></div> : null}
                  </td>
                  <td>
                    {m.room && m.room !== 'global' ? (
                      <a className="badge blue" style={{ marginLeft: 0 }} href={`#/chat/${m.room}`}>⚑ {m.roomName}</a>
                    ) : null}
                    {m.system ? <Badge>app message</Badge> : null}
                    {m.doubt ? <Badge kind="red">doubt</Badge> : null}
                    {m.reports ? <Badge kind="red">⚑ {m.reports} report{m.reports === 1 ? '' : 's'}</Badge> : null}
                    {m.replyTo ? (
                      <div className="small muted" style={{ borderLeft: '3px solid #d4b36a', paddingLeft: 8, margin: '4px 0' }}>
                        ↪ {m.replyTo.name}: {m.replyTo.text || (m.replyTo.image ? '📷 Photo' : '')}
                      </div>
                    ) : null}
                    {m.deleted ? (
                      <Removed m={m} />
                    ) : (
                      <>
                        {m.image ? <AuthImage url={m.image.url} /> : null}
                        {m.question ? (
                          <div className="small" style={{ border: '1px solid #e6dcc8', borderRadius: 8, padding: '6px 10px', margin: '4px 0', background: '#fff' }}>
                            📝 Shared question <span className="mono muted">{m.question.qid}</span>
                            <div className="pre muted">{m.question.q.replace(/\\$/gm, '').replace(/\*\*/g, '').slice(0, 300)}</div>
                          </div>
                        ) : null}
                        <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
                        {m.edits.length ? <EditHistory edits={m.edits} current={m.text} editedAt={m.editedAt} /> : null}
                        {m.reactions.length ? (
                          <div className="small muted" style={{ marginTop: 4 }}>
                            {m.reactions.map((r) => `${r.emoji} ${r.users.length}`).join('  ')}
                          </div>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td className="small nowrap">{ago(m.createdAt)}</td>
                  <td className="nowrap" style={{ textAlign: 'right' }}>
                    {!m.deleted && m.reports ? <button className="btn" disabled={busy} onClick={() => keep(m)}>Keep</button> : null}{' '}
                    {!m.deleted ? <button className="btn danger" disabled={busy} onClick={() => remove(m)}>Remove</button> : null}
                    {m.deleted && m.original ? <button className="btn" disabled={busy} onClick={() => restore(m)}>Restore</button> : null}{' '}
                    {m.role !== 'admin' ? (
                      <button className="btn" disabled={busy} onClick={() => mute(m)}>{m.muted ? 'Unmute' : 'Mute'}</button>
                    ) : null}
                    {m.avatar && m.role !== 'admin' ? (
                      <div style={{ marginTop: 6 }}>
                        <button className="link small" disabled={busy} onClick={() => removePicture(m)}>Remove profile picture</button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more ? (
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button className="btn" onClick={older} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Older messages'}</button>
        </div>
      ) : null}
    </Page>
  );
}

// Every version of an edited message, oldest first, ending with what it says now.
function EditHistory({ edits, current, editedAt }) {
  return (
    <details style={{ marginTop: 6 }}>
      <summary className="small" style={{ cursor: 'pointer', color: '#8a5a12', fontWeight: 700 }}>
        ✎ Edited {edits.length} time{edits.length === 1 ? '' : 's'}
        {editedAt ? <span className="muted" style={{ fontWeight: 400 }}> · last {ago(editedAt)}</span> : null} — show earlier versions
      </summary>
      <ol style={{ margin: '6px 0 0', paddingLeft: 20 }}>
        {edits.map((e, i) => (
          <li key={i} style={{ marginBottom: 6 }}>
            <div className="small muted">{i === 0 ? 'Original' : `Version ${i + 1}`} · written {ago(e.at)}</div>
            <div style={{ whiteSpace: 'pre-wrap', background: '#f7f1e4', borderRadius: 6, padding: '4px 8px' }}>{e.text || <i className="muted">(no text)</i>}</div>
          </li>
        ))}
        <li>
          <div className="small muted">Current · written {ago(editedAt)}</div>
          <div style={{ whiteSpace: 'pre-wrap', padding: '4px 8px' }}>{current || <i className="muted">(no text)</i>}</div>
        </li>
      </ol>
    </details>
  );
}

// A removed message: who removed it and when, then what it said (kept for admins only).
function Removed({ m }) {
  const o = m.original;
  const who = m.deletedBy === 'author' ? 'Deleted by the author' : `Removed by ${o?.by || 'the team'}`;
  return (
    <div>
      <div className="small" style={{ color: '#7a2b1f', fontWeight: 700 }}>
        🚫 {who}
        {o?.at ? <span className="muted" style={{ fontWeight: 400 }}> · {ago(o.at)}</span> : null}
      </div>
      {o ? (
        <div style={{ borderLeft: '3px solid #e2b9ad', paddingLeft: 10, marginTop: 6 }}>
          {o.image ? <AuthImage url={o.image.url} /> : null}
          {o.text ? <div style={{ whiteSpace: 'pre-wrap' }}>{o.text}</div> : null}
          {m.edits.length ? <EditHistory edits={m.edits} current={o.text} editedAt={m.editedAt} /> : null}
          {!o.text && !o.image ? <i className="muted">(empty)</i> : null}
          {o.reactions.length ? (
            <div className="small muted" style={{ marginTop: 4 }}>
              {o.reactions.map((r) => `${r.emoji} ${r.count}`).join('  ')}
            </div>
          ) : null}
          <div className="small muted" style={{ marginTop: 4 }}>Students see “{m.deletedBy === 'admin' ? 'Removed by the team' : 'This message was deleted'}”.</div>
        </div>
      ) : (
        <div className="small muted" style={{ marginTop: 4 }}>Removed before removed messages were saved — content not available.</div>
      )}
    </div>
  );
}

// Chat photos need the admin's token, so they're fetched and shown as a data: URL
// (the panel's security policy allows data: images but not blob: ones).
function AuthImage({ url, size, round }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true;
    fetch(url, { headers: { Authorization: `Bearer ${auth.token}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b) return;
        const reader = new FileReader();
        reader.onload = () => live && setSrc(reader.result);
        reader.readAsDataURL(b);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);
  return src ? (
    <img src={src} alt="" style={size ? { width: size, height: size, borderRadius: round ? '50%' : 6, objectFit: 'cover', flex: 'none' } : { maxWidth: 220, maxHeight: 220, borderRadius: 8, display: 'block', margin: '4px 0', cursor: 'zoom-in' }} onClick={() => window.open().document.write(`<img src="${src}" style="max-width:100%">`)} />
  ) : (
    size ? <span style={{ width: size, height: size, borderRadius: '50%', background: '#ece6da', flex: 'none' }} /> : <div className="small muted">📷 loading photo…</div>
  );
}
