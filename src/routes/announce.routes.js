'use strict';
/**
 * Telling a batch something — chiefly the day their classes begin.
 *
 * Enrolling a student already sends them a welcome, but that goes out the
 * moment they pay, often weeks before anyone knows which morning to turn up on.
 * This is the second message: written once for a batch, addressed to each
 * student by name, and sent when the date is actually settled.
 *
 * Deliberately manual. Nothing here fires on its own — an announcement that
 * sends itself is an announcement nobody checked, and the whole point is that
 * the office says when.
 */

const { db } = require('../db');
const { requireRole, audit } = require('../auth');
const settings = require('../settings');
const mailer = require('../mailer');
const template = require('../template');
const util = require('../util');
const { str, badRequest, notFound, batchLabel } = util;

/*
 * Spelled out in full — "Monday, 17 August 2026". A class start date is read
 * once and acted on: 17/08 could be misread, and the weekday is what a student
 * actually plans around. Shared with the fee receipt note, which needs the
 * same care over the same timezone trap.
 */
const longDate = (iso) => util.longDate(iso) || str(iso);

function batchRow(id) {
  const b = db.get(
    `SELECT b.id, b.code, b.start_date, b.end_date, b.time_slot, b.mode, b.status,
            c.name AS course_name, s.name AS trainer_name
       FROM batches b
       JOIN courses c ON c.id = b.course_id
       LEFT JOIN staff s ON s.id = b.trainer_id
      WHERE b.id = ?`, [id],
  );
  if (!b) throw notFound('Batch not found');
  return b;
}

/**
 * Who is in the batch. A dropped enrollment is not told when class starts, but
 * everyone else is listed — including students with no email address, so the
 * screen can say who will be missed instead of quietly sending to fewer people
 * than the office thinks.
 */
function recipients(batchId) {
  return db.all(
    `SELECT s.id AS student_id, s.name, s.reg_no, s.email, s.phone,
            e.id AS enrollment_id, e.status AS enrollment_status
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
      WHERE e.batch_id = ? AND e.status <> 'Dropped'
      ORDER BY s.name`, [batchId],
  );
}

/**
 * The batches an announcement is for, in the order they were asked for.
 *
 * Accepts one id or many, from `batch_ids` or the older `batch_id`, so a link
 * or a saved habit of announcing to a single batch keeps working.
 */
function batchesFrom(value, fallback) {
  const raw = value === undefined || value === null || value === '' ? fallback : value;
  const list = (Array.isArray(raw) ? raw : String(raw).split(','))
    .map((v) => Number(String(v).trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  const seen = new Set();
  const ids = list.filter((id) => !seen.has(id) && seen.add(id));
  if (!ids.length) throw badRequest('Choose at least one batch', { batch_ids: 'Required' });
  return ids.map(batchRow);
}

/**
 * One student may sit in more than one of the chosen batches — two courses
 * running at once. They are written to once per batch, because the message is
 * about that batch's first morning and the two dates are different things to
 * say. Rows carry their batch so the screen can show which is which.
 */
function recipientsFor(batches) {
  return batches.flatMap((b) => recipients(b.id).map((r) => ({
    ...r,
    batch_id: b.id,
    batch_code: b.code,
    course_name: b.course_name,
    key: `${b.id}:${r.student_id}`,
  })));
}

/*
 * Placeholders and the empty-line rule live in template.js, shared with the
 * welcome email and the fee receipt note so all three behave alike.
 */
const fillTemplate = template.fill;

function varsFor(student, batch, startDate, institute) {
  return {
    name: student.name,
    course: batch.course_name,
    batch: batchLabel(batch.start_date, batch.code) || 'your batch',
    start_date: longDate(startDate),
    time: str(batch.time_slot),
    trainer: str(batch.trainer_name),
    mode: str(batch.mode),
    institute,
  };
}

module.exports = function register(router) {
  /** The batches, who would be written to, and the wording last saved. */
  router.get('/api/announcements/recipients', ({ user, query }) => {
    requireRole(user, 'admin');
    const batches = batchesFrom(query.batch_ids, query.batch_id);
    const rows = recipientsFor(batches);
    const s = settings.all();
    return {
      batches,
      batch: batches[0],          // what a single-batch caller used to read
      rows,
      with_email: rows.filter((r) => str(r.email)).length,
      without_email: rows.filter((r) => !str(r.email)).length,
      students: new Set(rows.map((r) => r.student_id)).size,
      template: {
        subject: s.class_start_subject || settings.DEFAULTS.class_start_subject,
        message: s.class_start_message || settings.DEFAULTS.class_start_message,
      },
      mail_mode: s.mail_mode === 'demo' ? 'demo' : 'smtp',
      mail_ready: mailer.isConfigured(),
    };
  });

  /**
   * Send it. `preview: 1` fills the template for the first recipient and stops
   * there — the same code path, so what is shown is what would go out rather
   * than a second rendering that can drift from the first.
   */
  router.post('/api/announcements/class-start', async ({ user, body }) => {
    requireRole(user, 'admin');
    const batches = batchesFrom(body.batch_ids, body.batch_id);

    /*
     * A date per batch, not one date for all of them.
     *
     * Batches start on different mornings — that is what makes them separate
     * batches — so a single date applied across a selection would be wrong for
     * every one but the first. `dates` maps batch id to the day being
     * announced; anything not named there falls back to the date already on
     * the batch, and a single batch may still send a bare `start_date`.
     */
    const given = body.dates && typeof body.dates === 'object' ? body.dates : {};
    const dateFor = {};
    for (const b of batches) {
      const picked = str(given[b.id] || given[String(b.id)])
        || (batches.length === 1 ? str(body.start_date) : '')
        || str(b.start_date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(picked)) {
        throw badRequest(
          batches.length === 1
            ? 'Pick the date the classes start'
            : `${b.code} has no start date to announce — give it one.`,
          { start_date: 'Required' },
        );
      }
      dateFor[b.id] = picked;
    }

    const subject = str(body.subject);
    const message = str(body.message);
    if (!subject) throw badRequest('The message needs a subject', { subject: 'Required' });
    if (!message) throw badRequest('There is nothing to send', { message: 'Required' });

    const s = settings.all();
    /*
     * Ticks are per student *per batch* — the same person in two batches can be
     * told about one and not the other. Older callers send plain student ids,
     * which are taken to mean that student wherever they appear.
     */
    const chosen = Array.isArray(body.student_ids) && body.student_ids.length
      ? new Set(body.student_ids.map(String))
      : null;
    const all = recipientsFor(batches);
    const picked = chosen
      ? all.filter((r) => chosen.has(r.key) || chosen.has(String(r.student_id)))
      : all;
    const skipped = picked.filter((r) => !str(r.email));
    const sendable = picked.filter((r) => str(r.email));
    const batchById = new Map(batches.map((b) => [b.id, b]));

    if (body.preview) {
      const who = sendable[0] || picked[0];
      if (!who) throw badRequest('Nobody is enrolled in the batch(es) you chose');
      const b = batchById.get(who.batch_id);
      const vars = varsFor(who, b, dateFor[b.id], s.institute_name);
      return {
        preview: {
          to: str(who.email) || `${who.name} — no email address on record`,
          subject: fillTemplate(subject, vars),
          text: fillTemplate(message, vars),
          batch: b.code,
        },
        recipients: sendable.length,
        skipped: skipped.length,
        batches: batches.length,
      };
    }

    if (!sendable.length) {
      throw badRequest(skipped.length
        ? 'Not one of the students you picked has an email address on their record.'
        : 'Pick at least one student to write to.');
    }
    if (!mailer.isConfigured()) {
      throw badRequest('Email is not set up yet — see Settings → Institute → Email.');
    }

    /*
     * The date the students are told and the date the portal holds must not
     * disagree — but changing a batch is the admin's decision, not a side
     * effect of writing to people, so it happens only when asked for.
     *
     * Done before a single message leaves: if this is going to fail it must
     * fail while the announcement can still be corrected, not after forty
     * students have already been told.
     */
    const batchesUpdated = [];
    if (body.update_batch) {
      for (const b of batches) {
        if (dateFor[b.id] === b.start_date) continue;
        db.run('UPDATE batches SET start_date = ? WHERE id = ?', [dateFor[b.id], b.id]);
        audit(user, 'update', 'batch', b.id, `start date ${b.start_date} → ${dateFor[b.id]}`);
        batchesUpdated.push(b.code);
      }
    }

    /*
     * One at a time, and one student's failure is not another's. The mailer
     * opens a connection per message, so a refused address, a typo or a
     * mid-way disconnection stops that student's mail and nothing else; the
     * reply says exactly who was reached and who was not.
     */
    const results = [];
    for (const r of sendable) {
      const b = batchById.get(r.batch_id);
      const vars = varsFor(r, b, dateFor[b.id], s.institute_name);
      const text = fillTemplate(message, vars);
      const html = template.toHtml(text);
      try {
        await mailer.send({ to: r.email, subject: fillTemplate(subject, vars), text, html });
        results.push({ student_id: r.student_id, name: r.name, email: r.email, batch: b.code, ok: true });
      } catch (err) {
        results.push({
          student_id: r.student_id, name: r.name, email: r.email, batch: b.code, ok: false, reason: err.message,
        });
      }
    }
    for (const r of skipped) {
      results.push({
        student_id: r.student_id, name: r.name, email: '', batch: r.batch_code, ok: false,
        reason: 'No email address on their student record',
      });
    }

    if (body.save_template) {
      settings.set('class_start_subject', subject);
      settings.set('class_start_message', message);
    }

    const sent = results.filter((r) => r.ok).length;
    // one line per batch, so the trail says which batch was told what and when
    for (const b of batches) {
      const mine = results.filter((r) => r.batch === b.code && r.ok).length;
      audit(user, 'create', 'announcement', b.id,
        `class start ${dateFor[b.id]} announced to ${mine} student(s) in ${b.code}`);
    }

    return {
      ok: true,
      batches: batches.map((b) => ({ code: b.code, start_date: dateFor[b.id] })),
      batch: batches[0].code,
      start_date: dateFor[batches[0].id],
      sent,
      failed: results.filter((r) => !r.ok && r.email).length,
      skipped: skipped.length,
      batches_updated: batchesUpdated,
      batch_updated: batchesUpdated.length > 0,
      demo: s.mail_mode === 'demo',
      results,
    };
  });
};
