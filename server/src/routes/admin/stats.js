const User = require('../../models/User');
const Query = require('../../models/Query');
const TestAttempt = require('../../models/TestAttempt');
const { Activity } = require('../../models/Activity');
const config = require('../../config');
const { startOfToday, daysAgo } = require('../../lib/time');
const { describeEvents } = require('./activity');
const Registration = require('../../models/Registration');

module.exports = (router) => {
  // Dashboard numbers.
  router.get('/stats', async (req, res) => {
    const today = startOfToday();
    const weekAgo = daysAgo(6);
    const from = daysAgo(13);
    const students = { role: 'student' };

    const [regTodo, regToday, revenue] = await Promise.all([
      Registration.countDocuments({ status: 'paid', fulfilled: false }),
      Registration.countDocuments({ status: 'paid', paidAt: { $gte: today } }),
      Registration.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: null, sum: { $sum: '$amount' }, n: { $sum: 1 } } }]),
    ]);
    const [total, disabled, activeToday, activeWeek, openQueries, testsToday, timeToday, daily, recent] = await Promise.all([
      User.countDocuments(students),
      User.countDocuments({ ...students, disabled: true }),
      User.countDocuments({ ...students, lastSeenAt: { $gte: today } }),
      User.countDocuments({ ...students, lastSeenAt: { $gte: weekAgo } }),
      Query.countDocuments({ status: 'open' }),
      TestAttempt.countDocuments({ status: 'submitted', submittedAt: { $gte: today } }),
      Activity.aggregate([
        { $match: { type: 'session', at: { $gte: today } } },
        { $group: { _id: null, sec: { $sum: '$durationSec' } } },
      ]),
      Activity.aggregate([
        { $match: { type: { $in: ['session', 'login'] }, at: { $gte: from } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: config.adminTz } },
            users: { $addToSet: '$userId' },
            sec: { $sum: '$durationSec' },
          },
        },
        { $project: { day: '$_id', _id: 0, users: { $size: '$users' }, minutes: { $round: [{ $divide: ['$sec', 60] }, 0] } } },
        { $sort: { day: 1 } },
      ]),
      Activity.find().sort({ at: -1 }).limit(12).lean(),
    ]);

    const Subscription = require('../../models/Subscription');
    const { PaperAttempt } = require('../../models/Paper');
    const { Team } = require('../../models/Team');
    const Challenge = require('../../models/Challenge');
    const [premiumMembers, signupsToday, signupsWeek, salesToday, revenue30, mocksToday, teams, challengesOpen] = await Promise.all([
      User.countDocuments({ ...students, premiumUntil: { $gt: new Date() } }),
      User.countDocuments({ ...students, createdAt: { $gte: today } }),
      User.countDocuments({ ...students, createdAt: { $gte: weekAgo } }),
      Subscription.countDocuments({ status: 'paid', via: 'razorpay', paidAt: { $gte: today } }),
      Subscription.aggregate([{ $match: { status: 'paid', via: 'razorpay', paidAt: { $gte: daysAgo(29) } } }, { $group: { _id: null, sum: { $sum: '$amount' } } }]),
      PaperAttempt.countDocuments({ status: 'submitted', submittedAt: { $gte: today } }),
      Team.countDocuments({ disbanded: false }),
      Challenge.countDocuments({ status: { $in: ['pending', 'active'] } }),
    ]);
    res.json({
      premium: { members: premiumMembers, salesToday, revenue30: (revenue30[0]?.sum || 0) / 100 },
      signups: { today: signupsToday, week: signupsWeek },
      mocksToday,
      teams,
      challengesOpen,
      students: { total, disabled, activeToday, activeWeek },
      openQueries,
      testsToday,
      minutesToday: Math.round((timeToday[0]?.sec || 0) / 60),
      daily: fillDays(daily, 14),
      recent: await describeEvents(recent),
      timeZone: config.adminTz,
      registrations: { todo: regTodo, paidToday: regToday, paid: revenue[0]?.n || 0, revenue: (revenue[0]?.sum || 0) / 100 },
    });
  });
};

// One row per day, including days with no activity.
function fillDays(rows, n) {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out = [];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.adminTz, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let i = n - 1; i >= 0; i--) {
    const day = fmt.format(new Date(Date.now() - i * 24 * 60 * 60 * 1000));
    out.push(byDay.get(day) || { day, users: 0, minutes: 0 });
  }
  return out;
}
