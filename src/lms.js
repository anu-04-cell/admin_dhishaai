'use strict';
/**
 * Talking to the learning platform.
 *
 * The LMS is a separate application with its own database, its own logins and
 * its own idea of a course. This module is the only place that knows how to
 * reach it: everything else in the portal asks for "give this student access"
 * and gets back a username and a password to hand over.
 *
 * It signs in as an administrator — the same account a person would use — so
 * every rule the LMS enforces on its own admin screen is enforced on us too.
 * Nothing here writes to the LMS's files or database directly.
 */

const settings = require('./settings');
const { str, badRequest } = require('./util');

/*
 * The token lives for a week, but it is held in memory only: a restart, a
 * changed password or a changed address all mean signing in again, which is
 * cheap and cannot leave a stale credential lying in the database.
 */
let session = null;   // { token, until, forUrl, forEmail }

const isConfigured = () => {
  const s = settings.all();
  return !!(str(s.lms_base_url) && str(s.lms_admin_email) && str(s.lms_admin_password));
};

function config() {
  const s = settings.all();
  return {
    url: str(s.lms_base_url).replace(/\/+$/, ''),
    email: str(s.lms_admin_email),
    password: str(s.lms_admin_password),
    invite_subject: s.lms_invite_subject || settings.DEFAULTS.lms_invite_subject,
    invite_message: s.lms_invite_message || settings.DEFAULTS.lms_invite_message,
  };
}

/**
 * One request to the LMS.
 *
 * Every failure it can have — the address wrong, the server down, the office
 * network out, a password changed — comes back as a sentence naming the LMS,
 * because otherwise it reads on screen as though this portal is broken.
 */
async function call(method, path, { body, token, timeout = 15000 } = {}) {
  const { url } = config();
  if (!url) throw badRequest('The learning platform address is not set — Settings → LMS.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let res;
  try {
    res = await fetch(`${url}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw badRequest(`The learning platform at ${url} did not answer within 15 seconds.`);
    }
    throw badRequest(`Could not reach the learning platform at ${url} — ${err.message}`);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { error: text.slice(0, 200) }; }
  if (!res.ok) {
    const err = badRequest(data.error || `The learning platform refused that (${res.status}).`);
    err.lmsStatus = res.status;
    throw err;
  }
  return data;
}

/** Sign in as the administrator, reusing the token until it is stale. */
async function token() {
  const { url, email, password } = config();
  if (!email || !password) {
    throw badRequest('No learning-platform administrator account is set — Settings → LMS.');
  }
  const fresh = session
    && session.until > Date.now()
    && session.forUrl === url
    && session.forEmail === email;
  if (fresh) return session.token;

  let out;
  try {
    out = await call('POST', '/api/auth/login', { body: { email, password } });
  } catch (err) {
    if (err.lmsStatus === 401) {
      throw badRequest('The learning platform rejected that administrator email or password '
        + '— check Settings → LMS.');
    }
    throw err;
  }
  if (!out.token) throw badRequest('The learning platform did not return a sign-in token.');
  if (out.user && out.user.role !== 'admin' && out.user.role !== 'superadmin') {
    throw badRequest(`That learning-platform account is a ${out.user.role}, not an administrator `
      + '— it cannot create student logins.');
  }
  // Its tokens last seven days; half of that is plenty and leaves room to spare.
  session = {
    token: out.token, until: Date.now() + 3 * 86400000, forUrl: url, forEmail: email,
  };
  return session.token;
}

/** Forget the cached sign-in — used when the settings change. */
const forget = () => { session = null; };

const authed = async (method, path, body) => call(method, path, { body, token: await token() });

/** Is it there, and does the account work? Used by the Test button. */
async function ping() {
  const health = await call('GET', '/api/health');
  const t = await token();
  const courses = await call('GET', '/api/courses', { token: t });
  return {
    ok: true,
    url: config().url,
    version: health.version || null,
    courses: (courses || []).map((c) => ({ id: c.id, title: c.title, category: c.category })),
  };
}

const courses = async () => {
  const rows = await authed('GET', '/api/courses');
  return (rows || []).map((c) => ({ id: c.id, title: c.title, category: c.category }));
};

const students = async () => authed('GET', '/api/students');

/**
 * Create one student account.
 *
 * `enrolledCourses` is a list of LMS course ids. The LMS makes the login, the
 * student record, the enrolments and the progress rows in this single call —
 * and refuses with 409 if the email is already somebody's login, which is what
 * stops the same person being created twice.
 */
async function createStudent({ name, email, password, batchId, phone, courseIds, regNo }) {
  return authed('POST', '/api/students', {
    name,
    email,
    password,
    batchId: batchId || '',
    phone: phone || '',
    /*
     * The register number goes across so the same person carries the same
     * identity in both systems — a trainer looking at the LMS can say who
     * DA-2026-0042 is without going through the email address. Corporate
     * attendees are not on the register and send an empty string.
     *
     * The LMS ignores this until Part 2 edit 6 is deployed; sending it early
     * is harmless, as unknown fields are simply dropped.
     */
    regNo: regNo || '',
    enrolledCourses: courseIds || [],
  });
}

/**
 * Withdraw or restore a student's way in.
 *
 * The account and everything they have done on it stay where they are — this
 * only decides whether the login works, which is what leaving the institution
 * should mean. The LMS checks the flag on every request, not only at sign-in,
 * so a session opened this morning stops working now rather than next week.
 */
async function setSuspended(lmsStudentId, suspended) {
  return authed('PUT', `/api/students/${Number(lmsStudentId)}/suspended`, { suspended: !!suspended });
}

module.exports = {
  isConfigured, config, ping, courses, students, createStudent, setSuspended, forget, token,
};
