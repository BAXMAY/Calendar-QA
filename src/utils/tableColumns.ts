// Columns of the Table page. Each audit type shows every field its Create form asks for, and
// the visible columns follow the Audit Type filter. The on-screen table, the phone cards, and the
// CSV/Excel exports all read this list, so they always show the same columns.
import { formatAreaString, isInternalAssignment, normalizeSites } from '../types';

export type AuditTypeLabel = 'Customer Audit' | 'Internal Audit';
export type AuditTypeFilter = 'ALL' | AuditTypeLabel;

export type TableColumnKey =
  | 'date' | 'auditType' | 'customer' | 'endCustomer' | 'site' | 'standard' | 'auditCategory'
  | 'area' | 'purpose' | 'targetPackage' | 'customerNames' | 'auditor' | 'status';

export interface TableColumn {
  key: TableColumnKey;
  label: string;
  /** The audit type whose form has this field; absent when both forms have it. */
  only?: AuditTypeLabel;
  /** Excel column width, in characters. */
  width: number;
}

export const TABLE_COLUMNS: readonly TableColumn[] = [
  { key: 'date', label: 'DD/MM/YYYY', width: 14 },
  { key: 'auditType', label: 'Audit Type', width: 16 },
  { key: 'customer', label: 'Customer', only: 'Customer Audit', width: 22 },
  { key: 'endCustomer', label: 'End Customer', only: 'Customer Audit', width: 22 },
  { key: 'site', label: 'Site', width: 12 },
  { key: 'standard', label: 'Standard', width: 18 },
  { key: 'auditCategory', label: 'Audit Category', only: 'Internal Audit', width: 18 },
  { key: 'area', label: 'Area', only: 'Internal Audit', width: 24 },
  { key: 'purpose', label: 'Purpose', only: 'Customer Audit', width: 28 },
  { key: 'targetPackage', label: 'Target Package', only: 'Customer Audit', width: 18 },
  { key: 'customerNames', label: 'Customer Name', only: 'Customer Audit', width: 22 },
  { key: 'auditor', label: 'QMS Host', width: 22 },
  { key: 'status', label: 'Status', only: 'Customer Audit', width: 12 },
];

/** The columns to show: one type's form fields, or every column when all types are shown. */
export function visibleTableColumns(filter: AuditTypeFilter): TableColumn[] {
  return TABLE_COLUMNS.filter((c) => filter === 'ALL' || !c.only || c.only === filter);
}

/** Whether a column belongs to an appointment of this type (used by the phone cards). */
export function columnAppliesTo(column: TableColumn, auditType: AuditTypeLabel): boolean {
  return !column.only || column.only === auditType;
}

export interface TableRowFields {
  auditType: AuditTypeLabel;
  customer: string;
  endCustomer: string;
  site: string;
  standard: string;
  auditCategory: string;
  area: string;
  purpose: string;
  targetPackage: string;
  customerNames: string;
  auditor: string;
  /** 'Confirm' or 'Tentative' for a Customer Audit; empty for an Internal Audit, whose form has no status. */
  status: '' | 'Confirm' | 'Tentative';
}

/**
 * The text of each field for one appointment. A field that is not on its type's form is empty,
 * even if an older edit left a value behind. `engineerName` is the QMS host fallback.
 */
export function tableRowFields(a: any, engineerName: string): TableRowFields {
  const isInternal = isInternalAssignment(a);
  const pick = (customerValue: unknown, internalValue: unknown) =>
    String((isInternal ? internalValue || customerValue : customerValue || internalValue) || '');
  return {
    auditType: isInternal ? 'Internal Audit' : 'Customer Audit',
    customer: isInternal ? '' : (a.customer || ''),
    endCustomer: isInternal ? '' : (a.endCustomer || ''),
    site: normalizeSites(pick(a.site1, a.site2)),
    standard: pick(a.department1, a.department2),
    auditCategory: isInternal ? (a.auditCategory || '') : '',
    // Older Internal Audits kept the area in `purpose`.
    area: isInternal ? (formatAreaString(a.area) || a.purpose || '') : '',
    purpose: isInternal ? '' : (a.purpose || ''),
    targetPackage: isInternal ? '' : (a.targetPackage || ''),
    customerNames: isInternal ? '' : (a.customerNames || ''),
    auditor: pick(a.auditor1, a.auditor2) || engineerName,
    status: isInternal ? '' : (a.confirmationStatus === 'confirm' ? 'Confirm' : 'Tentative'),
  };
}

/** A row's plain-text value for one column, as written to the CSV and Excel files. */
export function tableCellText(row: TableRowFields & { dateStr: string }, key: TableColumnKey): string {
  return key === 'date' ? row.dateStr : row[key];
}
