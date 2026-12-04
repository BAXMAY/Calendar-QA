import { useEffect, useId, useRef, useState } from 'react';
import type { VM } from '../useScheduler';
import { css, HButton, HInput } from '../ui';
import { authClient, MIN_PASSWORD_LENGTH, validateUserId, type UserRecord } from '../utils/authClient';

function ApptStyleSelect({
  id,
  value,
  options,
  onChange,
  placeholder = 'Select...',
  disabled = false,
}: {
  id: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (val: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const matchedOption = options.find((o) => o.value === value);
  const currentLabel = matchedOption ? matchedOption.label : placeholder;
  const isPlaceholder = !matchedOption;

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', boxSizing: 'border-box' }}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((o) => !o);
        }}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          if (ref.current && !ref.current.contains(e.relatedTarget as Node)) {
            setFocused(false);
            setOpen(false);
          }
        }}
        style={{
          width: '100%',
          minHeight: '42px',
          height: '42px',
          padding: '8px 14px',
          borderRadius: '8px',
          border: open || focused ? '1px solid #2756d6' : '1px solid #dde0d9',
          boxShadow: open || focused ? '0 0 0 2px rgba(39,86,214,0.12)' : 'none',
          background: disabled ? '#f4f6f1' : '#fff',
          color: isPlaceholder ? '#8a9088' : '#23282a',
          fontSize: '12.5px',
          fontFamily: "'Archivo',sans-serif",
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          cursor: disabled ? 'not-allowed' : 'pointer',
          textAlign: 'left',
          outline: 'none',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentLabel}</span>
        <span style={{ fontSize: '9px', color: '#8a9088', flexShrink: 0 }}>{open ? '▲' : '▼'}</span>
      </button>

      {open && !disabled && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            marginTop: '4px',
            background: '#fff',
            border: '1px solid #dde0d9',
            borderRadius: '8px',
            boxShadow: '0 6px 20px rgba(0,0,0,0.12)',
            zIndex: 100,
            padding: '4px',
            maxHeight: '210px',
            overflowY: 'auto',
          }}
        >
          {options.map((opt) => {
            const isSel = opt.value === value;
            return (
              <div
                key={opt.value}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setOpen(false);
                }}
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontFamily: "'Archivo',sans-serif",
                  color: isSel ? '#2756d6' : '#23282a',
                  background: isSel ? '#eef2fd' : '#fff',
                  fontWeight: isSel ? 600 : 400,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{opt.label}</span>
                {isSel && <span style={{ fontSize: '11px', color: '#2756d6' }}>✓</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface EditUserRoleTarget {
  engineerId: string;
  name: string;
  site: string;
  department: 'QA' | 'Non-QA' | '';
  user?: UserRecord;
}

interface UsersPanelProps {
  vm: VM;
  users: UserRecord[];
  initialError?: string | null;
  onUsersChange: (updater: UserRecord[] | ((prev: UserRecord[]) => UserRecord[])) => void;
  openDialogSeq?: number;
  preselectedHost?: {
    engineerId: string;
    name: string;
    site: string;
    department: 'QA' | 'Non-QA' | '';
  } | null;
  onClearPreselectedHost?: () => void;
  editingTarget?: EditUserRoleTarget | null;
  onCloseEdit?: () => void;
}

export function UsersPanel({
  vm,
  users,
  initialError,
  onUsersChange,
  openDialogSeq = 0,
  preselectedHost = null,
  onClearPreselectedHost,
  editingTarget = null,
  onCloseEdit,
}: UsersPanelProps) {
  const [error, setError] = useState<string | null>(initialError || null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const siteOptions = vm.siteCodeOptions && vm.siteCodeOptions.length > 0
    ? vm.siteCodeOptions
    : ['UTL1', 'UTL2', 'UTL3'];

  // Create modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSite, setNewSite] = useState('');
  const [newDepartment, setNewDepartment] = useState<'QA' | 'Non-QA' | ''>('');
  const [newRole, setNewRole] = useState<'user' | 'admin' | ''>('');
  const [newUserId, setNewUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit modal state
  const [editName, setEditName] = useState('');
  const [editSite, setEditSite] = useState(siteOptions[0] || 'UTL1');
  const [editDept, setEditDept] = useState<'QA' | 'Non-QA'>('QA');
  const [editRole, setEditRole] = useState<'user' | 'admin'>('user');
  const [editPassword, setEditPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const createDialogRef = useRef<HTMLDialogElement>(null);
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const createTitleId = useId();
  const editTitleId = useId();
  const inpStyle = css("border:1px solid #dde0d9;border-radius:8px;padding:8px 14px;min-height:42px;height:42px;font-size:12.5px;font-family:'Archivo',sans-serif;color:#23282a;outline:none;background:#fff;width:100%;min-width:0;box-sizing:border-box");

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  useEffect(() => {
    if (openDialogSeq > 0) {
      setNewName('');
      setNewSite('');
      setNewDepartment('');
      setNewRole('');
      setNewUserId('');
      setNewPassword('');
      setDialogError(null);
      setDialogOpen(true);
    }
  }, [openDialogSeq]);

  useEffect(() => {
    if (preselectedHost) {
      setNewName(preselectedHost.name);
      setNewSite('');
      setNewDepartment('');
      setNewRole('');
      setNewUserId('');
      setNewPassword('');
      setDialogError(null);
      setDialogOpen(true);
    }
  }, [preselectedHost]);

  useEffect(() => {
    if (editingTarget) {
      setEditName(editingTarget.name);
      setEditSite(editingTarget.site || siteOptions[0] || 'UTL1');
      setEditDept(editingTarget.department === 'Non-QA' ? 'Non-QA' : 'QA');
      setEditRole((editingTarget.user?.role || 'user').toLowerCase() === 'admin' ? 'admin' : 'user');
      setEditPassword('');
      setEditError(null);
    }
  }, [editingTarget]);

  useEffect(() => {
    const dialog = createDialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) dialog.showModal();
    else if (!dialogOpen && dialog.open) dialog.close();
  }, [dialogOpen]);

  useEffect(() => {
    const dialog = editDialogRef.current;
    if (!dialog) return;
    if (editingTarget && !dialog.open) dialog.showModal();
    else if (!editingTarget && dialog.open) dialog.close();
  }, [editingTarget]);

  // Fallback light-dismiss for browsers without <dialog closedby="any">
  useEffect(() => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const attach = (dialog: HTMLDialogElement | null) => {
      if (!dialog) return () => {};
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => { if (dialog.open) pressedOutside = outside(e); };
      const onUp = (e: PointerEvent) => {
        if (dialog.open && pressedOutside && outside(e)) dialog.close();
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      return () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    };
    const c1 = attach(createDialogRef.current);
    const c2 = attach(editDialogRef.current);
    return () => { c1(); c2(); };
  }, []);

  if (!vm.canManage) return null;

  const closeCreateDialog = () => {
    setDialogOpen(false);
    setDialogError(null);
    onClearPreselectedHost?.();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setDialogError(null);
    setFeedback(null);

    const cleanName = newName.trim();
    if (!cleanName) {
      setDialogError('Display Name is required.');
      return;
    }
    if (!newSite) {
      setDialogError('Please select a Site.');
      return;
    }
    if (!newDepartment) {
      setDialogError('Please select a Department.');
      return;
    }
    if (!newRole) {
      setDialogError('Please select a Role.');
      return;
    }
    const cleanUserId = newUserId.trim();
    const idCheck = validateUserId(cleanUserId);
    if (!idCheck.valid) {
      setDialogError(idCheck.error || 'Invalid User ID.');
      return;
    }
    if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
      setDialogError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (users.some((u) => u.username.toLowerCase() === cleanUserId.toLowerCase())) {
      setDialogError('User ID is already registered.');
      return;
    }

    setCreating(true);
    try {
      let targetEngineerId = preselectedHost?.engineerId || '';
      if (targetEngineerId) {
        vm.updateEngineerQuick(targetEngineerId, {
          name: cleanName,
          site: newSite,
          department: newDepartment,
        });
      } else {
        const createdHost = vm.createEngineerQuick({
          name: cleanName,
          site: newSite,
          department: newDepartment,
        });
        if (!createdHost) {
          setDialogError('Admin access required.');
          return;
        }
        targetEngineerId = createdHost.id;
      }
      const createdUser = await authClient.createUser({
        userId: cleanUserId,
        name: cleanName,
        password: newPassword,
        role: newRole,
        engineerId: targetEngineerId,
      });
      onUsersChange((prev) => [...prev, createdUser]);
      setDialogOpen(false);
      onClearPreselectedHost?.();
      setFeedback(`Created "${cleanName}" (${newSite} · ${newDepartment} · ${newRole === 'admin' ? 'Admin' : 'User'}).`);
    } catch (err: any) {
      setDialogError(err?.message || 'Failed to create user.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    setEditError(null);
    setFeedback(null);

    const cleanName = editName.trim();
    if (!cleanName) {
      setEditError('Display Name is required.');
      return;
    }
    if (editingTarget.user && editPassword.length > 0 && editPassword.length < MIN_PASSWORD_LENGTH) {
      setEditError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }

    setSavingEdit(true);
    try {
      vm.updateEngineerQuick(editingTarget.engineerId, {
        name: cleanName,
        site: editSite,
        department: editDept,
      });

      if (
        editingTarget.user &&
        editRole === 'admin' &&
        (editingTarget.user.role || 'user').toLowerCase() !== 'admin'
      ) {
        const updated = await authClient.grantAdmin(editingTarget.user.id);
        onUsersChange((prev) =>
          prev.map((u) => (u.id === editingTarget.user!.id ? { ...u, role: updated.role } : u))
        );
      }

      if (editingTarget.user && editPassword.length >= 4) {
        await authClient.adminResetPassword(editingTarget.user.id, editPassword);
      }

      onCloseEdit?.();
      setFeedback(
        editingTarget.user && editPassword.length >= 4
          ? `Updated "${cleanName}" and reset password.`
          : `Updated "${cleanName}".`
      );
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update user.');
    } finally {
      setSavingEdit(false);
    }
  };

  const isEditingAdmin = (editingTarget?.user?.role || 'user').toLowerCase() === 'admin';

  return (
    <div>
      {error && (
        <div role="alert" style={css('margin-top:14px;padding:10px 14px;background:#fff1f0;border:1px solid #f2b8b5;border-radius:10px;color:#8f211b;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:10px')}>
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} style={css('border:0;background:transparent;color:inherit;font-weight:700;cursor:pointer')}>Dismiss</button>
        </div>
      )}

      {feedback && (
        <div role="status" style={css('margin-top:14px;padding:10px 14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;color:#166534;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:10px')}>
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} style={css('border:0;background:transparent;color:inherit;font-weight:700;cursor:pointer')}>Dismiss</button>
        </div>
      )}

      {/* Create New User Native Modal Dialog */}
      <dialog
        ref={createDialogRef}
        className="user-modal"
        aria-labelledby={createTitleId}
        {...({ closedby: 'any' } as any)}
        onClose={() => {
          if (createDialogRef.current) createDialogRef.current.returnValue = '';
          closeCreateDialog();
        }}
      >
        <form onSubmit={handleCreateUser}>
          <div style={css('padding:16px 20px;border-bottom:1px solid #eef1ea;display:flex;align-items:center;justify-content:space-between;gap:12px')}>
            <div>
              <h1 id={createTitleId} style={css('margin:0;font-size:15px;font-weight:700;letter-spacing:-.2px;color:#15191e')}>Create new user</h1>
              <div style={css('font-size:11.5px;color:#8a9088;margin-top:2px')}>
                Adds a User &amp; Role entry to the workspace.
              </div>
            </div>
            <HButton
              type="button"
              aria-label="Close dialog"
              className="tap-square"
              onClick={closeCreateDialog}
              style={css('width:28px;height:28px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px')}
              hover={{ background: '#f1f3ee' }}
            >
              ✕
            </HButton>
          </div>

          <div style={css('padding:18px 20px;display:flex;flex-direction:column;gap:13px')}>
            {dialogError && (
              <div role="alert" style={css('padding:9px 12px;background:#fff1f0;border:1px solid #f2b8b5;border-radius:8px;color:#8f211b;font-size:12px')}>
                {dialogError}
              </div>
            )}

            <fieldset className="appt-fieldset">
              <legend className="appt-fieldset-legend"><label htmlFor="create-user-name">DISPLAY NAME <span style={{ color: '#dc2626' }}>*</span></label></legend>
              <HInput
                id="create-user-name"
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Jitra S."
                style={inpStyle}
              />
            </fieldset>

            <div style={css('display:grid;grid-template-columns:1fr 1fr;gap:12px')}>
              <fieldset className="appt-fieldset">
                <legend className="appt-fieldset-legend"><label htmlFor="create-user-site">SITE <span style={{ color: '#dc2626' }}>*</span></label></legend>
                <ApptStyleSelect
                  id="create-user-site"
                  value={newSite}
                  placeholder="Select site..."
                  options={siteOptions.map((s) => ({ value: s, label: s }))}
                  onChange={(val) => setNewSite(val)}
                />
              </fieldset>

              <fieldset className="appt-fieldset">
                <legend className="appt-fieldset-legend"><label htmlFor="create-user-dept">DEPARTMENT <span style={{ color: '#dc2626' }}>*</span></label></legend>
                <ApptStyleSelect
                  id="create-user-dept"
                  value={newDepartment}
                  placeholder="Select department..."
                  options={[
                    { value: 'QA', label: 'QA' },
                    { value: 'Non-QA', label: 'Non-QA' },
                  ]}
                  onChange={(val) => setNewDepartment(val === 'Non-QA' ? 'Non-QA' : 'QA')}
                />
              </fieldset>
            </div>

            <fieldset className="appt-fieldset">
              <legend className="appt-fieldset-legend"><label htmlFor="create-user-role">ROLE <span style={{ color: '#dc2626' }}>*</span></label></legend>
              <ApptStyleSelect
                id="create-user-role"
                value={newRole}
                placeholder="Select role..."
                options={[
                  { value: 'user', label: 'User' },
                  { value: 'admin', label: 'Admin' },
                ]}
                onChange={(val) => setNewRole(val === 'admin' ? 'admin' : 'user')}
              />
            </fieldset>

            <fieldset className="appt-fieldset">
              <legend className="appt-fieldset-legend"><label htmlFor="create-user-id">USER ID <span style={{ color: '#dc2626' }}>*</span></label></legend>
              <HInput
                id="create-user-id"
                type="text"
                value={newUserId}
                onChange={(e) => setNewUserId(e.target.value)}
                placeholder="e.g. 100512"
                style={inpStyle}
              />
            </fieldset>

            <fieldset className="appt-fieldset">
              <legend className="appt-fieldset-legend"><label htmlFor="create-user-pass">PASSWORD <span style={{ color: '#dc2626' }}>*</span></label></legend>
              <HInput
                id="create-user-pass"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={`Min ${MIN_PASSWORD_LENGTH} characters`}
                style={inpStyle}
              />
            </fieldset>
          </div>

          <div style={css('padding:14px 20px;border-top:1px solid #eef1ea;display:flex;justify-content:flex-end;gap:8px')}>
            <HButton
              type="button"
              onClick={closeCreateDialog}
              className="tap"
              style={css("padding:8px 14px;border-radius:8px;border:1px solid #e0e3dc;background:#f4f6f1;color:#3c423d;font-size:12.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
              hover={{ background: '#eaede6' }}
            >
              Cancel
            </HButton>
            <HButton
              type="submit"
              disabled={creating}
              className="tap"
              style={css("padding:8px 16px;border-radius:8px;border:0;background:#15191e;color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
              hover={{ background: '#2a3038' }}
            >
              {creating ? 'Creating…' : '+ Create user'}
            </HButton>
          </div>
        </form>
      </dialog>

      {/* Edit User & Role Native Modal Dialog */}
      <dialog
        ref={editDialogRef}
        className="user-modal"
        aria-labelledby={editTitleId}
        {...({ closedby: 'any' } as any)}
        onClose={() => {
          if (editDialogRef.current) editDialogRef.current.returnValue = '';
          onCloseEdit?.();
        }}
      >
        <form onSubmit={handleSaveEdit}>
          <div style={css('padding:16px 20px;border-bottom:1px solid #eef1ea;display:flex;align-items:center;justify-content:space-between;gap:12px')}>
            <div>
              <h1 id={editTitleId} style={css('margin:0;font-size:15px;font-weight:700;letter-spacing:-.2px;color:#15191e')}>Edit User &amp; Role</h1>
              <div style={css('font-size:11.5px;color:#8a9088;margin-top:2px')}>
                Update display name, site, department, and role.
              </div>
            </div>
            <HButton
              type="button"
              aria-label="Close dialog"
              className="tap-square"
              onClick={() => onCloseEdit?.()}
              style={css('width:28px;height:28px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px')}
              hover={{ background: '#f1f3ee' }}
            >
              ✕
            </HButton>
          </div>

          <div style={css('padding:18px 20px;display:flex;flex-direction:column;gap:13px')}>
            {editError && (
              <div role="alert" style={css('padding:9px 12px;background:#fff1f0;border:1px solid #f2b8b5;border-radius:8px;color:#8f211b;font-size:12px')}>
                {editError}
              </div>
            )}

            <fieldset className="appt-fieldset">
              <legend className="appt-fieldset-legend"><label htmlFor="edit-user-name">DISPLAY NAME <span style={{ color: '#dc2626' }}>*</span></label></legend>
              <HInput
                id="edit-user-name"
                type="text"
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                style={inpStyle}
              />
            </fieldset>

            <div style={css('display:grid;grid-template-columns:1fr 1fr;gap:12px')}>
              <fieldset className="appt-fieldset">
                <legend className="appt-fieldset-legend"><label htmlFor="edit-user-site">SITE <span style={{ color: '#dc2626' }}>*</span></label></legend>
                <ApptStyleSelect
                  id="edit-user-site"
                  value={editSite}
                  options={siteOptions.map((s) => ({ value: s, label: s }))}
                  onChange={(val) => setEditSite(val)}
                />
              </fieldset>

              <fieldset className="appt-fieldset">
                <legend className="appt-fieldset-legend"><label htmlFor="edit-user-dept">DEPARTMENT <span style={{ color: '#dc2626' }}>*</span></label></legend>
                <ApptStyleSelect
                  id="edit-user-dept"
                  value={editDept}
                  options={[
                    { value: 'QA', label: 'QA' },
                    { value: 'Non-QA', label: 'Non-QA' },
                  ]}
                  onChange={(val) => setEditDept(val === 'Non-QA' ? 'Non-QA' : 'QA')}
                />
              </fieldset>
            </div>

            <fieldset className="appt-fieldset">
              <legend className="appt-fieldset-legend"><label htmlFor="edit-user-role">ROLE</label></legend>
              <ApptStyleSelect
                id="edit-user-role"
                value={editRole}
                disabled={isEditingAdmin || !editingTarget?.user}
                options={[
                  { value: 'user', label: 'User' },
                  { value: 'admin', label: 'Admin' },
                ]}
                onChange={(val) => setEditRole(val === 'admin' ? 'admin' : 'user')}
              />
              {!editingTarget?.user && (
                <div style={css('font-size:11px;color:#8a9088;margin-top:2px')}>
                  No login account linked to this QMS Host yet.
                </div>
              )}
            </fieldset>

            {editingTarget?.user && (
              <fieldset className="appt-fieldset">
                <legend className="appt-fieldset-legend"><label htmlFor="edit-user-pass">NEW PASSWORD (RESET)</label></legend>
                <input
                  id="edit-user-pass"
                  type="password"
                  autoComplete="new-password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder={`Leave blank to keep current password (min ${MIN_PASSWORD_LENGTH} chars)`}
                  style={inpStyle}
                />
              </fieldset>
            )}
          </div>

          <div style={css('padding:14px 20px;border-top:1px solid #eef1ea;display:flex;justify-content:flex-end;gap:8px')}>
            <HButton
              type="button"
              onClick={() => onCloseEdit?.()}
              className="tap"
              style={css("padding:8px 14px;border-radius:8px;border:1px solid #e0e3dc;background:#f4f6f1;color:#3c423d;font-size:12.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
              hover={{ background: '#eaede6' }}
            >
              Cancel
            </HButton>
            <HButton
              type="submit"
              disabled={savingEdit}
              className="tap"
              style={css("padding:8px 16px;border-radius:8px;border:0;background:#15191e;color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
              hover={{ background: '#2a3038' }}
            >
              {savingEdit ? 'Saving…' : 'Save Changes'}
            </HButton>
          </div>
        </form>
      </dialog>
    </div>
  );
}
