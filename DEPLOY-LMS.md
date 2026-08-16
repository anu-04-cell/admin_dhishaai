the # Deploying the LMS-access feature

Two separate applications, two separate jobs. **Both parts are written and
tested. Neither has been put on the live server.**

- **Part 1 — the admin portal.** Giving access, withdrawing it, corporate batches.
- **Part 2 — the LMS.** Six edits to `index.js`: honouring a withdrawal, letting
  a student replace the password the office emailed them, and carrying the
  register number across so a student has one identity in both systems.

Part 1 works on its own — giving access needs nothing from Part 2, because
creating a student is an endpoint the LMS already has. Two things stay broken
until Part 2 ships: **withdrawing** (the endpoint returns 404) and **a student
changing their own password** (there is no such screen today).

---

# PART 1 · Dhishaai Admin Portal

Eight files. Two are brand new — nothing else in the portal reads them, so copying
them in changes nothing until the small edits below are made as well.

Working copy: `C:\Users\Anusha S N\dhishaai-admin`

| # | File | What to do | Risk |
|---|------|-----------|------|
| 1 | `src/lms.js` | **new file** — copy whole | none, nothing reads it yet |
| 2 | `src/routes/lms.routes.js` | **new file** — copy whole | none until step 3 |
| 3 | `server.js` | add one word to a list | one line |
| 4 | `src/db.js` | add 5 lines | adds 5 empty columns |
| 5 | `src/settings.js` | add 5 keys + 1 word | adds 5 settings |
| 6 | `src/schema.sql` | append one new table | adds an empty table |
| 7 | `public/assets/css/app.css` | append the `.sw` block | new styles only |
| 8 | `public/assets/js/pages/settings.js` | copy whole file | the screen only |

Apply them **in this order**. Steps 1–2 are inert on their own, so a half-finished
deployment cannot break anything that is already working.

**What the screen ends up with:** one card to connect to the LMS, then two ways in —

- **Student access** — everyone on the register, with a switch each. On creates
  their login and emails it; off stops it working. Newly admitted students appear
  here automatically with the switch off.
- **Corporate access** — for teaching at a client's office. Paste the addresses
  their HR sent, pick the company and course, and everyone is created and emailed
  in one press. They are *not* added to the student register.

---

## 1 · `src/lms.js` — NEW FILE

Copy the whole file across. It is the only thing in the portal that talks to the
LMS: it signs in as an administrator, holds the token in memory for three days,
and turns every possible failure — wrong address, server off, network out, wrong
password — into a sentence that names the LMS, so it never reads on screen as
though the portal itself is broken.

Nothing else in the portal imports it yet, so this file alone changes nothing.

---

## 2 · `src/routes/lms.routes.js` — NEW FILE

Copy the whole file across. Five endpoints:

```
GET    /api/lms/status         the screen's data: settings and both rosters
POST   /api/lms/test           is it there, and is the admin account right

POST   /api/lms/access         students: create the logins   <- the one that matters
PUT    /api/lms/access/:id     students: withdraw or restore     (needs Part 2)
DELETE /api/lms/access/:id     forget the link on our side (leaves the LMS alone,
                               so it does NOT stop anyone signing in)

POST   /api/lms/corporate      a pasted list -> logins, all emailed
PUT    /api/lms/corporate/:id  an attendee: withdraw or restore  (needs Part 2)
```

**The rule you asked about is at lines 173–185.** The order is: create the account
on the LMS **first**, and only if the LMS accepts does the portal write
`lms_student_id` against that student:

```js
const made = await lms.createStudent({ ... });   // if this throws, nothing below runs
db.run(
  `UPDATE students SET lms_student_id = ?, lms_email = ?, lms_access_at = ?
    WHERE id = ?`,
  [made.id, login, new Date().toISOString(), r.id],
);
```

If the LMS refuses, nothing is written here, that student's row comes back red with
the reason, and they stay in the tick list. The portal can never claim a student
has access unless the LMS actually took them.

Two more things worth knowing before it goes live:

- The admin sign-in happens **before** the loop (`await lms.token()`), so a wrong
  password fails on person zero rather than after eight of twenty already have logins.
- One student failing does not stop the rest — each is caught on its own.

Registering the routes is step 3. Until then this file is never loaded.

---

## 3 · `server.js` — one line

Find the route list (around **line 33**) and add `'lms'`:

```js
for (const file of [
  'auth', 'dashboard', 'enquiries', 'students', 'courses', 'batches',
  'fees', 'enrollments', 'payments', 'attendance', 'staff', 'placements',
  'tasks', 'expenses', 'reports', 'announce', 'import', 'lms', 'settings',
//                                                        ^^^^^  add this
]) {
  require(`./src/routes/${file}.routes`)(router);
}
```

The order in the list does not matter. This is the line that switches the feature on.

---

## 4 · `src/db.js` — four new columns

Find `ADDED_COLUMNS` and add these four entries at the end of the array
(around **line 141**):

```js
  /*
   * The link to the learning platform. A student carries the LMS account made
   * for them, so the office can see at a glance who has access and switching
   * someone on twice cannot make a second account. What they study is decided
   * over there — the portal's job ends at the login.
   */
  ['students', 'lms_student_id', 'INTEGER'],
  ['students', 'lms_email', 'TEXT'],
  ['students', 'lms_access_at', 'TEXT'],
  // set when access is withdrawn; cleared when it is given back
  ['students', 'lms_suspended_at', 'TEXT'],
];
```

**Safe on a live database.** These are `ALTER TABLE ADD COLUMN` on start-up, they
run once, they are all nullable, and every existing row simply gets an empty value.
No existing data is read or rewritten. Do **not** touch `schema.sql` — new columns
belong here, which is how the portal upgrades a database that already has data in it.

---

## 5 · `src/settings.js` — five new settings

**5a.** In `DEFAULTS`, add this block (it sits around **line 126**, after the
receipt message):

```js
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
```

That last link is the page added by **Edit 5 of Part 2**. Until Part 2 is
deployed the link 404s, so if you are shipping Part 1 alone, take those three
lines out and put back `Please sign in and change this password to one of your
own.` The wording is editable in Settings either way.

**5b.** Around **line 182**, add `lms_admin_password` to the secrets list:

```js
const SECRET_KEYS = ['smtp_pass', 'lms_admin_password'];
//                               ^^^^^^^^^^^^^^^^^^^^  add this
```

**This second edit is not optional.** `SECRET_KEYS` is what masks a value on its way
to the browser. Without it the LMS administrator password would be readable by any
signed-in user of the portal — including a counsellor — through `/api/settings`.

---

## 6 · `src/schema.sql` — one new table

Append this to the end of the file. Corporate attendees are not students — the
company is the customer, not each person — so they get a table of their own
rather than being pushed onto the register:

```sql
-- ------------------------------------------------ corporate LMS access
CREATE TABLE IF NOT EXISTS lms_corporate (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  company          TEXT NOT NULL,
  name             TEXT NOT NULL,
  email            TEXT NOT NULL,
  lms_student_id   INTEGER,
  lms_suspended_at TEXT,
  emailed_at       TEXT,
  created_at       TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_lmscorp_email   ON lms_corporate(email);
CREATE INDEX        IF NOT EXISTS idx_lmscorp_company ON lms_corporate(company);
```

`CREATE TABLE IF NOT EXISTS` runs on every start-up and does nothing once the
table is there. It cannot touch anything that already exists. The unique index on
`email` is what stops the same person being created twice.

---

## 7 · `public/assets/css/app.css` — the access switch

Append the `.sw` block from the end of the working copy's stylesheet. It is new
class names only — no existing rule is changed, so nothing that looks right today
can start looking wrong.

Access is shown as a switch rather than a button because it is a state, not an
errand: down a column of twenty names a switch says who is in and who is out,
where twenty identical buttons reading "Withdraw access" say only what would
happen if you pressed one. It is a real `<input type="checkbox">` underneath, so
the keyboard and screen readers keep working.

---

## 8 · `public/assets/js/pages/settings.js` — copy the whole file

This file changed in three places, and one of them is a 290-line function. Copying
the whole file is safer than three hand-patches. It is a browser file — no restart
needed for it, just a page reload.

For reference, what is different:

- **line 22** — a tab entry: `{ key: 'lms', label: 'Learning portal' },`
- **line 42** — `lms` added to the view map:
  `const view = { institute, users, announce, lms, audit, import: importSheet, data, about }[tab];`
- **lines 664–1010** — the whole `async function lms()`: the three cards
  (the portal · student access · corporate access), `showAccessResult()` —
  the modal that shows the passwords once with a Copy-all button — and
  `setAccess()`, which withdraws a student's access or gives it back.
- inside it, **Test the connection saves the form before testing**. Without that,
  typing the address and account and pressing Test answers "no administrator
  account is set", because the test runs on the server against what the server
  holds. An untouched password box still holds the mask, which `/api/settings`
  reads as "leave it as it is", so this cannot blank a saved password.

This file also carries the announcement-page batch dropdown from earlier, so
copying it whole brings that too.

---

## Deploying Part 1

```
1. Stop the portal            Ctrl+C
2. Copy the eight files
3. Start it                   npm start
```

The four columns and the one table are added on that first start-up. Then, in the
browser:

```
4. Settings → Learning portal
5. Address + an admin account on the LMS  →  Save
6. Test the connection        (expect green, with the LMS course list)
7. Student access             switch one student on
8. Sign in as them at lms.dhishaai.com in a private window
```

**Step 8 is the real test.** Everything before it only proves the portal thinks it
worked.

**Rolling back:** put the old `server.js` back and restart. The columns and the
table stay behind, empty and unread — they harm nothing and save re-adding them
later.

---

# PART 2 · Dhishaai LMS — password change, and taking access away

**Neither of these exists yet. Both have to be added to the LMS.**

Two gaps, both in `dhishaai-enterprise/server/index.js`:

1. **Nobody can change a password.** `PUT /api/students/:id` does not touch it.
   `PUT /api/profile` (line 719) only changes name and phone. There is no endpoint
   at all — so the password the office hands over is permanent.
2. **A student who leaves cannot be shut out.** The LMS has only two states:
   the account exists, or it is deleted. A user record is
   `{ id, email, password, role, name }` — there is nothing to switch off, and
   deleting takes their progress, quiz results and certificates with it.

Four edits below fix both. All of them are tested — see the end of this part.

## Edit 1 of 6 — the password endpoint (ADD)

File: `dhishaai-enterprise/server/index.js`

Paste this **immediately after the `PUT /api/profile` block that ends at line 729**,
just before the `// ── LEADERBOARD ──` comment:

```js
// ── PASSWORD ──────────────────────────────────────────────────────────────────
// Anyone signed in changes their own password. The office issues the first one
// when it creates the account; this is where it stops being the office's.
app.put('/api/auth/password', auth, (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Current and new password required' });
  if (String(newPassword).length < 6)    return res.status(400).json({ error: 'New password must be at least 6 characters' });

  const uidx = DB.users.findIndex(u => u.id === req.user.id);
  if (uidx < 0) return res.status(404).json({ error: 'Not found' });

  // the current password, not just a valid token — a borrowed screen is not consent
  if (!bcrypt.compareSync(currentPassword, DB.users[uidx].password)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }

  DB.users[uidx].password = bcrypt.hashSync(String(newPassword), 10);
  DB.users[uidx].passwordChangedAt = new Date().toISOString();
  saveDB();
  res.json({ ok: true });
});
```

It uses only what is already in that file — `auth`, `bcrypt`, `DB`, `saveDB` — adds
no package, and touches nothing that already runs. Any existing route keeps working
exactly as before.

**It works for every role, not just students**, so an admin can change their own
password too.

Note that `passwordChangedAt` is a new field on a user record. The LMS stores its
data as JSON, so nothing needs migrating — existing users simply do not have it
until the first time they change their password.

---

## Edit 2 of 6 — refuse a suspended login (CHANGE)

In `POST /api/auth/login`, around **line 226**. Add the third line:

```js
  const user = DB.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: 'Invalid credentials' });
  // said after the password is checked, so the message cannot be used to find
  // out which email addresses exist
  if (user.suspended) return res.status(403).json({ error: 'This account has been suspended. Please contact the institute.' });
```

## Edit 3 of 6 — refuse a suspended session too (CHANGE)

This is the one that is easy to leave out and matters most. A token already issued
stays valid for **seven days**, so a flag checked only at sign-in would let someone
who left on Monday keep working until the following week.

Replace the `auth` middleware at **line 200**:

```js
function auth(req, res, next) {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(h.split(' ')[1], JWT_SECRET);
    // A token already issued outlives a suspension by up to seven days, so the
    // flag is checked on every request, not only at sign-in. Otherwise someone
    // who left the institution on Monday keeps working until the following week.
    const u = DB.users.find(x => x.id === req.user.id);
    if (u && u.suspended) return res.status(403).json({ error: 'This account has been suspended. Please contact the institute.' });
    next();
  }
  catch { res.status(401).json({ error: 'Invalid token' }); }
}
```

The only change is the body of the `try`. Everything else is as it was.

## Edit 4 of 6 — the suspend endpoint (ADD)

Paste after the password endpoint from Edit 1:

```js
// ── SUSPEND ───────────────────────────────────────────────────────────────────
// A student who has left the institution loses their way in and keeps their
// record. Deleting them would take the progress, the quiz results and anything
// they earned with it — and people come back, and payments clear late, so this
// is reversible by design.
app.put('/api/students/:id/suspended', auth, adminOrSuper, (req, res) => {
  const id = parseInt(req.params.id);
  const student = DB.students.find(s => s.id === id);
  if (!student) return res.status(404).json({ error: 'Not found' });

  // a course admin may only do this to their own students, as everywhere else
  if (req.user.role === 'admin') {
    const adminRec = getAdminRecord(req.user.id);
    const mine = studentsInCourses(adminCourseIds(adminRec?.id));
    if (!mine.includes(id)) return res.status(403).json({ error: 'Not your student' });
  }

  const uidx = DB.users.findIndex(u => u.id === student.userId);
  if (uidx < 0) return res.status(404).json({ error: 'Login not found for that student' });

  const suspended = req.body.suspended !== false;   // absent means suspend
  DB.users[uidx].suspended   = suspended;
  DB.users[uidx].suspendedAt = suspended ? new Date().toISOString() : null;
  saveDB();
  res.json({ ok: true, id, suspended });
});
```

Like the first, it uses only what the file already has, adds no package, and
`suspended` is a new field that existing users simply do not carry until the day
somebody withdraws them.

## What was tested

The first four edits were applied to a **copy** of the LMS and run — 22 checks,
all passing (edit 5 has its own 14, further down). Your live server was never
involved:

- a withdrawn student can no longer sign in, and is told why
- **a session they already had open stops working immediately**, not in seven days
- their student record, enrolment and progress all survive
- access can be given back, and the same password works again
- an admin can change their own password; a wrong current password is refused;
  the password the office issued stops working once they change it
- health, sign-in, the course list, the student list, `PUT /api/profile` and the
  portal's own create-a-student call all behave exactly as before

## Edit 5 of 6 — the screen students actually use (ADD)

An endpoint no one can reach is not a feature. The folder you sent me is **server
only** — there is no `client/`, so the React app at lms.dhishaai.com is not
something I can see or change.

So this does not touch React at all. It is one plain page the server hands out
itself: no build step, no `npm install`, nothing for the front end to rebuild.
The student clicks the link in their credentials email and lands on it.

Paste this **immediately above** the `── STATIC` comment near the end of
`index.js`. Order matters — the catch-all `app.get('*')` below it answers
everything, so a route declared after it never runs.

```js
// ── CHANGE PASSWORD PAGE ─────────────────────────────────────────────────────
// The office emails a student a password it generated. This is where that stops
// being the office's password and becomes theirs.
//
// Served as one plain page rather than a screen in the React app, so it needs no
// build step and cannot break anything already running. It must be declared
// above the catch-all below, or the SPA answers first.
const CHANGE_PASSWORD_PAGE = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Change your password</title>
<style>
 *{box-sizing:border-box}
 body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
   background:#f1f5f9;color:#0f172a;padding:24px;
   font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
 .card{background:#fff;border-radius:14px;box-shadow:0 10px 30px rgba(15,23,42,.09);
   width:100%;max-width:420px;padding:32px 30px}
 h1{margin:0 0 4px;font-size:21px}
 .sub{margin:0 0 24px;color:#64748b;font-size:14px}
 label{display:block;font-weight:600;font-size:13px;margin:0 0 6px}
 input{width:100%;padding:11px 13px;border:1px solid #cbd5e1;border-radius:8px;
   font-size:15px;font-family:inherit;background:#fff;color:inherit}
 input:focus{outline:2px solid #f97316;outline-offset:-1px;border-color:#f97316}
 .f{margin-bottom:16px}
 .hint{color:#64748b;font-size:12px;margin-top:5px}
 button{width:100%;padding:12px;border:0;border-radius:8px;background:#f97316;color:#fff;
   font-size:15px;font-weight:600;font-family:inherit;cursor:pointer;margin-top:6px}
 button:hover{background:#ea580c}
 button:disabled{background:#94a3b8;cursor:default}
 .msg{margin-top:18px;padding:12px 14px;border-radius:8px;font-size:14px;display:none}
 .msg.bad{display:block;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca}
 .msg.good{display:block;background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0}
 .back{display:block;text-align:center;margin-top:20px;color:#64748b;font-size:13px}
</style></head><body>
<div class="card">
  <h1>Change your password</h1>
  <p class="sub">Replace the password you were emailed with one only you know.</p>
  <form id="f" autocomplete="off">
    <div class="f"><label for="e">Email address</label>
      <input id="e" type="email" required autocomplete="username"></div>
    <div class="f"><label for="c">Password you were sent</label>
      <input id="c" type="password" required autocomplete="current-password"></div>
    <div class="f"><label for="n">New password</label>
      <input id="n" type="password" required minlength="6" autocomplete="new-password">
      <div class="hint">At least 6 characters.</div></div>
    <div class="f"><label for="r">New password again</label>
      <input id="r" type="password" required autocomplete="new-password"></div>
    <button id="b" type="submit">Change my password</button>
  </form>
  <div id="m" class="msg"></div>
  <a class="back" href="/">Back to sign in</a>
</div>
<script>
 var f=document.getElementById('f'),b=document.getElementById('b'),m=document.getElementById('m');
 function say(text,kind){m.textContent=text;m.className='msg '+kind}
 f.addEventListener('submit',async function(ev){
   ev.preventDefault();
   var email=document.getElementById('e').value.trim();
   var cur=document.getElementById('c').value;
   var neu=document.getElementById('n').value;
   var again=document.getElementById('r').value;
   if(neu!==again){say('The two new passwords are not the same.','bad');return}
   if(neu===cur){say('That is the password you already have. Pick a different one.','bad');return}
   b.disabled=true;b.textContent='Changing…';say('','');
   try{
     // sign in with the emailed password to prove who they are
     var lr=await fetch('/api/auth/login',{method:'POST',
       headers:{'Content-Type':'application/json'},
       body:JSON.stringify({email:email,password:cur})});
     var lj=await lr.json().catch(function(){return {}});
     if(!lr.ok)throw new Error(lj.error||'That email and password were not accepted.');
     var pr=await fetch('/api/auth/password',{method:'PUT',
       headers:{'Content-Type':'application/json','Authorization':'Bearer '+lj.token},
       body:JSON.stringify({currentPassword:cur,newPassword:neu})});
     var pj=await pr.json().catch(function(){return {}});
     if(!pr.ok)throw new Error(pj.error||'The password could not be changed.');
     f.style.display='none';
     say('Done. Sign in with your new password from now on.','good');
   }catch(err){
     say(err.message,'bad');
     b.disabled=false;b.textContent='Change my password';
   }
 });
</script>
</body></html>`;

app.get('/change-password', (req, res) => {
  res.type('html').send(CHANGE_PASSWORD_PAGE);
});
```

The student never has to be signed in first. They arrive from the email, give the
address and the password the office sent, and pick a new one — the page signs in
on their behalf to prove it is really them, then changes it.

If whoever maintains the React app would rather build it into Profile or
Settings later, the endpoint is theirs to call:

```js
await fetch('/api/auth/password', {
  method: 'PUT',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({ currentPassword, newPassword }),
});
```

It answers `{ ok: true }`, or `400` / `401` / `404` with an `error` string to show.
This page can then be deleted, or left where it is — nothing depends on it.

### What was tested on the page

Applied to the copy and walked in a real browser — 14 checks, all passing:

- the two new passwords must match, and it says so
- reusing the emailed password is refused
- a wrong current password is refused, and the message does not leak the real one
- shorter than 6 characters is refused
- on success the form is put away, so it cannot be sent twice
- **afterwards the emailed password no longer signs them in, and the one they
  chose does** — checked against the LMS, not the page
- they are still a student; the role does not change
- the LMS itself still serves, and unknown API paths still 404

## Edit 6 of 6 — carry the register number across (CHANGE)

The office's register gives every student a number the day they join —
`DA-2026-0042`, unique, enforced by the database. Today that number stops at the
office door: the LMS is told a name, an email, a phone and a batch, and nothing
else. So a trainer looking at the learning portal cannot say who `DA-2026-0042`
is without going back through the email address.

This carries it across, so the same person is the same person in both systems.

**Two lines, both inside `app.post('/api/students', ...)` (around line 454).**

Add `regNo` to what is read from the request:

```js
// regNo is the number the office's register gives this person, so the same
// student is the same student in both systems. Anyone created before this
// simply has none, and anyone created by hand here still can.
const { name, email, password, batchId, phone, enrolledCourses, regNo } = req.body;
```

and to what is stored:

```js
DB.students.push({ id: sid, userId: uid, name, email, regNo: regNo||'', batchId: batchId||'', xp: 0, streak: 0, badges: 0, phone: phone||'', joined: new Date().toISOString() });
//                                                     ^^^^^^^^^^^^^^^^  add this
```

**Nothing else changes.** Students already on the LMS simply have no `regNo`, the
same way they had no `suspended` before edit 4 — the React app never asked for
the field, so it cannot miss it. Anyone created by hand on the LMS still can be.

The portal side is already in the two new files of Part 1 (`src/lms.js` sends it,
`src/routes/lms.routes.js` reads it off the student's row), so there is nothing
extra to copy. Sending it before this edit is deployed is harmless: Express drops
fields the handler does not read.

### What was tested

Against the copy, 9 checks, all passing:

- a registration number is generated when a student joins (`DA-2026-9016`)
- **the LMS record carries the same number** — read back from the LMS's own
  student list, not from the call that sent it
- and the same login
- a second student cannot take that number — the register refuses with 409
- the 24 students created before the change still list fine with no number
- the LMS is well afterwards, and the student list still returns
- **a corporate attendee carries no number** — they are a client's employee, not
  on the register, and inventing one for them would make the register a lie

## Deploying Part 2 — the live server

This is the one that needs care, because it is serving people.

```
1. Back up  server/dhishaai_lms.json      <- all your student data is this one file
2. Back up  server/index.js
3. Stop the LMS
4. Paste the block after line 729
5. Start it
6. curl http://lms.dhishaai.com/api/health     -> {"status":"ok","version":"3.0.0"}
7. Sign in as one student to confirm nothing else moved
```

**Do not edit `dhishaai_lms.json` while the LMS is running.** It holds the whole
database in memory and rewrites the file on every save, so an edit made underneath
it is silently overwritten. Stop it first.

Rolling back is putting the old `index.js` back and restarting.

---

# What Part 1 does not need

Worth being explicit, since the office server is live:

- The portal **never writes to the LMS's files or database**. It only makes HTTP
  calls, signed in as an administrator, exactly as a person at its admin screen would.
- It only ever calls `GET /api/health`, `POST /api/auth/login`, `GET /api/courses`
  and `POST /api/students`. It never deletes anything on the LMS.
- **Part 1 needs no change to the LMS at all.** The endpoints it uses are already
  there. Part 2 is a separate improvement and can wait.

---

# PART 3 · The other portal changes from this session

Not part of the LMS work. Listed here so nothing is missed if the copy you deploy
to is older than the working copy. All of these are already applied in
`C:\Users\Anusha S N\dhishaai-admin`.

| File | Line | What changed |
|------|------|--------------|
| `src/constants.js` | 107 | The follow-up badge rule — see below |
| `src/routes/enquiries.routes.js` | 32 | Demo count: `+ " AND e.status <> 'Lost'"` |
| `src/routes/enquiries.routes.js` | 340 | Follow-ups queue: no `ahead` window, handler is now `() =>` |
| `public/assets/js/pages/follow-ups.js` | 158 | Matching call: `api.get('/api/enquiries/followups/queue')` with no argument |
| `src/settings.js` | 57–58 | `enquiry_ack_subject` / `enquiry_ack_message` — the thank-you, now editable in Settings |
| `src/settings.js` | 101 | `receipt_email_message` shortened to a covering note |
| `public/assets/js/app.js` | 70, 73 | `Staff & Trainers`, `Fees & Dues` — capital T and D |

The follow-up rule, the one that changed three times:

```js
const callsOwedWhere = (t = 'e') => `
  ${t}.status NOT IN ('Converted','Lost')
  AND ${t}.next_followup IS NOT NULL`;
```

A call counts from the moment it is booked, whether it falls today or next week.
Counting leads with *no* date booked made the badge read 364 of 373 — the size of
the register, which nobody reads. Counting only calls whose date had arrived meant
booking one for next Tuesday changed nothing on screen. Leads with no call booked
are still shown, on their own tile: "No call booked yet".

`server.js`, `src/db.js` and `src/settings.js` are each touched by both Part 1 and
Part 3, so apply Part 3 first if you are patching by hand.
