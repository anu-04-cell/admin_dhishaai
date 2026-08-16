import { api } from '../api.js';
import { h, fmt, card, pageHead, statTile, dataTable, badge, progressBar, clear, loading } from '../ui.js';
import { barChart, rankedBars } from '../charts.js';
import { navigate, setQuery } from '../router.js';

export default async function dashboard({ query }) {
  const host = h('div', {});
  const bodyHost = h('div', {});

  /*
   * The period the money tiles answer for. It lives in the address bar, so a
   * particular view — last month, a single day, the whole year — can be
   * bookmarked or sent to somebody, and coming back to the dashboard from
   * another screen does not silently reset it to the current month.
   */
  const range = { from: query.from || monthStartStr(), to: query.to || todayStr() };

  const period = periodFilter(range, () => {
    setQuery({ from: range.from, to: range.to });
    load();
  });

  async function load() {
    clear(bodyHost).appendChild(loading());
    const data = await api.get('/api/dashboard', { from: range.from, to: range.to });
    period.paint(range);
    clear(bodyHost).appendChild(draw(data));
  }

  function draw(d) {
  const k = d.kpis;
  const said = periodWords(range);

  // -------------------------------------------------------- tiles
  const tiles = h('div', { class: 'tiles' },
    statTile({
      /*
       * "Fees received", not "Collected". Collection is what you do to a
       * debt — this tile is money that has already come in, and the tile
       * beside it, Outstanding, is the part that still needs chasing.
       */
      label: `Fees received ${said.of}`, value: fmt.money(k.collected_period), tone: 'accent',
      // today's takings are the one figure worth having whatever the window,
      // but repeating it inside a window that is only today reads as an echo
      sub: said.isToday
        ? `${k.payments_period} receipt(s)`
        : `${fmt.money(k.collected_today)} received today`,
      onClick: () => navigate('/payments'),
    }),
    statTile({
      label: 'Outstanding', value: fmt.money(k.outstanding_total),
      tone: k.overdue_amount > 0 ? 'danger' : '',
      sub: k.overdue_amount > 0
        ? `${fmt.money(k.overdue_amount)} overdue · ${k.overdue_count} student(s)`
        : 'Nothing overdue',
      onClick: () => navigate('/fees'),
    }),
    statTile({
      label: 'Active students', value: fmt.num(k.students_active), tone: 'good',
      sub: `${k.students_new_period} joined ${said.of} · ${fmt.num(k.students_total)} total`,
      onClick: () => navigate('/students?status=Active'),
    }),
    statTile({
      label: 'Open enquiries', value: fmt.num(k.enquiries_open),
      tone: k.enquiries_due > 0 ? 'warn' : '',
      sub: k.enquiries_due > 0 ? `${k.enquiries_due} follow-up(s) due` : 'All follow-ups on track',
      onClick: () => navigate('/enquiries?open=1'),
    }),
    statTile({
      label: 'Ongoing batches', value: fmt.num(k.batches_ongoing),
      sub: `${k.courses_active} active course(s)`,
      onClick: () => navigate('/batches?status=Ongoing'),
    }),
    statTile({
      label: `Net ${said.of}`, value: fmt.money(k.net_period),
      tone: k.net_period >= 0 ? 'good' : 'danger',
      sub: `${fmt.money(k.expenses_period)} spent`,
      onClick: () => navigate('/reports/profit_loss'),
    }));

  // ------------------------------------------------------- charts
  /*
   * Every card on this screen is a summary of somewhere else, so every card
   * says where that is. The chart cards point at the report built on the same
   * figures rather than at a list, so following the link widens the same
   * question instead of changing it.
   */
  const trendCard = card('Collections vs expenses', barChart({
    rows: d.trend,
    xKey: 'month',
    series: [{ key: 'collected', label: 'Collected' }, { key: 'expenses', label: 'Expenses' }],
    xFormat: fmt.month,
    valueFormat: fmt.moneyShort,
    height: 240,
  }), {
    sub: 'Last 12 months',
    right: h('a', { href: '#/reports/collections_monthly', class: 'small' }, 'Collections report →'),
  });

  const admissionsCard = card('Admissions', barChart({
    rows: d.trend,
    xKey: 'month',
    series: [{ key: 'admissions', label: 'New students' }],
    xFormat: fmt.month,
    valueFormat: fmt.num,
    height: 240,
  }), {
    sub: 'New students joined per month',
    right: h('a', { href: '#/reports/admissions', class: 'small' }, 'Admissions report →'),
  });

  const stageCard = card('Students by stage', rankedBars({
    rows: d.by_stage.map((r) => ({ label: r.stage, value: r.c })),
    valueFormat: fmt.num,
    limit: 12,
  }), {
    sub: 'Where everyone sits in the lifecycle',
    right: h('a', { href: '#/pipeline', class: 'small' }, 'Open board →'),
  });

  const courseCard = card('Top courses by collection', rankedBars({
    rows: d.by_course.map((r) => ({
      label: r.name, value: r.collected, sub: `${r.students} student(s)`,
    })),
    valueFormat: fmt.moneyShort,
    colorIndex: 1,
    limit: 8,
  }), {
    sub: 'Money actually received',
    right: h('a', { href: '#/reports/course_revenue', class: 'small' }, 'Revenue by course →'),
  });

  // --------------------------------------------------- work queues
  const dueCard = card('Fees due & overdue', dataTable({
    columns: [
      { key: 'student_name', label: 'Student', render: (r) => h('div', {},
        h('div', { class: 'strong' }, r.student_name),
        h('div', { class: 'small muted' }, `${r.reg_no} · ${r.course_name}`)) },
      { key: 'label', label: 'Instalment', render: (r) => h('div', {},
        h('div', {}, r.label),
        h('div', { class: 'small muted' }, fmt.date(r.due_date))) },
      { key: 'balance', label: 'Balance', align: 'right', render: (r) => h('div', {},
        h('div', { class: 'strong' }, fmt.money(r.balance)),
        r.days_overdue > 0
          ? badge(`${r.days_overdue}d late`, 'danger')
          : badge('Due soon', 'warn')) },
    ],
    rows: d.due_soon,
    onRow: (r) => navigate(`/students/${r.student_id}`),
    empty: 'No fees due in the next few days',
    emptyHint: 'Collections are fully up to date.',
  }), {
    flush: true,
    sub: `${d.due_soon.length} instalment(s) need attention`,
    right: h('a', { href: '#/fees', class: 'small' }, 'All dues →'),
  });

  const followCard = card('Follow-ups due', dataTable({
    columns: [
      { key: 'name', label: 'Lead', render: (r) => h('div', {},
        h('div', { class: 'strong' }, r.name),
        h('div', { class: 'small muted' }, `${r.phone}${r.course_name ? ` · ${r.course_name}` : ''}`)) },
      { key: 'priority', label: 'Priority', render: (r) => badge(r.priority) },
      { key: 'next_followup', label: 'Due', align: 'right', render: (r) => h('div', {},
        h('div', { class: 'small' }, fmt.dateShort(r.next_followup)),
        r.days_late > 0 ? badge(`${r.days_late}d late`, 'danger') : badge('Today', 'warn')) },
    ],
    rows: d.followups_due,
    onRow: (r) => navigate(`/enquiries/${r.id}`),
    empty: 'No follow-ups pending',
    emptyHint: 'Every lead has been contacted on schedule.',
  }), {
    flush: true,
    sub: `${d.followups_due.length} lead(s) waiting`,
    right: h('a', { href: '#/enquiries?due=1', class: 'small' }, 'All leads →'),
  });

  const batchCard = card('Batches starting soon', dataTable({
    columns: [
      { key: 'code', label: 'Batch', render: (r) => h('div', {},
        h('div', { class: 'strong' }, r.code),
        h('div', { class: 'small muted' }, r.course_name)) },
      { key: 'start_date', label: 'Starts', render: (r) => h('div', {},
        h('div', {}, fmt.dateShort(r.start_date)),
        h('div', { class: 'small muted' }, r.time_slot || '—')) },
      { key: 'filled', label: 'Seats', align: 'right', render: (r) => h('div', {},
        h('div', { class: 'small mono' }, `${r.filled}/${r.capacity}`),
        progressBar((r.filled / Math.max(1, r.capacity)) * 100)) },
    ],
    rows: d.starting_soon,
    onRow: (r) => navigate(`/batches/${r.id}`),
    empty: 'No batches scheduled ahead',
    emptyHint: 'Plan the next intake from the Batches screen.',
  }), { flush: true, right: h('a', { href: '#/batches', class: 'small' }, 'All batches →') });

  const paymentsCard = card('Recent receipts', dataTable({
    columns: [
      { key: 'receipt_no', label: 'Receipt', render: (r) => h('div', {},
        h('div', { class: 'strong mono' }, r.receipt_no),
        h('div', { class: 'small muted' }, `${r.student_name} · ${fmt.dateShort(r.paid_on)}`)) },
      { key: 'mode', label: 'Mode', render: (r) => badge(r.mode, 'navy') },
      { key: 'amount', label: 'Amount', align: 'right', render: (r) => h('span', { class: 'strong' }, fmt.money(r.amount)) },
    ],
    rows: d.recent_payments,
    onRow: (r) => api.openTab(`/api/payments/${r.id}/receipt`),
    empty: 'No payments recorded yet',
  }), { flush: true, right: h('a', { href: '#/payments', class: 'small' }, 'All payments →') });

  /*
   * No band of alerts under the tiles. Everything they announced is already on
   * this screen with the detail attached — the overdue figure sits on its own
   * tile with the Fees due card below it, follow-ups likewise — so the band
   * was the same news twice, pushing the cards it duplicated further down.
   */
  return h('div', {},
    tiles,
    h('div', { class: 'grid s21', style: { marginBottom: '14px' } }, trendCard, stageCard),
    h('div', { class: 'grid c2', style: { marginBottom: '14px' } }, dueCard, followCard),
    h('div', { class: 'grid s21', style: { marginBottom: '14px' } }, admissionsCard, courseCard),
    // two cards now the activity feed is gone, so they share the row evenly
    h('div', { class: 'grid c2' }, batchCard, paymentsCard));
  }

  const head = pageHead(greeting(), headSub(0), [
    h('button', { class: 'btn primary', onClick: () => navigate('/students') }, '+ Add Student'),
    h('button', { class: 'btn navy', onClick: () => navigate('/enquiries') }, '+ Add Enquiry'),
    h('button', { class: 'btn', onClick: () => navigate('/reports') }, 'Export Report'),
  ]);

  host.appendChild(head);
  host.appendChild(period.el);
  host.appendChild(bodyHost);

  // the rate is all-time, so it is read once and the clock keeps it company
  const first = await api.get('/api/dashboard', { from: range.from, to: range.to });
  head.querySelector('.sub').textContent = headSub(first.kpis.collection_rate);
  keepHeadCurrent(head, first.kpis.collection_rate);
  period.paint(range);
  clear(bodyHost).appendChild(draw(first));

  return host;
}

/* ------------------------------------------------------------ periods */
const pad = (n) => String(n).padStart(2, '0');
const asStr = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const todayStr = () => asStr(new Date());
const monthStartStr = () => todayStr().slice(0, 8) + '01';

/**
 * The presets, each returning a plain from/to pair.
 *
 * Built from a local Date and printed part by part rather than through
 * toISOString(), which converts to UTC — in IST that lands "this month" on the
 * last day of the previous one for anybody looking before half past five.
 */
function presets() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const startOfWeek = new Date(now);
  // Monday, the way a week is spoken about here
  startOfWeek.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const lastMonthStart = new Date(y, m - 1, 1);
  const lastMonthEnd = new Date(y, m, 0);
  return [
    { key: 'today', label: 'Today', from: todayStr(), to: todayStr() },
    { key: 'week', label: 'This week', from: asStr(startOfWeek), to: todayStr() },
    { key: 'month', label: 'This month', from: monthStartStr(), to: todayStr() },
    { key: 'last', label: 'Last month', from: asStr(lastMonthStart), to: asStr(lastMonthEnd) },
    { key: 'year', label: 'This year', from: `${y}-01-01`, to: todayStr() },
    // No "all time" button. The figure it produced — every rupee ever taken —
    // is already on the Collections report, and as a headline it only grows,
    // which makes it useless for telling a good month from a bad one. A date
    // far enough back in the boxes still reaches it.
  ];
}

/** How the chosen window should be spoken about on a tile. */
function periodWords(range) {
  const hit = presets().find((p) => p.from === range.from && p.to === range.to);
  const isToday = range.from === todayStr() && range.to === todayStr();
  if (hit) {
    return {
      isToday,
      of: { today: 'today', week: 'this week', month: 'this month', last: 'last month', year: 'this year' }[hit.key],
    };
  }
  return { isToday, of: `${fmt.dateShort(range.from)} – ${fmt.dateShort(range.to)}` };
}

/**
 * The period picker: the usual windows as buttons, and two date boxes for
 * anything else. The boxes always show the live range, so picking a preset and
 * then nudging one date by a day is a two-step job rather than a retype.
 */
function periodFilter(range, onChange) {
  const buttons = presets().map((p) => h('button', {
    class: 'btn sm', dataset: { preset: p.key },
    onClick: () => {
      range.from = p.from;
      range.to = p.to;
      onChange();
    },
  }, p.label));

  const from = h('input', {
    type: 'date', class: 'input', style: { maxWidth: '160px' }, value: range.from,
    onChange: (e) => { range.from = e.target.value; onChange(); },
  });
  const to = h('input', {
    type: 'date', class: 'input', style: { maxWidth: '160px' }, value: range.to,
    onChange: (e) => { range.to = e.target.value; onChange(); },
  });

  const el = h('div', {
    class: 'filters',
    style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
  },
  h('span', { class: 'small muted' }, 'Showing'),
  ...buttons,
  h('span', { class: 'small muted', style: { marginLeft: '6px' } }, 'or'),
  from,
  h('span', { class: 'small muted' }, 'to'),
  to);

  /** Light up whichever preset the current range happens to be. */
  const paint = (r) => {
    const hit = presets().find((p) => p.from === r.from && p.to === r.to);
    for (const b of buttons) {
      b.className = `btn sm${hit && b.dataset.preset === hit.key ? ' primary' : ''}`;
    }
    from.value = r.from;
    to.value = r.to;
  };

  return { el, paint };
}

/**
 * Greeting band, driven by the AM/PM half of the local clock:
 * every AM hour is morning, PM splits at 5 into afternoon and evening.
 */
function greeting(hour = new Date().getHours()) {
  if (hour < 12) return 'Good morning';    // 12:00 am – 11:59 am
  if (hour < 17) return 'Good afternoon';  // 12:00 pm –  4:59 pm
  return 'Good evening';                   //  5:00 pm – 11:59 pm
}

const headSub = (rate, now = new Date()) =>
  `${fmt.date(now)} · ${fmt.time(now)} · ${rate}% of billed fees collected overall`;

/**
 * The dashboard is the screen most likely to sit open all day, so the greeting,
 * date and clock are repainted rather than frozen at page load. The timer stops
 * itself once the header is no longer on screen — the router has no teardown hook.
 */
function keepHeadCurrent(head, rate) {
  const title = head.querySelector('h1');
  const sub = head.querySelector('.sub');
  const id = setInterval(() => {
    if (!document.body.contains(head)) { clearInterval(id); return; }
    const now = new Date();
    title.textContent = greeting(now.getHours());
    sub.textContent = headSub(rate, now);
  }, 30000);
}
