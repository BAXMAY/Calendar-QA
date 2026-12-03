// The Table page shows every field the Create form asks for, per audit type, and the
// columns follow the Audit Type filter. The CSV and Excel exports use the same columns.
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { visibleTableColumns, tableRowFields, tableCellText } = await server.ssrLoadModule('/src/utils/tableColumns.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};
const labels = (filter) => visibleTableColumns(filter).map((c) => c.label);

// Customer Audit form: Standard, Site, Customer, End Customer, Purpose, Target Package,
// Customer Name, QMS Host, From/To (one row per day: the Date column), Status (Confirm).
check('Customer Audit columns', labels('Customer Audit'), [
  'DD/MM/YYYY', 'Audit Type', 'Customer', 'End Customer', 'Site', 'Standard',
  'Purpose', 'Target Package', 'Customer Name', 'QMS Host', 'Status',
]);
// Internal Audit form: Standard, Site, Audit Category, Area, QMS Host, From/To.
check('Internal Audit columns', labels('Internal Audit'), [
  'DD/MM/YYYY', 'Audit Type', 'Site', 'Standard', 'Audit Category', 'Area', 'QMS Host',
]);
check('All types shows every column', labels('ALL'), [
  'DD/MM/YYYY', 'Audit Type', 'Customer', 'End Customer', 'Site', 'Standard', 'Audit Category', 'Area',
  'Purpose', 'Target Package', 'Customer Name', 'QMS Host', 'Status',
]);

const ca = {
  id: 'c1', eng: 'e1', order: 'o1', week: 0, day: 0, sectionType: 'customer',
  customer: 'Infineon', endCustomer: 'Bosch', site1: 'u1', department1: 'IATF16949',
  purpose: 'Process audit', targetPackage: 'QFN', customerNames: 'Mr. A', auditor1: 'Somchai K.',
  confirmationStatus: 'confirm',
};
const caFields = tableRowFields(ca, 'Engineer');
check('CA end customer', caFields.endCustomer, 'Bosch');
check('CA purpose stays purpose', caFields.purpose, 'Process audit');
check('CA has no area', caFields.area, '');
check('CA confirmed status', caFields.status, 'Confirm');
check('CA tentative status', tableRowFields({ ...ca, confirmationStatus: 'tentative' }, '').status, 'Tentative');
check('CA with no status counts as tentative', tableRowFields({ ...ca, confirmationStatus: '' }, '').status, 'Tentative');
check('CA site normalized', caFields.site, 'UTL1');

const ia = {
  id: 'i1', eng: 'e1', order: 'o2', week: 0, day: 1, sectionType: 'internal',
  site2: 'UTL2', department2: 'ISO9001', auditCategory: 'Process', area: ['$QMS', 'EHS'], auditor2: 'Nok',
  // Stale customer fields left over from switching the form type must not show.
  customer: 'Stale Co', endCustomer: 'Stale End', targetPackage: 'QFN', customerNames: 'Mr. B',
};
const iaFields = tableRowFields(ia, '');
check('IA area has its own field', iaFields.area, 'QMS / EHS');
check('IA has no purpose', iaFields.purpose, '');
check('IA hides customer fields', [iaFields.customer, iaFields.endCustomer, iaFields.targetPackage, iaFields.customerNames], ['', '', '', '']);
check('IA has no status (not on its form)', iaFields.status, '');
check('IA audit category', iaFields.auditCategory, 'Process');
check('older IA with area saved in purpose', tableRowFields({ ...ia, area: '', purpose: 'Warehouse' }, '').area, 'Warehouse');
check('QMS host falls back to engineer name', tableRowFields({ ...ca, auditor1: '', auditor2: '' }, 'Engineer').auditor, 'Engineer');

const row = { dateStr: '29/06/2026', dayName: 'Mon', ...caFields };
check('export cells follow the columns', visibleTableColumns('Customer Audit').map((c) => tableCellText(row, c.key)), [
  '29/06/2026', 'Customer Audit', 'Infineon', 'Bosch', 'UTL1', 'IATF16949',
  'Process audit', 'QFN', 'Mr. A', 'Somchai K.', 'Confirm',
]);

await server.close();
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
