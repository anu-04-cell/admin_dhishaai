'use strict';
/**
 * Giving students access to the learning platform.
 *
 * The office enrolls a student here; the student sits the course over there.
 * This is the join between the two: press a button and an LMS account exists,
 * enrolled on the right course, with a password to hand over.
 *
 * Built for the corporate case as much as the walk-in one — twenty people in a
 * client's office on a Monday morning, each needing a login before the session
 * starts. So access is issued to a list of students in one go, and the reply is
 * a table that can be read out, printed or emailed.
 */

const crypto = require('crypto');
const { db } = require('../db');
const { requireRole, audit } = require('../auth');
const lms = require('../lms');
const settings = require('../settings');
const mailer = require('../mailer');
const template = require('../template');
const { str, badRequest, notFound } = require('../util');

/*
 * Characters nobody misreads off a printed slip or over a phone: no O/0, no
 * l/1/I. This password is said once and then replaced, so being easy to
 * transcribe matters more than being hard to guess.
 */
const CLEAR = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';
const pick = (s) => s[crypto.randomInt(s.length)];
const newPassword = () => `${Array.from({ length: 5 }, () => pick(CLEAR)).join('')}`
  + `-${Array.from({ length: 4 }, () => pick(DIGITS)).join('')}`;

/**
 * The address a student signs in with.
 *
 * Their own, whenever there is one — it is the address the login details are
 * sent to, and the one they will remember. Only when a student has none does
 * the portal make an identifier from their name, which works as a username but
 * cannot receive mail, so those credentials have to be handed over in person.
 */
function loginFor(student) {
  const own = str(student.email).toLowerCase();
  if (own) return { login: own, generated: false };
  const base = str(student.name).toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 40) || 'student';
  const domain = (str(settings.all().email).split('@')[1] || 'dhishaai.com').toLowerCase();
  // the registration number keeps two people of the same name apart
  const tail = str(student.reg_no).replace(/[^a-z0-9]+/gi, '').slice(-4).toLowerCase();
  return { login: `${base}${tail ? `.${tail}` : ''}@${domain}`, generated: true };
}

/** Our students, with what the LMS side of them looks like. */
function roster(where = '', args = []) {
  return db.all(
    `SELECT s.id, s.name, s.reg_no, s.email, s.phone, s.status,
            s.lms_student_id, s.lms_email, s.lms_access_at, s.lms_suspended_at,
            (SELECT GROUP_CONCAT(c.name, ' · ') FROM enrollments e
               JOIN courses c ON c.id = e.course_id
              WHERE e.student_id = s.id AND e.status <> 'Dropped') AS courses,
            (SELECT b.code FROM enrollments e
               LEFT JOIN batches b ON b.id = e.batch_id
              WHERE e.student_id = s.id AND e.status <> 'Dropped'
              ORDER BY e.id DESC LIMIT 1) AS batch_code
       FROM students s ${where}
      ORDER BY s.name`, args,
  );
}

/* ------------------------------------------------------------- corporate */

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** "anil.kumar" -> "Anil Kumar", for a line that gave an address and no name. */
const nameFromEmail = (email) => str(email).split('@')[0]
  .split(/[._-]+/).filter(Boolean)
  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  .join(' ') || 'Attendee';

/**
 * Turn whatever was pasted in into a list of people.
 *
 * It arrives from a client's HR department in whatever shape their spreadsheet
 * happened to be — bare addresses, "Name <address>", "Name, address" — and
 * retyping twenty of them is exactly the work this screen exists to avoid. So
 * all three are read, duplicates are dropped, and anything unreadable is handed
 * back rather than silently skipped.
 */
function parsePeople(raw) {
  const people = [];
  const rejected = [];
  const seen = new Set();

  for (const line of str(raw).split(/[\r\n;]+/)) {
    const s = line.trim();
    if (!s) continue;

    let name = '';
    let email = '';
    const angled = s.match(/^(.*?)<([^>]+)>\s*$/);
    if (angled) {
      name = angled[1].trim().replace(/^["']|["']$/g, '').trim();
      email = angled[2].trim();
    } else {
      // a comma or a space between the name and the address, either way round
      const bits = (s.includes(',') ? s.split(',') : s.split(/\s+/)).map((b) => b.trim()).filter(Boolean);
      const at = bits.findIndex((b) => b.includes('@'));
      if (at < 0) { rejected.push(s); continue; }
      email = bits[at];
      name = bits.filter((_, i) => i !== at).join(' ').trim();
    }

    email = email.toLowerCase();
    if (!EMAIL.test(email)) { rejected.push(s); continue; }
    if (seen.has(email)) continue;
    seen.add(email);
    people.push({ name: name || nameFromEmail(email), email });
  }
  return { people, rejected };
}

/** Everyone given corporate access, newest company first. */
const corporateRows = () => db.all(
  `SELECT id, company, name, email, lms_student_id, lms_suspended_at,
          emailed_at, created_at
     FROM lms_corporate
    ORDER BY created_at DESC, name`,
);

/**
 * The one email a new login gets: where to go, who they are, what to type.
 *
 * Shared by both ways in, because a student and a corporate attendee are told
 * exactly the same thing and the wording is edited in one place in Settings.
 */
async function sendInvite({ cfg, s, login, password, name, courseNames }) {
  const vars = {
    name,
    login,
    password,
    // empty on purpose for a corporate attendee, who is on no course of ours:
    // template.fill drops a line whose placeholders are all empty, so the
    // "Course: {course}" line disappears rather than reading "Course:"
    course: courseNames || '',
    lms_url: cfg.url,
    institute: s.institute_name,
  };
  const text = template.fill(cfg.invite_message, vars);
  await mailer.send({
    to: login,
    subject: template.fill(cfg.invite_subject, vars),
    text,
    html: template.toHtml(text),
  });
}

module.exports = function register(router) {
  /** Everything the LMS screen needs: settings, mapping and who has access. */
  router.get('/api/lms/status', ({ user }) => {
    requireRole(user, 'admin');
    const s = settings.all();
    const rows = roster();
    return {
      configured: lms.isConfigured(),
      url: str(s.lms_base_url),
      admin_email: str(s.lms_admin_email),
      students: rows,
      with_access: rows.filter((r) => r.lms_student_id).length,
      without_access: rows.filter((r) => !r.lms_student_id).length,
      suspended: rows.filter((r) => r.lms_student_id && r.lms_suspended_at).length,
      corporate: corporateRows(),
      template: { subject: s.lms_invite_subject, message: s.lms_invite_message },
      mail_ready: mailer.isConfigured(),
      // demo mode keeps the message instead of delivering it — the screen has to
      // say so, or the office believes twenty people were sent their password
      mail_mode: s.mail_mode === 'demo' ? 'demo' : 'smtp',
    };
  });

  /** Is it there, is the account right, and what courses does it hold? */
  router.post('/api/lms/test', async ({ user }) => {
    requireRole(user, 'admin');
    lms.forget();
    return lms.ping();
  });

  /**
   * Give a list of students access.
   *
   * One at a time, and one failure is not another's: an address the LMS
   * already knows, or a network that drops halfway through twenty people,
   * stops that student and nothing else. The reply says exactly who was given
   * what, and every password appears in it once — none is stored here, and a
   * lost one is answered with a new account rather than a lookup.
   */
  router.post('/api/lms/access', async ({ user, body }) => {
    requireRole(user, 'admin');
    if (!lms.isConfigured()) {
      throw badRequest('The learning platform is not set up yet — Settings → LMS.');
    }
    const ids = (Array.isArray(body.student_ids) ? body.student_ids : [])
      .map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
    if (!ids.length) throw badRequest('Choose at least one student');

    const marks = ids.map(() => '?').join(',');
    const rows = roster(`WHERE s.id IN (${marks})`, ids);
    if (!rows.length) throw notFound('Those students were not found');

    // a sign-in before the loop: if the account is wrong, fail now rather than
    // after eight of twenty people already have logins
    await lms.token();

    const cfg = lms.config();
    const s = settings.all();
    const sendMail = body.email_them !== false && mailer.isConfigured();
    const results = [];

    for (const r of rows) {
      if (r.lms_student_id) {
        results.push({
          student_id: r.id, name: r.name, login: r.lms_email, ok: false, skipped: true,
          reason: 'Already has access',
        });
        continue;
      }
      const { login, generated } = loginFor(r);
      const password = newPassword();
      try {
        // no course is sent: the portal's job is the way in, and what they
        // study is decided on the learning platform itself
        const made = await lms.createStudent({
          name: r.name,
          email: login,
          password,
          batchId: r.batch_code || '',
          phone: r.phone || '',
          regNo: r.reg_no || '',
        });
        db.run(
          `UPDATE students SET lms_student_id = ?, lms_email = ?, lms_access_at = ?
            WHERE id = ?`,
          [made.id, login, new Date().toISOString(), r.id],
        );
        audit(user, 'create', 'lms_access', r.id, `${r.name} → ${login}`);

        let emailed = false;
        let emailError = null;
        if (sendMail && !generated) {
          try {
            await sendInvite({
              cfg, s, login, password, name: r.name, courseNames: r.courses,
            });
            emailed = true;
          } catch (err) { emailError = err.message; }
        }
        results.push({
          student_id: r.id,
          name: r.name,
          login,
          password,
          generated_login: generated,
          course_names: r.courses || '',
          ok: true,
          emailed,
          reason: emailError
            || (generated ? 'No email on their record — hand these over in person' : null),
        });
      } catch (err) {
        results.push({
          student_id: r.id, name: r.name, login, ok: false, reason: err.message,
        });
      }
    }

    const made = results.filter((r) => r.ok).length;
    audit(user, 'create', 'lms_access', null,
      `${made} of ${rows.length} student(s) given LMS access`);
    return {
      ok: true,
      url: cfg.url,
      created: made,
      skipped: results.filter((r) => r.skipped).length,
      failed: results.filter((r) => !r.ok && !r.skipped).length,
      emailed: results.filter((r) => r.emailed).length,
      results,
    };
  });

  /**
   * A room full of people at a client's office, in one paste.
   *
   * The institute is invited to a company for a week. Twenty people turn up,
   * none of them on the student register — the company is the customer, not
   * each attendee — and nobody is going to sit with each of them making an
   * account. So their addresses arrive as a list, however HR happened to send
   * it, and one press gives every one of them a login and posts it to them.
   *
   * Their company name is what the LMS records as the batch, so a trainer
   * looking at the platform sees the cohort rather than twenty strangers.
   */
  router.post('/api/lms/corporate', async ({ user, body }) => {
    requireRole(user, 'admin');
    if (!lms.isConfigured()) {
      throw badRequest('The learning platform is not set up yet — Settings → Learning portal.');
    }

    const company = str(body.company).trim();
    if (!company) throw badRequest('Say which company this is for — it is how the list is grouped afterwards.');

    const { people, rejected } = parsePeople(body.people);
    if (!people.length) {
      throw badRequest(rejected.length
        ? 'None of those lines had an email address in them.'
        : 'Paste the list of people first.');
    }

    // a sign-in before the loop: a wrong account fails now, not after eight of
    // twenty people already have logins
    await lms.token();

    const cfg = lms.config();
    const s = settings.all();
    const sendMail = body.email_them !== false && mailer.isConfigured();
    const results = [];

    for (const person of people) {
      const already = db.get(
        'SELECT id, company, lms_student_id FROM lms_corporate WHERE email = ?', [person.email],
      );
      if (already && already.lms_student_id) {
        results.push({
          name: person.name, login: person.email, ok: false, skipped: true,
          reason: `Already has access${already.company !== company ? ` (${already.company})` : ''}`,
        });
        continue;
      }

      const password = newPassword();
      try {
        const made = await lms.createStudent({
          name: person.name,
          email: person.email,
          password,
          batchId: company,
          phone: '',
        });
        const now = new Date().toISOString();
        db.run(
          `INSERT INTO lms_corporate(company, name, email, lms_student_id, created_at)
                VALUES(?,?,?,?,?)
           ON CONFLICT(email) DO UPDATE SET company = excluded.company, name = excluded.name,
                lms_student_id = excluded.lms_student_id, lms_suspended_at = NULL`,
          [company, person.name, person.email, made.id, now],
        );
        audit(user, 'create', 'lms_corporate', null, `${person.name} <${person.email}> · ${company}`);

        let emailed = false;
        let emailError = null;
        if (sendMail) {
          try {
            await sendInvite({
              cfg, s, login: person.email, password, name: person.name, courseNames: '',
            });
            emailed = true;
            db.run('UPDATE lms_corporate SET emailed_at = ? WHERE email = ?', [now, person.email]);
          } catch (err) { emailError = err.message; }
        }

        results.push({
          name: person.name,
          login: person.email,
          password,
          course_names: company,   // shown as "Group" in the table handed over
          ok: true,
          emailed,
          reason: emailError || (sendMail ? null : 'Email is not set up — hand these over yourself'),
        });
      } catch (err) {
        results.push({ name: person.name, login: person.email, ok: false, reason: err.message });
      }
    }

    const made = results.filter((r) => r.ok).length;
    audit(user, 'create', 'lms_corporate', null,
      `${made} of ${people.length} corporate login(s) for ${company}`);
    return {
      ok: true,
      url: cfg.url,
      company,
      created: made,
      skipped: results.filter((r) => r.skipped).length,
      failed: results.filter((r) => !r.ok && !r.skipped).length,
      emailed: results.filter((r) => r.emailed).length,
      rejected,
      results,
    };
  });

  /** Withdraw a corporate attendee's access, or give it back. */
  router.put('/api/lms/corporate/:id', async ({ user, params, body }) => {
    requireRole(user, 'admin');
    const row = db.get('SELECT * FROM lms_corporate WHERE id = ?', [params.id]);
    if (!row) throw notFound('Not found');
    if (!row.lms_student_id) throw badRequest(`${row.name} has no learning-portal login to withdraw.`);

    const suspended = body.suspended !== false;
    await lms.setSuspended(row.lms_student_id, suspended);
    db.run('UPDATE lms_corporate SET lms_suspended_at = ? WHERE id = ?',
      [suspended ? new Date().toISOString() : null, row.id]);
    audit(user, 'update', 'lms_corporate', row.id,
      `${suspended ? 'withdrew' : 'restored'} access for ${row.name} <${row.email}>`);
    return { ok: true, suspended, name: row.name };
  });

  /**
   * Withdraw a student's access, or give it back.
   *
   * What leaving the institution should mean: the login stops working, and
   * everything they did keeps existing. Their progress, quiz results and
   * anything they earned are untouched, so a student who returns — or whose
   * payment clears a week late — is switched back on rather than started again
   * from nothing with a new password.
   *
   * The LMS is told first. Only if it agrees does the portal write it down,
   * for the same reason giving access works that way round: the screen must
   * never claim something the learning platform has not actually done.
   */
  router.put('/api/lms/access/:id', async ({ user, params, body }) => {
    requireRole(user, 'admin');
    const row = db.get(
      'SELECT id, name, lms_student_id, lms_email, lms_suspended_at FROM students WHERE id = ?',
      [params.id],
    );
    if (!row) throw notFound('Student not found');
    if (!row.lms_student_id) throw badRequest(`${row.name} has no learning-portal login to withdraw.`);

    const suspended = body.suspended !== false;
    await lms.setSuspended(row.lms_student_id, suspended);

    db.run('UPDATE students SET lms_suspended_at = ? WHERE id = ?',
      [suspended ? new Date().toISOString() : null, row.id]);
    audit(user, 'update', 'lms_access', row.id,
      `${suspended ? 'withdrew' : 'restored'} learning-portal access for ${row.name}`);
    return { ok: true, suspended, name: row.name, login: row.lms_email };
  });

  /**
   * Forget the link on our side. The LMS account is left exactly as it is —
   * so this does NOT stop anyone signing in. It is for tidying up after an
   * account was removed on the learning platform by hand; to actually take
   * access away, use the route above.
   */
  router.del('/api/lms/access/:id', ({ user, params }) => {
    requireRole(user, 'admin');
    const row = db.get('SELECT id, name, lms_email FROM students WHERE id = ?', [params.id]);
    if (!row) throw notFound('Student not found');
    db.run(
      `UPDATE students SET lms_student_id = NULL, lms_email = NULL, lms_access_at = NULL
        WHERE id = ?`, [params.id],
    );
    audit(user, 'delete', 'lms_access', params.id, `link to ${row.lms_email} removed`);
    return { ok: true };
  });
};
