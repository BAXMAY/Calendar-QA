// Customer Audit or Internal Audit. Kept free of imports so the Worker can bundle it too, and the
// browser and the server classify every appointment the same way. Re-exported from src/types.ts.

export function isInternalAssignment(a: any): boolean {
  if (!a) return false;
  // 1. Explicit internal flags
  if (a.isInternal === true) return true;
  if (a.type === 'internal' || a.type === 'IA' || a.type === 'ia') return true;
  if (a.sectionType === 'internal') return true;

  const auditTypeStr = String(a.auditType || '').trim().toLowerCase();
  if (auditTypeStr === 'internal' || auditTypeStr === 'internal audit' || auditTypeStr === 'ia') return true;

  // 2. Code / Title heuristics (e.g. "IA · EHS&RBA · FA & Legal - UTL1")
  const codeStr = String(a.code || '').trim();
  if (codeStr.startsWith('IA ·') || codeStr.startsWith('IA ') || codeStr === 'IA' || codeStr.toLowerCase().startsWith('ia')) return true;
  const titleStr = String(a.title || '').trim();
  if (titleStr.startsWith('IA ·') || titleStr.startsWith('IA ') || titleStr === 'IA' || titleStr.toLowerCase().startsWith('ia')) return true;

  if (typeof a.id === 'string' && a.id.startsWith('IA')) return true;
  if (typeof a.order === 'string' && a.order.startsWith('IA')) return true;

  // 3. Decide from the audit's own content. site2/auditor2/department2 are NOT signals: the Worker
  //    (assignmentOut) and normalizeAssignment fill them as copies of site/auditor/standard on every row.
  const hasCustomerData = Boolean(a.customer || a.customerName || a.customerNames || a.endCustomer || a.targetPackage);
  const hasInternalData = Boolean(a.area || a.auditCategory);

  // 4. Explicitly marked customer stays customer unless it holds only internal-audit data
  if (a.sectionType === 'customer' || a.type === 'customer' || auditTypeStr === 'customer' || auditTypeStr === 'customer audit') {
    return !hasCustomerData && hasInternalData;
  }

  // 5. No explicit type (rows saved before audit_type existed): internal only when it carries IA data and no CS data
  return hasInternalData && !hasCustomerData;
}
