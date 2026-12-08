const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');

class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Verifies the token AND that its session is still the user's active one.
// If the user has since logged in on another phone, this phone gets SESSION_REPLACED.
// Shared by the REST API and the live chat connection.
async function authenticate(token) {
  if (!token) throw new AuthError('NO_TOKEN', 'Please log in.');
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new AuthError('INVALID_TOKEN', 'Your login has expired. Please log in again.');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.disabled) throw new AuthError('ACCOUNT_DISABLED', 'This account is not active.');
  // Admin panel tokens carry web: true and use the admin's separate browser session.
  const session = payload.web ? user.role === 'admin' && user.webSession : user.activeSession;
  if (!session || session.id !== payload.sid) {
    throw new AuthError(
      'SESSION_REPLACED',
      payload.web
        ? 'You were signed out of the admin panel because it was opened in another browser.'
        : 'You were logged out because this account was signed in on another device.'
    );
  }
  return { user, payload };
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  let user;
  let payload;
  try {
    ({ user, payload } = await authenticate(token));
  } catch (e) {
    if (e instanceof AuthError) return res.status(401).json({ code: e.code, message: e.message });
    return next(e);
  }

  // "Last seen", written at most once a minute per user.
  const now = Date.now();
  if (!payload.web && (!user.lastSeenAt || now - user.lastSeenAt.getTime() > 60 * 1000)) {
    user.lastSeenAt = new Date(now);
    User.updateOne({ _id: user._id }, { $set: { lastSeenAt: user.lastSeenAt } }).catch(() => {});
  }

  req.user = user;
  req.isWeb = Boolean(payload.web);
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ code: 'FORBIDDEN', message: 'Admins only.' });
  next();
}

// Books are free for every account when the admin's "free books" setting is "all" (the default);
// otherwise only the books granted to the student. Unpublished books are refused by the routes.
function canReadBook(user, slug) {
  if (user.role === 'admin' || user.books.includes(slug)) return true;
  return require('../lib/premium').get().freeBooks === 'all';
}

// Published book slugs, cached for a minute (used for "every book is free").
let published = { at: 0, slugs: [] };
async function publishedSlugs() {
  if (Date.now() - published.at > 60 * 1000) {
    const { Book } = require('../models/Book');
    published = { at: Date.now(), slugs: (await Book.find({ published: true }).select('slug').lean()).map((b) => b.slug) };
  }
  return published.slugs;
}
const clearPublished = () => (published = { at: 0, slugs: [] });

// The books this user can open (slugs). Admins see every book.
async function readableBooks(user) {
  const all = await publishedSlugs();
  if (user.role === 'admin' || require('../lib/premium').get().freeBooks === 'all') return all;
  return all.filter((s) => user.books.includes(s));
}

// Mongo filter for the books list.
async function bookFilterFor(user) {
  if (user.role === 'admin') return { published: true };
  return { published: true, slug: { $in: await readableBooks(user) } };
}

module.exports = { authenticate, AuthError, requireAuth, requireAdmin, canReadBook, readableBooks, bookFilterFor, clearPublished };
