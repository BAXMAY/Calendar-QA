import type { VM } from '../useScheduler';
import { css, HButton } from '../ui';
import { AppointmentFormFields } from './AppointmentFormFields';

export function EditModal({ vm }: { vm: VM }) {
  if (!vm.editOpen) return null;
  const ed = vm.editDraft;
  return (
    <div style={vm.modalOverlayStyle}>
      <div onClick={vm.stop} style={vm.modalCardStyle}>
        <div style={css('padding:16px 20px;border-bottom:1px solid #eef1ea;display:flex;align-items:center;justify-content:space-between')}>
          <div>
            <div style={css('font-size:15px;font-weight:700;letter-spacing:-.2px;display:flex;align-items:center;gap:8px')}>
              <span>Edit appointment</span>
              {ed.editScope === 'day' && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: '12px',
                    background: '#dcfce7',
                    color: '#166534',
                    border: '1px solid #86efac',
                  }}
                >
                  Single Day: {ed.scopeDateStr || ed.dateFrom}
                </span>
              )}
            </div>
            <div style={css('font-size:11.5px;color:#8a9088;margin-top:1px')}>{vm.weekLabel} - {vm.weekTag}</div>
          </div>
          <HButton className="tap-square" tabIndex={-1} onClick={vm.closeEdit} style={css('width:28px;height:28px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px')} hover={{ background: '#f1f3ee' }}>✕</HButton>
        </div>

        <div className="scrl" style={css('overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:20px')}>
          {ed.editScope === 'day' && (
            <div
              style={{
                padding: '10px 14px',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#166534',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span style={{ fontSize: '16px' }}>📅</span>
              <div>
                <strong>Day-Only Scope:</strong> Changes apply strictly to{' '}
                <strong>{ed.scopeDateStr || ed.dateFrom}</strong>. Other scheduled days for this appointment remain untouched.
              </div>
            </div>
          )}
          <AppointmentFormFields
            idPrefix="edit"
            isOpen={vm.editOpen}
            values={ed}
            onChange={vm.setEditDraft}
            isDateLocked={ed.editScope === 'day'}
            heldDates={vm.editHeldDates}
            purposeOptions={vm.purposeOptions}
            addPurposeOption={vm.addPurposeOption}
            removePurposeOption={vm.removePurposeOption}
            addCustomerOption={vm.addCustomerOption}
            removeCustomerOption={vm.removeCustomerOption}
            addEndCustomerOption={vm.addEndCustomerOption}
            removeEndCustomerOption={vm.removeEndCustomerOption}
            addAuditorOption={vm.addAuditorOption}
            removeAuditorOption={vm.removeAuditorOption}
            removeGenericOption={vm.removeGenericOption}
            customerDepartmentOptions={vm.customerDepartmentOptions}
            addCustomerDepartmentOption={vm.addCustomerDepartmentOption}
            removeCustomerDepartmentOption={vm.removeCustomerDepartmentOption}
            addInternalDepartmentOption={vm.addInternalDepartmentOption}
            removeInternalDepartmentOption={vm.removeInternalDepartmentOption}
            internalDepartmentOptions={vm.internalDepartmentOptions}
            siteOptions={vm.siteCodeOptions}
            customerOptions={vm.customerOptions}
            endCustomerOptions={vm.endCustomerOptions}
            targetPackageOptions={vm.targetPackageOptions}
            customerNameOptions={vm.customerNameOptions}
            addTargetPackageOption={vm.addTargetPackageOption}
            removeTargetPackageOption={vm.removeTargetPackageOption}
            addCustomerNameOption={vm.addCustomerNameOption}
            removeCustomerNameOption={vm.removeCustomerNameOption}
            auditCategoryOptions={vm.auditCategoryOptions}
            addAuditCategoryOption={vm.addAuditCategoryOption}
            removeAuditCategoryOption={vm.removeAuditCategoryOption}
            auditorOptions={vm.masterAuditorOptions}
            removedOptions={vm.removedOptions}
            assignments={vm.assignments}
            engineers={vm.engineers}
            editingTargetId={ed.targetId}
          />
          {ed.warn && (
            <div style={css("font-size:12px;color:#dc2626;background:#fef2f2;border:1px solid #fca5a5;padding:9px 14px;border-radius:8px;text-align:center;font-weight:600;font-family:'Archivo',sans-serif")}>
              ⚠️ {ed.warnText}
            </div>
          )}
        </div>

        <div style={css('padding:14px 18px;display:flex;justify-content:flex-end;gap:9px;border-top:1px solid #eef1ea')}>
          <HButton className="tap" tabIndex={ed.sectionType === 'customer' ? 12 : 9} onClick={vm.closeEdit} style={css("background:#f4f6f1;border:1px solid #e0e3dc;color:#3c423d;border-radius:8px;padding:9px 16px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")} hover={{ background: '#eaede6' }}>Cancel</HButton>
          <button className="tap"
            tabIndex={ed.sectionType === 'customer' ? 11 : 8}
            onClick={vm.submitEdit}
            style={vm.editSubmitStyle}
            title="Save changes"
          >
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
