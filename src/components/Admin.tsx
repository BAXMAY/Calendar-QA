import { useEffect, useState } from 'react';
import type { VM } from '../useScheduler';
import { css, HButton } from '../ui';
import { HolidaysPanel } from './HolidaysPanel';
import { UsersPanel } from './UsersPanel';
import { FilterDropdown } from './FilterDropdown';
import { authClient, type UserRecord } from '../utils/authClient';

export function findUserForHost(host: { id: string; name: string }, users: UserRecord[]): UserRecord | undefined {
  const byId = users.find((u) => u.engineerId && u.engineerId === host.id);
  if (byId) return byId;
  const hostName = host.name.trim().toLowerCase();
  if (!hostName) return undefined;
  return users.find(
    (u) =>
      (u.name || '').trim().toLowerCase() === hostName ||
      (u.username || '').trim().toLowerCase() === hostName
  );
}

export function Admin({ vm }: { vm: VM }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [createDialogSeq, setCreateDialogSeq] = useState(0);
  const [preselectedHost, setPreselectedHost] = useState<{
    engineerId: string;
    name: string;
    site: string;
    department: 'QA' | 'Non-QA' | '';
  } | null>(null);
  const [editingTarget, setEditingTarget] = useState<{
    engineerId: string;
    name: string;
    site: string;
    department: 'QA' | 'Non-QA' | '';
    user?: UserRecord;
  } | null>(null);

  useEffect(() => {
    if (!vm.canManage) return;
    let active = true;
    setUsersLoading(true);
    setUsersError(null);
    authClient
      .listUsers()
      .then((list) => {
        if (active) setUsers(list);
      })
      .catch((err: any) => {
        if (active) setUsersError(err?.message || 'Unable to load users.');
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [vm.canManage]);

  if (!vm.canManage) return null;

  const hosts = vm.engineers || [];
  const totalHosts = hosts.length;
  const qaCount = hosts.filter((h) => h.department === 'QA').length;
  const nonQaCount = hosts.filter((h) => h.department === 'Non-QA').length;
  const unassignedCount = totalHosts - qaCount - nonQaCount;

  const totalUsers = users.length;
  const adminCount = users.filter((u) => (u.role || 'user').toLowerCase() === 'admin').length;
  const standardUserCount = totalUsers - adminCount;

  return (
    <main className="scrl" style={vm.adminMainStyle}>
      <div style={vm.adminWrapStyle}>
        <div style={css('margin-bottom:20px')}>
          <div style={css('font-size:20px;font-weight:700;letter-spacing:-.3px')}>Manage workspace</div>
          <div style={css('font-size:13px;color:#7a807a;margin-top:3px')}>Users &amp; Roles, appointment form options, and calendar holidays/restrictions. Changes apply to the live schedule.</div>
        </div>

        <div style={css('display:flex;background:#fff;border:1px solid #e0e3dc;border-radius:9px;padding:2px;gap:2px;width:max-content;margin-bottom:18px;flex-wrap:wrap')}>
          <button className="tap" onClick={vm.setTabEng} style={vm.tabEngStyle}>User &amp; Role</button>
          <button className="tap" onClick={vm.setTabOptions} style={vm.tabOptionsStyle}>Options</button>
          <button className="tap" onClick={vm.setTabHolidays} style={vm.tabHolidaysStyle}>Holidays</button>
        </div>

        {(vm.tabEngineers || vm.tabUsers) && (
          <>
            {/* Summary Cards: QMS Hosts & Workspace Users */}
            <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px;margin-bottom:20px;max-width:780px')}>
              <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:14px;padding:16px 20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)')}>
                <div style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#8a9088;text-transform:uppercase;letter-spacing:0.5px")}>
                  UTL Auditors (QMS Host)
                </div>
                <div style={css("font-size:28px;font-weight:800;color:#15191e;margin-top:4px;line-height:1.1;font-family:'Archivo',sans-serif")}>
                  {totalHosts}
                </div>
                <div style={css('margin-top:12px;padding-top:10px;border-top:1px solid #f1f3ee;display:flex;flex-direction:column;gap:9px;user-select:none')}>
                  <div style={css('display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap')}>
                    <span style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:0.4px;text-transform:uppercase")}>
                      User Account
                    </span>
                    <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap')}>
                      <span style={css("display:inline-flex;align-items:center;padding:2.5px 9px;border-radius:6px;font-size:11.5px;font-weight:600;font-family:'Archivo',sans-serif;background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd")}>
                        {qaCount} QA
                      </span>
                      <span style={css("display:inline-flex;align-items:center;padding:2.5px 9px;border-radius:6px;font-size:11.5px;font-weight:600;font-family:'Archivo',sans-serif;background:#fef3c7;color:#92400e;border:1px solid #fde68a")}>
                        {nonQaCount} Non-QA
                      </span>
                      {unassignedCount > 0 && (
                        <span style={css("display:inline-flex;align-items:center;padding:2.5px 9px;border-radius:6px;font-size:11px;font-weight:500;font-family:'Archivo',sans-serif;background:#f4f4f5;color:#71717a;border:1px solid #e4e4f7")}>
                          {unassignedCount} Unassigned
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:14px;padding:16px 20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)')}>
                <div style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#8a9088;text-transform:uppercase;letter-spacing:0.5px")}>
                  Workspace Accounts (Users)
                </div>
                <div style={css("font-size:28px;font-weight:800;color:#15191e;margin-top:4px;line-height:1.1;font-family:'Archivo',sans-serif")}>
                  {usersLoading ? '…' : totalUsers}
                </div>
                <div style={css('margin-top:12px;padding-top:10px;border-top:1px solid #f1f3ee;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;user-select:none')}>
                  <span style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#8a9088;letter-spacing:0.4px;text-transform:uppercase")}>
                    Role
                  </span>
                  <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap')}>
                    <span style={css("display:inline-flex;align-items:center;padding:2.5px 9px;border-radius:6px;font-size:11.5px;font-weight:600;font-family:'Archivo',sans-serif;background:#eef2fd;color:#2756d6;border:1px solid #c7d5fa")}>
                      {adminCount} Admin
                    </span>
                    <span style={css("display:inline-flex;align-items:center;padding:2.5px 9px;border-radius:6px;font-size:11.5px;font-weight:600;font-family:'Archivo',sans-serif;background:#f4f6f1;color:#3c423d;border:1px solid #dde0d9")}>
                      {standardUserCount} User
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <EngineersTable
              vm={vm}
              users={users}
              onUsersChange={setUsers}
              onNewUser={() => {
                setPreselectedHost(null);
                setCreateDialogSeq((n) => n + 1);
              }}
              onCreateForHost={(row) => setPreselectedHost(row)}
              onEditRow={(row) => setEditingTarget(row)}
            />

            <UsersPanel
              vm={vm}
              users={users}
              initialError={usersError}
              onUsersChange={setUsers}
              openDialogSeq={createDialogSeq}
              preselectedHost={preselectedHost}
              onClearPreselectedHost={() => setPreselectedHost(null)}
              editingTarget={editingTarget}
              onCloseEdit={() => setEditingTarget(null)}
            />
          </>
        )}
        {vm.tabOptions && <OptionsPanel vm={vm} />}
        {vm.tabHolidays && <HolidaysPanel vm={vm} />}
      </div>
    </main>
  );
}

function EngineersTable({
  vm,
  users,
  onUsersChange,
  onNewUser,
  onCreateForHost,
  onEditRow,
}: {
  vm: VM;
  users: UserRecord[];
  onUsersChange: (updater: UserRecord[] | ((prev: UserRecord[]) => UserRecord[])) => void;
  onNewUser: () => void;
  onCreateForHost: (row: {
    engineerId: string;
    name: string;
    site: string;
    department: 'QA' | 'Non-QA' | '';
  }) => void;
  onEditRow: (row: {
    engineerId: string;
    name: string;
    site: string;
    department: 'QA' | 'Non-QA' | '';
    user?: UserRecord;
  }) => void;
}) {
  const [selectedDepartments, setSelectedDepartments] = useState<('QA' | 'Non-QA')[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<('admin' | 'user')[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);

  const handleSiteFilterChange = (next: string[]) => {
    const norm = (v: string) => v.toLowerCase().trim();
    if (next.length === 0) {
      if (vm.clearAdminFilters) {
        vm.clearAdminFilters();
      } else {
        vm.adminFilterSite.forEach((s) => vm.toggleAdminFilterSite(s));
      }
      return;
    }
    const prevSet = new Set(vm.adminFilterSite.map(norm));
    const nextSet = new Set(next.map(norm));
    for (const s of vm.adminFilterSite) {
      if (!nextSet.has(norm(s))) vm.toggleAdminFilterSite(s);
    }
    for (const s of next) {
      if (!prevSet.has(norm(s))) vm.toggleAdminFilterSite(s);
    }
  };

  const hasSiteFilter = vm.adminFilterSite.length > 0;
  const hasDepartmentFilter = selectedDepartments.length > 0;
  const hasRoleFilter = selectedRoles.length > 0;
  const hasAnyFilter = hasSiteFilter || hasDepartmentFilter || hasRoleFilter;

  const handleClearAllFilters = () => {
    vm.clearAdminFilters?.();
    setSelectedDepartments([]);
    setSelectedRoles([]);
  };

  const filteredEngineers = vm.adminEngineers.filter((e) => {
    if (selectedDepartments.length > 0 && !selectedDepartments.includes(e.department as 'QA' | 'Non-QA')) {
      return false;
    }
    if (selectedRoles.length > 0) {
      const matchedUser = findUserForHost(e, users);
      const role = (matchedUser?.role || 'user').toLowerCase() === 'admin' ? 'admin' : 'user';
      if (!selectedRoles.includes(role)) return false;
    }
    return true;
  });

  const handleConfirmDelete = async (e: (typeof filteredEngineers)[number], matchedUser?: UserRecord) => {
    setConfirmDeleteId(null);
    e.onDelete();
    if (matchedUser && (matchedUser.role || 'user').toLowerCase() !== 'admin') {
      try {
        await authClient.deleteUser(matchedUser.id);
        onUsersChange((prev) => prev.filter((u) => u.id !== matchedUser.id));
      } catch {}
    }
  };

  return (
    <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:14px;box-shadow:0 1px 3px rgba(0,0,0,0.02);overflow:visible;position:relative;z-index:10')}>
      <div style={css('display:flex;align-items:center;justify-content:space-between;padding:14px 20px;border-bottom:1px solid #eef1ea;flex-wrap:wrap;gap:10px;position:relative;z-index:40;border-top-left-radius:14px;border-top-right-radius:14px;background:#fff;overflow:visible')}>
        <div style={css('font-size:13.5px;font-weight:700;color:#15191e')}>User &amp; Role <span style={css('color:#9aa097;font-weight:500')}>· {filteredEngineers.length}</span></div>
        <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
          <FilterDropdown
            label="Site"
            allLabel="All Sites"
            options={['UTL1', 'UTL2', 'UTL3']}
            selected={vm.adminFilterSite}
            onChange={handleSiteFilterChange}
            caseInsensitive
          />
          <FilterDropdown
            label="Department"
            allLabel="All Departments"
            options={[
              { value: 'QA', label: 'QA' },
              { value: 'Non-QA', label: 'Non-QA' },
            ]}
            selected={selectedDepartments}
            onChange={(next) => setSelectedDepartments(next as ('QA' | 'Non-QA')[])}
          />
          <FilterDropdown
            label="Role"
            allLabel="All Roles"
            options={[
              { value: 'admin', label: 'Admin' },
              { value: 'user', label: 'User' },
            ]}
            selected={selectedRoles}
            onChange={(next) => setSelectedRoles(next as ('admin' | 'user')[])}
          />
          {hasAnyFilter && (
            <button className="tap"
              type="button"
              onClick={handleClearAllFilters}
              style={css("background:none;border:none;color:#ef4444;font-size:11.5px;font-weight:600;cursor:pointer;padding:5px 8px;border-radius:6px;display:flex;align-items:center;gap:4px;font-family:'Archivo',sans-serif;transition:all .12s ease")}
              onMouseEnter={(e) => { e.currentTarget.style.background = '#fef2f2'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
              title="Clear all active filters"
            >
              ✕ Clear filters
            </button>
          )}
          <HButton className="tap" onClick={onNewUser} style={css("background:#15191e;color:#fff;border:none;border-radius:7px;padding:7px 14px;font-size:12px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")} hover={{ background: '#23282e' }}>+ New User</HButton>
        </div>
      </div>
      <div style={css('position:relative;z-index:1')}>
        {filteredEngineers.map((e, idx) => {
          const isLast = idx === filteredEngineers.length - 1;
          const matchedUser = findUserForHost(e, users);
          const isMatchedAdmin = (matchedUser?.role || 'user').toLowerCase() === 'admin';
          return (
          <div
            key={e.id}
            draggable
            onDragStart={(evt) => {
              setDraggedIdx(idx);
              evt.dataTransfer.effectAllowed = 'move';
              evt.dataTransfer.setData('text/plain', String(idx));
            }}
            onDragOver={(evt) => {
              evt.preventDefault();
              evt.dataTransfer.dropEffect = 'move';
              if (dropTargetIdx !== idx) setDropTargetIdx(idx);
            }}
            onDrop={(evt) => {
              evt.preventDefault();
              if (draggedIdx !== null && dropTargetIdx !== null && draggedIdx !== dropTargetIdx) {
                const draggedItem = filteredEngineers[draggedIdx];
                const targetItem = filteredEngineers[dropTargetIdx];
                if (draggedItem && targetItem) {
                  const next = [...vm.adminEngineers];
                  const from = next.findIndex((item) => item.id === draggedItem.id);
                  const to = next.findIndex((item) => item.id === targetItem.id);
                  if (from !== -1 && to !== -1) {
                    const [moved] = next.splice(from, 1);
                    next.splice(to, 0, moved);
                    vm.reorderEngineers(next);
                  }
                }
              }
              setDraggedIdx(null);
              setDropTargetIdx(null);
            }}
            onDragEnd={() => {
              setDraggedIdx(null);
              setDropTargetIdx(null);
            }}
            style={css(
              'display:flex;align-items:center;justify-content:space-between;padding:14px 20px;border-bottom:' +
                (isLast ? 'none' : '1px solid #f1f3ee') +
                ';transition:background 0.15s ease, transform 0.15s ease;background:' +
                (dropTargetIdx === idx && draggedIdx !== idx ? '#eef2fd' : '#fff') +
                ';opacity:' +
                (draggedIdx === idx ? '0.4' : '1') +
                ';box-shadow:' +
                (draggedIdx === idx ? '0 4px 12px rgba(0,0,0,0.12)' : 'none') +
                ';cursor:grab;' +
                (isLast ? 'border-bottom-left-radius:14px;border-bottom-right-radius:14px;' : '')
            )}
            onMouseEnter={(evt) => {
              if (dropTargetIdx !== idx) evt.currentTarget.style.background = '#f9faf7';
            }}
            onMouseLeave={(evt) => {
              if (dropTargetIdx !== idx) evt.currentTarget.style.background = '#fff';
            }}
          >
            <div style={css('display:flex;align-items:center;gap:12px;min-width:0;flex:1')}>
              <span style={css('color:#9aa097;font-size:13px;cursor:grab;user-select:none;line-height:1;padding:4px 6px;margin-left:-4px;flex-shrink:0')}>⋮⋮</span>
              <div style={css('display:flex;align-items:center;gap:12px;min-width:0;flex:1')}>
                <div style={e.avatarStyle}>{e.initials}</div>
                <div style={css('min-width:0')}>
                  <div style={css('font-size:13px;font-weight:600;color:#15191e;text-decoration:none;display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
                    <span>{e.name}</span>
                    {e.department && (e.department === 'QA' || e.department === 'Non-QA') && (
                      <span
                        style={css(
                          `font-size:10.5px;font-weight:700;padding:2px 7.5px;border-radius:5px;font-family:'IBM Plex Mono',monospace;line-height:1.2;user-select:none;` +
                            (e.department === 'QA'
                              ? 'background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd;'
                              : 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;')
                        )}
                      >
                        {e.department}
                      </span>
                    )}
                    <span
                      style={css(
                        `font-size:10.5px;font-weight:700;padding:2px 7.5px;border-radius:5px;font-family:'IBM Plex Mono',monospace;line-height:1.2;user-select:none;` +
                          (isMatchedAdmin
                            ? 'background:#eef2fd;color:#2756d6;border:1px solid #c7d5fa;'
                            : 'background:#f4f6f1;color:#5c625c;border:1px solid #dde0d9;')
                      )}
                    >
                      {isMatchedAdmin ? 'Admin' : 'User'}
                    </span>
                  </div>
                  <div style={css('font-size:11px;color:#8a9088;margin-top:2px')}>{e.site || 'UTL1'}</div>
                </div>
              </div>
            </div>
            <div style={css('display:flex;align-items:center;gap:6px;flex-shrink:0')}>
              {!matchedUser && (
                <button
                  type="button"
                  className="tap-square"
                  aria-label={`Create login account for ${e.name}`}
                  onClick={(evt) => {
                    evt.stopPropagation();
                    setConfirmDeleteId(null);
                    onCreateForHost({
                      engineerId: e.id,
                      name: e.name,
                      site: e.site || 'UTL1',
                      department: e.department === 'QA' || e.department === 'Non-QA' ? e.department : '',
                    });
                  }}
                  title={`Create new user (${e.name})`}
                  style={css('width:30px;height:30px;border:1px solid #dde0d9;background:#f4f6f1;border-radius:7px;cursor:pointer;color:#3c423d;display:flex;align-items:center;justify-content:center')}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M8 3.5v9M3.5 8h9" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className="tap-square"
                aria-label={`Edit ${e.name}`}
                onClick={(evt) => {
                  evt.stopPropagation();
                  setConfirmDeleteId(null);
                  onEditRow({
                    engineerId: e.id,
                    name: e.name,
                    site: e.site || 'UTL1',
                    department: e.department === 'QA' || e.department === 'Non-QA' ? e.department : '',
                    user: matchedUser,
                  });
                }}
                title="Edit User & Role"
                style={css('width:30px;height:30px;border:1px solid #dde0d9;background:#f4f6f1;border-radius:7px;cursor:pointer;color:#3c423d;font-size:13px;display:flex;align-items:center;justify-content:center')}
              >
                ✏️
              </button>
              {confirmDeleteId === e.id ? (
                <div style={css('display:flex;align-items:center;gap:5px')} onClick={(evt) => evt.stopPropagation()}>
                  <button
                    type="button"
                    className="tap"
                    onClick={() => handleConfirmDelete(e, matchedUser)}
                    style={css("padding:5px 9px;border-radius:6px;border:0;background:#dc2626;color:#fff;font-size:11px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    style={css("padding:5px 8px;border-radius:6px;border:1px solid #dde0d9;background:#fff;color:#4a504a;font-size:11px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="tap-square"
                  aria-label={`Delete ${e.name}`}
                  onClick={(evt) => {
                    evt.stopPropagation();
                    setConfirmDeleteId(e.id);
                  }}
                  title="Delete User & Role"
                  style={css('width:30px;height:30px;border:1px solid #fecaca;background:#fef2f2;border-radius:7px;cursor:pointer;color:#dc2626;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center')}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
          );
        })}
      </div>
      {filteredEngineers.length === 0 && (
        <div
          style={css(
            'min-height:240px;display:flex;align-items:center;justify-content:center;padding:36px 20px;text-align:center;border-bottom-left-radius:14px;border-bottom-right-radius:14px;background:#fff;position:relative;z-index:1'
          )}
        >
          <div style={css('font-size:13px;color:#8a9088;font-style:italic')}>
            No QMS hosts match the selected filters.
          </div>
        </div>
      )}
    </div>
  );
}

function TagListEditor({ title, count, values, onAdd, onRemove, onReorder, placeholder, colorFor, onColorChange }: { title: string; count: number; values: string[]; onAdd: (v: string) => void; onRemove: (v: string) => void; onReorder?: (list: string[]) => void; placeholder: string; colorFor?: (v: string) => string; onColorChange?: (v: string, color: string) => void }) {
  const [draft, setDraft] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);

  const submit = () => { onAdd(draft); setDraft(''); };

  return (
    <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:12px;overflow:hidden')}>
      <div style={css('display:flex;align-items:center;justify-content:space-between;padding:13px 18px;border-bottom:1px solid #eef1ea')}>
        <div style={css('font-size:13px;font-weight:700')}>{title} <span style={css('color:#9aa097;font-weight:500')}>· {count}</span></div>
      </div>
      <div style={css('padding:14px 18px;display:flex;flex-wrap:wrap;gap:8px')}>
        {values.map((v, idx) => (
          <div
            key={v}
            draggable={!!onReorder}
            onMouseDown={(e) => { if (!onReorder) e.preventDefault(); }}
            onDragStart={(evt) => {
              if (!onReorder) return;
              setDraggedIdx(idx);
              evt.dataTransfer.effectAllowed = 'move';
              evt.dataTransfer.setData('text/plain', String(idx));
            }}
            onDragOver={(evt) => {
              if (!onReorder) return;
              evt.preventDefault();
              evt.dataTransfer.dropEffect = 'move';
              if (dropTargetIdx !== idx) setDropTargetIdx(idx);
            }}
            onDrop={(evt) => {
              if (!onReorder) return;
              evt.preventDefault();
              if (draggedIdx !== null && dropTargetIdx !== null && draggedIdx !== dropTargetIdx) {
                const next = [...values];
                const [moved] = next.splice(draggedIdx, 1);
                next.splice(dropTargetIdx, 0, moved);
                onReorder(next);
              }
              setDraggedIdx(null);
              setDropTargetIdx(null);
            }}
            onDragEnd={() => {
              setDraggedIdx(null);
              setDropTargetIdx(null);
            }}
            style={css(
              'display:flex;align-items:center;gap:6px;background:#f4f6f1;border:1px solid ' +
                (dropTargetIdx === idx && draggedIdx !== idx ? '#2756d6' : '#e0e3dc') +
                ';border-radius:20px;padding:5px ' +
                (onReorder ? '8px' : '12px') +
                ' 5px ' +
                (colorFor ? '8px' : '10px') +
                ';font-size:12px;color:#3c423d;user-select:none;cursor:' +
                (onReorder ? (draggedIdx === idx ? 'grabbing' : 'grab') : 'pointer') +
                ';outline:none;opacity:' +
                (draggedIdx === idx ? '0.4' : '1') +
                ';box-shadow:' +
                (draggedIdx === idx ? '0 4px 12px rgba(0,0,0,0.15)' : 'none') +
                ';transform:' +
                (dropTargetIdx === idx && draggedIdx !== idx ? 'scale(1.04)' : 'scale(1)') +
                ';transition:transform 0.15s ease, border-color 0.15s ease'
            )}
          >
            {onReorder && <span style={css('color:#9aa097;font-size:11px;cursor:grab;line-height:1;user-select:none')}>⋮⋮</span>}
            {colorFor && onColorChange && (
              <label
                className="cursor-pointer"
                title={'Edit color for ' + v}
                draggable={false}
                onMouseDown={(e) => e.stopPropagation()}
                onDragStart={(e) => e.preventDefault()}
                style={css(
                  'display:inline-flex;align-items:center;justify-content:center;' +
                  'width:15px;height:15px;border-radius:3.5px;cursor:pointer;' +
                  'background:' + colorFor(v) + ';' +
                  'border:1px solid rgba(0,0,0,0.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.25);' +
                  'flex-shrink:0;position:relative;overflow:hidden;user-select:none;'
                )}
              >
                <input
                  type="color"
                  className="cursor-pointer"
                  value={colorFor(v)}
                  onChange={(e) => onColorChange(v, e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  style={css(
                    'position:absolute;inset:0;width:100%;height:100%;opacity:0;' +
                    'cursor:pointer;padding:0;border:none;margin:0;'
                  )}
                />
              </label>
            )}
            <span style={css('user-select:none;cursor:inherit')}>{v}</span>
            <button onClick={() => onRemove(v)} className="cursor-pointer tap-hit" style={css('background:none;border:none;cursor:pointer;color:#9aa097;font-size:12px;padding:2px;line-height:1;user-select:none')}>✕</button>
          </div>
        ))}
        {values.length === 0 && <span style={css('font-size:12px;color:#a6aca2;font-style:italic')}>No options yet.</span>}
      </div>
      <div style={css('display:flex;gap:8px;padding:0 18px 16px')}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          placeholder={placeholder}
          style={css("flex:1;border:1px solid #dde0d9;border-radius:8px;padding:8px 10px;font-size:12.5px;font-family:'Archivo',sans-serif;color:#23282a;outline:none;background:#fff")}
        />
        <HButton className="tap" onClick={submit} style={css("background:#15191e;color:#fff;border:none;border-radius:7px;padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")} hover={{ background: '#23282e' }}>+ Add</HButton>
      </div>
    </div>
  );
}

function DepartmentEditor({ vm, onReorderInternal, onReorderCustomer }: { vm: VM; onReorderInternal?: (list: string[]) => void; onReorderCustomer?: (list: string[]) => void }) {
  const [internalDraft, setInternalDraft] = useState('');
  const [customerDraft, setCustomerDraft] = useState('');

  const [draggedInternalIdx, setDraggedInternalIdx] = useState<number | null>(null);
  const [dropTargetInternalIdx, setDropTargetInternalIdx] = useState<number | null>(null);

  const [draggedCustomerIdx, setDraggedCustomerIdx] = useState<number | null>(null);
  const [dropTargetCustomerIdx, setDropTargetCustomerIdx] = useState<number | null>(null);

  const submitInternal = () => {
    if (!internalDraft.trim()) return;
    vm.addInternalDepartmentOption(internalDraft.trim());
    setInternalDraft('');
  };

  const submitCustomer = () => {
    if (!customerDraft.trim()) return;
    vm.addCustomerDepartmentOption(customerDraft.trim());
    setCustomerDraft('');
  };

  const totalCount = vm.internalDepartmentOptions.length + vm.customerDepartmentOptions.length;

  return (
    <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:12px;overflow:hidden')}>
      <div style={css('display:flex;align-items:center;justify-content:space-between;padding:13px 18px;border-bottom:1px solid #eef1ea')}>
        <div style={css('font-size:13px;font-weight:700')}>
          Standard <span style={css('color:#9aa097;font-weight:500')}>· {totalCount}</span>
        </div>
      </div>

      <div style={css('padding:16px 18px;display:flex;flex-direction:column;gap:18px')}>
        {/* INTERNAL AUDIT */}
        <div>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;color:#9aa097;letter-spacing:.5px;margin-bottom:8px")}>
            INTERNAL AUDIT <span style={css('color:#9aa097;font-weight:500')}>· {vm.internalDepartmentOptions.length}</span>
          </div>
          <div style={css('display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px')}>
            {vm.internalDepartmentOptions.map((v, idx) => (
              <div
                key={v}
                draggable={!!onReorderInternal}
                onMouseDown={(e) => { if (!onReorderInternal) e.preventDefault(); }}
                onDragStart={(evt) => {
                  if (!onReorderInternal) return;
                  setDraggedInternalIdx(idx);
                  evt.dataTransfer.effectAllowed = 'move';
                  evt.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(evt) => {
                  if (!onReorderInternal) return;
                  evt.preventDefault();
                  evt.dataTransfer.dropEffect = 'move';
                  if (dropTargetInternalIdx !== idx) setDropTargetInternalIdx(idx);
                }}
                onDrop={(evt) => {
                  if (!onReorderInternal) return;
                  evt.preventDefault();
                  if (draggedInternalIdx !== null && dropTargetInternalIdx !== null && draggedInternalIdx !== dropTargetInternalIdx) {
                    const next = [...vm.internalDepartmentOptions];
                    const [moved] = next.splice(draggedInternalIdx, 1);
                    next.splice(dropTargetInternalIdx, 0, moved);
                    onReorderInternal(next);
                  }
                  setDraggedInternalIdx(null);
                  setDropTargetInternalIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedInternalIdx(null);
                  setDropTargetInternalIdx(null);
                }}
                style={css(
                  'display:flex;align-items:center;gap:6px;background:#f4f6f1;border:1px solid ' +
                    (dropTargetInternalIdx === idx && draggedInternalIdx !== idx ? '#2756d6' : '#e0e3dc') +
                    ';border-radius:20px;padding:5px ' +
                    (onReorderInternal ? '8px' : '12px') +
                    ';font-size:12px;color:#3c423d;user-select:none;cursor:' +
                    (onReorderInternal ? (draggedInternalIdx === idx ? 'grabbing' : 'grab') : 'pointer') +
                    ';outline:none;opacity:' +
                    (draggedInternalIdx === idx ? '0.4' : '1') +
                    ';box-shadow:' +
                    (draggedInternalIdx === idx ? '0 4px 12px rgba(0,0,0,0.15)' : 'none') +
                    ';transform:' +
                    (dropTargetInternalIdx === idx && draggedInternalIdx !== idx ? 'scale(1.04)' : 'scale(1)') +
                    ';transition:transform 0.15s ease, border-color 0.15s ease'
                )}
              >
                {onReorderInternal && <span style={css('color:#9aa097;font-size:11px;cursor:grab;line-height:1;user-select:none')}>⋮⋮</span>}
                <span style={css('user-select:none;cursor:inherit')}>{v}</span>
                <button className="tap-hit" onClick={() => vm.removeInternalDepartmentOption(v)} style={css('background:none;border:none;cursor:pointer;color:#9aa097;font-size:12px;padding:2px;line-height:1;user-select:none')}>✕</button>
              </div>
            ))}
            {vm.internalDepartmentOptions.length === 0 && <span style={css('font-size:12px;color:#a6aca2;font-style:italic')}>No internal audit standards yet.</span>}
          </div>
          <div style={css('display:flex;gap:8px')}>
            <input
              value={internalDraft}
              onChange={(e) => setInternalDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitInternal(); }}
              placeholder="e.g. EHS"
              style={css("flex:1;border:1px solid #dde0d9;border-radius:8px;padding:8px 10px;font-size:12.5px;font-family:'Archivo',sans-serif;color:#23282a;outline:none;background:#fff")}
            />
            <HButton className="tap" onClick={submitInternal} style={css("background:#15191e;color:#fff;border:none;border-radius:7px;padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")} hover={{ background: '#23282e' }}>+ Add</HButton>
          </div>
        </div>

        <div style={css('border-top:1px solid #eef1ea')} />

        {/* CUSTOMER AUDIT */}
        <div>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;color:#9aa097;letter-spacing:.5px;margin-bottom:8px")}>
            CUSTOMER AUDIT <span style={css('color:#9aa097;font-weight:500')}>· {vm.customerDepartmentOptions.length}</span>
          </div>
          <div style={css('display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px')}>
            {vm.customerDepartmentOptions.map((v, idx) => (
              <div
                key={v}
                draggable={!!onReorderCustomer}
                onMouseDown={(e) => { if (!onReorderCustomer) e.preventDefault(); }}
                onDragStart={(evt) => {
                  if (!onReorderCustomer) return;
                  setDraggedCustomerIdx(idx);
                  evt.dataTransfer.effectAllowed = 'move';
                  evt.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(evt) => {
                  if (!onReorderCustomer) return;
                  evt.preventDefault();
                  evt.dataTransfer.dropEffect = 'move';
                  if (dropTargetCustomerIdx !== idx) setDropTargetCustomerIdx(idx);
                }}
                onDrop={(evt) => {
                  if (!onReorderCustomer) return;
                  evt.preventDefault();
                  if (draggedCustomerIdx !== null && dropTargetCustomerIdx !== null && draggedCustomerIdx !== dropTargetCustomerIdx) {
                    const next = [...vm.customerDepartmentOptions];
                    const [moved] = next.splice(draggedCustomerIdx, 1);
                    next.splice(dropTargetCustomerIdx, 0, moved);
                    onReorderCustomer(next);
                  }
                  setDraggedCustomerIdx(null);
                  setDropTargetCustomerIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedCustomerIdx(null);
                  setDropTargetCustomerIdx(null);
                }}
                style={css(
                  'display:flex;align-items:center;gap:6px;background:#f4f6f1;border:1px solid ' +
                    (dropTargetCustomerIdx === idx && draggedCustomerIdx !== idx ? '#2756d6' : '#e0e3dc') +
                    ';border-radius:20px;padding:5px ' +
                    (onReorderCustomer ? '8px' : '12px') +
                    ';font-size:12px;color:#3c423d;user-select:none;cursor:' +
                    (onReorderCustomer ? (draggedCustomerIdx === idx ? 'grabbing' : 'grab') : 'pointer') +
                    ';outline:none;opacity:' +
                    (draggedCustomerIdx === idx ? '0.4' : '1') +
                    ';box-shadow:' +
                    (draggedCustomerIdx === idx ? '0 4px 12px rgba(0,0,0,0.15)' : 'none') +
                    ';transform:' +
                    (dropTargetCustomerIdx === idx && draggedCustomerIdx !== idx ? 'scale(1.04)' : 'scale(1)') +
                    ';transition:transform 0.15s ease, border-color 0.15s ease'
                )}
              >
                {onReorderCustomer && <span style={css('color:#9aa097;font-size:11px;cursor:grab;line-height:1;user-select:none')}>⋮⋮</span>}
                <span style={css('user-select:none;cursor:inherit')}>{v}</span>
                <button className="tap-hit" onClick={() => vm.removeCustomerDepartmentOption(v)} style={css('background:none;border:none;cursor:pointer;color:#9aa097;font-size:12px;padding:2px;line-height:1;user-select:none')}>✕</button>
              </div>
            ))}
            {vm.customerDepartmentOptions.length === 0 && <span style={css('font-size:12px;color:#a6aca2;font-style:italic')}>No customer audit standards yet.</span>}
          </div>
          <div style={css('display:flex;gap:8px')}>
            <input
              value={customerDraft}
              onChange={(e) => setCustomerDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitCustomer(); }}
              placeholder="e.g. ISO13485"
              style={css("flex:1;border:1px solid #dde0d9;border-radius:8px;padding:8px 10px;font-size:12.5px;font-family:'Archivo',sans-serif;color:#23282a;outline:none;background:#fff")}
            />
            <HButton className="tap" onClick={submitCustomer} style={css("background:#15191e;color:#fff;border:none;border-radius:7px;padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")} hover={{ background: '#23282e' }}>+ Add</HButton>
          </div>
        </div>
      </div>
    </div>
  );
}

function OptionsPanel({ vm }: { vm: VM }) {
  return (
    <div style={css('display:flex;flex-direction:column;gap:16px')}>
      <TagListEditor
        title="Site"
        count={vm.siteCodeOptions.length}
        values={vm.siteCodeOptions}
        onAdd={vm.addSiteCodeOption}
        onRemove={vm.removeSiteCodeOption}
        onReorder={vm.reorderSiteCodeOptions}
        placeholder="e.g. U4"
        colorFor={(v) => vm.siteColors[v] || '#999999'}
        onColorChange={vm.setSiteColor}
      />
      <DepartmentEditor
        vm={vm}
        onReorderInternal={vm.reorderInternalDepartmentOptions}
        onReorderCustomer={vm.reorderCustomerDepartmentOptions}
      />
      <TagListEditor
        title="Customer"
        count={vm.customerOptions.length}
        values={vm.customerOptions}
        onAdd={vm.addCustomerOption}
        onRemove={vm.removeCustomerOption}
        onReorder={vm.reorderCustomerOptions}
        placeholder="e.g. Company F"
      />
      <TagListEditor
        title="End Customer"
        count={(vm.endCustomerOptions || []).length}
        values={vm.endCustomerOptions || []}
        onAdd={vm.addEndCustomerOption}
        onRemove={vm.removeEndCustomerOption}
        onReorder={vm.reorderEndCustomerOptions}
        placeholder="e.g. End Customer A"
      />
      <TagListEditor
        title="Purpose"
        count={vm.purposeOptions.length}
        values={vm.purposeOptions}
        onAdd={vm.addPurposeOption}
        onRemove={vm.removePurposeOption}
        onReorder={vm.reorderPurposeOptions}
        placeholder="e.g. supplier audit"
      />
      <TagListEditor
        title="Target Package"
        count={(vm.targetPackageOptions || []).length}
        values={vm.targetPackageOptions || []}
        onAdd={vm.addTargetPackageOption}
        onRemove={vm.removeTargetPackageOption}
        onReorder={vm.reorderTargetPackageOptions}
        placeholder="e.g. BGA"
      />
      <TagListEditor
        title="Customer Name"
        count={(vm.customerNameOptions || []).length}
        values={vm.customerNameOptions || []}
        onAdd={vm.addCustomerNameOption}
        onRemove={vm.removeCustomerNameOption}
        onReorder={vm.reorderCustomerNameOptions}
        placeholder="e.g. John Doe"
      />
      <TagListEditor
        title="Audit Category"
        count={(vm.auditCategoryOptions || []).length}
        values={vm.auditCategoryOptions || []}
        onAdd={vm.addAuditCategoryOption}
        onRemove={vm.removeAuditCategoryOption}
        onReorder={vm.reorderAuditCategoryOptions}
        placeholder="e.g. Process Audit"
      />
    </div>
  );
}
