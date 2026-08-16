import { api } from '../api.js';
import {
  h, fmt, card, pageHead, dataTable, badge, formModal, toast, confirmDialog,
  buildForm, clear, loading, tabs, statTile, openModal, todayStr,
} from '../ui.js';
import { setQuery } from '../router.js';

export default async function settingsPage({ query, state }) {
  const meta = state.meta;
  const host = h('div', {});
  const bodyHost = h('div', {});
  let tab = query.tab || 'institute';

  const isAdmin = ['owner', 'admin'].includes(state.user.role);
  const isOwner = state.user.role === 'owner';

  const TABS = [
    { key: 'institute', label: 'Institute' },
    ...(isAdmin ? [
      { key: 'users', label: 'Users' },
      { key: 'announce', label: 'Announcements' },
      { key: 'lms', label: 'Learning portal' },
      { key: 'audit', label: 'Audit log' },
      { key: 'import', label: 'Import' },
      { key: 'data', label: 'Data & backup' },
    ] : []),
    { key: 'about', label: 'About' },
  ];

  function drawTabs() {
    return tabs(TABS, tab, (k) => {
      tab = k;
      setQuery({ tab: k });
      host.querySelector('.tabs').replaceWith(drawTabs());
      load();
    });
  }

  async function load() {
    clear(bodyHost).appendChild(loading());
    const view = {
      institute, users, announce, lms, audit, import: importSheet, data, about,
    }[tab];
    try {
      clear(bodyHost).appendChild(await view());
    } catch (err) {
      clear(bodyHost).appendChild(card(null, h('div', { class: 'dt-empty' }, err.message)));
    }
  }

  // ---------------------------------------------------- institute
  async function institute() {
    const s = await api.get('/api/settings');
    const form = buildForm([
      { type: 'section', label: 'Identity' },
      { name: 'institute_name', label: 'Institute name', required: true },
      { name: 'tagline', label: 'Tagline' },
      { name: 'phone', label: 'Phone' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'website', label: 'Website' },
      { name: 'gstin', label: 'GSTIN' },
      { name: 'address', label: 'Address', type: 'textarea', span: true, rows: 2 },
      { name: 'city', label: 'City' },
      { name: 'academic_year', label: 'Academic year' },

      { type: 'section', label: 'Numbering' },
      { name: 'reg_prefix', label: 'Registration prefix', hint: 'Numbers look like DA-2026-0001.' },
      { name: 'receipt_prefix', label: 'Receipt prefix', hint: 'Receipts look like RCPT-2026-000001.' },
      { name: 'currency', label: 'Currency symbol' },
      { name: 'currency_code', label: 'Currency code' },

      { type: 'section', label: 'Behaviour' },
      {
        name: 'default_tax_percent', label: 'GST %', type: 'number', step: '0.01',
        hint: 'Applied to new courses, fee plans and enrollments that do not set their own rate.',
      },
      { name: 'fee_due_reminder_days', label: 'Show fees due within (days)', type: 'number', min: '0' },
      { name: 'terms', label: 'Receipt footer text', type: 'textarea', span: true, rows: 2 },

      { type: 'section', label: 'Email' },
      {
        type: 'node',
        span: true,
        node: h('div', { class: 'alert info' },
          h('span', { class: 'ico' }, '✉'),
          h('div', {}, h('b', {}, 'Demo mode needs no setup.'),
            ' Messages are captured and can be opened exactly as the student would see them.'
            + ' Switch to "Send for real" once you have mail credentials — for Gmail that means'
            + ' a 16-character app password, not your normal one.')),
      },
      {
        name: 'mail_mode', label: 'Email sending', type: 'select', required: true, span: true,
        options: [
          { value: 'demo', label: 'Demo — capture messages, do not deliver' },
          { value: 'smtp', label: 'Send for real — through the mail server below' },
        ],
      },
      {
        name: 'smtp_host', label: 'SMTP host', placeholder: 'smtp.gmail.com',
        hint: 'The mail server\'s name — not your email address. Gmail: smtp.gmail.com',
      },
      {
        name: 'smtp_port', label: 'Port', type: 'number', min: '1', placeholder: '587',
        hint: '587 for STARTTLS, 465 for TLS.',
      },
      {
        name: 'smtp_user', label: 'Username', placeholder: 'you@gmail.com',
        hint: 'Usually the full email address you are sending from.',
      },
      {
        name: 'smtp_pass', label: 'Password', type: 'password',
        hint: 'Gmail needs a 16-character App Password, not your normal one. Stored on the server only.',
      },
      {
        name: 'smtp_from_email', label: 'Send from address', type: 'email', placeholder: 'you@gmail.com',
        hint: 'What students see as the sender. Gmail rewrites this unless it matches the account above.',
      },
      { name: 'smtp_from_name', label: 'Send from name', placeholder: 'Dhishaai Complete Analytics' },
      {
        name: 'smtp_secure', label: 'Force TLS from the first byte (port 465)', type: 'checkbox', span: true,
      },
      {
        name: 'enquiry_ack_enabled', type: 'checkbox', span: true,
        label: 'Email the enquirer an acknowledgement when a new enquiry is logged',
      },
      { name: 'enquiry_ack_subject', label: 'Enquiry thank-you subject', span: true },
      {
        name: 'enquiry_ack_message', label: 'Enquiry thank-you message', type: 'textarea', span: true, rows: 9,
        hint: 'Sent to the lead the moment an enquiry is logged. {name}, {course}, '
          + '{followup_date}, {counsellor}, {institute}, {phone}, {email} and {contact} are filled '
          + 'in for each one. A line whose values are all empty — "We plan to call you on or '
          + 'before" with no call booked — is left out rather than sent half-finished, so keep '
          + '{followup_date} and {counsellor} on lines of their own: a lead nobody has been '
          + 'assigned to yet would otherwise leave a gap mid-sentence.',
      },
      {
        name: 'enquiry_notify_internal', type: 'checkbox', span: true,
        label: `Also copy new enquiries to the institute inbox${s.email ? ` (${s.email})` : ''}`,
      },
      {
        name: 'enroll_welcome_enabled', type: 'checkbox', span: true,
        label: 'Email a welcome message when a student is enrolled in a course',
      },
      { name: 'enroll_welcome_subject', label: 'Welcome email subject', span: true },
      {
        name: 'enroll_welcome_message', label: 'Welcome message', type: 'textarea', span: true, rows: 8,
        hint: '{name}, {course}, {batch} and {institute} are filled in for each student.',
      },

      { name: 'receipt_email_subject', label: 'Fee receipt email subject', span: true },
      {
        name: 'receipt_email_message', label: 'Fee receipt message', type: 'textarea', span: true, rows: 12,
        hint: 'Sent above the receipt when you email one from Payments. '
          + '{name} {amount} {amount_words} {receipt_no} {date} {mode} {reference} {course} {batch} '
          + '{total_fee} {paid_so_far} {balance} {fully_paid} {next_due} {next_due_date} '
          + '{next_due_label} {institute} {phone} {email} {terms} — a line whose values are all '
          + 'empty is left out, so "Still to pay" disappears once there is nothing left.',
      },
    ], {
      ...s,
      smtp_secure: s.smtp_secure === '1',
      enquiry_ack_enabled: s.enquiry_ack_enabled === '1',
      enquiry_notify_internal: s.enquiry_notify_internal === '1',
      enroll_welcome_enabled: s.enroll_welcome_enabled === '1',
    });

    const save = h('button', {
      class: 'btn primary',
      onClick: async () => {
        const v = form.validate();
        if (!v) return;
        save.disabled = true;
        try {
          await api.put('/api/settings', {
            ...v,
            smtp_secure: v.smtp_secure ? '1' : '',
            enquiry_ack_enabled: v.enquiry_ack_enabled ? '1' : '',
            enquiry_notify_internal: v.enquiry_notify_internal ? '1' : '',
            enroll_welcome_enabled: v.enroll_welcome_enabled ? '1' : '',
          });
          await state.refreshMeta();
          toast('Settings saved', 'good');
        } catch (err) { toast(err.message, 'danger'); } finally { save.disabled = false; }
      },
    }, 'Save settings');

    /** Proves the settings above actually work, before a student depends on it. */
    const testEmail = h('button', {
      class: 'btn',
      onClick: () => formModal({
        title: 'Send a test email',
        size: 'narrow',
        fields: [{
          name: 'to', label: 'Send to', type: 'email', required: true, span: true,
          hint: 'Save your mail settings first — the test uses what is stored on the server.',
        }],
        values: { to: s.email || '' },
        submitLabel: 'Send test',
        async onSubmit(v, ctl) {
          await api.post('/api/settings/email-test', v);
          ctl.close();
          toast(`Test email sent to ${v.to}`, 'good');
        },
      }),
    }, '✉ Send a test email');

    /** Read what demo mode captured — the point of the demo. */
    const openOutbox = h('button', {
      class: 'btn',
      onClick: async () => {
        const data = await api.get('/api/outbox');
        openModal({
          title: `Demo outbox — ${data.rows.length} message(s)`,
          size: 'wide',
          body: h('div', {},
            h('div', { class: 'alert info', style: { marginBottom: '14px' } },
              h('span', { class: 'ico' }, '📬'),
              h('div', {}, data.mode === 'demo'
                ? 'Email is in demo mode: nothing is delivered, everything is kept here. Click a row to read it.'
                : 'Email is set to send for real, so new messages go out rather than landing here.')),
            dataTable({
              columns: [
                { key: 'sent_at', label: 'When', render: (r) => fmt.dateTime(r.sent_at) },
                { key: 'to', label: 'To' },
                { key: 'subject', label: 'Subject' },
                {
                  key: 'open', label: 'Message', align: 'center',
                  render: (r) => h('button', {
                    class: 'btn sm',
                    onClick: () => api.openTab(`/api/outbox/${r.id}`),
                  }, 'Open'),
                },
              ],
              rows: data.rows,
              onRow: (r) => api.openTab(`/api/outbox/${r.id}`),
              empty: 'Nothing captured yet',
              emptyHint: 'Log an enquiry, enroll a student, or email a receipt — it will appear here.',
            })),
          footer: [
            h('button', {
              class: 'btn danger',
              onClick: async () => {
                await api.del('/api/outbox');
                toast('Demo outbox cleared', 'good');
              },
            }, 'Clear outbox'),
          ],
        });
      },
    }, '📬 Demo outbox');

    return card('Institute profile', h('div', {},
      h('div', { class: 'alert info', style: { marginBottom: '16px' } },
        h('span', { class: 'ico' }, 'ℹ'),
        h('div', {}, 'These details appear on printed fee receipts and drive the numbering series.')),
      form.el,
      h('div', { style: { marginTop: '18px', display: 'flex', gap: '9px', flexWrap: 'wrap' } },
        isAdmin ? save : h('div', { class: 'muted small' },
          'Only an admin or owner can change these settings.'),
        isAdmin ? testEmail : null,
        isAdmin ? openOutbox : null)));
  }

  // -------------------------------------------------------- users
  async function users() {
    const rows = await api.get('/api/users');
    return card('Portal users', dataTable({
      columns: [
        {
          key: 'name', label: 'User', render: (r) => h('div', {},
            h('div', { class: 'strong' }, r.name),
            h('div', { class: 'small muted' }, r.email)),
        },
        { key: 'role', label: 'Role', render: (r) => badge(r.role, r.role === 'owner' ? 'accent' : 'navy') },
        { key: 'phone', label: 'Phone' },
        { key: 'last_login_at', label: 'Last sign-in', render: (r) => (r.last_login_at ? fmt.ago(r.last_login_at) : 'Never') },
        { key: 'active', label: 'Status', render: (r) => badge(r.active ? 'Active' : 'Disabled', r.active ? 'good' : 'danger') },
        {
          key: 'actions', label: '', align: 'right', render: (r) => h('div', { class: 'row-actions' },
            h('button', { class: 'btn sm', onClick: () => userModal(r) }, '✎'),
            isOwner && r.id !== state.user.id
              ? h('button', { class: 'btn sm danger', onClick: () => removeUser(r) }, '×') : null),
        },
      ],
      rows,
      empty: 'No users',
    }), {
      flush: true,
      sub: 'Roles decide what each person can change',
      right: h('button', { class: 'btn sm primary', onClick: () => userModal() }, '+ Add user'),
    });
  }

  function userModal(u) {
    formModal({
      title: u ? `Edit ${u.name}` : 'Add a portal user',
      fields: [
        { name: 'name', label: 'Full name', required: true },
        { name: 'email', label: 'Email', type: 'email', required: !u, disabled: !!u },
        { name: 'phone', label: 'Phone', type: 'tel' },
        {
          name: 'role', label: 'Role', type: 'select', required: true,
          options: meta.enums.roles.filter((r) => isOwner || r !== 'owner'),
          hint: 'owner = everything · admin = everything except owner accounts · accounts = fees and payments · counsellor = leads and admissions · staff = attendance and tasks',
        },
        {
          name: 'password', label: u ? 'Reset password (optional)' : 'Password', type: 'password',
          required: !u, span: true, hint: 'At least 8 characters.',
        },
        u ? { name: 'active', label: 'Account is enabled', type: 'checkbox', span: true } : null,
      ].filter(Boolean),
      values: u || { role: 'staff' },
      submitLabel: u ? 'Save changes' : 'Create user',
      async onSubmit(v, ctl) {
        const payload = { ...v };
        if (u && !payload.password) delete payload.password;
        if (u) await api.put(`/api/users/${u.id}`, payload);
        else await api.post('/api/users', payload);
        ctl.close();
        toast(u ? 'User updated' : 'User created', 'good');
        load();
      },
    });
  }

  async function removeUser(u) {
    const go = await confirmDialog({
      title: 'Delete user',
      message: `Delete the account for ${u.name}? Their audit history is kept.`,
      danger: true, confirmLabel: 'Delete',
    });
    if (!go) return;
    try {
      await api.del(`/api/users/${u.id}`);
      toast('User deleted', 'good');
      load();
    } catch (err) { toast(err.message, 'danger', 6000); }
  }

  // ---------------------------------------------------- audit log
  async function audit() {
    const rows = await api.get('/api/audit', { limit: 300 });
    return card('Audit log', dataTable({
      columns: [
        { key: 'created_at', label: 'When', render: (r) => h('div', {},
          h('div', { class: 'small' }, fmt.dateTime(r.created_at)),
          h('div', { class: 'small muted' }, fmt.ago(r.created_at))) },
        { key: 'user_name', label: 'Who', render: (r) => h('span', { class: 'strong' }, r.user_name || 'system') },
        { key: 'action', label: 'Action', render: (r) => badge(r.action, r.action === 'delete' ? 'danger' : r.action === 'create' ? 'good' : 'navy') },
        { key: 'entity', label: 'What', render: (r) => h('span', {}, r.entity.replace(/_/g, ' ')) },
        { key: 'detail', label: 'Detail', render: (r) => h('span', { class: 'small' }, r.detail || '—') },
      ],
      rows,
      empty: 'Nothing logged yet',
    }), { flush: true, sub: 'Every create, update, delete and sign-in, newest first' });
  }

  // -------------------------------------------------- data & backup
  async function data() {
    const stats = await api.get('/api/settings/stats');
    const rows = Object.entries(stats.tables).map(([table, count]) => ({ table: table.replace(/_/g, ' '), count }));

    const restoreInput = h('input', { type: 'file', accept: '.json', style: { display: 'none' } });
    restoreInput.addEventListener('change', async () => {
      const file = restoreInput.files[0];
      if (!file) return;
      const go = await confirmDialog({
        title: 'Restore from backup',
        message: `Restoring “${file.name}” deletes every current record and replaces it with the file's contents. This cannot be undone.`,
        danger: true,
        confirmLabel: 'Restore and replace',
        requirePhrase: 'REPLACE ALL DATA',
      });
      restoreInput.value = '';
      if (!go) return;
      try {
        const dump = JSON.parse(await file.text());
        const out = await api.post('/api/restore', { dump, confirm: 'REPLACE ALL DATA' });
        toast(`${out.restored} rows restored. Reloading…`, 'good');
        setTimeout(() => window.location.reload(), 1200);
      } catch (err) { toast(err.message, 'danger', 7000); }
    });

    return h('div', { class: 'grid c2' },
      card('Backup & restore', h('div', {},
        h('p', { class: 'small muted' },
          'A backup is a single JSON file containing every record. Keep a copy off this machine — ',
          'the database itself lives at the path shown under “Storage”.'),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' } },
          h('button', { class: 'btn primary', onClick: () => api.download('/api/backup') }, '↓ Download backup'),
          isOwner ? h('button', { class: 'btn', onClick: () => restoreInput.click() }, '↑ Restore from file') : null,
          restoreInput),
        isOwner
          ? h('div', { style: { marginTop: '22px', paddingTop: '18px', borderTop: '1px solid var(--line)' } },
            h('div', { class: 'strong', style: { marginBottom: '4px' } }, 'Clear the demo data'),
            h('p', { class: 'small muted' },
              'Removes the sample students, enquiries, payments and expenses that ship with a fresh install. ',
              'Courses, batches, fee plans and staff are kept.'),
            h('button', { class: 'btn danger', style: { marginTop: '8px' }, onClick: clearDemo }, 'Clear demo data'))
          : null)),
      card('Storage', h('div', {},
        h('dl', { class: 'kv', style: { marginBottom: '16px' } },
          h('dt', {}, 'Database file'), h('dd', { class: 'small mono' }, stats.database),
          h('dt', {}, 'Driver'), h('dd', {}, stats.driver)),
        dataTable({
          columns: [
            { key: 'table', label: 'Table' },
            { key: 'count', label: 'Rows', align: 'right', render: (r) => h('span', { class: 'mono' }, fmt.num(r.count)) },
          ],
          rows,
          empty: 'No tables',
        }))));
  }

  async function clearDemo() {
    const go = await confirmDialog({
      title: 'Clear demo data',
      message: 'This deletes every student, enquiry, enrollment, payment, expense and task. Courses, batches, fee plans and staff stay.',
      danger: true,
      confirmLabel: 'Clear it',
      requirePhrase: 'CLEAR DEMO DATA',
    });
    if (!go) return;
    try {
      await api.post('/api/settings/clear-demo', { confirm: 'CLEAR DEMO DATA' });
      toast('Demo data cleared. Reloading…', 'good');
      setTimeout(() => window.location.reload(), 1000);
    } catch (err) { toast(err.message, 'danger', 7000); }
  }

  // -------------------------------------------------------- import
  /*
   * Bringing an existing spreadsheet in.
   *
   * Four steps, in this order on purpose: open the file, say what the sheet
   * holds, check the columns were understood, then look at what would happen
   * before anything happens. Nothing is written until the last button.
   */
  async function importSheet() {
    const { targets } = await api.get('/api/import/targets');
    const host = h('div', {});
    // everything the wizard knows; redrawn from this and nothing else
    const st = { file: null, sheets: [], sheet: null, target: '', mapping: {}, preview: null, busy: false };

    const pickFile = h('input', {
      type: 'file', accept: '.xlsx,.csv,.txt', style: { display: 'none' },
      onChange: async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = async () => {
          st.file = { name: f.name, data: String(reader.result), size: f.size };
          st.sheet = null; st.target = ''; st.mapping = {}; st.preview = null;
          try {
            const out = await api.post('/api/import/read', { filename: f.name, data: st.file.data });
            st.sheets = out.sheets;
            st.sheet = out.sheets[0] ? out.sheets[0].name : null;
          } catch (err) { st.file = null; toast(err.message, 'danger', 8000); }
          draw();
        };
        reader.readAsDataURL(f);
      },
    });

    const sheetNow = () => st.sheets.find((s) => s.name === st.sheet) || null;

    async function loadPreview(useMapping) {
      const s = sheetNow();
      if (!st.target || !s) return;
      st.busy = true; draw();
      try {
        st.preview = await api.post('/api/import/preview', {
          filename: st.file.name, data: st.file.data, sheet: st.sheet,
          target: st.target, mapping: useMapping ? st.mapping : null,
        });
        st.mapping = { ...st.preview.mapping };
      } catch (err) { toast(err.message, 'danger', 8000); }
      st.busy = false;
      draw();
    }

    async function commit() {
      const p = st.preview;
      const go = await confirmDialog({
        title: `Import ${p.summary.create + p.summary.update} row(s)?`,
        message: `${p.summary.create} new record(s) will be created and ${p.summary.update} existing one(s) `
          + `updated. ${p.summary.reject} rejected row(s) will be left out entirely. `
          + 'Take a backup first if you have not — Settings → Data & backup.',
        confirmLabel: 'Import them',
      });
      if (!go) return;
      st.busy = true; draw();
      try {
        const out = await api.post('/api/import/commit', {
          filename: st.file.name, data: st.file.data, sheet: st.sheet,
          target: st.target, mapping: st.mapping,
        });
        toast(`${out.summary.create} created · ${out.summary.update} updated`, 'good', 7000);
        await state.refreshMeta();
        openModal({
          title: 'Imported',
          size: 'wide',
          body: h('div', {},
            h('div', { class: 'tiles', style: { marginBottom: '14px' } },
              statTile({ label: 'Created', value: fmt.num(out.summary.create), tone: 'good' }),
              statTile({ label: 'Updated', value: fmt.num(out.summary.update) }),
              statTile({
                label: 'Left out', value: fmt.num(out.summary.reject),
                tone: out.summary.reject ? 'warn' : '',
              })),
            out.summary.reject
              ? h('div', {},
                h('p', { class: 'small muted', style: { marginBottom: '8px' } },
                  'These rows were not imported. Fix them in the sheet and import the file '
                  + 'again — rows that already landed will be recognised and updated, not duplicated.'),
                rejectTable(out.rows))
              : h('p', { class: 'small muted' }, 'Every row went in.')),
        });
        st.preview = null;
        st.file = null;
        draw();
      } catch (err) { toast(err.message, 'danger', 9000); st.busy = false; draw(); }
    }

    const rejectTable = (rows) => dataTable({
      columns: [
        { key: 'line', label: 'Row', align: 'right', render: (r) => h('span', { class: 'mono' }, r.line) },
        { key: 'label', label: 'What it says' },
        {
          key: 'why', label: 'Why it was left out',
          render: (r) => h('div', { class: 'small' },
            Object.entries(r.errors || {}).map(([, msg]) => h('div', {}, msg))),
        },
      ],
      rows,
      empty: 'None',
    });

    function draw() {
      clear(host);

      /* ---- step 1: the file ---- */
      host.appendChild(card('Import from a spreadsheet', h('div', {},
        h('div', { class: 'alert info', style: { marginBottom: '16px' } },
          h('span', { class: 'ico' }, 'ℹ'),
          h('div', {},
            h('b', {}, 'Import in this order: courses, then staff, then batches, then students. '),
            'Each one points at the one before it — a batch cannot find a course that is not in yet. ',
            h('br'),
            'Nothing is written until you have seen the preview and pressed Import.')),
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } },
          h('button', { class: 'btn primary', onClick: () => pickFile.click() },
            st.file ? 'Choose a different file' : '📄 Choose an Excel or CSV file'),
          pickFile,
          st.file
            ? h('span', { class: 'small' }, h('b', {}, st.file.name),
              ` · ${(st.file.size / 1024).toFixed(0)} KB`)
            : h('span', { class: 'small muted' }, '.xlsx or .csv — the sheet is read here, nothing is sent anywhere else')),
        st.file && st.sheets.length > 1
          ? h('div', { style: { marginTop: '14px' } },
            h('label', { class: 'small strong' }, 'Which sheet? '),
            h('select', {
              class: 'input', style: { maxWidth: '340px', marginTop: '6px' },
              onChange: (e) => { st.sheet = e.target.value; st.preview = null; st.mapping = {}; draw(); },
            }, st.sheets.map((s) => h('option', {
              value: s.name, selected: s.name === st.sheet,
            }, `${s.name} — ${s.rows} row(s)`))))
          : null)));

      const s = sheetNow();
      if (!s) return;

      /* ---- step 2: what the sheet holds ---- */
      host.appendChild(card(`What is in "${s.name}"?`, h('div', {},
        h('p', { class: 'small muted', style: { marginBottom: '12px' } },
          `${s.rows} row(s), ${s.headers.length} column(s): ${s.headers.slice(0, 12).join(' · ')}`
          + (s.headers.length > 12 ? ' …' : '')),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          targets.map((t) => h('button', {
            class: `btn ${st.target === t.key ? 'primary' : ''}`,
            onClick: () => { st.target = t.key; st.mapping = {}; loadPreview(false); },
          }, t.label))),
        st.target
          ? h('p', { class: 'small muted', style: { marginTop: '10px' } },
            targets.find((t) => t.key === st.target).hint)
          : null)));

      if (st.busy) { host.appendChild(loading()); return; }
      const p = st.preview;
      if (!p) return;

      /* ---- step 3: the columns ---- */
      const fields = targets.find((t) => t.key === st.target).fields;
      host.appendChild(card('Which column is which', h('div', {},
        h('p', { class: 'small muted', style: { marginBottom: '12px' } },
          'Guessed from the column names. Correct anything that went to the wrong place — '
          + 'a column set to "not in this sheet" is simply not imported.'),
        h('div', { class: 'form-grid' }, fields.map((f) => h('div', { class: 'field' },
          h('label', {}, f.label, f.required ? h('span', { style: { color: 'var(--danger)' } }, ' *') : null),
          h('select', {
            class: 'input',
            onChange: (e) => { st.mapping[f.name] = e.target.value; loadPreview(true); },
          },
          h('option', { value: '' }, '— not in this sheet —'),
          p.headers.map((hh) => h('option', {
            value: hh, selected: st.mapping[f.name] === hh,
          }, hh)))))),
        p.unmapped.length
          ? h('div', { class: 'small muted', style: { marginTop: '10px' } },
            `Not used from your sheet: ${p.unmapped.join(' · ')}`)
          : null)));

      /* ---- step 4: what would happen ---- */
      const canGo = p.summary.create + p.summary.update > 0;
      host.appendChild(card('What this would do', h('div', {},
        h('div', { class: 'tiles', style: { marginBottom: '14px' } },
          statTile({ label: 'To be created', value: fmt.num(p.summary.create), tone: 'good' }),
          statTile({ label: 'Already here — will be updated', value: fmt.num(p.summary.update) }),
          statTile({
            label: 'Cannot be imported', value: fmt.num(p.summary.reject),
            tone: p.summary.reject ? 'warn' : '',
            sub: p.summary.reject ? 'listed below, with the reason' : 'nothing rejected',
          })),
        dataTable({
          columns: [
            { key: 'line', label: 'Row', align: 'right', render: (r) => h('span', { class: 'mono' }, r.line) },
            { key: 'label', label: 'Record' },
            {
              key: 'action',
              label: 'What happens',
              render: (r) => badge(
                { create: 'New', update: 'Updates existing', reject: 'Left out', skip: 'Skipped' }[r.action],
                { create: 'good', update: 'navy', reject: 'danger', skip: 'warn' }[r.action],
              ),
            },
            {
              key: 'detail', label: 'Detail', render: (r) => h('div', { class: 'small muted' },
                Object.entries(r.errors || {}).map(([, msg]) => h('div', { style: { color: 'var(--danger)' } }, msg)),
                (r.warnings || []).map((w) => h('div', {}, w)),
                r.action === 'update' && r.existing
                  ? h('div', {}, `matches ${r.existing.name} already in the portal`) : null),
            },
          ],
          rows: p.rows,
          empty: 'Nothing in this sheet',
        }),
        p.truncated
          ? h('div', { class: 'small muted', style: { marginTop: '8px' } },
            `…and ${p.truncated} more row(s), counted above but not listed here.`)
          : null,
        h('div', { style: { marginTop: '16px', display: 'flex', gap: '9px', flexWrap: 'wrap' } },
          h('button', {
            class: 'btn primary', disabled: !canGo, onClick: commit,
          }, canGo
            ? `↑ Import ${p.summary.create + p.summary.update} row(s)`
            : 'Nothing can be imported yet'),
          h('button', { class: 'btn', onClick: () => loadPreview(true) }, 'Look again')))));
    }

    draw();
    return host;
  }

  // ------------------------------------------------- learning portal
  /*
   * Giving students their way into the LMS.
   *
   * Three things in one screen, in the order they are needed: where the
   * platform is, which of its courses each of ours corresponds to, and then
   * the students — tick them and press one button. Built for twenty people at
   * a corporate session as much as for one walk-in, which is why the roster is
   * a tick list and the result is a table you can copy whole.
   */
  async function lms() {
    let data = await api.get('/api/lms/status');
    const listHost = h('div', {});

    const form = buildForm([
      {
        name: 'lms_base_url', label: 'Learning portal address', span: true,
        placeholder: 'https://lms.dhishaai.com',
        hint: 'What a student types into their browser. The portal talks to it at this address too.',
      },
      { name: 'lms_admin_email', label: 'Administrator email', type: 'email' },
      {
        name: 'lms_admin_password', label: 'Administrator password', type: 'password',
        hint: 'An admin or superadmin account on the learning portal. Kept on this server only.',
      },
    ], {
      lms_base_url: data.url,
      lms_admin_email: data.admin_email,
      lms_admin_password: meta.settings.lms_admin_password || '',
    });

    const testOut = h('div', {});
    const testBtn = h('button', { class: 'btn' }, '⇄ Test the connection');
    testBtn.addEventListener('click', async () => {
      clear(testOut).appendChild(h('div', { class: 'small muted' }, 'Trying…'));
      try {
        /*
         * Save first, then test. The test runs on the server against what the
         * server holds, so testing without saving reads the previous account —
         * or none at all, and answers "no administrator account is set" while
         * the person is looking at one they have just typed in.
         *
         * An untouched password box still holds the mask, which /api/settings
         * reads as "leave it as it is", so this cannot blank a saved password.
         */
        await api.put('/api/settings', form.read());
        const out = await api.post('/api/lms/test');
        clear(testOut).appendChild(h('div', { class: 'alert good', style: { marginTop: '12px' } },
          h('span', { class: 'ico' }, '✓'),
          h('div', {}, h('b', {}, 'Connected. '),
            `${out.url} answered${out.version ? ` (version ${out.version})` : ''} and the `
            + `administrator account works. It holds ${out.courses.length} course(s): `
            + out.courses.map((c) => c.title).join(', '), '.')));
        data = await api.get('/api/lms/status');
        drawList();
      } catch (err) {
        clear(testOut).appendChild(h('div', { class: 'alert danger', style: { marginTop: '12px' } },
          h('span', { class: 'ico' }, '!'), h('div', {}, err.message)));
      }
    });

    const saveBtn = h('button', { class: 'btn primary' }, 'Save');
    saveBtn.addEventListener('click', async () => {
      const v = form.read();
      try {
        await api.put('/api/settings', v);
        toast('Saved', 'good');
        data = await api.get('/api/lms/status');
        drawList(); drawCorp();
      } catch (err) { toast(err.message, 'danger', 6000); }
    });

    /**
     * On means they can sign in; off means they cannot.
     *
     * Access is a state, not an errand. Down a column of twenty names a switch
     * says who is in and who is out at a glance, where twenty identical buttons
     * reading "Withdraw access" say only what would happen if you pressed one.
     *
     * It is a real checkbox underneath, so the keyboard and screen readers keep
     * working; the styling is in app.css under `.sw`.
     */
    function accessSwitch(on, flip, {
      locked = false, hint = '', onText = 'Active', offText = 'Withdrawn',
    } = {}) {
      const input = h('input', { type: 'checkbox', checked: on, disabled: locked });
      // the label names the state, not the switch: "Active" and "Withdrawn" are
      // what the office says about a person, where "On" and "Off" only describe
      // which way the control is pointing
      const text = h('span', { class: 'lbl' }, on ? onText : offText);
      const wrap = h('label', { class: `sw${locked ? ' locked' : ''}`, title: hint },
        input, h('span', { class: 'track' }), text);

      input.addEventListener('change', async () => {
        const want = input.checked;
        wrap.classList.add('busy');
        let done = false;
        try { done = await flip(want); } finally { wrap.classList.remove('busy'); }
        // refused, cancelled or failed — put the switch back where it was
        if (!done) input.checked = !want;
        text.textContent = input.checked ? onText : offText;
      });
      return wrap;
    }

    /**
     * Flipping a student's access on or off.
     *
     * Off is what leaving the institution means in practice: the login stops
     * working and nothing they did is destroyed, so it is asked about first.
     * On is either their first login — which makes an account and shows the
     * password once — or giving back one that was withdrawn, which reuses the
     * password they already have.
     */
    async function flipStudent(s, want) {
      try {
        if (!want) {
          const go = await confirmDialog({
            title: `Withdraw ${s.name}’s access?`,
            message: `${s.lms_email} will not be able to sign in to the learning portal any more, `
              + 'including from a session they already have open. Everything they have done there '
              + '— progress, quiz results, anything earned — is kept, and you can switch it back '
              + 'on at any time.',
            confirmLabel: 'Withdraw access',
            danger: true,
          });
          if (!go) return false;
          await api.put(`/api/lms/access/${s.id}`, { suspended: true });
          toast(`${s.name} — Withdrawn. They can no longer sign in.`, 'good', 6000);
        } else if (s.lms_student_id) {
          await api.put(`/api/lms/access/${s.id}`, { suspended: false });
          toast(`${s.name} — Active. They can sign in again.`, 'good', 6000);
        } else {
          const out = await api.post('/api/lms/access', { student_ids: [s.id] });
          const r = out.results[0];
          if (!r || !r.ok) {
            toast(r ? r.reason : 'The learning portal did not create that login', 'danger', 8000);
            return false;
          }
          showAccessResult(out);
        }
        data = await api.get('/api/lms/status');
        drawList();
        return true;
      } catch (err) {
        toast(err.message, 'danger', 8000);
        return false;
      }
    }

    /** The roster: one switch per student, on or off. */
    function drawList() {
      const without = data.students.filter((s) => !s.lms_student_id);
      clear(listHost).appendChild(h('div', {
        style: { display: 'flex', gap: '9px', alignItems: 'center', flexWrap: 'wrap', padding: '12px 16px 0' },
      },
      h('span', { class: 'small muted' },
        `${data.with_access} of ${data.students.length} student(s) have a login`
        + (data.suspended ? ` · ${data.suspended} withdrawn` : ''))));

      listHost.appendChild(dataTable({
        columns: [
          {
            key: 'name', label: 'Student', render: (s) => h('div', {},
              h('div', { class: 'strong' }, s.name),
              h('div', { class: 'small muted' }, s.reg_no)),
          },
          {
            key: 'email', label: 'Signs in as', render: (s) => (s.lms_email
              ? h('span', { class: 'small mono' }, s.lms_email)
              : (s.email
                ? h('span', { class: 'small' }, s.email)
                : badge('No email — a username will be made', 'warn'))),
          },
          { key: 'courses', label: 'Course', render: (s) => h('span', { class: 'small' }, s.courses || '—') },
          {
            key: 'when', label: 'Since', render: (s) => {
              if (!s.lms_student_id) return h('span', { class: 'small muted' }, '—');
              return h('div', { class: 'small muted' },
                fmt.date(s.lms_suspended_at || s.lms_access_at));
            },
          },
          {
            key: 'lms_student_id', label: 'Portal access', align: 'right',
            render: (s) => accessSwitch(
              !!s.lms_student_id && !s.lms_suspended_at,
              (want) => flipStudent(s, want),
              {
                // someone who never had a login has not been withdrawn from
                // anything — say so, rather than implying it was taken away
                offText: s.lms_student_id ? 'Withdrawn' : 'No access',
                hint: s.lms_student_id
                  ? (s.lms_suspended_at ? 'Withdrawn — switch on to let them back in'
                    : 'Active — they can sign in to the learning portal')
                  : 'Switch on to create their login and email it to them',
              },
            ),
          },
        ],
        rows: data.students,
        empty: 'No students yet',
        emptyHint: 'Register a student first — access is given to people already on the register.',
      }));
      paintCount();
    }

    /*
     * The whole cohort at once. Twenty switches is twenty presses, and a class
     * admitted together is normally turned on together — so the header keeps
     * one button for that, and the switches are for the exceptions.
     */
    const giveBtn = h('button', { class: 'btn primary' }, 'Give access');
    function paintCount() {
      const n = data.students.filter((s) => !s.lms_student_id).length;
      giveBtn.textContent = n
        ? `🔑 Switch on all ${n} without a login`
        : '🔑 Everyone has a login';
      giveBtn.disabled = n === 0;
    }

    giveBtn.addEventListener('click', async () => {
      const ids = data.students.filter((s) => !s.lms_student_id).map((s) => s.id);
      const go = await confirmDialog({
        title: `Create ${ids.length} login(s) on the learning portal?`,
        message: `An account is made for each of them at ${data.url}, enrolled on the course `
          + 'they are taking here. Each password is shown once — write them down or copy them '
          + 'before closing, because they are not stored anywhere.'
          + (data.mail_mode === 'demo'
            ? ' Email is in demo mode, so nothing is delivered — the messages are kept in the demo outbox.'
            : (data.mail_ready ? ' Students with an email address are sent theirs as well.' : '')),
        confirmLabel: 'Create the logins',
      });
      if (!go) return;
      giveBtn.disabled = true;
      const original = giveBtn.textContent;
      giveBtn.textContent = 'Creating…';
      try {
        const out = await api.post('/api/lms/access', { student_ids: ids });
        showAccessResult(out);
        data = await api.get('/api/lms/status');
        drawList();
      } catch (err) {
        toast(err.message, 'danger', 8000);
      } finally {
        giveBtn.disabled = false;
        giveBtn.textContent = original;
        paintCount();
      }
    });

    /** The one moment the passwords are readable. */
    function showAccessResult(out) {
      const made = out.results.filter((r) => r.ok);
      const text = made.map((r) => `${r.name}\t${r.login}\t${r.password}`).join('\n');
      const copyBtn = h('button', { class: 'btn primary' }, '⧉ Copy all');
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(
            `${out.url}\n\nName\tUsername\tPassword\n${text}`,
          );
          copyBtn.textContent = '✓ Copied';
        } catch (_) { toast('Select the table and copy it instead', 'warn'); }
      });
      openModal({
        title: `${out.created} login(s) created`,
        size: 'wide',
        body: h('div', {},
          made.length
            ? h('div', { class: 'alert warn', style: { marginBottom: '14px' } },
              h('span', { class: 'ico' }, '!'),
              h('div', {}, h('b', {}, 'Copy these now. '),
                'The passwords are not stored anywhere and cannot be looked up again. '
                + `Students sign in at ${out.url}.`))
            : null,
          out.emailed
            ? h('div', { class: 'alert good', style: { marginBottom: '14px' } },
              h('span', { class: 'ico' }, '✉'),
              h('div', {}, `${out.emailed} of them were emailed their login as well.`))
            : null,
          dataTable({
            columns: [
              { key: 'name', label: 'Student' },
              { key: 'login', label: 'Username', render: (r) => h('span', { class: 'mono small' }, r.login) },
              {
                key: 'password', label: 'Password',
                render: (r) => (r.password
                  ? h('span', { class: 'mono strong', style: { userSelect: 'all' } }, r.password)
                  : h('span', { class: 'muted' }, '—')),
              },
              { key: 'course_names', label: 'Group', render: (r) => h('span', { class: 'small' }, r.course_names || '—') },
              {
                key: 'ok', label: '',
                render: (r) => (r.ok ? badge(r.emailed ? 'Created · emailed' : 'Created', 'good')
                  : badge(r.skipped ? 'Skipped' : 'Failed', r.skipped ? 'navy' : 'danger')),
              },
              { key: 'reason', label: 'Note', render: (r) => h('span', { class: 'small muted' }, r.reason || '') },
            ],
            rows: out.results,
            empty: 'Nothing to report',
          })),
        footer: copyBtn,
      });
    }

    /* ------------------------------------------------- corporate access
     *
     * The other half of the job. A student is admitted one at a time and is
     * already on the register by the time they need a login; a corporate cohort
     * is twenty people at a client's office who are on no register at all, whose
     * addresses arrive in an email from their HR department, and who cannot each
     * be walked through signing up while a class waits.
     *
     * So this half takes a paste, not a tick list, and always posts the
     * credentials rather than showing them to be read out.
     */
    const corpHost = h('div', {});
    // a list of companies already used, so a second visit is chosen rather than
    // retyped — "Acme Analytics" and "Acme Analytics Pvt Ltd" would otherwise
    // become two groups for the same client
    const corpKnown = h('datalist', { id: 'lms-companies' });
    const corpCompany = h('input', {
      class: 'input', placeholder: 'Acme Analytics Pvt Ltd', list: 'lms-companies',
    });
    const corpPeople = h('textarea', {
      class: 'input',
      rows: 7,
      placeholder: 'anil.kumar@acme.com\nBhavna Rao <bhavna.rao@acme.com>\nChetan Iyer, chetan.iyer@acme.com',
      style: { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '13.5px' },
    });
    const corpCount = h('div', { class: 'small muted', style: { marginTop: '6px' } });
    const corpBtn = h('button', { class: 'btn primary' }, 'Create the logins and email them');

    const countPasted = () => corpPeople.value.split(/[\r\n;]+/)
      .map((l) => l.trim()).filter((l) => l.includes('@')).length;

    function paintCorpCount() {
      const n = countPasted();
      const company = corpCompany.value.trim();
      // adding to a company already on the list is the ordinary second visit,
      // and the button should say so rather than "create", which sounds like
      // starting again
      const returning = (data.corporate || []).some((r) => r.company === company);
      corpCount.textContent = n
        ? `${n} address${n === 1 ? '' : 'es'} found. One per line — a bare address, "Name <address>" or "Name, address" all work.`
        : 'One per line. A bare address, "Name <address>" or "Name, address" all work.';
      corpBtn.textContent = n
        ? (returning
          ? `✉ Add ${n} more to ${company}`
          : `✉ Create ${n} login${n === 1 ? '' : 's'} and email them`)
        : 'Paste the list first';
      corpBtn.disabled = n === 0;
    }
    corpPeople.addEventListener('input', paintCorpCount);
    corpCompany.addEventListener('input', paintCorpCount);

    /** "Add people" against a company already on the list. */
    function addToCompany(company) {
      corpCompany.value = company;
      corpPeople.value = '';
      paintCorpCount();
      corpCompany.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => corpPeople.focus(), 250);
      toast(`Adding to ${company} — paste the new addresses`, 'good');
    }

    corpBtn.addEventListener('click', async () => {
      const company = corpCompany.value.trim();
      if (!company) { toast('Which company is this for?', 'warn'); corpCompany.focus(); return; }
      const n = countPasted();
      const go = await confirmDialog({
        title: `Create ${n} login(s) for ${company}?`,
        message: `Each of them gets an account at ${data.url} and is sent their own username and `
          + 'password by email. Nobody has to be walked through signing up.'
          + (data.mail_mode === 'demo'
            ? ' Email is in demo mode, so nothing is delivered — the messages are kept in the demo '
              + 'outbox. Switch to "Send for real" under Settings → Institute → Email first.'
            : (data.mail_ready ? '' : ' Email is not set up, so you will have to pass the passwords on yourself.')),
        confirmLabel: 'Create and send',
      });
      if (!go) return;
      corpBtn.disabled = true;
      corpBtn.textContent = 'Creating…';
      try {
        const out = await api.post('/api/lms/corporate', {
          company, people: corpPeople.value,
        });
        showAccessResult(out);
        if (out.created) corpPeople.value = '';
        data = await api.get('/api/lms/status');
        drawCorp();
      } catch (err) {
        toast(err.message, 'danger', 8000);
      } finally {
        paintCorpCount();
      }
    });

    /** The same switch for an attendee, and the same rules behind it. */
    async function flipCorp(r, want) {
      try {
        if (!want) {
          const go = await confirmDialog({
            title: `Withdraw ${r.name}’s access?`,
            message: `${r.email} will not be able to sign in any more, including from a session `
              + 'already open. Everything they have done is kept, and you can switch it back on '
              + 'at any time.',
            confirmLabel: 'Withdraw access',
            danger: true,
          });
          if (!go) return false;
        }
        await api.put(`/api/lms/corporate/${r.id}`, { suspended: !want });
        toast(want
          ? `${r.name} — Active. They can sign in again.`
          : `${r.name} — Withdrawn. They can no longer sign in.`, 'good', 6000);
        data = await api.get('/api/lms/status');
        drawCorp();
        return true;
      } catch (err) {
        toast(err.message, 'danger', 7000);
        return false;
      }
    }

    function drawCorp() {
      clear(corpHost);
      corpHost.appendChild(h('div', { class: 'form-grid', style: { marginBottom: '4px' } },
        h('div', { class: 'field span2' }, h('label', {}, 'Company'), corpCompany, corpKnown),
        h('div', { class: 'field span2' },
          h('label', {}, 'Their email addresses'), corpPeople, corpCount)));
      corpHost.appendChild(h('div', { style: { margin: '16px 0 4px' } }, corpBtn));

      /*
       * Grouped by company, because that is how the work arrives: a client is
       * visited, then visited again with three more people. Each group carries
       * its own "Add people", which fills the box above with that exact name —
       * typing it again risks "Acme Analytics" and "Acme Analytics Pvt Ltd"
       * becoming two clients who are one.
       */
      const rows = data.corporate || [];
      clear(corpKnown);
      if (rows.length) {
        const byCompany = new Map();
        for (const r of rows) {
          if (!byCompany.has(r.company)) byCompany.set(r.company, []);
          byCompany.get(r.company).push(r);
        }
        for (const company of byCompany.keys()) {
          corpKnown.appendChild(h('option', { value: company }));
        }

        corpHost.appendChild(h('h4', {
          style: { margin: '26px 0 0', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--ink-3)' },
        }, `Already given access · ${rows.length} in ${byCompany.size} `
          + `compan${byCompany.size === 1 ? 'y' : 'ies'}`));

        for (const [company, people] of byCompany) {
          const live = people.filter((r) => !r.lms_suspended_at).length;
          corpHost.appendChild(h('div', {
            style: {
              display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
              margin: '18px 0 6px',
            },
          },
          h('div', { class: 'strong' }, company),
          h('span', { class: 'small muted' },
            `${people.length} ${people.length === 1 ? 'person' : 'people'}`
            + (live === people.length ? '' : ` · ${people.length - live} withdrawn`)),
          h('button', {
            class: 'btn sm',
            style: { marginLeft: 'auto' },
            onClick: () => addToCompany(company),
          }, '+ Add people')));

          corpHost.appendChild(dataTable({
            columns: [
              {
                key: 'name', label: 'Person', render: (r) => h('div', {},
                  h('div', { class: 'strong' }, r.name),
                  h('div', { class: 'small muted mono' }, r.email)),
              },
              {
                key: 'emailed_at', label: 'Sent', render: (r) => (r.emailed_at
                  ? badge('Emailed', 'good')
                  : badge('Not emailed', 'warn')),
              },
              {
                key: 'when', label: 'Since',
                render: (r) => h('span', { class: 'small muted' },
                  fmt.date(r.lms_suspended_at || r.created_at)),
              },
              {
                key: 'state', label: 'Access', align: 'right',
                render: (r) => accessSwitch(!r.lms_suspended_at, (want) => flipCorp(r, want), {
                  hint: r.lms_suspended_at
                    ? 'Withdrawn — switch on to let them back in'
                    : 'Active — they can sign in to the learning portal',
                }),
              },
            ],
            rows: people,
            empty: 'Nobody yet',
          }));
        }
      }
      paintCorpCount();
    }

    drawList();
    drawCorp();

    return h('div', { class: 'grid' },
      card('The learning portal', h('div', {},
        h('div', { class: 'alert info', style: { marginBottom: '16px' } },
          h('span', { class: 'ico' }, '🎓'),
          h('div', {}, h('b', {}, 'Students learn on the LMS, not here. '),
            'This is where the office gives them their way in: an account is created on the '
            + 'learning portal and you are handed the password to pass on. What they study is '
            + 'set up over there.')),
        form.el,
        h('div', { style: { marginTop: '16px', display: 'flex', gap: '9px', flexWrap: 'wrap' } },
          saveBtn, testBtn),
        testOut,
        !data.configured
          ? h('div', { class: 'alert warn', style: { marginTop: '14px' } },
            h('span', { class: 'ico' }, '!'),
            h('div', {}, 'Until an administrator account is saved here, no logins can be created.'))
          : null)),
      card('Student access', listHost, {
        flush: true,
        sub: 'Everyone on the register appears here the day they are admitted. Switch a student on '
          + 'and their login is created and emailed to them; switch them off and it stops working.',
        right: giveBtn,
      }),
      card('Corporate access', corpHost, {
        sub: 'Teaching at a client’s office? Paste the addresses their HR sent you. Everyone gets '
          + 'a login by email, so nobody has to be signed up in the room.',
      }));
  }

  // ------------------------------------------------- announcements
  /*
   * Telling a batch when their classes begin.
   *
   * The welcome email goes out when a student enrolls, which is usually before
   * anyone knows the first morning. This is where that gets said — written
   * once for the batch, addressed to each student by name, and sent only when
   * the Send button is pressed. Nothing on this screen fires by itself.
   */
  async function announce() {
    const batchList = meta.lookups.batches;
    if (!batchList.length) {
      return card(null, h('div', { class: 'dt-empty' },
        h('div', { class: 'big' }, '◍'),
        h('div', {}, 'No planned or ongoing batches'),
        h('div', { class: 'small muted' }, 'Create a batch first — an announcement is addressed to one.')));
    }

    /*
     * Which batches this announcement is for, and the day each of them starts.
     *
     * Several batches at once because the same wording usually serves all of
     * them — but a date each, because batches beginning on the same morning
     * would not be separate batches. Each date starts from what the batch
     * already holds and can be corrected before sending.
     */
    const chosen = new Set(
      String(query.batch_ids || query.batch_id || batchList[0].id)
        .split(',').map((v) => Number(v)).filter((n) => batchList.some((b) => b.id === n)),
    );
    if (!chosen.size) chosen.add(batchList[0].id);
    const dates = new Map();

    let data = await api.get('/api/announcements/recipients', { batch_ids: [...chosen].join(',') });
    for (const b of data.batches) if (!dates.has(b.id)) dates.set(b.id, b.start_date || todayStr());
    // everyone who can actually be written to, ticked to begin with
    let picked = new Set(data.rows.filter((r) => r.email).map((r) => r.key));


    const listHost = h('div', {});
    const noteHost = h('div', {});
    const dateHost = h('div', {});

    /*
     * Which batches — a dropdown, closed until it is wanted.
     *
     * Every batch laid out flat took a screenful and pushed the roster below
     * the fold, and the roster is the part that wants reading before anything
     * is sent. Same list, kept to itself until opened — and it stays open
     * while you tick, so choosing five batches is five clicks rather than five
     * openings. A closed control also says at a glance what is chosen, which a
     * grid of sixteen ticks never quite did.
     */
    const courseName = new Map(meta.lookups.courses.map((c) => [c.id, c.name]));
    const boxes = new Map();
    const summary = h('span', {
      style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    });
    const countLine = h('div', { class: 'small muted', style: { marginTop: '6px' } });
    const allBtn = h('button', { class: 'btn sm', type: 'button' }, 'Select all');
    const clearBtn = h('button', { class: 'btn sm', type: 'button' }, 'Clear');
    const search = h('input', {
      class: 'input', type: 'search', placeholder: 'Find a batch…',
      onInput: (e) => filterMenu(e.target.value),
    });
    const menuList = h('div', { style: { maxHeight: '260px', overflowY: 'auto' } });
    const menu = h('div', {
      style: {
        display: 'none', position: 'absolute', top: 'calc(100% + 4px)', left: '0', right: '0',
        zIndex: '30', background: 'var(--surface)', border: '1px solid var(--line-strong)',
        borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow-lg)',
      },
    },
    h('div', {
      style: { padding: '9px 10px', borderBottom: '1px solid var(--line)' },
    }, search, h('div', {
      style: { display: 'flex', gap: '7px', marginTop: '8px', alignItems: 'center' },
    }, allBtn, clearBtn)),
    menuList);
    const trigger = h('button', {
      type: 'button', class: 'input',
      style: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '10px', textAlign: 'left', cursor: 'pointer',
      },
      onClick: () => (menu.style.display === 'none' ? openMenu() : closeMenu()),
    }, summary, h('span', { class: 'small muted' }, '▾'));
    const pickHost = h('div', {
      style: { position: 'relative', maxWidth: '580px' },
    }, trigger, menu, countLine);

    const form = buildForm([
      { name: 'subject', label: 'Subject', span: true, required: true },
      {
        name: 'message', label: 'Message', type: 'textarea', rows: 12, span: true, required: true,
        hint: '{name}, {course}, {batch}, {start_date}, {time}, {trainer}, {mode} and {institute} '
          + 'are filled in for each student — each from their own batch, so one message serves '
          + 'them all. A line whose only value is empty — "Trainer:" with nobody assigned — is '
          + 'left out rather than sent blank.',
      },
      {
        name: 'update_batch', type: 'checkbox', span: true,
        label: 'Also move each batch’s own start date to match what I am announcing',
      },
    ], {
      subject: data.template.subject,
      message: data.template.message,
    });

    const sendBtn = h('button', { class: 'btn primary' }, '✉ Send');

    /*
     * Who is deliberately left out, rather than who is in.
     *
     * The roster is refetched whenever a batch is ticked, and holding the
     * chosen students as a list meant each reload had to work out which of them
     * survived — with two batches ticked in quick succession, the second reload
     * carried a snapshot taken before the first had finished and a whole
     * batch's students arrived unticked without a word. Recording only the
     * exceptions makes the answer the same regardless of what order the
     * replies come back in: everybody who can be emailed, less these.
     */
    const unticked = new Set();
    const tickAll = () => {
      picked = new Set(data.rows.filter((r) => r.email && !unticked.has(r.key)).map((r) => r.key));
    };

    /** Reload the roster for whatever batches are ticked. */
    let inFlight = 0;
    async function reload() {
      setQuery({ tab: 'announce', batch_ids: [...chosen].join(',') });
      if (!chosen.size) {
        inFlight++;
        data = { ...data, batches: [], rows: [] };
        picked = new Set();
        syncPicker(); drawDates(); drawList(); drawNote();
        return;
      }
      const mine = ++inFlight;
      const fresh = await api.get('/api/announcements/recipients', { batch_ids: [...chosen].join(',') });
      // a reply that has been overtaken describes a selection nobody is on now
      if (mine !== inFlight) return;
      data = fresh;
      for (const b of data.batches) if (!dates.has(b.id)) dates.set(b.id, b.start_date || todayStr());
      tickAll();
      syncPicker(); drawDates(); drawList(); drawNote();
    }

    /** Every batch, one tickable row, built once and reused. */
    function drawPicker() {
      clear(menuList);
      for (const b of batchList) {
        const box = h('input', {
          type: 'checkbox',
          checked: chosen.has(b.id),
          onChange: (e) => {
            if (e.target.checked) chosen.add(b.id); else chosen.delete(b.id);
            syncPicker();
            reload();
          },
        });
        boxes.set(b.id, box);
        menuList.appendChild(h('label', {
          class: 'check',
          dataset: { hay: `${b.code} ${courseName.get(b.course_id) || ''}`.toLowerCase() },
          style: { padding: '7px 11px', alignItems: 'flex-start', borderTop: '1px solid var(--line)' },
        },
        box,
        h('span', { class: 'small' },
          h('b', {}, b.code),
          h('div', { class: 'small muted' },
            `${courseName.get(b.course_id) || 'Course'} · starts `
            + `${fmt.date(b.start_date) || '—'} · ${b.status} · ${b.filled} student(s)`))));
      }
      syncPicker();
    }

    /** Repaint what the closed control says, without rebuilding the list. */
    function syncPicker() {
      for (const [id, box] of boxes) box.checked = chosen.has(id);
      const codes = batchList.filter((b) => chosen.has(b.id)).map((b) => b.code);
      summary.textContent = codes.length
        ? (codes.length <= 3 ? codes.join(', ') : `${codes.slice(0, 3).join(', ')} +${codes.length - 3} more`)
        : 'Choose one or more batches';
      summary.style.color = codes.length ? '' : 'var(--ink-3)';
      countLine.textContent = `${chosen.size} of ${batchList.length} batch(es) chosen`;
    }

    /** Narrow a long list to what was typed — by batch code or course. */
    function filterMenu(text) {
      const q = String(text || '').trim().toLowerCase();
      let shown = 0;
      for (const row of menuList.children) {
        const hit = !q || row.dataset.hay.includes(q);
        row.style.display = hit ? '' : 'none';
        if (hit) shown++;
      }
      // "Select all" means all of what you are looking at, not all sixteen
      allBtn.textContent = q ? `Select these ${shown}` : 'Select all';
    }

    /** Tick or untick everything currently shown. */
    function setAll(on) {
      for (const b of batchList) {
        const row = boxes.get(b.id).closest('label');
        if (row.style.display === 'none') continue;
        if (on) chosen.add(b.id); else chosen.delete(b.id);
      }
      syncPicker();
      reload();
    }
    allBtn.addEventListener('click', () => setAll(true));
    clearBtn.addEventListener('click', () => setAll(false));

    /*
     * Open until you click away or press Escape. The listeners live only while
     * the menu is open, and a click that arrives after the screen has been
     * replaced — another tab, a reload — takes them off rather than acting on
     * a control nobody can see.
     */
    const away = (e) => {
      if (pickHost.isConnected && pickHost.contains(e.target)) return;
      closeMenu();
    };
    const escape = (e) => {
      if (e.key !== 'Escape') return;
      closeMenu();
      trigger.focus();
    };
    function openMenu() {
      menu.style.display = 'block';
      search.value = '';
      filterMenu('');
      document.addEventListener('mousedown', away);
      document.addEventListener('keydown', escape);
      search.focus();
    }
    function closeMenu() {
      menu.style.display = 'none';
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    }

    /** One date box per chosen batch — they do not start on the same morning. */
    function drawDates() {
      clear(dateHost);
      if (!data.batches.length) return;
      // no heading — each row names its own batch, and the line beneath says
      // what the date is for
      dateHost.appendChild(h('div', {
        style: {
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '8px 16px', marginTop: '16px',
        },
      }, data.batches.map((b) => h('div', {
        style: { display: 'flex', gap: '10px', alignItems: 'center' },
      },
      h('span', { class: 'small', style: { minWidth: '150px' } },
        h('b', {}, b.code), h('div', { class: 'small muted' }, b.course_name)),
      h('input', {
        type: 'date', class: 'input', style: { maxWidth: '170px' },
        value: dates.get(b.id) || '',
        onChange: (e) => { dates.set(b.id, e.target.value); drawNote(); },
      })))));
      dateHost.appendChild(h('div', { class: 'hint', style: { marginTop: '6px' } },
        'This exact date is what those students are told.'));
    }

    /** The roster, with a tick against everyone who is to be written to. */
    function drawList() {
      const missing = data.rows.filter((r) => !r.email);
      clear(listHost).appendChild(h('div', {
        class: 'small muted', style: { padding: '12px 16px 0' },
      }, data.batches.length
        ? `${data.batches.length} batch(es) · ${data.students} student(s)`
          + (data.rows.length !== data.students ? ` · ${data.rows.length} messages, some students are in two` : '')
        : 'No batches chosen'));
      listHost.appendChild(dataTable({
        columns: [
          {
            key: 'pick', label: '', align: 'center',
            render: (r) => (r.email
              ? h('input', {
                type: 'checkbox',
                checked: picked.has(r.key),
                onChange: (e) => {
                  if (e.target.checked) { picked.add(r.key); unticked.delete(r.key); } else {
                    picked.delete(r.key);
                    unticked.add(r.key);
                  }
                  paintCount();
                },
              })
              : h('span', { class: 'small muted' }, '—')),
          },
          {
            key: 'name', label: 'Student', render: (r) => h('div', {},
              h('div', { class: 'strong' }, r.name),
              h('div', { class: 'small muted' }, r.reg_no)),
          },
          {
            key: 'batch_code', label: 'Batch', render: (r) => h('div', {},
              h('div', { class: 'small strong' }, r.batch_code),
              h('div', { class: 'small muted' }, fmt.date(dates.get(r.batch_id)))),
          },
          {
            key: 'email', label: 'Email', render: (r) => (r.email
              ? h('span', { class: 'small' }, r.email)
              : badge('No email on record', 'warn')),
          },
          {
            key: 'enrollment_status', label: 'Enrollment',
            render: (r) => badge(r.enrollment_status, r.enrollment_status === 'Active' ? 'good' : 'navy'),
          },
        ],
        rows: data.rows,
        empty: chosen.size ? 'Nobody is enrolled in the batch(es) you chose' : 'Choose a batch above',
        emptyHint: chosen.size ? 'Enroll students into the batch and they will appear here.' : null,
      }));
      if (missing.length) {
        listHost.appendChild(h('div', { class: 'alert warn', style: { marginTop: '12px' } },
          h('span', { class: 'ico' }, '!'),
          h('div', {}, h('b', {}, `${missing.length} student(s) cannot be emailed.`),
            ` ${missing.map((r) => r.name).join(', ')} — no email address on their student record. `
            + 'Add one on their profile, or tell them another way.')));
      }
      paintCount();
    }

    /** Keep the button honest about how many people it is about to write to. */
    function paintCount() {
      const batches = new Set([...picked].map((k) => Number(String(k).split(':')[0])));
      sendBtn.textContent = picked.size
        ? `✉ Send to ${picked.size} student${picked.size === 1 ? '' : 's'}`
          + (batches.size > 1 ? ` across ${batches.size} batches` : '')
        : '✉ Nobody ticked';
      sendBtn.disabled = picked.size === 0;
    }

    /** Where what is being announced differs from what the batch holds. */
    function drawNote() {
      clear(noteHost);
      const off = data.batches.filter((b) => dates.get(b.id) && dates.get(b.id) !== b.start_date);
      if (!off.length) return;
      noteHost.appendChild(h('div', { class: 'alert warn', style: { marginBottom: '14px' } },
        h('span', { class: 'ico' }, '!'),
        h('div', {}, h('b', {}, off.length === 1
          ? 'That is not the date on the batch. '
          : `${off.length} of these dates are not what the batches hold. `),
        off.map((b) => `${b.code} is recorded as starting ${fmt.date(b.start_date)}`).join('; '),
        '. Tick the box below to move them too, or leave it and only the email changes.')));
    }

    /** What the send button and the preview both post. */
    const payload = (v) => ({
      ...v,
      batch_ids: [...chosen],
      dates: Object.fromEntries([...dates].filter(([id]) => chosen.has(id))),
      student_ids: [...picked],
    });

    /** Exactly what the first student will receive — rendered by the server. */
    const previewBtn = h('button', {
      class: 'btn',
      onClick: async () => {
        const v = form.validate();
        if (!v) return;
        try {
          const out = await api.post('/api/announcements/class-start', { ...payload(v), preview: 1 });
          openModal({
            title: 'This is what they will read',
            size: 'wide',
            body: h('div', {},
              out.batches > 1
                ? h('div', { class: 'alert info', style: { marginBottom: '12px' } },
                  h('span', { class: 'ico' }, 'i'),
                  h('div', {}, `One of ${out.batches} batches — each student gets their own batch's `
                    + 'name, date, timings and trainer filled into the same wording.'))
                : null,
              h('dl', { class: 'kv' },
                h('dt', {}, 'To'), h('dd', { class: 'small' }, out.preview.to),
                out.preview.batch ? h('dt', {}, 'Batch') : null,
                out.preview.batch ? h('dd', { class: 'small' }, out.preview.batch) : null,
                h('dt', {}, 'Subject'), h('dd', { class: 'strong' }, out.preview.subject)),
              h('pre', {
                style: {
                  marginTop: '14px', padding: '14px', background: 'var(--bg-soft, #f6f7f9)',
                  borderRadius: '8px', whiteSpace: 'pre-wrap', font: '14px/1.65 Segoe UI, Arial, sans-serif',
                },
              }, out.preview.text),
              h('div', { class: 'small muted', style: { marginTop: '10px' } },
                `${out.recipients} student(s) would be written to`
                + (out.skipped ? `, ${out.skipped} skipped for want of an email address` : ''))),
          });
        } catch (err) { form.setErrors(err.fields || {}); toast(err.message, 'danger', 6000); }
      },
    }, '👁 Preview');

    sendBtn.addEventListener('click', async () => {
      const v = form.validate();
      if (!v) return;
      const told = data.batches
        .filter((b) => data.rows.some((r) => r.batch_id === b.id && picked.has(r.key)))
        .map((b) => `${b.code} on ${fmt.date(dates.get(b.id))}`);
      const go = await confirmDialog({
        title: `Email ${picked.size} student(s)?`,
        message: `They will be told when their classes begin — ${told.join(', ')}.`
          + (data.mail_mode === 'demo'
            ? ' Email is in demo mode, so nothing is delivered — the messages are kept in the demo outbox.'
            : ' This sends real email.'),
        confirmLabel: data.mail_mode === 'demo' ? 'Send (demo)' : 'Send it',
      });
      if (!go) return;
      sendBtn.disabled = true;
      const original = sendBtn.textContent;
      sendBtn.textContent = 'Sending…';
      try {
        const out = await api.post('/api/announcements/class-start', payload(v));
        toast(out.sent
          ? `Told ${out.sent} student(s) across ${out.batches.length} batch(es) when classes begin`
          : 'Nothing went out', out.sent ? 'good' : 'danger', 6000);
        openModal({
          title: `${out.sent} sent · ${out.failed} failed · ${out.skipped} skipped`,
          size: 'wide',
          body: h('div', {},
            out.demo
              ? h('div', { class: 'alert info', style: { marginBottom: '14px' } },
                h('span', { class: 'ico' }, '📬'),
                h('div', {}, 'Email is in demo mode, so nothing was delivered. Every message is kept — '
                  + 'Settings → Institute → Demo outbox opens them exactly as the student would see them.'))
              : null,
            out.batch_updated
              ? h('div', { class: 'alert good', style: { marginBottom: '14px' } },
                h('span', { class: 'ico' }, '✓'),
                h('div', {}, `${out.batches_updated.join(', ')} `
                  + `${out.batches_updated.length === 1 ? 'now starts' : 'now start'} on the announced `
                  + 'date on the batch too.'))
              : null,
            dataTable({
              columns: [
                { key: 'name', label: 'Student' },
                { key: 'batch', label: 'Batch', render: (r) => h('span', { class: 'small' }, r.batch || '—') },
                { key: 'email', label: 'Email', render: (r) => h('span', { class: 'small' }, r.email || '—') },
                {
                  key: 'ok', label: 'Result',
                  render: (r) => (r.ok ? badge('Sent', 'good') : badge('Not sent', 'danger')),
                },
                { key: 'reason', label: 'Why not', render: (r) => h('span', { class: 'small muted' }, r.reason || '') },
              ],
              rows: out.results,
              empty: 'Nothing to report',
            })),
        });
        if (out.batch_updated) await state.refreshMeta();
      } catch (err) {
        form.setErrors(err.fields || {});
        toast(err.message, 'danger', 7000);
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = original;
        paintCount();
      }
    });

    /** Keep this wording for next time, without sending anything now. */
    const saveWording = h('button', {
      class: 'btn',
      onClick: async () => {
        const v = form.read();
        if (!v.subject.trim() || !v.message.trim()) {
          toast('There is no wording to save', 'danger');
          return;
        }
        try {
          await api.put('/api/settings', {
            class_start_subject: v.subject, class_start_message: v.message,
          });
          toast('Saved — this is the wording the next batch starts from', 'good');
        } catch (err) { toast(err.message, 'danger'); }
      },
    }, 'Save this wording');

    drawPicker();
    drawDates();
    drawList();
    drawNote();

    /*
     * Batches, then the students in them, then the wording — the order the job
     * is actually done in. The roster used to sit below the message box, which
     * put the one thing worth checking furthest from the button that sends it.
     */
    return h('div', { class: 'grid' },
      card('Tell your batches when their classes begin', h('div', {},
        h('div', { class: 'alert info', style: { marginBottom: '16px' } },
          h('span', { class: 'ico' }, '✉'),
          h('div', {}, h('b', {}, 'Nothing here sends on its own. '),
            'The welcome email goes out the moment a student enrolls, weeks before the first '
            + 'morning is settled. This is the message that names the day — written once, '
            + 'addressed to each student, sent when you press the button.')),
        h('div', { class: 'small strong', style: { marginBottom: '6px' } }, 'Which batches?'),
        pickHost,
        dateHost,
        h('div', { style: { marginTop: '18px' } }, noteHost))),
      card('Who will be written to', listHost, {
        flush: true,
        sub: 'Untick anyone who should not get this message. Dropped enrollments are never listed.',
      }),
      card('What they will be told', h('div', {},
        form.el,
        h('div', { style: { marginTop: '18px', display: 'flex', gap: '9px', flexWrap: 'wrap' } },
          sendBtn, previewBtn, saveWording),
        !data.mail_ready
          ? h('div', { class: 'alert warn', style: { marginTop: '14px' } },
            h('span', { class: 'ico' }, '!'),
            h('div', {}, 'Email is not set up yet — Settings → Institute → Email. Until it is, '
              + 'nothing can go out.'))
          : null)));
  }

  // -------------------------------------------------------- about
  async function about() {
    return h('div', { class: 'grid c2' },
      card('Dhishaai Admin Portal', h('div', {},
        h('p', { class: 'small' },
          'A single place to run the institute: enquiries and follow-ups, admissions, courses, batches, ',
          'attendance, fee structures, instalments, receipts, expenses, placements and reports.'),
        h('dl', { class: 'kv', style: { marginTop: '14px' } },
          h('dt', {}, 'Signed in as'), h('dd', {}, `${state.user.name} (${state.user.role})`),
          h('dt', {}, 'Institute'), h('dd', {}, meta.settings.institute_name),
          h('dt', {}, 'Academic year'), h('dd', {}, meta.settings.academic_year)))),
      card('Keyboard & tips', h('div', {},
        h('dl', { class: 'kv' },
          h('dt', {}, 'Press /'), h('dd', {}, 'Jump to global search'),
          h('dt', {}, 'Esc'), h('dd', {}, 'Close any dialog'),
          h('dt', {}, 'Pipeline'), h('dd', {}, 'Drag a card between columns to change a student’s stage'),
          h('dt', {}, 'Receipts'), h('dd', {}, 'Open a receipt, then use your browser’s Print → Save as PDF'),
          h('dt', {}, 'Backups'), h('dd', {}, 'Run npm run backup for a timestamped copy of the database')))));
  }

  host.appendChild(pageHead('Settings', 'Institute profile, users, student announcements, audit trail and backups'));
  host.appendChild(drawTabs());
  host.appendChild(bodyHost);
  await load();
  return host;
}
