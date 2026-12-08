import React, { useEffect, useState } from 'react';
import { api, auth, setSignedOutHandler } from './api';
import { ToastProvider } from './ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Student from './pages/Student';
import Books from './pages/Books';
import Book from './pages/Book';
import SectionEditor from './pages/SectionEditor';
import Queries from './pages/Queries';
import Activity from './pages/Activity';
import Notifications from './pages/Notifications';
import Registrations from './pages/Registrations';
import Settings from './pages/Settings';
import Chat from './pages/Chat';
import Premium from './pages/Premium';
import Tests from './pages/Tests';
import Teams from './pages/Teams';

// Hash routes: #/students/abc → ['students', 'abc']
function useRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

const NAV = [
  ['', 'Dashboard', '◧'],
  ['students', 'Students', '◎'],
  ['premium', 'Premium', '★'],
  ['books', 'Books & questions', '▤'],
  ['tests', 'Mock & live tests', '✎'],
  ['teams', 'Teams & challenges', '⚑'],
  ['chat', 'Community chat', '☺'],
  ['queries', 'Queries', '✉'],
  ['registrations', 'Web registrations', '₹'],
  ['activity', 'Activity', '◷'],
  ['notifications', 'Notifications', '◔'],
  ['settings', 'Settings', '⚙'],
];

function Shell({ me, onLogout }) {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const [openQueries, setOpenQueries] = useState(0);
  const [todo, setTodo] = useState(0);
  const [section, id, sub, key] = route;

  useEffect(() => {
    api('/admin/queries?status=open')
      .then((d) => setOpenQueries(d.counts.open || 0))
      .catch(() => {});
    api('/admin/registrations?status=todo')
      .then((d) => setTodo(d.summary.todo || 0))
      .catch(() => {});
  }, [section]);

  let page;
  switch (section) {
    case 'students':
      page = id ? <Student id={id} /> : <Students />;
      break;
    case 'books':
      if (id && sub === 'sections' && key) page = <SectionEditor slug={id} sectionKey={key} />;
      else if (id && sub === 'new') page = <SectionEditor slug={id} />;
      else page = id ? <Book slug={id} /> : <Books />;
      break;
    case 'registrations':
      page = <Registrations />;
      break;
    case 'settings':
      page = <Settings />;
      break;
    case 'queries':
      page = <Queries selected={id} />;
      break;
    case 'chat':
      page = <Chat room={id} />;
      break;
    case 'premium':
      page = <Premium tab={id || 'settings'} />;
      break;
    case 'tests':
      page = <Tests id={id} />;
      break;
    case 'teams':
      page = <Teams id={id} />;
      break;
    case 'activity':
      page = <Activity />;
      break;
    case 'notifications':
      page = <Notifications />;
      break;
    default:
      page = <Dashboard />;
  }

  return (
    <div className="shell">
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="brand">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
          <div>
            <div className="brand-name">ExamBook</div>
            <div className="brand-sub">Admin</div>
          </div>
        </div>
        <nav>
          {NAV.map(([path, label, icon]) => (
            <a
              key={path}
              href={`#/${path}`}
              className={(section || '') === path ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <span className="nav-icon" aria-hidden>
                {icon}
              </span>
              {label}
              {path === 'queries' && openQueries ? <span className="nav-count">{openQueries}</span> : null}
              {path === 'registrations' && todo ? <span className="nav-count">{todo}</span> : null}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <div className="muted small ellipsis">{me.email}</div>
          <button className="link" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>
      {open ? <div className="side-scrim" onClick={() => setOpen(false)} /> : null}
      <main className="main">
        <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Menu">
          ☰
        </button>
        {page}
      </main>
    </div>
  );
}

export default function App() {
  const [me, setMe] = useState(null);
  const [checking, setChecking] = useState(Boolean(auth.token));
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setSignedOutHandler((message) => {
      setMe(null);
      setNotice(message || 'Please sign in again.');
    });
    if (!auth.token) return;
    api('/auth/me')
      .then((d) => setMe(d.user))
      .catch(() => auth.set(null))
      .finally(() => setChecking(false));
  }, []);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    auth.set(null);
    setMe(null);
  };

  return (
    <ToastProvider>
      {checking ? (
        <div className="center-screen">
          <div className="spinner" />
        </div>
      ) : me ? (
        <Shell me={me} onLogout={logout} />
      ) : (
        <Login
          notice={notice}
          onDone={(user) => {
            setNotice('');
            setMe(user);
          }}
        />
      )}
    </ToastProvider>
  );
}
