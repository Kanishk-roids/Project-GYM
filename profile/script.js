const session = JSON.parse(localStorage.getItem('forgeSession') || 'null');
const publicId = new URLSearchParams(location.search).get('id');
if (!session?.token && !publicId) location.replace('../index.html');

const api = async (url, options = {}) => {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session?.token || ''}`,
      ...options.headers
    }
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Request failed');
  return data;
};
const escapeHtml = value => String(value ?? '').replace(/[&<>\"]/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[char]));
const initials = name => (name || 'Member').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
const goalNames = {
  'Build strength': 'Build strength',
  'Improve endurance': 'Improve endurance',
  'Move more consistently': 'Move more consistently',
  'Improve mobility': 'Improve mobility',
  'General fitness': 'General fitness'
};
const bookingLabel = booking => {
  const label = String(booking.label || '').trim();
  return label && !/^\d+$/.test(label) ? label : 'Gym session';
};
const notice = document.getElementById('profileNotice');
const editor = document.getElementById('editor');

function showNotice(message, isError = false) {
  notice.hidden = false;
  notice.textContent = message;
  notice.classList.toggle('error', isError);
  clearTimeout(showNotice.timeout);
  showNotice.timeout = setTimeout(() => { notice.hidden = true; }, 4500);
}

function calculateStreak(activities = []) {
  const daySet = new Set(activities.map(item => item.date).filter(Boolean));
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  if (!daySet.has(today)) date.setDate(date.getDate() - 1);
  let count = 0;
  while (true) {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    if (!daySet.has(key)) return count;
    count += 1;
    date.setDate(date.getDate() - 1);
  }
}

function countThisWeek(activities = []) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
  return new Set(activities.map(item => item.date).filter(date => date >= startKey && date < endKey)).size;
}

function renderActivity(data, isPublic) {
  document.getElementById('streak').textContent = calculateStreak(data.activities || []);
  document.getElementById('weeklySessions').textContent = countThisWeek(data.activities || []);
  const existing = document.getElementById('activityDetails');
  if (existing) existing.remove();
  const stats = data.stats || {};
  const activities = data.activities || [];
  const bookings = !isPublic ? data.bookings || [] : [];
  const bookingRows = bookings.length ? bookings.slice().reverse().slice(0, 6).map(booking => {
    const status = booking.status === 'cancelled'
      ? 'Cancelled'
      : booking.status === 'rescheduled'
        ? 'Rescheduled'
        : activities.some(activity => activity.bookingId === booking.id)
          ? 'Workout logged'
          : 'Booked';
    const accent = booking.status === 'cancelled' ? 'cancelled' : 'active';
    return `<article class="reservation-row"><span class="reservation-mark ${accent}"></span><div><strong>${escapeHtml(booking.date)} · ${escapeHtml(booking.time)}</strong><small>${escapeHtml(bookingLabel(booking))}</small></div><span class="reservation-status ${accent}">${status}</span></article>`;
  }).join('') : '<p class="muted">Your session reservations will show up here.</p>';
  const privateContact = !isPublic ? `<section class="contact-summary"><div><small>SMS ALERTS</small><strong>${!data.user?.phone ? 'Add number first' : data.user?.smsNotifications === false ? 'Paused' : 'On'}</strong></div><div><small>MOBILE NUMBER</small><strong>${escapeHtml(data.user?.phone || 'Add a number')}</strong></div></section>` : '';

  document.querySelector('.profile-grid').insertAdjacentHTML('afterend', `
    <section class="card activity-details" id="activityDetails">
      <div class="card-head"><div><p class="eyebrow">${isPublic ? 'TRAINING HIGHLIGHTS' : 'YOUR TRAINING LOG'}</p><h2>Progress &amp; achievements</h2></div><strong class="achievement">✦ ${escapeHtml(stats.topAchievement || 'No achievement logged yet')}</strong></div>
      <div class="progress-grid">
        <span><strong>${stats.sessions || 0}</strong><small>booked sessions</small></span>
        <span><strong>${stats.loggedSessions || 0}</strong><small>workouts logged</small></span>
        <span><strong>${stats.totalMinutes || 0}</strong><small>minutes trained</small></span>
        <span><strong>${stats.totalCalories || 0}</strong><small>calories recorded</small></span>
      </div>
      ${privateContact}
      ${!isPublic ? `<div class="reservation-history"><div class="history-heading"><div><p class="eyebrow">YOUR SCHEDULE</p><h3>Recent sessions</h3></div><a href="../dashboard/index.html#book">Manage bookings ↗</a></div>${bookingRows}</div>` : ''}
      <div class="activity-list"><h3>Workout highlights</h3>${activities.length ? activities.slice().reverse().slice(0, 8).map(item => `<article><div><strong>${escapeHtml(item.exercise || 'Workout')}</strong><small>${escapeHtml(item.date)} · ${Number(item.duration || 0)} min${Number(item.calories || 0) ? ` · ${Number(item.calories)} kcal` : ''}</small></div><p>${escapeHtml(item.notes || item.achievement || 'Session completed.')}</p></article>`).join('') : '<p class="muted">No workout logs yet. Log your next session to start building your highlights.</p>'}</div>
    </section>`);
}

function addShareButton(userId) {
  const cardHead = document.querySelector('.about .card-head');
  if (!cardHead || document.getElementById('shareProfile')) return;
  const button = document.createElement('button');
  button.id = 'shareProfile';
  button.type = 'button';
  button.textContent = 'Share profile ↗';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}?id=${encodeURIComponent(userId)}`);
      button.textContent = 'Link copied ✓';
      setTimeout(() => { button.textContent = 'Share profile ↗'; }, 1800);
    } catch (error) {
      showNotice(`Could not copy the profile link: ${error.message}`, true);
    }
  });
  cardHead.append(button);
}

function populateEditor(user) {
  document.getElementById('name').value = user.name || '';
  document.getElementById('bioInput').value = user.bio || '';
  document.getElementById('branchInput').value = user.branch || '';
  document.getElementById('yearInput').value = user.year || '';
  document.getElementById('trainingGoal').value = user.trainingGoal || '';
  document.getElementById('phoneInput').value = user.phone || '';
  document.getElementById('smsNotifications').checked = user.smsNotifications !== false;
}

async function init() {
  try {
    const isOwnPublicLink = Boolean(publicId && publicId === session?.user?.id);
    const data = publicId && !isOwnPublicLink
      ? await api(`/api/profile/${encodeURIComponent(publicId)}`)
      : await api('/api/dashboard');
    const user = data.user || session.user;
    const isPublic = Boolean(publicId && publicId !== session?.user?.id);
    document.getElementById('profileName').textContent = user.name;
    document.getElementById('profileEmail').textContent = isPublic ? 'MANIT gym member' : user.email;
    document.getElementById('avatar').textContent = initials(user.name);
    document.getElementById('bio').textContent = user.bio || 'Training with purpose at FORGE MANIT.';
    document.getElementById('branch').textContent = user.branch || 'Not added';
    document.getElementById('year').textContent = user.year || 'Not added';
    document.getElementById('since').textContent = isPublic ? 'FORGE MANIT member' : 'MANIT student';
    document.getElementById('sessionCount').textContent = data.stats?.sessions || 0;
    document.getElementById('trainingGoalDisplay').textContent = goalNames[user.trainingGoal] || 'Choose a goal that feels right';
    populateEditor(user);
    renderActivity(data, isPublic);
    addShareButton(user.id);
    if (isPublic) {
      document.querySelector('.cover .eyebrow').textContent = 'MANIT BHOPAL · PUBLIC PROFILE';
      document.getElementById('edit').remove();
      document.getElementById('logout').remove();
      document.querySelector('nav').insertAdjacentHTML('beforeend', '<a href="../dashboard/index.html">Dashboard</a>');
    }
  } catch (error) {
    document.getElementById('profileName').textContent = error.message || 'Profile unavailable';
    showNotice(error.message || 'Could not load your profile.', true);
  }
}

document.getElementById('edit').addEventListener('click', () => editor.showModal());
document.getElementById('cancelEdit').addEventListener('click', () => editor.close());
document.getElementById('profileForm').addEventListener('submit', async event => {
  event.preventDefault();
  const save = event.currentTarget.querySelector('.save');
  const formError = document.getElementById('formError');
  formError.hidden = true;
  save.disabled = true;
  save.textContent = 'Saving…';
  try {
    const result = await api('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: document.getElementById('name').value,
        bio: document.getElementById('bioInput').value,
        branch: document.getElementById('branchInput').value,
        year: document.getElementById('yearInput').value,
        trainingGoal: document.getElementById('trainingGoal').value,
        phone: document.getElementById('phoneInput').value,
        smsNotifications: document.getElementById('smsNotifications').checked
      })
    });
    if (session?.user) {
      session.user.name = result.user.name;
      localStorage.setItem('forgeSession', JSON.stringify(session));
    }
    editor.close();
    showNotice('Profile and SMS preferences saved.');
    await init();
  } catch (error) {
    formError.hidden = false;
    formError.textContent = error.message;
  } finally {
    save.disabled = false;
    save.innerHTML = 'Save changes <span>✓</span>';
  }
});
document.getElementById('logout').addEventListener('click', () => {
  localStorage.removeItem('forgeSession');
  location.href = '../index.html';
});

init();
