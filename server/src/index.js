const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const config = require('./config');

const app = express();
app.set('trust proxy', 1); // needed for correct rate limiting behind Nginx/Render/Railway
app.use(
  helmet({
    // The server may be reached over plain http (by IP); don't force the admin panel's files onto https.
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  })
);
app.use(cors()); // the mobile app does not send an Origin; tighten this if you add a web admin panel
// Razorpay webhooks are signed over the exact bytes, so this one route reads the raw body.
const publicRoutes = require('./routes/public');
app.post('/public/razorpay-webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res, next) =>
  publicRoutes.webhook(req, res).catch(next)
);
// Community chat (mounted before the 1 MB JSON limit: its photo upload route allows bigger bodies).
app.use('/chat', require('./routes/chat'));
app.use('/avatars', express.json({ limit: '300kb' }), require('./routes/avatars').router);
app.use(express.json({ limit: '1mb' }));

// Health check: is the API up and can it reach MongoDB? Safe to call without logging in.
const { version } = require('../package.json');
const started = Date.now();
const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

app.get('/api', (req, res) => res.json({ name: 'E-book API', version, health: '/health', adminPanel: '/panel/' }));

app.get('/health', async (req, res) => {
  const t0 = Date.now();
  let db = DB_STATES[mongoose.connection.readyState] || 'unknown';
  let dbPingMs = null;
  try {
    await mongoose.connection.db.admin().ping();
    dbPingMs = Date.now() - t0;
  } catch {
    db = db === 'connected' ? 'not responding' : db;
  }
  const ok = dbPingMs != null;
  res.status(ok ? 200 : 503).json({
    ok,
    version,
    uptimeSeconds: Math.round((Date.now() - started) / 1000),
    time: new Date().toISOString(),
    database: { status: ok ? 'connected' : db, pingMs: dbPingMs },
    offlineDays: config.offlineDays,
  });
});
app.use('/auth', require('./routes/auth'));
app.use('/books', require('./routes/books'));
app.use('/admin', require('./routes/admin'));
app.use('/progress', require('./routes/progress'));
app.use('/activity', require('./routes/activity'));
app.use('/queries', require('./routes/queries'));
app.use('/notifications', require('./routes/notifications'));
app.use('/public', publicRoutes.router);
app.use('/papers', require('./routes/papers'));
app.use('/teams', require('./routes/teams').router);
app.use('/challenges', require('./routes/challenges'));
app.use('/premium', require('./routes/premium'));
app.use('/pay', require('./routes/pay'));

// Public website (landing page, policy pages) at /.
app.use(require('./landing').landing());

// Admin panel (built from ../admin with `npm run build` there), at /panel.
const panel = path.join(__dirname, '../../admin/dist');
if (fs.existsSync(panel)) {
  app.use('/panel', express.static(panel, { index: 'index.html', maxAge: '1h' }));
} else {
  app.get('/panel', (req, res) => res.status(404).send('Admin panel not built. Run: cd admin && npm install && npm run build'));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' });
});

mongoose
  .connect(config.mongoUri)
  .then(async () => {
    await require('./lib/settings').load();
    await require('./lib/premium').load();
    await require('./lib/exams').load();
    const ids = await require('./models/User').backfillCodes();
    if (ids) console.log(`Gave Student IDs to ${ids} accounts`);
    // Messages from before team chats existed belong to the community chat.
    await require('./models/ChatMessage').updateMany({ room: { $exists: false } }, { $set: { room: 'global' } });
    require('./lib/bank').get().catch((e) => console.error('Question bank:', e.message)); // warm up
    // Every minute: submit tests whose time ran out, expire and settle challenges.
    const sweep = async () => {
      await require('./lib/papers').sweep().catch((e) => console.error('sweep papers:', e.message));
      await require('./lib/challenges').sweep().catch((e) => console.error('sweep challenges:', e.message));
    };
    setInterval(sweep, 60 * 1000).unref();
    setTimeout(sweep, 5000).unref();
    const server = require('http').createServer(app);
    require('./lib/chat').attach(server); // live chat (Socket.IO) on the same port
    server.listen(config.port, () => console.log(`E-book API listening on port ${config.port}`));
  })
  .catch((err) => {
    console.error('Could not connect to MongoDB:', err.message);
    process.exit(1);
  });
