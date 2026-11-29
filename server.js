const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ROOT = __dirname;
let PORT = Number(process.env.PORT || 0);
const DB_FILE = path.join(ROOT, 'data.json');
let ADMIN_EMAIL = '';
let ADMIN_PASSWORD = '';
let ADMIN_PASSWORD_HASH = '';
const sessions = new Map();

function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function passwordHash(value) { const salt = crypto.randomBytes(16).toString('hex'); return `scrypt$${salt}$${crypto.scryptSync(value, salt, 64).toString('hex')}`; }
function verifyPassword(value, stored) { if (String(stored || '').startsWith('scrypt$')) { const [, salt, digest] = String(stored).split('$'); const actual = crypto.scryptSync(value, salt, 64); return crypto.timingSafeEqual(actual, Buffer.from(digest, 'hex')); } return stored === hash(value); }
function loadDb() {
  try {
    const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    db.users ||= [];
    db.bookings ||= [];
    db.messages ||= [];
    db.notifications ||= [];
    db.activities ||= [];
    db.slots = Array.isArray(db.slots) ? db.slots.map((slot, index) => ({ id: slot.id || `slot-${index}`, date: slot.date || '', day: slot.day || 'Monday', time: slot.time, duration: Math.max(15, Number(slot.duration || 60)), label: slot.label, boys: Number(slot.boys ?? slot.capacity ?? 0), girls: Number(slot.girls ?? slot.capacity ?? 0) })) : [];
    if (!db.users.some(user => user.role === 'admin' && user.email === ADMIN_EMAIL)) {
      db.users.unshift({ id: `admin-${hash(ADMIN_EMAIL).slice(0, 10)}`, name: 'Gym Owner', email: ADMIN_EMAIL, password: ADMIN_PASSWORD_HASH || passwordHash(ADMIN_PASSWORD), role: 'admin', bio: 'FORGE MANIT owner' });
    }
    return db;
  } catch {
    return { users: [{ id: `admin-${hash(ADMIN_EMAIL).slice(0, 10)}`, name: 'Gym Owner', email: ADMIN_EMAIL, password: ADMIN_PASSWORD_HASH || passwordHash(ADMIN_PASSWORD), role: 'admin', bio: 'FORGE MANIT owner' }], bookings: [], messages: [], activities: [], notifications: [], slots: [] };
  }
}
let db;
function saveDb() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
function safeUser(user) { return { id: user.id, name: user.name, email: user.email, role: user.role, gender: user.gender || '', bio: user.bio || '', branch: user.branch || '', year: user.year || '', avatar: user.avatar || '' }; }
function send(res, status, payload) { res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(payload)); }
function readBody(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', chunk => raw += chunk); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('Invalid JSON')); } }); }); }
function authUser(req) { return sessions.get((req.headers.authorization || '').replace('Bearer ', '')); }
function ownerOnly(user) { return user?.role === 'admin' && user.email === ADMIN_EMAIL; }
function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00`)); }
function scheduleFromTime(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})(?:\s*([AP]M))?$/i); if (!match) return null;
  let hour = Number(match[1]); const minute = Number(match[2]); const meridiem = match[3]?.toUpperCase();
  if (minute > 59) return null; if (meridiem) { if (hour < 1 || hour > 12) return null; hour = hour % 12 + (meridiem === 'PM' ? 12 : 0); } else if (hour > 23) return null;
  if (hour < 6 || hour > 22 || (hour === 22 && minute > 0)) return null;
  const now = new Date(); const scheduled = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0); if (scheduled.getTime() <= now.getTime() + 30 * 60 * 1000) scheduled.setDate(scheduled.getDate() + 1);
  const date = `${scheduled.getFullYear()}-${String(scheduled.getMonth() + 1).padStart(2, '0')}-${String(scheduled.getDate()).padStart(2, '0')}`;
  return { date, day: scheduled.toLocaleDateString('en-US', { weekday: 'long' }), time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
}
function standings() {
  return db.users.filter(user => user.role === 'member').map(user => ({ name: user.name, id: user.id, sessions: db.bookings.filter(item => item.userId === user.id && item.status !== 'cancelled').length })).sort((a, b) => b.sessions - a.sessions);
}
function profileStats(userId) {
  const activities = db.activities.filter(item => item.userId === userId);
  return { loggedSessions: activities.length, totalMinutes: activities.reduce((sum, item) => sum + Number(item.duration || 0), 0), totalCalories: activities.reduce((sum, item) => sum + Number(item.calories || 0), 0), topAchievement: activities.filter(item => item.achievement).sort((a, b) => (Number(b.calories || 0) + Number(b.duration || 0)) - (Number(a.calories || 0) + Number(a.duration || 0)))[0]?.achievement || 'No achievement logged yet' };
}

function bookingEndTime(booking) {
  const slot = db.slots.find(item => item.id === booking.slotId);
  const match = String(booking.time || '').match(/^(\d{1,2}):(\d{2})(?:\s*([AP]M))?$/i);
  if (!match || !validDate(booking.date)) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (meridiem === 'PM' ? 12 : 0);
  }
  const [year, month, day] = booking.date.split('-').map(Number);
  const end = new Date(year, month - 1, day, hour, minute);
  end.setMinutes(end.getMinutes() + Number(booking.duration || slot?.duration || 60));
  return Number.isNaN(end.getTime()) ? null : end;
}

function queueNotification(user, booking, type, message) {
  if (!user?.phone || user.smsNotifications === false) return null;
  const existing = db.notifications.find(item => item.bookingId === booking.id && item.type === type);
  if (existing) return existing;

  const notification = {
    id: `notification-${crypto.randomUUID()}`,
    type,
    bookingId: booking.id,
    userId: user.id,
    phone: user.phone,
    message,
    channels: ['sms'],
    status: process.env.FORGE_NOTIFICATION_WEBHOOK ? 'queued' : 'provider-not-configured',
    createdAt: new Date().toISOString()
  };
  db.notifications.push(notification);
  saveDb();

  if (process.env.FORGE_NOTIFICATION_WEBHOOK) {
    void (async () => {
      try {
        const response = await fetch(process.env.FORGE_NOTIFICATION_WEBHOOK, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(notification),
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error(`Notification provider returned HTTP ${response.status}.`);
        notification.status = 'accepted-by-provider';
        notification.providerAcceptedAt = new Date().toISOString();
      } catch (error) {
        notification.status = 'delivery-failed';
        notification.error = error.message;
        console.error(`SMS notification ${notification.id} failed: ${error.message}`);
      }
      saveDb();
    })();
  }
  return notification;
}

function notifyCompletedBookings() {
  const now = new Date();
  for (const booking of db.bookings) {
    if (booking.status === 'cancelled') continue;
    const end = bookingEndTime(booking);
    if (!end || end > now || now.getTime() - end.getTime() > 24 * 60 * 60 * 1000) continue;
    const user = db.users.find(item => item.id === booking.userId);
    const time = booking.time;
    queueNotification(user, booking, 'session-ended', `FORGE MANIT: Your gym session on ${booking.date} at ${time} has ended. Great work!`);
  }
}

async function api(req, res) {
  try {
    if (req.method === 'GET' && req.url === '/api/health') return send(res, 200, { ok: true, service: 'forge-manit' });
    if (req.method === 'POST' && req.url === '/api/auth/signup') {
      const input = await readBody(req);
      const email = String(input.email || '').toLowerCase();
      if (!input.name || !email || !input.password) return send(res, 400, { error: 'Name, email and password are required.' });
      if (String(input.name).trim().length < 2) return send(res, 400, { error: 'Please enter your full name.' });
      if (String(input.password).length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });
      if (!email.endsWith('@stu.manit.ac.in')) return send(res, 400, { error: 'Please use your @stu.manit.ac.in student email.' });
      const gender = input.gender === 'girls' ? 'girls' : input.gender === 'boys' ? 'boys' : '';
      if (!gender) return send(res, 400, { error: 'Choose Boys or Girls before creating your account.' });
      if (db.users.some(user => user.email === email)) return send(res, 409, { error: 'An account with that email already exists.' });
      const phone = String(input.phone || '').replace(/[\s()-]/g, '');
      if (!/^\+?[1-9]\d{9,14}$/.test(phone)) return send(res, 400, { error: 'Enter a valid phone number with country code if needed.' });
      const user = { id: `user-${Date.now()}`, name: String(input.name).trim(), email, phone, smsNotifications: true, trainingGoal: '', password: passwordHash(input.password), role: 'member', gender, bio: '', branch: '', year: '', avatar: '' };
      db.users.push(user); saveDb();
      const token = crypto.randomUUID(); sessions.set(token, user);
      return send(res, 201, { token, user: safeUser(user) });
    }
    if (req.method === 'POST' && req.url === '/api/auth/signin') {
      const input = await readBody(req); const email = String(input.email || '').toLowerCase();
      const user = db.users.find(item => item.email === email);
      if (!user || !verifyPassword(input.password || '', user.password)) return send(res, 401, { error: 'Email or password is incorrect.' });
      if (input.role === 'admin' && !ownerOnly(user)) return send(res, 403, { error: 'Admin access is restricted to the gym owner.' });
      if (input.role === 'member' && user.role === 'admin') return send(res, 403, { error: 'Choose Admin to use the owner account.' });
      const token = crypto.randomUUID(); sessions.set(token, user); return send(res, 200, { token, user: safeUser(user) });
    }

    const user = authUser(req);
    if (req.url === '/api/dashboard' && req.method === 'GET') {
      const ownBookings = user ? db.bookings.filter(item => item.userId === user.id) : [];
      const memberSlots = user?.role === 'member' && user.gender ? db.slots.map(slot => ({ id: slot.id, date: slot.date, day: slot.day, time: slot.time, duration: slot.duration, label: slot.label, category: user.gender, capacity: slot[user.gender], remaining: slot[user.gender] })) : db.slots.map(slot => ({ ...slot, capacity: slot.boys + slot.girls }));
      const dashboardUser = user ? { ...safeUser(user), ...(user.role === 'member' ? { phone: user.phone || '', smsNotifications: user.smsNotifications !== false, trainingGoal: user.trainingGoal || '' } : {}) } : null;
      return send(res, 200, { user: dashboardUser, bookings: ownBookings, activities: user ? db.activities.filter(item => item.userId === user.id) : [], messages: db.messages.filter(item => item.studentId === 'all' || item.studentId === user?.id), slots: memberSlots, standings: standings(), stats: { sessions: db.bookings.filter(item => item.userId === user?.id && item.status !== 'cancelled').length, members: db.users.filter(item => item.role === 'member').length, activeToday: ownBookings.filter(item => item.status !== 'cancelled' && item.date === new Date().toISOString().slice(0, 10)).length, ...(user ? profileStats(user.id) : {}) } });
    }
    if (req.url.startsWith('/api/profile/') && req.method === 'GET') {
      const profileId = decodeURIComponent(req.url.slice('/api/profile/'.length));
      const profile = db.users.find(item => item.id === profileId && item.role === 'member');
      if (!profile) return send(res, 404, { error: 'Profile not found.' });
      return send(res, 200, { user: safeUser(profile), stats: { sessions: db.bookings.filter(item => item.userId === profile.id && item.status !== 'cancelled').length, ...profileStats(profile.id) }, activities: db.activities.filter(item => item.userId === profile.id).map(item => ({ id: item.id, date: item.date, exercise: item.exercise, duration: item.duration, calories: item.calories, notes: item.notes, achievement: item.achievement })) });
    }
    if (req.url === '/api/profile' && req.method === 'PATCH') {
      if (!user) return send(res, 401, { error: 'Please sign in first.' });
      const input = await readBody(req);
      if (input.name !== undefined && String(input.name).trim().length < 2) return send(res, 400, { error: 'Name must be at least 2 characters.' });
      const updates = { name: input.name !== undefined ? String(input.name).trim() : user.name, bio: input.bio !== undefined ? String(input.bio).trim().slice(0, 140) : user.bio, branch: input.branch !== undefined ? String(input.branch).trim().slice(0, 80) : user.branch, year: input.year !== undefined ? String(input.year).trim().slice(0, 40) : user.year, avatar: input.avatar ?? user.avatar };
      if (input.phone !== undefined) {
        const phone = String(input.phone).replace(/[\s()-]/g, '');
        if (!/^\+?[1-9]\d{9,14}$/.test(phone)) return send(res, 400, { error: 'Enter a valid phone number with country code if needed.' });
        updates.phone = phone;
      }
      if (input.smsNotifications !== undefined) {
        if (typeof input.smsNotifications !== 'boolean') return send(res, 400, { error: 'SMS notification preference must be enabled or disabled.' });
        updates.smsNotifications = input.smsNotifications;
      }
      if (input.trainingGoal !== undefined) updates.trainingGoal = String(input.trainingGoal).trim().slice(0, 80);
      Object.assign(user, updates); saveDb();
      return send(res, 200, { user: { ...safeUser(user), phone: user.phone || '', smsNotifications: user.smsNotifications !== false, trainingGoal: user.trainingGoal || '' } });
    }
    if (req.url === '/api/bookings' && req.method === 'POST') {
      if (!user) return send(res, 401, { error: 'Please sign in first.' });
      if (user.role !== 'member') return send(res, 403, { error: 'Only student members can book gym sessions.' });
      if (!user.gender) return send(res, 409, { error: 'Your account has no registered category. Please create a new student account with Boys or Girls selected.' });
      const input = await readBody(req); const slot = db.slots.find(item => item.id === input.slotId) || db.slots.find(item => item.time === input.time && item.date === input.date);
      const gender = user.gender;
      if (db.bookings.some(item => item.userId === user.id && item.date === input.date && item.status !== 'cancelled')) return send(res, 409, { error: 'You can book only one gym appointment per day.' });
      if (!validDate(input.date) || !slot || (slot.date && slot.date !== input.date) || slot[gender] < 1) return send(res, 409, { error: 'Choose a valid available date and slot.' });
      if (input.date < new Date().toISOString().slice(0, 10)) return send(res, 409, { error: 'You cannot book a date in the past.' });
      const booking = { id: `booking-${crypto.randomUUID()}`, userId: user.id, slotId: slot.id, gender, date: input.date, day: slot.day, time: slot.time, duration: slot.duration, label: slot.label, status: 'booked', createdAt: new Date().toISOString() };
      slot[gender] -= 1; db.bookings.push(booking); saveDb();
      const sessionLabel = booking.label && !/^\d+$/.test(String(booking.label).trim()) ? ` (${booking.label})` : '';
      const notification = queueNotification(user, booking, 'booking-confirmed', `FORGE MANIT booking confirmed: ${booking.date} at ${booking.time}${sessionLabel}. Duration: ${booking.duration} minutes.`);
      return send(res, 201, { booking, notification: { phone: user.phone || '', status: notification?.status || (!user.phone ? 'phone-not-set' : 'sms-notifications-disabled') } });
    }
    if (req.url === '/api/activities' && req.method === 'POST') {
      if (!user || user.role !== 'member') return send(res, 401, { error: 'Please sign in as a member first.' });
      const input = await readBody(req);
      const booking = db.bookings.find(item => item.id === input.bookingId && item.userId === user.id && item.status !== 'cancelled');
      if (!booking) return send(res, 404, { error: 'Book a session before logging a workout.' });
      if (db.activities.some(item => item.bookingId === booking.id)) return send(res, 409, { error: 'This session has already been logged.' });
      const duration = Math.max(0, Math.min(600, Number(input.duration || 0))); const calories = Math.max(0, Math.min(10000, Number(input.calories || 0)));
      if (!duration && !String(input.exercise || '').trim() && !String(input.notes || '').trim()) return send(res, 400, { error: 'Add at least a workout, duration, or note.' });
      const activity = { id: `activity-${Date.now()}`, bookingId: booking.id, userId: user.id, date: booking.date, exercise: String(input.exercise || '').trim().slice(0, 120), duration, calories, notes: String(input.notes || '').trim().slice(0, 500), achievement: String(input.achievement || '').trim().slice(0, 160), createdAt: new Date().toISOString() };
      db.activities.push(activity); saveDb(); return send(res, 201, { activity, stats: profileStats(user.id) });
    }
    if (req.url === '/api/admin/overview' && req.method === 'GET') {
      if (!ownerOnly(user)) return send(res, 403, { error: 'Owner access required.' });
      return send(res, 200, { students: db.users.filter(item => item.role === 'member').map(item => ({ ...safeUser(item), phone: item.phone || '' })), bookings: db.bookings.map(item => ({ ...item, student: db.users.find(person => person.id === item.userId)?.name || 'Unknown student' })), activities: db.activities.map(item => ({ ...item, student: db.users.find(person => person.id === item.userId)?.name || 'Unknown student' })), notifications: db.notifications, slots: db.slots, messages: db.messages, standings: standings() });
    }
    if (req.url === '/api/admin/slots' && (req.method === 'POST' || req.method === 'PATCH')) {
      if (!ownerOnly(user)) return send(res, 403, { error: 'Owner access required.' });
      const input = await readBody(req);
      if (req.method === 'POST') {
        if (!input.time || !input.label) return send(res, 400, { error: 'Time and session name are required.' });
        const schedule = scheduleFromTime(input.time); if (!schedule) return send(res, 400, { error: 'Choose a time between 06:00 AM and 10:00 PM, at least 30 minutes from now.' });
        const duration = Math.max(15, Math.min(240, Number(input.duration || 60)));
        const slot = { id: `slot-${Date.now()}`, date: schedule.date, day: schedule.day, time: schedule.time, duration, label: String(input.label).trim().slice(0, 80), boys: Math.max(0, Number(input.boys || 0)), girls: Math.max(0, Number(input.girls || 0)) };
        db.slots.push(slot); saveDb(); return send(res, 201, { slot });
      }
      const slot = db.slots.find(item => item.id === input.id); if (!slot) return send(res, 404, { error: 'Slot not found.' });
      const previous = { date: slot.date, time: slot.time, duration: slot.duration, label: slot.label };
      const schedule = input.time ? scheduleFromTime(input.time) : { date: slot.date, day: slot.day, time: slot.time }; if (!schedule) return send(res, 400, { error: 'Choose a time between 06:00 AM and 10:00 PM, at least 30 minutes from now.' });
      const duration = Math.max(15, Math.min(240, Number(input.duration ?? slot.duration ?? 60)));
      const boys = Math.max(0, Number(input.boys ?? slot.boys));
      const girls = Math.max(0, Number(input.girls ?? slot.girls));
      const activeSlotBookings = db.bookings.filter(item => item.slotId === slot.id && item.status !== 'cancelled');
      if (boys < activeSlotBookings.filter(item => item.gender === 'boys').length || girls < activeSlotBookings.filter(item => item.gender === 'girls').length) return send(res, 409, { error: 'Capacity cannot be lower than the number of existing bookings.' });
      Object.assign(slot, { date: schedule.date, day: schedule.day, time: schedule.time, duration, label: input.label !== undefined ? String(input.label).trim().slice(0, 80) : slot.label, boys, girls });
      const changed = previous.date !== slot.date || previous.time !== slot.time || previous.duration !== slot.duration || previous.label !== slot.label;
      for (const booking of activeSlotBookings) {
        booking.date = slot.date;
        booking.day = slot.day;
        booking.time = slot.time;
        booking.duration = slot.duration;
        booking.label = slot.label;
        if (changed) {
          booking.updatedAt = new Date().toISOString();
          booking.status = 'rescheduled';
        }
      }
      saveDb();
      for (const booking of activeSlotBookings) {
        if (!changed) continue;
        const student = db.users.find(item => item.id === booking.userId);
        const sessionLabel = booking.label && !/^\d+$/.test(String(booking.label).trim()) ? ` (${booking.label})` : '';
        queueNotification(student, booking, `booking-rescheduled-${booking.updatedAt}`, `FORGE MANIT update: your gym session has been rescheduled to ${booking.date} at ${booking.time}${sessionLabel}.`);
      }
      return send(res, 200, { slot, notifiedBookings: changed ? activeSlotBookings.length : 0, notificationStatus: process.env.FORGE_NOTIFICATION_WEBHOOK ? 'queued' : 'provider-not-configured' });
    }
    if (req.url === '/api/admin/slots' && req.method === 'DELETE') {
      if (!ownerOnly(user)) return send(res, 403, { error: 'Owner access required.' });
      const input = await readBody(req); const index = db.slots.findIndex(item => item.id === input.id);
      if (index < 0) return send(res, 404, { error: 'Slot not found.' });
      const slot = db.slots[index];
      const affectedBookings = db.bookings.filter(item => item.slotId === input.id && item.status !== 'cancelled');
      for (const booking of affectedBookings) {
        booking.status = 'cancelled';
        booking.cancelledAt = new Date().toISOString();
        booking.cancellationReason = 'The gym cancelled this session.';
      }
      db.slots.splice(index, 1);
      saveDb();
      for (const booking of affectedBookings) {
        const student = db.users.find(item => item.id === booking.userId);
        queueNotification(student, booking, 'booking-cancelled', `FORGE MANIT notice: your gym session on ${booking.date} at ${booking.time} was cancelled by the gym. Please book another available session.`);
      }
      return send(res, 200, { slot, cancelledBookings: affectedBookings.length, notificationStatus: process.env.FORGE_NOTIFICATION_WEBHOOK ? 'queued' : 'provider-not-configured' });
    }
    if (req.url === '/api/admin/messages' && req.method === 'POST') {
      if (!ownerOnly(user)) return send(res, 403, { error: 'Owner access required.' });
      const input = await readBody(req); const message = { id: `message-${Date.now()}`, studentId: input.studentId || 'all', subject: input.subject, message: input.message, createdAt: new Date().toISOString() }; db.messages.push(message); saveDb(); return send(res, 201, { message });
    }
    return send(res, 404, { error: 'Not found.' });
  } catch (error) { return send(res, 500, { error: error.message }); }
}

const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
function promptStartupSettings() {
  const ask = question => new Promise(resolve => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(question, answer => { rl.close(); resolve(answer); }); });
  if (!PORT) return ask('Port [3001]: ').then(value => { PORT = Number(value || 3001); });
  return Promise.resolve();
}
function promptAdminCredentials() {
  if (process.env.FORGE_ADMIN_EMAIL && process.env.FORGE_ADMIN_PASSWORD) {
    ADMIN_EMAIL = process.env.FORGE_ADMIN_EMAIL.toLowerCase(); ADMIN_PASSWORD = process.env.FORGE_ADMIN_PASSWORD; return Promise.resolve();
  }
  try {
    const configured = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')).admin || {};
    if (configured.email && (configured.password || configured.passwordHash)) { ADMIN_EMAIL = String(configured.email).trim().toLowerCase(); ADMIN_PASSWORD = String(configured.password || ''); ADMIN_PASSWORD_HASH = configured.passwordHash || passwordHash(ADMIN_PASSWORD); return Promise.resolve(); }
  } catch {}
  if (!process.stdin.isTTY) return Promise.reject(new Error('Set FORGE_ADMIN_EMAIL and FORGE_ADMIN_PASSWORD before starting the server.'));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve, reject) => { rl.question('Admin email: ', email => { rl.question('Admin password: ', password => { rl.close(); if (!email.trim() || password.length < 6) return reject(new Error('Admin email is required and password must be at least 6 characters.')); ADMIN_EMAIL = email.trim().toLowerCase(); ADMIN_PASSWORD = password; resolve(); }); }); });
}
function startServer() {
  db = loadDb();
  notifyCompletedBookings();
  setInterval(() => {
    try {
      notifyCompletedBookings();
    } catch (error) {
      console.error(`Could not process completed gym sessions: ${error.message}`);
    }
  }, 60_000);
  http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) return api(req, res);
  let requested = decodeURIComponent(req.url.split('?')[0]); if (requested === '/') requested = '/index.html';
  const target = path.normalize(path.join(ROOT, requested)); const relative = path.relative(ROOT, target); if (relative.startsWith('..') || path.isAbsolute(relative)) return send(res, 403, { error: 'Forbidden.' });
  fs.readFile(target, (error, data) => { if (error) return send(res, 404, { error: 'Page not found.' }); res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' }); res.end(data); });
  }).listen(PORT, () => console.log(`FORGE MANIT running at http://localhost:${PORT}`));
}
promptStartupSettings().then(promptAdminCredentials).then(startServer).catch(error => { console.error(`Startup failed: ${error.message}`); process.exitCode = 1; });
