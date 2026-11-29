const session = JSON.parse(localStorage.getItem('forgeSession') || 'null');
if (!session?.token) location.replace('../index.html');
if (session?.user?.role === 'admin') location.replace('../admin/index.html');

const token = session?.token;
const menu = document.getElementById('menu');
const sidebar = document.getElementById('sidebar');
const backdrop = document.getElementById('backdrop');
const toast = document.getElementById('toast');
const weekDays = document.getElementById('weekDays');
const selectedDate = document.getElementById('selectedDate');
const slotGrid = document.getElementById('slotGrid');
const capacityStatus = document.getElementById('capacityStatus');
const confirmBooking = document.getElementById('confirmBooking');
const genderSelect = document.getElementById('gender');
let memberCategory = document.getElementById('memberCategory');

if (genderSelect?.parentElement) {
  genderSelect.parentElement.outerHTML = '<span class="member-category" id="memberCategory">Category: loading…</span>';
  memberCategory = document.getElementById('memberCategory');
}

const today = new Date();
const localIso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
let weekOffset = 0;
let days = [];
let liveSlots = [];
let memberGender = '';
let chosenDate = localIso(today);
let chosenDay = today.toLocaleDateString('en-US', { weekday: 'long' });
let myBookings = [];
let activities = [];
let bookingInProgress = false;
const quotes = [
  'Progress beats perfection. Show up and start.',
  'You do not need a perfect plan. Just take the next good step.',
  'Strong habits are built on the days you keep your promise to yourself.',
  'Your pace is your own. Keep moving forward.',
  'The best workout is the one you can return to tomorrow.',
  'A little stronger, a little steadier, one session at a time.'
];
const exerciseTips = [
  { category: 'SQUAT · LOWER BODY', title: 'Build your squat from the ground up.', fact: 'Keep your feet planted and knees tracking in the same direction as your toes. Use a comfortable range and a load you can control.', cue: 'STEADY FEET · CONTROLLED REPS' },
  { category: 'PUSH-UP · UPPER BODY', title: 'Make every push-up count.', fact: 'Keep your body in one long line and lower with control. Raise your hands to a stable bench if you need an easier variation.', cue: 'BRACE · LOWER · PRESS' },
  { category: 'ROW · BACK', title: 'Let your back do the work.', fact: 'Keep your torso steady and pull your elbows back without shrugging. Start light enough to maintain smooth, controlled reps.', cue: 'STAY STEADY · PULL SMOOTHLY' },
  { category: 'PLANK · CORE', title: 'A strong plank is a steady plank.', fact: 'Keep your ribs stacked over your hips and breathe normally. Stop when you can no longer hold a comfortable, controlled position.', cue: 'BREATHE · BRACE · RESET' },
  { category: 'WARM-UP · EVERY SESSION', title: 'Give your body a gradual start.', fact: 'A few minutes of easy movement followed by lighter practice reps can help you ease into the exercises planned for your session.', cue: 'START EASY · BUILD GRADUALLY' }
];
const nutritionTips = [
  { category: 'HYDRATION', title: 'Keep water within reach.', fact: 'Drink regularly through the day and take water breaks during training. Needs vary with heat, session length, and your own body.', cue: 'SMALL SIPS · REGULARLY' },
  { category: 'PROTEIN', title: 'Spread protein across your meals.', fact: 'Including a protein-rich food in meals—such as dal, beans, dairy, eggs, tofu, or nuts—can support recovery as part of a balanced diet.', cue: 'A FOOD-FIRST APPROACH' },
  { category: 'CARBOHYDRATES', title: 'Carbs help power your session.', fact: 'Rice, roti, oats, fruit, and potatoes are everyday sources of carbohydrates your body can use for energy.', cue: 'FUEL FOR THE WORK' },
  { category: 'RECOVERY', title: 'Rest is training, too.', fact: 'Sleep, regular meals, and easier days between demanding sessions all help make a sustainable training routine.', cue: 'EAT · SLEEP · REPEAT' },
  { category: 'BALANCED PLATE', title: 'Keep your everyday plate varied.', fact: 'A mix of grains, protein-rich foods, vegetables or fruit, and fluids is a useful everyday starting point—no single food does it all.', cue: 'VARIETY OVER PERFECTION' }
];
let quoteIndex = Math.floor(Date.now() / 86_400_000) % quotes.length;
let exerciseIndex = Math.floor(Date.now() / 86_400_000) % exerciseTips.length;
let nutritionIndex = Math.floor(Date.now() / 86_400_000) % nutritionTips.length;

const showToast = message => {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove('show'), 2800);
};

const escapeHtml = value => String(value ?? '').replace(/[&<>\"]/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[char]));

function buildWeek() {
  const start = new Date(today);
  start.setDate(today.getDate() - ((today.getDay() + 6) % 7) + weekOffset * 7);
  days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      day: date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
      date: String(date.getDate()).padStart(2, '0'),
      full: date.toLocaleDateString('en-US', { weekday: 'long' }),
      iso: localIso(date),
      today: date.toDateString() === today.toDateString(),
      past: localIso(date) < localIso(new Date())
    };
  });
}

function formatSelectedDate(day) {
  return `${day.day[0] + day.day.slice(1).toLowerCase()}, ${day.date} ${new Date(day.iso).toLocaleDateString('en-US', { month: 'short' })}`;
}

function renderDays() {
  buildWeek();
  if (!days.some(item => item.iso === chosenDate)) {
    const first = days.find(item => !item.past) || days[0];
    chosenDate = first.iso;
    chosenDay = first.full;
    selectedDate.textContent = formatSelectedDate(first);
  }

  weekDays.innerHTML = days.map((item, index) => `
    <button class="day ${item.iso === chosenDate ? 'selected' : ''} ${item.today ? 'today' : ''}"
      data-index="${index}" aria-label="${item.full}, ${item.date}" aria-pressed="${item.iso === chosenDate}" ${item.past ? 'disabled' : ''}>
      <small>${item.day}</small><strong>${item.date}</strong>
    </button>`).join('');
  document.getElementById('month-name').textContent = weekOffset === 0
    ? 'This week'
    : new Date(days[0].iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  weekDays.querySelectorAll('.day:not(:disabled)').forEach(button => {
    button.addEventListener('click', () => {
      const item = days[Number(button.dataset.index)];
      chosenDate = item.iso;
      chosenDay = item.full;
      selectedDate.textContent = formatSelectedDate(item);
      renderDays();
      renderSlots();
    });
  });
}

function sessionStartDate(date, time) {
  const match = String(time || '').match(/^(\d{1,2}):(\d{2})(?:\s*([AP]M))?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (meridiem === 'PM' ? 12 : 0);
  }
  const [year, month, day] = date.split('-').map(Number);
  const start = new Date(year, month - 1, day, hour, minute);
  return Number.isNaN(start.getTime()) ? null : start;
}

function bookingEndDate(booking) {
  const slot = liveSlots.find(item => item.id === booking.slotId);
  const start = sessionStartDate(booking.date, booking.time);
  if (!start) return null;
  start.setMinutes(start.getMinutes() + Number(booking.duration || slot?.duration || 60));
  return start;
}

function bookingLabel(booking) {
  const label = String(booking.label || '').trim();
  return label && !/^\d+$/.test(label) ? label : '';
}

function renderSlots() {
  const daySlots = liveSlots.filter(slot =>
    (slot.date ? slot.date === chosenDate : slot.day === chosenDay) &&
    slot.category === memberGender
  );
  const dayBooking = myBookings.find(booking => booking.date === chosenDate && booking.status !== 'cancelled');

  if (!memberGender) {
    slotGrid.innerHTML = '<p class="muted empty-slot">Your registered category is unavailable. Please contact the gym admin.</p>';
    capacityStatus.innerHTML = '<i></i>Unavailable';
    updateBookingButton();
    return;
  }

  if (dayBooking) {
    const label = bookingLabel(dayBooking);
    slotGrid.innerHTML = `<div class="booking-confirmed"><span class="booking-check" aria-hidden="true">✓</span><div><strong>Your spot is booked</strong><small>${escapeHtml(dayBooking.time)}${label ? ` · ${escapeHtml(label)}` : ''}</small></div></div>`;
    capacityStatus.innerHTML = '<i></i>Booking confirmed';
    updateBookingButton();
    return;
  }

  const now = new Date();
  const availableSlots = daySlots.filter(slot => {
    const start = sessionStartDate(chosenDate, slot.time);
    return !start || start > now;
  });
  const remainingSpots = availableSlots.reduce((total, slot) => total + Math.max(0, Number(slot.remaining ?? slot.capacity ?? 0)), 0);
  capacityStatus.innerHTML = `<i></i>${remainingSpots} ${remainingSpots === 1 ? 'spot' : 'spots'} available`;

  slotGrid.innerHTML = availableSlots.length ? availableSlots.map(slot => {
    const remaining = Math.max(0, Number(slot.remaining ?? slot.capacity ?? 0));
    const full = remaining === 0;
    const label = slot.label && !/^\d+$/.test(String(slot.label).trim())
      ? `<span class="slot-label">${escapeHtml(slot.label)}</span>`
      : '';
    return `<button class="slot ${full ? 'full-slot' : ''}" data-id="${escapeHtml(slot.id)}"
      aria-pressed="false" ${full ? 'disabled' : ''}>
      <strong>${escapeHtml(slot.time)}</strong>${label}
      <small>${full ? 'Full' : `${remaining} ${remaining === 1 ? 'spot' : 'spots'} remaining`}</small>
    </button>`;
  }).join('') : '<p class="muted empty-slot">No upcoming sessions published for this day yet.</p>';

  slotGrid.querySelectorAll('.slot:not(:disabled)').forEach(slot => {
    slot.addEventListener('click', () => {
      slotGrid.querySelectorAll('.slot').forEach(item => {
        item.classList.remove('selected');
        item.setAttribute('aria-pressed', 'false');
      });
      slot.classList.add('selected');
      slot.setAttribute('aria-pressed', 'true');
      updateBookingButton();
    });
  });
  updateBookingButton();
}

function updateBookingButton() {
  const hasSelection = Boolean(slotGrid.querySelector('.slot.selected'));
  const alreadyBooked = myBookings.some(booking => booking.date === chosenDate && booking.status !== 'cancelled');
  confirmBooking.disabled = bookingInProgress || !hasSelection || alreadyBooked;
  if (!bookingInProgress) {
    confirmBooking.innerHTML = `${alreadyBooked ? 'Already booked for this day' : 'Confirm booking'} <span>${alreadyBooked ? '✓' : '↗'}</span>`;
    document.getElementById('bookingNote').textContent = alreadyBooked
      ? 'You’re all set. Log your workout after your session.'
      : 'One reservation per day. Spots update as members book.';
  }
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token || ''}`,
      ...options.headers
    }
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Request failed');
  return data;
}

function updateMemberDetails(user) {
  memberGender = user.gender || '';
  const categoryName = memberGender === 'girls' ? 'Girls' : memberGender === 'boys' ? 'Boys' : 'Not set';
  if (memberCategory) memberCategory.textContent = `Category: ${categoryName}`;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const cleanName = String(user.name || 'Member').trim().replace(/\s+/g, ' ');
  const firstName = cleanName.split(' ')[0] || 'Member';
  const initials = cleanName.split(' ').filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  document.getElementById('greetingTime').textContent = greeting;
  document.getElementById('welcomeName').textContent = `${firstName}.`;
  document.getElementById('sidebarName').textContent = cleanName;
  document.getElementById('sidebarAvatar').textContent = initials;
  document.getElementById('topAvatar').textContent = initials;
  document.getElementById('sidebarRole').textContent = 'Student member';

  const todayLabel = document.getElementById('todayLabel');
  todayLabel.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
  const completedSessions = activities.length;
  document.getElementById('welcomeMessage').textContent = completedSessions
    ? `${completedSessions} workout${completedSessions === 1 ? '' : 's'} logged. Keep building a routine that works for you.`
    : 'Your next good habit can start with one session.';

  const nextBooking = myBookings
    .map(booking => ({ booking, start: sessionStartDate(booking.date, booking.time) }))
    .filter(item => item.start && item.start >= new Date())
    .sort((a, b) => a.start - b.start)[0]?.booking;
  const heroEyebrow = document.getElementById('heroEyebrow');
  const heroTitle = document.getElementById('heroTitle');
  const heroSubtitle = document.getElementById('heroSubtitle');
  if (nextBooking) {
    heroEyebrow.textContent = 'YOUR NEXT SESSION IS ON THE BOOKS';
    heroTitle.innerHTML = 'You’ve got<br><em>this.</em>';
    heroSubtitle.textContent = `Next up: ${new Date(`${nextBooking.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })} at ${nextBooking.time}.`;
  } else if (completedSessions) {
    heroEyebrow.textContent = 'KEEP YOUR MOMENTUM';
    heroTitle.innerHTML = 'One rep at<br><em>a time.</em>';
    heroSubtitle.textContent = 'You have already started. Book your next session when you are ready.';
  }
}

function renderQuote() {
  document.getElementById('motivationText').textContent = quotes[quoteIndex];
  document.getElementById('quoteCount').textContent = `${String(quoteIndex + 1).padStart(2, '0')} / ${String(quotes.length).padStart(2, '0')}`;
}

function renderGuideFact(type) {
  const isExercise = type === 'exercise';
  const facts = isExercise ? exerciseTips : nutritionTips;
  const index = isExercise ? exerciseIndex : nutritionIndex;
  const fact = facts[index];
  document.getElementById(`${type}Category`).textContent = fact.category;
  document.getElementById(`${type}Title`).textContent = fact.title;
  document.getElementById(`${type}Fact`).textContent = fact.fact;
  document.getElementById(`${type}Cue`).textContent = fact.cue;
}

async function loadLiveData() {
  const data = await api('/api/dashboard');
  liveSlots = data.slots || [];
  myBookings = data.bookings || [];
  activities = data.activities || [];
  if (data.user || session?.user) updateMemberDetails(data.user || session.user);

  const value = document.getElementById('streakValue');
  const hint = document.getElementById('streakHint');
  if (value) value.textContent = `${data.stats?.sessions || 0} sessions`;
  if (hint) hint.textContent = data.stats?.loggedSessions
    ? `${data.stats.loggedSessions} workout logs · ${data.stats.totalMinutes || 0} minutes`
    : 'No training data yet';

  renderSlots();
  document.getElementById('messageList').innerHTML = data.messages?.length
    ? data.messages.map(item => `<div class="message-item"><strong>${escapeHtml(item.subject || 'Gym update')}</strong><p>${escapeHtml(item.message)}</p></div>`).join('')
    : 'No messages yet.';
  maybePromptForCompletedWorkout();
}

function markPromptDismissed(bookingId) {
  localStorage.setItem(`forgeWorkoutPromptDismissed:${bookingId}`, '1');
}

function maybePromptForCompletedWorkout() {
  if (document.getElementById('bookingDialog')?.open) return;
  const now = new Date();
  const completedBooking = myBookings.find(booking => {
    if (booking.status === 'cancelled') return false;
    if (activities.some(activity => activity.bookingId === booking.id)) return false;
    if (localStorage.getItem(`forgeWorkoutPromptDismissed:${booking.id}`)) return false;
    const end = bookingEndDate(booking);
    return end && end <= now && now.getTime() - end.getTime() <= 24 * 60 * 60 * 1000;
  });
  if (completedBooking) openWorkoutDialog(completedBooking, true);
}

function openWorkoutDialog(booking, automatic = false) {
  const previousDialog = document.getElementById('bookingDialog');
  if (previousDialog?.open) previousDialog.close();
  previousDialog?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'bookingDialog';
  const title = automatic ? 'How was your session?' : 'Log your workout';
  const intro = automatic
    ? 'Your gym session is complete. Log the section you trained and what you accomplished.'
    : `Add details for your session on ${escapeHtml(booking.date)} at ${escapeHtml(booking.time)}.`;
  dialog.innerHTML = `<form method="dialog">
    <h2>${title}</h2><p class="muted">${intro}</p>
    <label>What section did you train?<input name="exercise" maxlength="120" placeholder="Legs, back, cardio"></label>
    <label>Duration (minutes)<input name="duration" type="number" min="0" max="600" placeholder="45"></label>
    <label>Calories burned <span class="optional">(optional)</span><input name="calories" type="number" min="0" max="10000" placeholder="350"></label>
    <label>Top achievement <span class="optional">(optional)</span><input name="achievement" maxlength="160" placeholder="Beat my squat PR"></label>
    <label>Notes <span class="optional">(optional)</span><textarea name="notes" maxlength="500" placeholder="How did the session feel?"></textarea></label>
    <div class="dialog-actions"><button type="button" class="cancel-workout">Not now</button><button class="save" type="button">Save workout</button></div>
  </form>`;
  document.body.append(dialog);
  if (automatic) dialog.addEventListener('close', () => markPromptDismissed(booking.id), { once: true });

  const form = dialog.querySelector('form');
  const cancel = dialog.querySelector('.cancel-workout');
  const save = dialog.querySelector('.save');
  cancel.textContent = automatic ? 'Remind me later' : 'Cancel';
  cancel.addEventListener('click', () => dialog.close());
  save.addEventListener('click', async () => {
    const formData = new FormData(form);
    save.disabled = true;
    save.textContent = 'Saving…';
    try {
      await api('/api/activities', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: booking.id,
          exercise: formData.get('exercise'),
          duration: formData.get('duration'),
          calories: formData.get('calories'),
          achievement: formData.get('achievement'),
          notes: formData.get('notes')
        })
      });
    } catch (error) {
      showToast(error.message);
      save.disabled = false;
      save.textContent = 'Save workout';
      return;
    }

    markPromptDismissed(booking.id);
    dialog.close();
    showToast('Workout logged. Nice work.');
    try {
      await loadLiveData();
    } catch (error) {
      showToast(`Workout saved, but the dashboard could not refresh: ${error.message}`);
    }
  });
  dialog.showModal();
}

function openBookingsDialog() {
  const rows = myBookings.length ? myBookings.map(booking => {
    const logged = activities.some(activity => activity.bookingId === booking.id);
    const end = bookingEndDate(booking);
    const status = booking.status === 'cancelled'
      ? 'Cancelled by the gym'
      : logged
        ? 'Workout logged'
        : end && end <= new Date()
          ? 'Session complete'
          : booking.status === 'rescheduled'
            ? 'Rescheduled'
            : 'Upcoming session';
    return `<article class="booking-row"><div>
      <strong>${escapeHtml(booking.date)} · ${escapeHtml(booking.time)}</strong>
      <small>${escapeHtml(bookingLabel(booking) || 'Gym session')} · ${status}</small>
    </div>${logged || booking.status === 'cancelled' ? '' : `<button class="log-workout" data-booking="${escapeHtml(booking.id)}">Log workout</button>`}</article>`;
  }).join('') : '<p class="muted">You have no bookings yet.</p>';

  const previousDialog = document.getElementById('bookingDialog');
  if (previousDialog?.open) previousDialog.close();
  previousDialog?.remove();
  document.body.insertAdjacentHTML('beforeend', `<dialog id="bookingDialog"><form method="dialog">
    <h2>My sessions</h2><p class="muted">Your reservations and workout logs.</p>
    <div class="booking-list">${rows}</div><button type="submit" value="cancel">Close</button>
  </form></dialog>`);
  const dialog = document.getElementById('bookingDialog');
  dialog.querySelectorAll('.log-workout').forEach(button => button.addEventListener('click', () => {
    const booking = myBookings.find(item => item.id === button.dataset.booking);
    if (booking) openWorkoutDialog(booking);
  }));
  dialog.showModal();
}

menu.addEventListener('click', () => {
  sidebar.classList.add('open');
  backdrop.classList.add('open');
  menu.setAttribute('aria-expanded', 'true');
});
backdrop.addEventListener('click', () => {
  sidebar.classList.remove('open');
  backdrop.classList.remove('open');
  menu.setAttribute('aria-expanded', 'false');
});

confirmBooking.addEventListener('click', async () => {
  const chosen = slotGrid.querySelector('.slot.selected');
  if (!chosen || bookingInProgress) return;
  bookingInProgress = true;
  confirmBooking.disabled = true;
  confirmBooking.classList.add('is-booking');
  confirmBooking.innerHTML = '<span class="booking-spinner" aria-hidden="true"></span> Booking your spot…';
  try {
    const result = await api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({ date: chosenDate, day: chosenDay, slotId: chosen.dataset.id })
    });
    await loadLiveData();
    document.querySelector('.booking-confirmed')?.classList.add('booking-success');
    const notification = result.notification;
    if (notification?.status === 'queued') {
      showToast(`Booked! SMS confirmation queued for ${notification.phone || 'your registered number'}.`);
    } else if (notification?.status === 'provider-not-configured') {
      showToast('Booked! SMS delivery is not set up yet; ask the gym admin to configure it.');
    } else if (notification?.status === 'sms-notifications-disabled') {
      showToast('Booked! Turn on SMS alerts in your profile to receive booking updates.');
    } else if (notification?.status === 'phone-not-set') {
      showToast('Booked! Add a mobile number in your profile to receive SMS updates.');
    } else {
      showToast(`Spot reserved for ${selectedDate.textContent}`);
    }
  } catch (error) {
    showToast(error.message);
    try {
      await loadLiveData();
    } catch (refreshError) {
      showToast(refreshError.message);
    }
  } finally {
    bookingInProgress = false;
    confirmBooking.classList.remove('is-booking');
    confirmBooking.innerHTML = 'Confirm booking <span>↗</span>';
    updateBookingButton();
  }
});

document.getElementById('viewAll').addEventListener('click', openBookingsDialog);
document.getElementById('newMotivation').addEventListener('click', () => {
  quoteIndex = (quoteIndex + 1) % quotes.length;
  renderQuote();
});
document.getElementById('nextExercise').addEventListener('click', () => {
  exerciseIndex = (exerciseIndex + 1) % exerciseTips.length;
  renderGuideFact('exercise');
});
document.getElementById('nextNutrition').addEventListener('click', () => {
  nutritionIndex = (nutritionIndex + 1) % nutritionTips.length;
  renderGuideFact('nutrition');
});
document.getElementById('prev').addEventListener('click', () => {
  weekOffset -= 1;
  renderDays();
  renderSlots();
});
document.getElementById('next').addEventListener('click', () => {
  weekOffset += 1;
  renderDays();
  renderSlots();
});

renderDays();
renderQuote();
renderGuideFact('exercise');
renderGuideFact('nutrition');
loadLiveData().catch(error => {
  renderSlots();
  showToast(error.message);
});
setInterval(() => {
  if (!document.hidden) loadLiveData().catch(error => showToast(error.message));
}, 60_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) loadLiveData().catch(error => showToast(error.message));
});
