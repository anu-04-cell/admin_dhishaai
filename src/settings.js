'use strict';
/** Key/value institute settings with sane defaults and number-series helpers. */

const { db } = require('./db');
const { nowIso } = require('./util');

const DEFAULTS = {
  institute_name: 'Dhishaai Complete Analytics',
  tagline: 'Complete Analytics',
  address: '',
  city: '',
  phone: '',
  email: 'contactus@dhishaai.com',
  website: '',
  gstin: '',
  currency: '₹',
  currency_code: 'INR',
  academic_year: String(new Date().getFullYear()),
  reg_prefix: 'DA',
  receipt_prefix: 'RCPT',
  default_tax_percent: '18',   // GST, added on top of the fee after any discount
  fee_due_reminder_days: '7',

  /*
   * How mail leaves the building.
   *   smtp — a real mail server, needs the credentials below
   *   demo — nothing is sent; each message is captured and can be opened from
   *          Settings → Email → Demo outbox. Useful for showing the flow
   *          before a mailbox is set up.
   */
  mail_mode: 'smtp',

  // outgoing email — see src/mailer.js
  smtp_host: '',
  smtp_port: '587',
  smtp_secure: '',             // '1' forces TLS from the first byte (port 465)
  smtp_user: '',
  smtp_pass: '',
  smtp_from_name: '',
  smtp_from_email: '',

  /*
   * What goes out automatically when a new enquiry is logged.
   *
   * The thank-you a lead receives is the institute's first written word to
   * someone who has not decided yet, so it belongs to the office rather than
   * to this file. {name} {course} {followup_date} {counsellor} {institute}
   * {phone} {email} {contact} are filled in per lead, and a line whose
   * placeholders all came back empty is dropped — "We plan to call you on or
   * before" is not a sentence when no call has been booked.
   *
   * {course} falls back to "our courses" when the lead has not named one, so
   * the sentence still reads.
   */
  enquiry_ack_enabled: '1',        // acknowledge the lead
  enquiry_notify_internal: '',     // and copy the institute inbox
  enquiry_ack_subject: 'Thanks for your enquiry — {institute}',
  enquiry_ack_message: [
    'Dear {name},',
    '',
    'Thank you for enquiring about {course}. We have your details and one of',
    'our counsellors will be in touch shortly.',
    'We plan to call you on or before {followup_date}.',
    '',
    'If you need anything sooner, reach us on {contact}.',
    '',
    '{institute}',
  ].join('\n'),

  // ...and when a student is enrolled. {name} {course} {batch} {institute}
  // are substituted; the text is editable under Settings → Email.
  enroll_welcome_enabled: '1',
  enroll_welcome_subject: 'Welcome to DhishaAI Complete Analytics!',
  enroll_welcome_message: [
    'Hi,',
    '',
    'Welcome to DhishaAI Complete Analytics!',
    '',
    "We're excited to have you with us. We will keep you updated with the class",
    'schedule and other important announcements.',
    '',
    'Thank you, and welcome aboard!',
  ].join('\n'),

  /*
   * The short note that travels with an emailed fee receipt.
   *
   * Deliberately brief. The receipt below it — and the copy attached — already
   * carries the number, the date, the mode, the tax, what has been paid to date
   * and what is left, so repeating any of that in the covering note only gives
   * two places for the same figure to be read from. The note says who it is
   * for, what was received and what it was for; the bill says the rest.
   *
   * Any of these may be used if the office wants more said in words:
   * {name} {amount} {amount_words} {receipt_no} {date} {mode} {reference}
   * {course} {batch} {total_fee} {paid_so_far} {balance} {fully_paid}
   * {next_due} {next_due_date} {next_due_label} {institute} {phone} {email}
   * {terms} — and a line whose values are all empty is left out.
   */
  receipt_email_subject: 'Fee receipt {receipt_no} — {institute}',
  receipt_email_message: [
    'Dear {name},',
    '',
    'Thank you — we have received {amount} towards {course}.',
    '',
    'Your receipt is below, and attached to this email so you can save or print it.',
    '',
    '{institute}',
    '{phone}',
  ].join('\n'),

  /*
   * The second message a student gets: not "you are enrolled" but "this is the
   * morning to turn up". Sent by hand from Settings → Announcements once the
   * date is settled, so the wording is kept here and the sending is not.
   * {name} {course} {batch} {start_date} {time} {trainer} {mode} {institute}
   * are filled in per student; a line whose only value is empty is dropped.
   */
  /*
   * The learning platform students actually sit their course on.
   *
   * The portal signs in to it as an administrator to create student accounts,
   * which is why an account of its own is needed here. The password is held
   * like the mail password — server-side, masked on its way to any browser.
   */
  lms_base_url: 'https://lms.dhishaai.com',
  lms_admin_email: '',
  lms_admin_password: '',
  /*
   * What a student is told when their access is emailed to them.
   * {name} {login} {password} {course} {lms_url} {institute} are filled in.
   */
  lms_invite_subject: 'Your {institute} learning portal login',
  lms_invite_message: [
    'Hi {name},',
    '',
    'Your login for the {institute} learning portal is ready.',
    '',
    'Website: {lms_url}',
    'Username: {login}',
    'Password: {password}',
    '',
    'Course: {course}',
    '',
    'This password was issued by the office. Please replace it with one only',
    'you know, here:',
    '{lms_url}/change-password',
    '',
    '{institute}',
  ].join('\n'),

  class_start_subject: 'Your {course} classes begin on {start_date}',
  class_start_message: [
    'Hi {name},',
    '',
    'Your {course} training with {institute} begins on {start_date}.',
    '',
    'Batch: {batch}',
    'Timings: {time}',
    'Trainer: {trainer}',
    '',
    'Please be ready a few minutes early on the first day. If anything is',
    'unclear before then, simply reply to this email and we will help.',
    '',
    'See you in class!',
    '{institute}',
  ].join('\n'),

  terms: 'Fees once paid are non-refundable. Please retain this receipt for your records.',
};

function all() {
  const rows = db.all('SELECT key, value FROM settings');
  const out = { ...DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

/*
 * The mail password is the one setting that must never leave the server: both
 * /api/meta and /api/settings are readable by any signed-in user. It goes out
 * as a mask, and a mask coming back means "leave it as it is".
 */
const SECRET_KEYS = ['smtp_pass', 'lms_admin_password'];
const MASK = '••••••••';

/** Settings as the browser may see them. */
function publicAll() {
  const out = all();
  for (const k of SECRET_KEYS) if (out[k]) out[k] = MASK;
  return out;
}

const isMask = (v) => String(v) === MASK;

function get(key, fallback) {
  const row = db.get('SELECT value FROM settings WHERE key = ?', [key]);
  if (row) return row.value;
  return DEFAULTS[key] !== undefined ? DEFAULTS[key] : fallback;
}

function set(key, value) {
  db.run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?,?,?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value == null ? '' : String(value), nowIso()],
  );
}

/**
 * Next registration number, e.g. DA-2026-0042.
 * Derived from the highest existing suffix for this year so gaps never repeat.
 */
function nextRegNo(stem) {
  /*
   * The stem says which course the student came in on — DS for Data Science,
   * DE for Data Engineering — so a registration number reads as what it is.
   * Each stem counts on its own, so DA-2026-0007 and DS-2026-0007 are two
   * different people and neither number was skipped to avoid the other.
   * No stem given falls back to the institute's, which is what the register
   * did before any of this.
   */
  const clean = String(stem || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  const prefix = `${clean || get('reg_prefix')}-${new Date().getFullYear()}-`;
  const last = db.get(
    'SELECT reg_no FROM students WHERE reg_no LIKE ? ORDER BY reg_no DESC LIMIT 1',
    [`${prefix}%`],
  );
  const n = last ? (parseInt(String(last.reg_no).slice(prefix.length), 10) || 0) + 1 : 1;
  return prefix + String(n).padStart(4, '0');
}

/** Next receipt number, e.g. RCPT-2026-000137. */
function nextReceiptNo() {
  const prefix = `${get('receipt_prefix')}-${new Date().getFullYear()}-`;
  const last = db.get(
    'SELECT receipt_no FROM payments WHERE receipt_no LIKE ? ORDER BY receipt_no DESC LIMIT 1',
    [`${prefix}%`],
  );
  const n = last ? (parseInt(String(last.receipt_no).slice(prefix.length), 10) || 0) + 1 : 1;
  return prefix + String(n).padStart(6, '0');
}

module.exports = {
  DEFAULTS, SECRET_KEYS, MASK, isMask, all, publicAll, get, set, nextRegNo, nextReceiptNo,
};
