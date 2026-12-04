// Step-by-step pictures for the User Guide. Each stepShot() call writes one annotated picture per
// language to docs/images/steps/<lang>/<name>.webp; the guide shows it under the matching step.
// Labels: `en` for docs/en, `th` for docs/th. Keep them short and name the UI exactly as it reads.
// Called by capture-docs-screenshots.mjs with the demonstration data already loaded.

export async function captureSteps(ui) {
  const { stepShot, clickOn, focus, type, sleep, peek, scrollTo } = ui;
  const T = (text, extra = {}) => ({ text, ...extra });
  // The New appointment / Edit dialog.
  const FORM = { re: '^(New appointment|Edit appointment)', grow: { w: 600, h: 420 } };
  // The picker's tooltip for a day, counted from this week's Monday (as in the demo data).
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const dayTitle = (offset) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset);
    return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}, ${d.getFullYear()}`;
  };
  // Closes an open option list with a press on the dialog's tip line, as a user would.
  const closeLists = async () => {
    await ui.evaluate(`(() => { document.activeElement && document.activeElement.blur(); const t = window.__docs.find({ re: 'Press Tab' }) || document.body; for (const k of ['pointerdown','mousedown','pointerup','mouseup','click']) t.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, view: window })); return true; })()`);
    await sleep(300);
  };
  const clearField = async () => {
    await ui.evaluate(`(() => { const e = document.activeElement; if (!e || e.tagName !== 'INPUT') return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, ''); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(200);
  };
  // Chooses the typed value from the open list, or adds it with ＋ Add when it is new.
  const pickTyped = async (value) => {
    if (await ui.exists({ text: value, last: true, tag: 'div,span,li,label' })) await clickOn({ text: value, last: true, tag: 'div,span,li,label' }, 300);
    else await clickOn({ re: '^＋ Add', last: true }, 300);
    await closeLists();
  };
  const pick = async (placeholder, value) => {
    await focus({ placeholder });
    await type(value);
    await pickTyped(value);
  };
  const B = (text, extra = {}) => ({ text, tag: 'button', ...extra });
  // A sidebar filter button on Schedule ("Site ▾", "Site · 2 ▾" …).
  const F = (label) => ({ re: '^' + label + '(?![A-Za-z])', tag: 'button', within: { css: 'aside, [class*=sidebar]' } });

  // ---------- 1.2 Sign in and change password ----------
  await ui.signOut();
  await focus({ placeholder: 'Enter your User ID' });
  await type('100103');
  await focus({ placeholder: 'Enter password' });
  await type('password');
  await stepShot('signin-1-fields', [
    { find: [{ placeholder: 'Enter your User ID' }, { placeholder: 'Enter password' }], n: 1, en: 'Enter your User ID and Password', th: 'กรอก User ID และ Password' },
  ]);
  await stepShot('signin-2-button', [
    { find: B('Sign in', { last: true }), n: 2, en: 'Select Sign in', th: 'เลือก Sign in' },
  ]);
  await stepShot('password-1-link', [
    { find: B('Change password'), n: 1, en: 'Select Change password', th: 'เลือก Change password', side: 'top' },
  ]);
  await clickOn(B('Change password'));
  await focus({ placeholder: 'Enter current password' });
  await type('password');
  await focus({ placeholder: 'Enter new password' });
  await type('new-password');
  await focus({ placeholder: 'Re-enter new password' });
  await type('new-password');
  await stepShot('password-2-fields', [
    { find: [{ placeholder: 'Enter your User ID' }, { placeholder: 'Re-enter new password' }], n: 2, en: 'Enter your User ID, current password, and the new password twice', th: 'กรอก User ID รหัสผ่านปัจจุบัน และรหัสผ่านใหม่ 2 ครั้ง', maxw: 260 },
  ]);
  await stepShot('password-3-submit', [
    { find: B('Change password', { last: true }), n: 3, en: 'Select Change password, then sign in with the new password', th: 'เลือก Change password แล้วเข้าสู่ระบบด้วยรหัสผ่านใหม่', maxw: 260 },
  ]);

  // ---------- signed in: Schedule, month view ----------
  await ui.signIn();
  await stepShot('signin-3-schedule', [
    { find: { re: '^[A-Z][a-z]+ \\d{4}$' }, n: 3, en: 'Schedule opens on the current month', th: 'หน้า Schedule เปิดที่เดือนปัจจุบัน' },
  ]);

  // ---------- 1.3 Header: numbered to match the table in the guide ----------
  await stepShot('header-overview', [
    { find: { css: 'nav[aria-label=Main] button:nth-child(1)' }, n: 1, pad: 1 },
    { find: { css: 'nav[aria-label=Main] button:nth-child(2)' }, n: 2, pad: 1 },
    { find: { css: 'nav[aria-label=Main] button:nth-child(3)' }, n: 3, pad: 1 },
    { find: { css: 'nav[aria-label=Main] button:nth-child(4)' }, n: 4, pad: 1 },
    { find: { css: 'nav[aria-label=Main] button:nth-child(5)' }, n: 5, pad: 1 },
    { find: { title: 'Open documentation & user guide' }, n: 6 },
    { find: { css: '.theme-swap' }, n: 7 },
    { find: { css: '[aria-label^="Account menu"]' }, n: 8 },
  ], { crop: 'band', minH: 120 });
  await clickOn({ css: '[aria-label^="Account menu"]' });
  await stepShot('header-account-menu', [
    { find: B('Your profile'), pad: 1, n: 1, en: 'Your profile: your details and role', th: 'Your profile: ข้อมูลและบทบาทของคุณ', side: 'left' },
    { find: B('Sign out'), pad: 1, n: 2, en: 'Sign out when you finish', th: 'Sign out เมื่อใช้งานเสร็จ', side: 'left' },
  ]);
  await clickOn({ css: '[aria-label^="Account menu"]' }, 300);

  // ---------- 1.4 Filters ----------
  const SIDE_SITE = { re: '^Site(?![A-Za-z])', tag: 'button' };
  const SIDE_TYPE = { re: '^Audit Type', tag: 'button' };
  await clickOn(SIDE_SITE);
  await clickOn(T('UTL1'), 300);
  await clickOn(T('UTL2'), 300);
  await stepShot('filter-1-or', [
    { find: [SIDE_SITE, T('UTL3T')], n: 1, en: 'One filter, several values: cards at UTL1 or UTL2', th: 'ตัวกรองเดียว หลายค่า: การ์ดที่ UTL1 หรือ UTL2', maxw: 280 },
  ]);
  await clickOn(SIDE_SITE, 300);
  await clickOn(SIDE_TYPE);
  await clickOn(T('Customer Audit (CA)'), 300);
  await clickOn(SIDE_TYPE, 300);
  await stepShot('filter-2-and', [
    { find: SIDE_TYPE, n: 2, en: 'Two filters: only cards that match both', th: 'สองตัวกรอง: เฉพาะการ์ดที่ตรงทั้งสองเงื่อนไข', maxw: 260 },
    { find: SIDE_SITE, n: 2 },
  ], { crop: 'full' });
  await stepShot('filter-3-clear', [
    { find: { title: 'Clear all active filters' }, n: 3, en: 'Clear all removes every filter', th: 'Clear all ล้างตัวกรองทั้งหมด', side: 'right' },
  ]);
  await clickOn({ title: 'Clear all active filters' }, 400);

  // ---------- 2.2 Status colors: numbered like the table in the guide ----------
  const CARD = (name, extra = {}) => ({ re: name, grow: { w: 140, h: 30 }, ...extra });
  const CELL = (text) => ({ text, grow: { w: 150, h: 150 } });
  await stepShot('status-overview', [
    { find: CARD('Contoso Devices'), n: 1, pad: 2 },
    { find: CARD('Proseware Optics'), n: 2, pad: 2 },
    { find: CARD('Litware Power'), n: 3, pad: 2 },
    { find: CARD('Fabrikam Micro'), n: 4, pad: 2 },
    { find: CARD('Northwind'), n: 5, pad: 2 },
    { find: [T('STATUS COLOR'), T('Complete Data')], n: 6, pad: 6 },
  ], { crop: 'full' });

  // ---------- 2.3 Day rules: numbered like the table in the guide ----------
  await stepShot('dayrules-overview', [
    { find: CELL('17'), n: 1, pad: -2 },
    { find: CELL('Company Holiday'), n: 2, pad: -2 },
    { find: CELL('No Customer Audits'), n: 3, pad: -2 },
    { find: { re: '^Shutdown Plant', grow: { w: 150, h: 150 } }, n: 4, pad: -2 },
  ], { crop: 'full' });

  // ---------- 2.4 Required fields ----------
  const NEW = { re: 'New appointment$', tag: 'button' };
  const CREATE = B('Create appointment');
  await clickOn(NEW);
  await closeLists();
  await stepShot('required-1-disabled', [
    { find: CREATE, n: 1, en: 'Stays disabled until one main field has a value', th: 'กดไม่ได้จนกว่าจะกรอกฟิลด์หลักอย่างน้อยหนึ่งฟิลด์', side: 'top', maxw: 260 },
  ], { frame: FORM });
  await clickOn(B('Cancel'));
  await clickOn({ re: '^INCOMPLETE APPOINTMENTS' });
  await stepShot('required-2-incomplete', [
    { find: { re: 'Missing:', grow: { w: 400, h: 50 } }, n: 2, en: 'Each incomplete appointment shows what is missing. Click it to complete it.', th: 'นัดหมายที่ไม่ครบแสดงฟิลด์ที่ขาด คลิกเพื่อกรอกให้ครบ', side: 'bottom', maxw: 320 },
  ], { frame: { re: '^Incomplete Appointments', tag: 'div', grow: { w: 500, h: 150 } } });
  await clickOn({ title: 'Close' }).catch(() => ui.press('Escape'));
  await ui.press('Escape');

  // ---------- 3.1 Create a Customer Audit ----------
  await stepShot('ca-1-month', [
    { find: { css: 'nav[aria-label=Main] button:nth-child(1)' }, n: 1, pad: 2 },
    { find: B('Month'), n: 1, pad: 2, en: 'Month', th: 'Month', side: 'bottom' },
    { find: [B('‹'), B('›')], n: 1, pad: 2, en: 'Move to the month you plan', th: 'เลื่อนไปยังเดือนที่วางแผน', side: 'bottom' },
  ], { minH: 300 });
  await stepShot('ca-2-days', [
    { find: CELL('No Customer Audits'), n: 2, pad: -2, en: 'No Customer Audits: a CA range cannot include this day', th: 'No Customer Audits: ช่วงวันที่ของ CA ต้องไม่มีวันดังกล่าว', side: 'bottom', maxw: 260 },
    { find: CELL('Company Holiday'), n: 2, pad: -2, en: 'Weekends and public holidays are skipped', th: 'วันเสาร์-อาทิตย์และวันหยุดนักขัตฤกษ์จะถูกข้าม', side: 'bottom', maxw: 240 },
  ]);
  await stepShot('ca-3-new', [
    { find: NEW, n: 3, en: 'Select New appointment', th: 'เลือก New appointment', side: 'bottom' },
  ]);
  await clickOn(NEW);
  await closeLists();
  // Fill the form the way a user does, showing how each kind of field works on the way.
  await focus({ placeholder: 'Type or select standard' });
  await clickOn(T('ISO9001', { last: true }), 300);
  await stepShot('field-2-multi', [
    { find: { re: '^ISO9001', tag: 'div', last: true, grow: { w: 200, h: 24 } }, n: 2, en: 'Several values: tick each one you need', th: 'หลายค่า: ติ๊กทุกค่าที่ต้องการ', side: 'right' },
  ], { frame: FORM });
  await closeLists();
  await stepShot('field-4-tag', [
    { find: { text: '✕', tag: 'button', within: { re: '^ISO9001\\s*✕$' } }, n: 4, pad: 3, en: '× removes the value from this appointment only', th: '× นำค่าออกจากนัดหมายนี้เท่านั้น', side: 'bottom-left', maxw: 260 },
  ], { frame: FORM });
  await clickOn({ css: '#create-site1' }, 400);
  await clickOn(T('UTL2', { last: true }), 300);
  await closeLists();
  await focus({ placeholder: 'Type or select customer...' });
  await type('Co');
  await stepShot('field-1-single', [
    { find: { placeholder: 'Type or select customer' }, n: 1, en: 'One value: type the first letters to filter, or a new name', th: 'ค่าเดียว: พิมพ์ตัวอักษรขึ้นต้นเพื่อกรอง หรือพิมพ์ชื่อใหม่', side: 'right', maxw: 260 },
  ], { frame: FORM });
  await clearField();
  await pick('Type or select customer...', 'Woodgrove Electronics');
  await pick('Type or select end customer', 'Woodgrove Auto');
  await pick('Type or select purpose', 'Annual Audit');
  await focus({ placeholder: 'Type or select target package' });
  await type('TSOP');
  await stepShot('field-3-add', [
    { find: { re: '^＋ Add', last: true }, n: 3, en: 'A value not in the list: select ＋ Add "…"', th: 'ค่าที่ไม่มีในรายการ: เลือก ＋ Add "…"', side: 'right', maxw: 260 },
  ], { frame: FORM });
  await clickOn({ re: '^＋ Add', last: true }, 300);
  await closeLists();
  await focus({ placeholder: 'Type or select customer name' });
  await stepShot('field-5-delete', [
    { find: { text: '✕', tag: 'button', last: true }, n: 5, pad: 3, en: '✕ in the open list deletes the value for everyone', th: '✕ ในรายการที่เปิดอยู่ จะลบค่านั้นสำหรับทุกคน', side: 'right', maxw: 260 },
  ], { frame: FORM });
  await type('K. Fischer');
  await pickTyped('K. Fischer');
  await pick('Type or select QMS host', 'Anan Kittisak');
  await scrollTo({ title: `Click to select date: ${dayTitle(21)}` });
  await clickOn({ title: `Click to select date: ${dayTitle(21)}` }, 300);
  await clickOn({ title: `Click to select date: ${dayTitle(22)}` }, 300);
  await scrollTo({ re: '^STANDARD', tag: 'legend' }, 'start');
  await stepShot('ca-4-fields', [
    { find: [{ re: '^STANDARD', tag: 'legend', closest: 'fieldset' }, { re: '^QMS HOST', tag: 'legend', closest: 'fieldset' }], n: 4, en: 'Fill the 8 Customer Audit fields', th: 'กรอก 8 ฟิลด์ของ Customer Audit', side: 'left' },
    { find: [{ re: '^FROM', tag: 'legend', closest: 'fieldset' }, { re: '^TO', tag: 'legend', closest: 'fieldset' }], n: 4, en: 'From and To (or pick the days below)', th: 'From และ To (หรือเลือกวันจากปฏิทินด้านล่าง)', side: 'left' },
  ], { crop: 'full' });
  await stepShot('ca-5-create', [
    { find: CREATE, n: 5, en: 'Select Create appointment', th: 'เลือก Create appointment', side: 'top' },
  ], { frame: FORM });
  await clickOn(CREATE, 900);
  await stepShot('ca-6-card', [
    { find: CARD('Woodgrove'), n: 6, pad: 2, en: 'Check the card is on the right days and site', th: 'ตรวจว่าการ์ดอยู่ในวันและไซต์ที่ถูกต้อง', side: 'bottom', maxw: 260 },
    { find: CARD('Woodgrove', { nth: 1 }), n: 6, pad: 2 },
  ]);

  // ---------- 3.2 Create an Internal Audit ----------
  await stepShot('ia-1-day', [
    { find: CELL('No Customer Audits'), n: 1, pad: -2, en: 'A normal day, a No Customer Audits day, or a Shutdown Plant day that does not lock your site', th: 'วันปกติ วัน No Customer Audits หรือวัน Shutdown Plant ที่ไม่ได้ล็อกไซต์ของคุณ', side: 'bottom', maxw: 300 },
  ]);
  await clickOn(NEW);
  await closeLists();
  await clickOn(T('Internal Audit', { last: true }), 500);
  await closeLists();
  await stepShot('ia-2-type', [
    { find: T('Internal Audit', { last: true }), n: 2, en: 'Choose Internal Audit', th: 'เลือก Internal Audit', side: 'bottom' },
  ], { frame: FORM });
  await focus({ css: '#create-department2' });
  await type('ISO14001');
  await pickTyped('ISO14001');
  await clickOn({ css: '#create-site2' }, 400);
  await clickOn(T('UTL3', { last: true }), 300);
  await closeLists();
  await pick('Type or select audit category', 'Process');
  await focus({ css: '#create-area' });
  await type('Die attach');
  await pickTyped('Die attach');
  await focus({ css: '#create-area' });
  await type('Wire bond');
  await pickTyped('Wire bond');
  await focus({ css: '#create-auditor2' });
  await type('Malee Srisuk');
  await pickTyped('Malee Srisuk');
  await scrollTo({ title: `Click to select date: ${dayTitle(23)}` });
  await clickOn({ title: `Click to select date: ${dayTitle(23)}` }, 300);
  await clickOn({ title: `Click to select date: ${dayTitle(24)}` }, 300);
  await scrollTo({ re: '^STANDARD', tag: 'legend' }, 'start');
  await stepShot('ia-3-fields', [
    { find: [{ re: '^STANDARD', tag: 'legend', closest: 'fieldset' }, { re: '^QMS HOST', tag: 'legend', closest: 'fieldset' }, { re: '^AREA', tag: 'legend', closest: 'fieldset' }], n: 3, en: 'Fill the 5 Internal Audit fields. Area takes several values.', th: 'กรอก 5 ฟิลด์ของ Internal Audit โดย Area เลือกได้หลายค่า', side: 'left', maxw: 260 },
    { find: [{ re: '^FROM', tag: 'legend', closest: 'fieldset' }, { re: '^TO', tag: 'legend', closest: 'fieldset' }], n: 3, en: 'From and To', th: 'From และ To', side: 'left' },
  ], { crop: 'full' });
  await clickOn(CREATE, 900);
  await stepShot('ia-4-card', [
    { find: CARD('ISO14001 · Die', { nth: 0 }), n: 4, pad: 2, en: 'Select Create appointment, then check the card', th: 'เลือก Create appointment แล้วตรวจการ์ด', side: 'bottom', maxw: 260 },
  ]);

  // ---------- 3.3 Find, edit or delete ----------
  await stepShot('find-1-filters', [
    { find: [SIDE_TYPE, { re: '^Audit Category', tag: 'button' }], n: 1, en: 'Narrow the calendar with the filters', th: 'กรองปฏิทินด้วยตัวกรอง', side: 'right' },
    { find: { title: 'Clear all active filters' }, n: 1, pad: 3, en: 'Clear all', th: 'Clear all', side: 'right' },
  ]);
  await clickOn(CARD('Proseware Optics'));
  const DAY = { re: '^(Monday|Tuesday|Wednesday|Thursday|Friday)$', grow: { w: 420, h: 120 } };
  const ICON = (title) => ({ css: `button[title="${title}"]`, last: true });
  await stepShot('find-2-day', [
    { find: ICON('Audit Results'), n: 2, pad: 2, en: 'Audit Results', th: 'Audit Results (ผลตรวจ)', side: 'top', dx: -70 },
    { find: ICON('Show embedded details'), n: 2, pad: 2, en: 'Details', th: 'ดูรายละเอียด', side: 'bottom', dx: -50 },
    { find: ICON('Edit appointment details'), n: 2, pad: 2, en: 'Edit', th: 'แก้ไข', side: 'top', dx: 40 },
    { find: ICON('Delete appointment'), n: 2, pad: 2, en: 'Delete', th: 'ลบ', side: 'bottom', dx: 50 },
  ], { minH: 360 });
  await clickOn({ title: 'Edit appointment details', last: true }, 600);
  await stepShot('find-3-scope', [
    { find: { re: '^Edit this day only', tag: 'button' }, n: 3, en: 'Change this day only', th: 'แก้ไขเฉพาะวันที่เลือก', side: 'right' },
    { find: { re: '^Edit entire appointment', tag: 'button' }, n: 3, en: 'Change every day of the appointment', th: 'แก้ไขทุกวันของนัดหมาย', side: 'right' },
  ]);
  await clickOn({ re: '^Edit entire appointment', tag: 'button' }, 700);
  await closeLists();
  await clickOn(T('Confirm', { tag: 'label' }), 300);
  await stepShot('find-4-save', [
    { find: B('Save changes'), n: 4, en: 'Select Save changes, then check the day, site and status', th: 'เลือก Save changes แล้วตรวจวัน ไซต์ และสถานะ', side: 'top', maxw: 260 },
  ], { frame: FORM });
  await clickOn(B('Save changes'), 900);

  // ---------- 4.1 QMS Host: review your audits ----------
  const SIDE_HOST = { re: '^QMS Host', tag: 'button' };
  await clickOn(SIDE_HOST);
  await clickOn(T('Malee Srisuk'), 300);
  await stepShot('review-1-filter', [
    { find: [SIDE_HOST, { text: 'Wichai Thongdee' }], n: 1, en: 'Tick your name under QMS Host (and your Site)', th: 'ติ๊กชื่อของคุณใน QMS Host (และ Site ของคุณ)', maxw: 260 },
  ], { crop: 'full' });
  await clickOn(SIDE_HOST, 300);
  await clickOn(CARD('Fabrikam Micro'));
  await clickOn(ICON('Show embedded details'), 500);
  await stepShot('review-2-details', [
    { find: { re: '^(Monday|Tuesday|Wednesday|Thursday|Friday)$', grow: { w: 420, h: 300 } }, n: 2, pad: -4, en: 'Check the date, site, audit type, Standard, and Customer or Area', th: 'ตรวจวันที่ ไซต์ ประเภทการตรวจ Standard และ Customer หรือ Area', side: 'right', maxw: 260 },
  ]);

  // ---------- 4.2 Record results ----------
  await focus({ placeholder: 'Add a note…' });
  await type('Customer asked for the FA report by Friday.');
  await clickOn(B('Post'), 400);
  await stepShot('results-4-notes', [
    { find: [{ re: '^NOTES' }, B('Post')], n: 4, en: 'Handover notes: one day only. Each note shows who wrote it and when.', th: 'โน้ตส่งต่องาน: เฉพาะวันนั้น แต่ละโน้ตแสดงผู้เขียนและเวลา', side: 'right', maxw: 260 },
  ]);
  await stepShot('results-1-open', [
    { find: ICON('Audit Results'), n: 1, pad: 2, en: 'Select Audit Results', th: 'เลือก Audit Results', side: 'top' },
  ]);
  await clickOn(ICON('Audit Results'), 700);
  const RESULTS = { re: '^Audit Results$', grow: { w: 800, h: 400 } };
  const cell = (i) => ({ css: 'input', nth: i, within: RESULTS });
  for (const [i, v] of [[1, '1'], [2, '2'], [4, '3']]) {
    await focus(cell(i));
    await ui.evaluate('document.activeElement.select(), true');
    await type(v);
  }
  await stepShot('results-2-enter', [
    { find: [cell(0), cell(4)], n: 2, pad: 6, en: 'Enter Major, Minor, OFI, OBS and Finding(s) for each site', th: 'กรอก Major, Minor, OFI, OBS และ Finding(s) ของแต่ละไซต์', side: 'top', dy: -52, maxw: 420 },
  ], { frame: RESULTS });
  await stepShot('results-3-save', [
    { find: B('Save Results'), n: 3, en: 'Select Save Results (0 findings counts too)', th: 'เลือก Save Results (บันทึกได้แม้ทุกค่าเป็น 0)', side: 'top', maxw: 260 },
  ], { frame: RESULTS });
  await clickOn(B('Save Results'), 900);
  await clickOn({ title: 'Close', last: true }, 500);
  await clickOn({ title: 'Clear all active filters' }, 400).catch(() => {});
  await stepShot('results-5-green', [
    { find: CARD('Fabrikam Micro'), n: 5, pad: 2, en: 'The card turns green (Complete Data)', th: 'การ์ดเปลี่ยนเป็นสีเขียว (Complete Data)', side: 'bottom', dy: 64 },
    { find: CARD('Fabrikam Micro', { nth: 1 }), n: 5, pad: 2 },
  ]);
  await peek('after-results');

  // ---------- 5.1 User & Role ----------
  const NAV = (name) => ({ text: name, tag: 'button', nth: 0 });
  await clickOn(NAV('Manage'));
  await stepShot('users-1-open', [
    { find: NAV('Manage'), n: 1, pad: 3, en: 'Open Manage (Admin accounts only)', th: 'เปิด Manage (เฉพาะบัญชี Admin)', side: 'bottom' },
    { find: { text: 'User & Role', tag: 'button' }, n: 1, pad: 3, en: 'User & Role', th: 'User & Role', side: 'right' },
  ]);
  const CARD_BOX = (re) => ({ re, grow: { w: 400, h: 120 } });
  await stepShot('users-2-cards', [
    { find: CARD_BOX('^UTL Auditors'), n: 2, pad: 2, en: 'QMS Hosts by Department', th: 'QMS Host แยกตาม Department', side: 'bottom' },
    { find: CARD_BOX('^Workspace Accounts'), n: 2, pad: 2, en: 'Accounts by Role', th: 'บัญชีผู้ใช้แยกตาม Role', side: 'bottom' },
  ]);
  await stepShot('users-3-filters', [
    { find: [{ re: '^All Sites', tag: 'button' }, { re: '^All Roles', tag: 'button' }], n: 3, pad: 4, en: 'Filter by site, department and role', th: 'กรองตามไซต์ แผนก และ Role', side: 'bottom' },
  ]);
  await stepShot('users-4-row', [
    { find: { re: 'New User$', tag: 'button' }, n: 4, pad: 3, en: '+ New User adds a user and QMS Host together', th: '+ New User เพิ่มผู้ใช้และ QMS Host พร้อมกัน', side: 'left', maxw: 260 },
    { find: { title: 'Edit Malee Srisuk' }, n: 4, pad: 3, en: 'Edit', th: 'แก้ไข', side: 'bottom', dx: -40 },
    { find: { re: '^ID: 100102' }, n: 4, pad: 3, en: 'The User ID used to sign in', th: 'User ID ที่ใช้เข้าสู่ระบบ', side: 'right' },
    { find: { title: 'Create login account for Nicha Wongsa' }, n: 4, pad: 3, en: 'No login yet: + creates one', th: 'ยังไม่มีบัญชี: กด + เพื่อสร้าง', side: 'left' },
  ]);
  await clickOn({ title: 'Edit Malee Srisuk' }, 600);
  const UDLG = { re: '^Edit User & Role$', grow: { w: 400, h: 400 } };
  await stepShot('users-5-edit', [
    { find: [{ css: '#edit-user-name' }, { css: '#edit-user-role' }], n: 5, pad: 8, en: 'Change name, site, department or role', th: 'แก้ชื่อ ไซต์ แผนก หรือ Role', side: 'left', maxw: 240 },
    { find: { css: '#edit-user-pass' }, n: 5, pad: 8, en: 'New Password (Reset): leave blank to keep the current one', th: 'New Password (Reset): เว้นว่างไว้ถ้าไม่เปลี่ยน', side: 'left', maxw: 240 },
    { find: B('Save Changes'), n: 5, pad: 3, en: 'Save Changes', th: 'Save Changes', side: 'bottom' },
  ], { frame: UDLG });
  await clickOn(B('Cancel', { last: true }), 400);
  await clickOn({ title: 'Delete Wichai Thongdee' }, 400);
  await stepShot('users-6-delete', [
    { find: [B('Confirm'), B('Cancel', { last: true })], n: 6, pad: 4, en: 'Confirm removes the host. A host on any appointment cannot be removed.', th: 'Confirm เพื่อลบ ลบ Host ที่อยู่ในนัดหมายใดๆ ไม่ได้', side: 'left', maxw: 300 },
  ], { frame: T('Wichai Thongdee') });
  await clickOn(B('Cancel', { last: true }), 300);

  // ---------- 5.2 Options ----------
  await clickOn({ text: 'Options', tag: 'button' });
  const GROUP = (name) => ({ re: `^${name}\\s·`, grow: { w: 900, h: 140 } });
  await stepShot('options-1-groups', [
    { find: { text: 'Options', tag: 'button' }, n: 1, pad: 3, en: 'Open Options', th: 'เปิด Options', side: 'right' },
    { find: { title: 'Edit color for UTL1' }, n: 1, pad: 3, en: 'Site colour', th: 'สีของไซต์', side: 'bottom' },
  ]);
  await focus({ placeholder: 'e.g. Company F' });
  await type('Tailspin Toys');
  await stepShot('options-2-add', [
    { find: [{ placeholder: 'e.g. Company F' }, B('+ Add', { within: GROUP('Customer') })], n: 2, pad: 4, en: 'Type the value, then + Add (or Enter). Check spelling first.', th: 'พิมพ์ค่า แล้วกด + Add (หรือ Enter) ตรวจตัวสะกดก่อน', side: 'bottom', maxw: 420 },
  ]);
  await stepShot('options-3-chip', [
    { find: { text: 'Woodgrove Electronics', grow: { w: 120, h: 20 } }, n: 3, pad: 4, en: 'Drag to reorder. ✕ removes a value no appointment uses.', th: 'ลากเพื่อเรียงลำดับ กด ✕ เพื่อลบค่าที่ไม่มีนัดหมายใช้อยู่', side: 'top', maxw: 460 },
  ]);
  await clearField();

  // ---------- 5.3 Holidays ----------
  await clickOn({ text: 'Holidays', tag: 'button' });
  await scrollTo({ title: 'Previous Year' }, 'center');
  await stepShot('holidays-1-open', [
    { find: [{ title: 'Previous Year' }, { title: 'Year' }], n: 1, pad: 4, en: 'Change the year (arrows, or type it and press Enter)', th: 'เปลี่ยนปี (ลูกศร หรือพิมพ์ปีแล้วกด Enter)', side: 'bottom', maxw: 260 },
    { find: { text: '15', within: { re: '^January', grow: { w: 250, h: 200 } } }, n: 2, pad: 4, en: 'Click a date', th: 'คลิกวันที่', side: 'bottom' },
  ]);
  await scrollTo({ re: 'Add Date Range Rule$', tag: 'button' }, 'center');
  await stepShot('holidays-2-range', [
    { find: { re: 'Add Date Range Rule$', tag: 'button' }, n: 2, pad: 3, en: 'or Add Date Range Rule', th: 'หรือ Add Date Range Rule', side: 'bottom' },
  ]);
  await clickOn({ re: 'Add Date Range Rule$', tag: 'button' }, 700);
  const HDLG = { re: '^Configure Calendar Status$', grow: { w: 400, h: 400 } };
  await peek('holiday-dialog');
  await stepShot('holidays-3-type', [
    { find: [{ css: 'input[type=radio]', within: HDLG }, { re: 'Remains Blue when IA', within: HDLG }], n: 3, pad: 6, en: 'Choose the rule. New rules start as No Customer Audits.', th: 'เลือกประเภท กฎใหม่เริ่มเป็น No Customer Audits', side: 'right', maxw: 260 },
  ], { frame: HDLG });
  await clickOn({ re: 'Shutdown Plant \\(Blue\\)$' }, 400);
  await stepShot('holidays-4-sites', [
    { find: { re: '^AFFECTED SITES', grow: { w: 300, h: 80 } }, n: 4, pad: 4, en: 'Shutdown Plant: tick the sites to lock (or Select All)', th: 'Shutdown Plant: ติ๊กไซต์ที่ปิด (หรือ Select All)', side: 'right', maxw: 260 },
  ], { frame: HDLG });
  await clickOn(B('Select All'), 300);
  await scrollTo(B('Save Status'), 'center');
  await stepShot('holidays-5-save', [
    { find: { css: 'input[type=date]', within: HDLG }, n: 5, pad: 4, en: 'Check the dates', th: 'ตรวจวันที่', side: 'right' },
    { find: { placeholder: 'e.g., Annual Maintenance' }, n: 5, pad: 4, en: 'Holiday name / note (optional)', th: 'Holiday name / note (ไม่บังคับ)', side: 'right' },
    { find: B('Save Status'), n: 5, pad: 3, en: 'Check dates, rule and sites, then Save Status', th: 'ตรวจวันที่ ประเภท และไซต์ แล้วกด Save Status', side: 'top', maxw: 260 },
  ], { frame: HDLG });
  await clickOn(B('Cancel', { last: true }), 500);
  await clickOn({ title: 'Filter rules list by Public Holidays' }, 500);
  const RULE = { css: '[title^="Click to edit rule for 2026-01-01"]' };
  await stepShot('holidays-6-list', [
    { find: { title: 'Filter rules list by Public Holidays' }, n: 6, pad: 3, en: "Public Holidays: the year's holidays in date order", th: 'Public Holidays: วันหยุดทั้งปีเรียงตามวันที่', side: 'right', maxw: 280 },
    { find: RULE, n: 6, pad: 3, en: 'Select a holiday to rename it or move its date', th: 'เลือกวันหยุดเพื่อเปลี่ยนชื่อหรือย้ายวันที่', side: 'right', maxw: 260 },
  ]);
  const DEC11 = { text: '11', within: { re: '^December', grow: { w: 250, h: 200 } } };
  await scrollTo(DEC11, 'center');
  await stepShot('holidays-7-date', [
    { find: DEC11, n: 7, pad: 4, en: 'Click a date that has a rule', th: 'คลิกวันที่ที่มีกฎอยู่', side: 'right' },
  ]);
  await clickOn(DEC11, 700);
  await stepShot('holidays-8-reset', [
    { find: { re: 'Reset to Normal Day$', tag: 'button' }, n: 8, pad: 3, en: 'Reset to Normal Day clears the rule', th: 'Reset to Normal Day ล้างกฎของวันนั้น', side: 'bottom', maxw: 260 },
  ], { frame: HDLG });
  await clickOn(B('Cancel', { last: true }), 500);

  // ---------- 6.1 Table and export ----------
  await clickOn(NAV('Table'));
  await stepShot('table-1-filters', [
    { find: { title: 'Search audits' }, n: 1, pad: 3, en: 'Search by text', th: 'ค้นหาด้วยข้อความ', side: 'top' },
    { find: [{ text: 'All Audits', tag: 'button' }, { re: '^All Customers', tag: 'button' }, { re: '^All QMS Hosts', tag: 'button' }], n: 1, pad: 4, en: 'Filters', th: 'ตัวกรอง', side: 'right' },
    { find: [{ re: '^From:' }, { css: 'input[type=date]', last: true }], n: 1, pad: 4, en: 'From / To dates', th: 'ช่วงวันที่ From / To', side: 'right' },
  ], { crop: 'band', minH: 300 });
  await focus({ title: 'Search audits' });
  await type('Adatum');
  await sleep(500);
  await stepShot('table-2-sort', [
    { find: { re: '^Customer', tag: 'th' }, n: 2, pad: 3, en: 'Select a heading to sort, again to reverse', th: 'คลิกหัวคอลัมน์เพื่อเรียง คลิกอีกครั้งเพื่อกลับลำดับ', side: 'bottom', maxw: 260 },
    { find: { re: 'Reset filters$', tag: 'button' }, n: 2, pad: 3, en: 'Reset filters clears everything', th: 'Reset filters ล้างตัวกรองทั้งหมด', side: 'bottom' },
  ]);
  await clickOn({ re: 'Reset filters$', tag: 'button' }, 500);
  await stepShot('table-3-export', [
    { find: { re: 'audits · \\d+ scheduled days$' }, n: 3, pad: 3, en: 'Check the count', th: 'ตรวจจำนวน', side: 'bottom' },
    { find: [{ re: 'Export Excel$', tag: 'button' }, { re: 'Export CSV$', tag: 'button' }], n: 3, pad: 4, en: 'Export Excel or Export CSV', th: 'Export Excel หรือ Export CSV', side: 'bottom' },
  ], { crop: 'band', minH: 260 });

  // ---------- 6.2 Summary ----------
  await clickOn(NAV('Summary'));
  await stepShot('summary-1-year', [
    { find: [{ text: '‹', tag: 'button', last: true }, { text: '›', tag: 'button', last: true }], n: 1, pad: 4, en: 'Choose the year', th: 'เลือกปี', side: 'bottom' },
  ]);
  await stepShot('summary-2-visits', [
    { find: { re: 'Export to Excel$', tag: 'button', nth: 0 }, n: 2, pad: 3, en: 'Audit Visits: audit-visits-YEAR.xlsx (Customer Audit site-days)', th: 'Audit Visits: ไฟล์ audit-visits-YEAR.xlsx (วันตรวจ Customer Audit แต่ละไซต์)', side: 'left', maxw: 300 },
  ]);
  await scrollTo({ re: '^Audit Findings by Site' }, 'start');
  await clickOn({ re: 'Export to Excel$', tag: 'button', last: true }, 500);
  await stepShot('summary-3-findings', [
    { find: [{ text: 'Export All Sites (Full Matrix)' }, { re: '^Export UTL3T only' }], n: 3, pad: 8, en: 'Audit Findings: all sites, summary only, or one site', th: 'Audit Findings: ทุกไซต์ เฉพาะสรุป หรือไซต์เดียว', side: 'left', maxw: 280 },
  ]);
  await ui.press('Escape');

  // ---------- 6.3 History ----------
  await clickOn(NAV('History'));
  await stepShot('history-1-filters', [
    { find: { placeholder: 'Search description, user, entity' }, n: 1, pad: 3, en: 'Search', th: 'ค้นหา', side: 'bottom' },
    { find: [{ re: '^All Actions', tag: 'button' }, { re: '^All Entities', tag: 'button' }], n: 1, pad: 4, en: 'All Actions and All Entities', th: 'All Actions และ All Entities', side: 'bottom' },
    { find: [{ re: '^From:' }, { css: 'input[type=date]', last: true }], n: 1, pad: 4, en: 'Date range', th: 'ช่วงวันที่', side: 'bottom' },
  ], { crop: 'band', minH: 300 });
  await clickOn({ re: '^All Entities', tag: 'button' }, 500);
  await stepShot('history-2-entities', [
    { find: { text: 'Select All', last: true, grow: { w: 200, h: 150 } }, n: 2, pad: 4, en: 'Four groups: Schedule, Table, Summary, Manage. › opens a group.', th: 'มี 4 กลุ่ม: Schedule, Table, Summary, Manage กด › เพื่อเปิดกลุ่ม', side: 'left', maxw: 300 },
  ]);
  await ui.press('Escape');
  await clickOn({ re: '^Activity Audit Log' }, 300);
  await stepShot('history-3-row', [
    { find: { re: '^Jordan Lee$', nth: 1, grow: { w: 140, h: 30 } }, n: 3, pad: 4, en: 'Who made the change', th: 'ผู้ที่ทำการเปลี่ยนแปลง', side: 'bottom' },
    { find: { css: 'td:last-child, [role=cell]:last-child', nth: 0 }, n: 3, pad: 4, en: 'When (your local time)', th: 'เวลา (ตามเวลาเครื่องของคุณ)', side: 'bottom' },
  ], { crop: 'band', minH: 260 });
  await stepShot('history-4-changelog', [
    { find: B('Download change log'), n: 4, pad: 4, en: 'Admins: download the server change log (CSV)', th: 'Admin: ดาวน์โหลด change log ของเซิร์ฟเวอร์ (ไฟล์ CSV)', side: 'left', maxw: 260 },
  ], { crop: 'band', minH: 260 });

  // ---------- Phone ----------
  await ui.p('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  await clickOn(NAV('Schedule'));
  const BOTTOM = [{ text: 'Schedule', tag: 'button', last: true }, { text: 'History', tag: 'button', last: true }];
  await stepShot('phone-1-nav', [
    { find: BOTTOM, n: 1, pad: 4, en: 'On a phone the pages are in the bottom bar', th: 'บนมือถือ หน้าต่างๆ อยู่ที่แถบด้านล่าง', side: 'top', maxw: 260 },
  ], { minH: 300 });
  await stepShot('phone-2-period', [
    { find: [{ text: 'December 2026', last: true }, { text: 'Today', tag: 'button', up: 1 }], n: 2, pad: 4, en: 'The period you are viewing, with Today and arrows to move', th: 'ช่วงเวลาที่กำลังดู พร้อมปุ่ม Today และลูกศรเลื่อน', side: 'bottom', maxw: 280 },
  ], { minH: 300 });
  const D9 = { text: '9', grow: { w: 36, h: 36 } };
  await clickOn(D9, 500);
  await stepShot('phone-3-month', [
    { find: D9, n: 3, pad: 3, en: 'One dot per appointment, in its status colour. Tap a day.', th: 'จุดหนึ่งจุดต่อหนึ่งนัดหมาย เป็นสีตามสถานะ แตะวันที่', side: 'top', maxw: 240 },
    { find: CARD('Litware Power', { last: true }), n: 3, pad: 3, en: 'Its appointments are listed below the calendar', th: 'นัดหมายของวันนั้นแสดงใต้ปฏิทิน', side: 'bottom', maxw: 240 },
  ], { minH: 600 });
  await clickOn({ text: 'Table', tag: 'button', last: true });
  await stepShot('phone-4-filters', [
    { find: { re: 'Filters$', tag: 'button' }, n: 4, pad: 3, en: 'In Table, Filters opens the filters', th: 'ในหน้า Table ปุ่ม Filters ใช้เปิดตัวกรอง', side: 'bottom', maxw: 240 },
  ], { minH: 400 });
  await ui.p('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
}
