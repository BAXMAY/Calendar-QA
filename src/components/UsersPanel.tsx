import { useEffect, useId, useRef, useState } from 'react';
import type { VM } from '../useScheduler';
import { css, HButton, HInput } from '../ui';
import { authClient, validateUserId, type UserRecord } from '../utils/authClient';

interface UsersPanelProps {
  vm: VM;
  users: UserRecord[];
  loading: boolean;
  initialError?: string | null;
  onUsersChange: (updater: UserRecord[] | ((prev: UserRecord[]) => UserRecord[])) => void;
  openDialogSeq?: number;
}

export function UsersPanel({
  vm,
  users,
  loading,
  initialError,
  onUsersChange,
  openDialogSeq = 0,
}: UsersPanelProps) {
  const [error, setError] = useState<string | null>(initialError || null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const siteOptions = vm.siteCodeOptions && vm.siteCodeOptions.length > 0 ? vm.siteCodeOptions : ['UTL1'];

  const [dialogOpen, setDialogOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSite, setNewSite] = useState(siteOptions[0] || 'UTL1');
  const [newDepartment, setNewDepartment] = useState<'QA' | 'Non-QA'>('QA');
  const [newRole, setNewRole] = useState<'user' | 'admin'>('user');
  const [newUserId, setNewUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmGrantId, setConfirmGrantId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  useEffect(() => {
    if (openDialogSeq > 0) {
      setNewName('');
      setNewSite(siteOptions[0] || 'UTL1');
      setNewDepartment('QA');
      setNewRole('user');
      setNewUserId('');
      setNewPassword('');
      setDialogError(null);
      setDialogOpen(true);
    }
  }, [openDialogSeq]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!dialogOpen && dialog.open) {
      dialog.close();
    }
  }, [dialogOpen]);

  // Fallback for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      if (dialog.open) pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (dialog.open && pressedOutside && outside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (!vm.canManage) return null;

  const hosts = vm.engineers || [];
  const totalUsers = users.length;

  const openCreateDialog = () => {
    setNewName('');
    setNewSite(siteOptions[0] || 'UTL1');
    setNewDepartment('QA');
    setNewRole('user');
    setNewUserId('');
    setNewPassword('');
    setDialogError(null);
    setDialogOpen(true);
  };

  const closeCreateDialog = () => {
    setDialogOpen(false);
    setDialogError(null);
  };

  const resolveLinkedHost = (u: UserRecord) => {
    if (u.engineerId) {
      const byId = hosts.find((h) => h.id === u.engineerId);
      if (byId) return byId;
    }
    const uname = (u.name || '').trim().toLowerCase();
    const uid = (u.username || '').trim().toLowerCase();
    return hosts.find((h) => {
      const hn = h.name.trim().toLowerCase();
      return hn && (hn === uname || hn === uid);
    });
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
    const cleanUserId = newUserId.trim();
    const idCheck = validateUserId(cleanUserId);
    if (!idCheck.valid) {
      setDialogError(idCheck.error || 'Invalid User ID.');
      return;
    }
    if (!newPassword || newPassword.length < 4) {
      setDialogError('Password must be at least 4 characters long.');
      return;
    }
    if (users.some((u) => u.username.toLowerCase() === cleanUserId.toLowerCase())) {
      setDialogError('User ID is already registered.');
      return;
    }

    setCreating(true);
    try {
      const createdHost = vm.createEngineerQuick({
        name: cleanName,
        site: newSite,
        department: newDepartment,
      });
      const createdUser = await authClient.createUser({
        userId: cleanUserId,
        name: cleanName,
        password: newPassword,
        role: newRole,
        engineerId: createdHost.id,
      });
      onUsersChange((prev) => [...prev, createdUser]);
      setDialogOpen(false);
      setFeedback(`Created QMS Host "${cleanName}" (${newSite} · ${newDepartment}) and ${newRole} account "${createdUser.username}".`);
    } catch (err: any) {
      setDialogError(err?.message || 'Failed to create user.');
    } finally {
      setCreating(false);
    }
  };

  const handleGrantAdmin = async (user: UserRecord) => {
    setError(null);
    setFeedback(null);
    setBusyId(user.id);
    try {
      const updated = await authClient.grantAdmin(user.id);
      onUsersChange((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: updated.role } : u)));
      setConfirmGrantId(null);
      setFeedback(`Granted admin role to "${user.username}".`);
    } catch (err: any) {
      setError(err?.message || 'Failed to grant admin role.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (user: UserRecord) => {
    setError(null);
    setFeedback(null);
    setBusyId(user.id);
    try {
      await authClient.deleteUser(user.id);
      onUsersChange((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteId(null);
      setFeedback(`Deleted user "${user.username}".`);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete user.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      {error && (
        <div role="alert" style={css('margin-bottom:14px;padding:10px 14px;background:#fff1f0;border:1px solid #f2b8b5;border-radius:10px;color:#8f211b;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:10px')}>
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} style={css('border:0;background:transparent;color:inherit;font-weight:700;cursor:pointer')}>Dismiss</button>
        </div>
      )}

      {feedback && (
        <div role="status" style={css('margin-bottom:14px;padding:10px 14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;color:#166534;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:10px')}>
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} style={css('border:0;background:transparent;color:inherit;font-weight:700;cursor:pointer')}>Dismiss</button>
        </div>
      )}

      {/* Create New User Native Modal Dialog */}
      <dialog
        ref={dialogRef}
        className="user-modal"
        aria-labelledby={titleId}
        {...({ closedby: 'any' } as any)}
        onClose={() => {
          if (dialogRef.current) dialogRef.current.returnValue = '';
          closeCreateDialog();
        }}
      >
        <form onSubmit={handleCreateUser}>
          <div style={css('padding:16px 20px;border-bottom:1px solid #eef1ea;display:flex;align-items:center;justify-content:space-between;gap:12px')}>
            <div>
              <h1 id={titleId} style={css('margin:0;font-size:15px;font-weight:700;letter-spacing:-.2px;color:#15191e')}>Create new user</h1>
              <div style={css('font-size:11.5px;color:#8a9088;margin-top:2px')}>
                Adds a QMS Host and creates their workspace login account.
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

            <div>
              <label style={css("display:block;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:.4px;margin-bottom:5px")}>DISPLAY NAME *</label>
              <HInput
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Jitra S."
                style={css("width:100%;padding:8px 10px;border:1px solid #dde0d9;border-radius:8px;font-size:13px;font-family:'Archivo',sans-serif;color:#15191e;background:#fff")}
              />
            </div>

            <div style={css('display:grid;grid-template-columns:1fr 1fr;gap:10px')}>
              <div>
                <label style={css("display:block;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:.4px;margin-bottom:5px")}>SITE *</label>
                <select
                  value={newSite}
                  onChange={(e) => setNewSite(e.target.value)}
                  style={css("width:100%;padding:8px 10px;border:1px solid #dde0d9;border-radius:8px;font-size:13px;font-family:'Archivo',sans-serif;color:#15191e;background:#fff")}
                >
                  {siteOptions.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={css("display:block;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:.4px;margin-bottom:5px")}>DEPARTMENT *</label>
                <select
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value === 'Non-QA' ? 'Non-QA' : 'QA')}
                  style={css("width:100%;padding:8px 10px;border:1px solid #dde0d9;border-radius:8px;font-size:13px;font-family:'Archivo',sans-serif;color:#15191e;background:#fff")}
                >
                  <option value="QA">QA</option>
                  <option value="Non-QA">Non-QA</option>
                </select>
              </div>
            </div>

            <div>
              <label style={css("display:block;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:.4px;margin-bottom:5px")}>ROLE *</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value === 'admin' ? 'admin' : 'user')}
                style={css("width:100%;padding:8px 10px;border:1px solid #dde0d9;border-radius:8px;font-size:13px;font-family:'Archivo',sans-serif;color:#15191e;background:#fff")}
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <div>
              <label style={css("display:block;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:.4px;margin-bottom:5px")}>USER ID *</label>
              <HInput
                type="text"
                value={newUserId}
                onChange={(e) => setNewUserId(e.target.value)}
                placeholder="e.g. 100512"
                style={css("width:100%;padding:8px 10px;border:1px solid #dde0d9;border-radius:8px;font-size:13px;font-family:'Archivo',sans-serif;color:#15191e;background:#fff")}
              />
            </div>

            <div>
              <label style={css("display:block;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:.4px;margin-bottom:5px")}>PASSWORD *</label>
              <HInput
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 4 characters"
                style={css("width:100%;padding:8px 10px;border:1px solid #dde0d9;border-radius:8px;font-size:13px;font-family:'Archivo',sans-serif;color:#15191e;background:#fff")}
              />
            </div>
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

      {/* Users Table */}
      <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:14px;overflow:hidden')}>
        <div style={css('padding:14px 20px;border-bottom:1px solid #e7eae3;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap')}>
          <div style={css('font-size:13.5px;font-weight:700;color:#15191e')}>
            Users &amp; Roles <span style={css('color:#9aa097;font-weight:500')}>· {loading ? '…' : totalUsers}</span>
          </div>
          <HButton
            type="button"
            className="tap"
            onClick={openCreateDialog}
            style={css("background:#15191e;color:#fff;border:none;border-radius:7px;padding:7px 14px;font-size:12px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
            hover={{ background: '#23282e' }}
          >
            + New User
          </HButton>
        </div>

        {!loading && users.length === 0 && (
          <div style={css('padding:24px;text-align:center;color:#7a807a;font-size:13px')}>
            No user accounts found.
          </div>
        )}

        {users.map((u, idx) => {
          const isTargetAdmin = (u.role || 'user').toLowerCase() === 'admin';
          const isSelf = u.id === vm.currentUser?.id || u.username === vm.currentUser?.username;
          const displayName = u.name || u.username;
          const initials = (displayName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2) || '?').toUpperCase();
          const isBusy = busyId === u.id;
          const linkedHost = resolveLinkedHost(u);

          return (
            <div
              key={u.id}
              style={css(
                'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 20px;flex-wrap:wrap;' +
                (idx < users.length - 1 ? 'border-bottom:1px solid #eef1ea;' : '')
              )}
            >
              <div style={css('display:flex;align-items:center;gap:11px;min-width:0')}>
                <div style={css("width:34px;height:34px;border-radius:9px;background:" + (isTargetAdmin ? '#15191e' : '#e9ebe6') + ';color:' + (isTargetAdmin ? '#fff' : '#3c423d') + ";display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:11.5px;font-weight:700;flex-shrink:0")}>
                  {initials}
                </div>
                <div style={css('min-width:0')}>
                  <div style={css('display:flex;align-items:center;gap:7px;flex-wrap:wrap')}>
                    <span style={css('font-size:13px;font-weight:600;color:#15191e')}>{displayName}</span>
                    {isSelf && (
                      <span style={css("font-size:10px;font-weight:600;color:#6a706a;background:#f4f6f1;border:1px solid #dde0d9;padding:1px 6px;border-radius:5px")}>You</span>
                    )}
                    <span style={css(
                      'font-size:10.5px;font-weight:700;padding:1.5px 8px;border-radius:6px;text-transform:uppercase;letter-spacing:0.3px;' +
                      (isTargetAdmin
                        ? 'background:#eef2fd;color:#2756d6;border:1px solid #c7d5fa;'
                        : 'background:#f4f6f1;color:#5c625c;border:1px solid #dde0d9;')
                    )}>
                      {isTargetAdmin ? 'Admin' : 'User'}
                    </span>
                    {linkedHost && (
                      <span style={css("font-size:10.5px;font-weight:600;color:#0369a1;background:#f0f9ff;border:1px solid #bae6fd;padding:1.5px 8px;border-radius:6px")}>
                        QMS Host: {linkedHost.name}
                      </span>
                    )}
                  </div>
                  <div style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;color:#8a9088;margin-top:2px")}>
                    ID: {u.username}
                  </div>
                </div>
              </div>

              <div style={css('display:flex;align-items:center;gap:7px;flex-wrap:wrap')}>
                {isTargetAdmin ? (
                  <span style={css('font-size:11.5px;color:#8a9088;font-style:italic;padding:4px 8px')}>
                    Protected admin
                  </span>
                ) : (
                  <>
                    {confirmGrantId === u.id ? (
                      <div style={css('display:flex;align-items:center;gap:5px')}>
                        <HButton
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleGrantAdmin(u)}
                          className="tap"
                          style={css("padding:6px 10px;border-radius:7px;border:0;background:#2756d6;color:#fff;font-size:11.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                        >
                          {isBusy ? 'Saving…' : 'Confirm Admin'}
                        </HButton>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmGrantId(null)}
                          style={css("padding:6px 9px;border-radius:7px;border:1px solid #dde0d9;background:#fff;color:#4a504a;font-size:11.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <HButton
                        type="button"
                        disabled={isBusy}
                        onClick={() => { setConfirmDeleteId(null); setConfirmGrantId(u.id); }}
                        className="tap"
                        style={css("padding:6px 11px;border-radius:7px;border:1px solid #c7d5fa;background:#eef2fd;color:#2756d6;font-size:11.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                        hover={{ background: '#dfe8fc' }}
                      >
                        Grant Admin
                      </HButton>
                    )}

                    {confirmDeleteId === u.id ? (
                      <div style={css('display:flex;align-items:center;gap:5px')}>
                        <HButton
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteUser(u)}
                          className="tap"
                          style={css("padding:6px 10px;border-radius:7px;border:0;background:#dc2626;color:#fff;font-size:11.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                        >
                          {isBusy ? 'Deleting…' : 'Confirm Delete'}
                        </HButton>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          style={css("padding:6px 9px;border-radius:7px;border:1px solid #dde0d9;background:#fff;color:#4a504a;font-size:11.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <HButton
                        type="button"
                        disabled={isBusy}
                        onClick={() => { setConfirmGrantId(null); setConfirmDeleteId(u.id); }}
                        className="tap"
                        style={css("padding:6px 11px;border-radius:7px;border:1px solid #fecaca;background:#fff5f5;color:#b91c1c;font-size:11.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                        hover={{ background: '#fee2e2' }}
                      >
                        Delete
                      </HButton>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
