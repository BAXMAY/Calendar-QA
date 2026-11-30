import { useEffect, useState } from 'react';
import type { VM } from '../useScheduler';
import { css, HButton } from '../ui';
import { HolidaysPanel } from './HolidaysPanel';
import { UsersPanel } from './UsersPanel';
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
          <div style={css('font-size:13px;color:#7a807a;margin-top:3px')}>QMS Hosts &amp; User accounts, appointment form options, and calendar holidays/restrictions. Changes apply to the live schedule.</div>
        </div>

        <div style={css('display:flex;background:#fff;border:1px solid #e0e3dc;border-radius:9px;padding:2px;gap:2px;width:max-content;margin-bottom:18px;flex-wrap:wrap')}>
          <button className="tap" onClick={vm.setTabEng} style={vm.tabEngStyle}>QMS Host &amp; Users</button>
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
              onNewQmsHost={() => setCreateDialogSeq((n) => n + 1)}
            />

            <div style={css('margin-top:20px')}>
              <UsersPanel
                vm={vm}
                users={users}
                loading={usersLoading}
                initialError={usersError}
                onUsersChange={setUsers}
                openDialogSeq={createDialogSeq}
              />
            </div>
          </>
        )}
        {vm.tabOptions && <OptionsPanel vm={vm} />}
        {vm.tabHolidays && <HolidaysPanel vm={vm} />}
      </div>
    </main>
  );
}

function AdminFilterDropdown({
  label,
  count,
  selected,
  items,
  onToggle,
  onClear,
}: {
  label: string;
  count?: number;
  selected: string[];
  items: { value: string; label: string }[];
  onToggle: (v: string) => void;
  onClear?: () => void;
}) {
  const [open, setOpen] = useState(false);

  // Normalize comparison so that items with formatting/whitespace differences still match
  const validSelected = items.filter((item) =>
    selected.some(
      (s) =>
        s.toLowerCase().trim() === item.value.toLowerCase().trim() ||
        s.replace(/\s+/g, '').toLowerCase() === item.value.replace(/\s+/g, '').toLowerCase()
    )
  );
  // Ensure the badge count strictly equals selected items that actually exist in available items
  const effectiveCount = count !== undefined ? Math.min(count, validSelected.length) : validSelected.length;
  const active = effectiveCount > 0;

  return (
    <div style={css('position:relative')}>
      <button className="tap"
        type="button"
        onClick={() => setOpen(!open)}
        style={css(
          'display:flex;align-items:center;gap:5px;padding:6px 10px;border-radius:7px;border:1px solid ' +
            (active ? '#2756d6' : '#dde0d9') +
            ';background:' +
            (active ? '#eef2fd' : '#fff') +
            ';font-size:11.5px;font-weight:' +
            (active ? '600' : '500') +
            ';color:' +
            (active ? '#2756d6' : '#4a504a') +
            ";cursor:pointer;font-family:'Archivo',sans-serif;transition:all .12s ease"
        )}
      >
        <span>{label}</span>
        {effectiveCount > 0 && (
          <span style={css('background:#2756d6;color:#fff;border-radius:10px;padding:0 5px;font-size:9.5px;font-weight:600;min-width:14px;text-align:center')}>
            {effectiveCount}
          </span>
        )}
        {active && onClear && (
          <span
            role="button"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            title={`Clear ${label} filter`}
            style={css(
              'display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:#2756d6;color:#fff;font-size:10px;line-height:1;margin-left:2px;cursor:pointer'
            )}
          >
            ×
          </span>
        )}
        <span style={css('font-size:9px;color:' + (active ? '#2756d6' : '#8a9088'))}>▾</span>
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={css('position:fixed;inset:0;z-index:999')} />
          <div style={css('position:absolute;top:100%;right:0;z-index:1000;margin-top:4px;background:#fff;border:1px solid #dde0d9;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.15);min-width:140px;max-height:220px;overflow-y:auto;padding:5px')}>
            {items.map((item) => {
              const on = selected.some(
                (s) =>
                  s.toLowerCase().trim() === item.value.toLowerCase().trim() ||
                  s.replace(/\s+/g, '').toLowerCase() === item.value.replace(/\s+/g, '').toLowerCase()
              );
              return (
                <div
                  key={item.value}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onToggle(item.value)}
                  style={css(
                    "display:flex;align-items:center;gap:7px;padding:6px 8px;border-radius:5px;cursor:pointer;font-size:11.5px;font-family:'Archivo',sans-serif;color:#3c423d;user-select:none;outline:none;background:" +
                      (on ? '#eef2fd' : '#fff') +
                      ';font-weight:' +
                      (on ? '600' : '400')
                  )}
                  onMouseEnter={(e) => {
                    if (!on) e.currentTarget.style.background = '#f8fafc';
                  }}
                  onMouseLeave={(e) => {
                    if (!on) e.currentTarget.style.background = '#fff';
                  }}
                >
                  <span
                    style={css(
                      'width:14px;height:14px;border-radius:3px;border:1px solid ' +
                        (on ? '#2756d6' : '#cdd2c9') +
                        ';background:' +
                        (on ? '#2756d6' : '#fff') +
                        ';display:flex;align-items:center;justify-content:center;font-size:9px;color:#fff;flex-shrink:0;user-select:none;cursor:pointer'
                    )}
                  >
                    {on ? '✓' : ''}
                  </span>
                  <span style={css('user-select:none;cursor:pointer')}>{item.label}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function DepartmentFilterDropdown({
  selected,
  onToggle,
  onClear,
}: {
  selected: ('QA' | 'Non-QA')[];
  onToggle: (val: 'QA' | 'Non-QA') => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const isOnlyQa = selected.includes('QA') && !selected.includes('Non-QA');
  const isOnlyNonQa = !selected.includes('QA') && selected.includes('Non-QA');
  const active = isOnlyQa || isOnlyNonQa;

  let buttonLabel = 'Department';
  if (isOnlyQa) {
    buttonLabel = 'QA';
  } else if (isOnlyNonQa) {
    buttonLabel = 'Non-QA';
  }

  return (
    <div style={css('position:relative')}>
      <button className="tap"
        type="button"
        onClick={() => setOpen(!open)}
        style={css(
          'display:flex;align-items:center;gap:5px;padding:6px 10px;border-radius:7px;border:1px solid ' +
            (active ? '#2756d6' : '#dde0d9') +
            ';background:' +
            (active ? '#eef2fd' : '#fff') +
            ';font-size:11.5px;font-weight:' +
            (active ? '600' : '500') +
            ';color:' +
            (active ? '#2756d6' : '#4a504a') +
            ";cursor:pointer;font-family:'Archivo',sans-serif;transition:all .12s ease"
        )}
      >
        <span>{buttonLabel}</span>
        {active && (
          <span
            role="button"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            title="Clear filter"
            style={css(
              'display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:#2756d6;color:#fff;font-size:10px;line-height:1;margin-left:2px;cursor:pointer'
            )}
          >
            ×
          </span>
        )}
        <span style={css('font-size:9px;color:' + (active ? '#2756d6' : '#8a9088'))}>▾</span>
      </button>

      {open && (
        <>
          <div onClick={() => setOpen(false)} style={css('position:fixed;inset:0;z-index:999')} />
          <div
            style={css(
              'position:absolute;top:100%;right:0;z-index:1000;margin-top:4px;background:#fff;border:1px solid #dde0d9;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.15);min-width:140px;padding:5px'
            )}
          >
            {(['QA', 'Non-QA'] as const).map((dept) => {
              const isChecked = selected.includes(dept);
              return (
                <div
                  key={dept}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onToggle(dept)}
                  style={css(
                    "display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:5px;cursor:pointer;font-size:11.5px;font-family:'Archivo',sans-serif;color:#27272a;user-select:none;outline:none;transition:background .1s ease;" +
                      (isChecked ? 'background:#eef2fd;font-weight:600;' : 'background:#fff;font-weight:400;')
                  )}
                  onMouseEnter={(e) => {
                    if (!isChecked) e.currentTarget.style.background = '#f8fafc';
                  }}
                  onMouseLeave={(e) => {
                    if (!isChecked) e.currentTarget.style.background = '#fff';
                  }}
                >
                  <span
                    style={css(
                      'width:14px;height:14px;border-radius:3px;border:1px solid ' +
                        (isChecked ? '#2756d6' : '#cdd2c9') +
                        ';background:' +
                        (isChecked ? '#2756d6' : '#fff') +
                        ';display:flex;align-items:center;justify-content:center;font-size:9.5px;color:#fff;flex-shrink:0'
                    )}
                  >
                    {isChecked ? '✓' : ''}
                  </span>
                  <span>{dept}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function EngineersTable({
  vm,
  users,
  onNewQmsHost,
}: {
  vm: VM;
  users: UserRecord[];
  onNewQmsHost: () => void;
}) {
  const [selectedDepartments, setSelectedDepartments] = useState<('QA' | 'Non-QA')[]>([]);
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'has_user' | 'no_user'>('all');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);

  const handleToggleDepartment = (dept: 'QA' | 'Non-QA') => {
    setSelectedDepartments((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  };

  const handleClearDepartment = () => {
    setSelectedDepartments([]);
  };

  // Standard filter is active only if at least one selected standard matches an available standard
  const activeStandardsCount = vm.adminFilterDept.filter((f) =>
    vm.adminDeptOptions.some(
      (opt) =>
        opt.toLowerCase().trim() === f.toLowerCase().trim() ||
        opt.replace(/\s+/g, '').toLowerCase() === f.replace(/\s+/g, '').toLowerCase()
    )
  ).length;

  const hasSiteFilter = vm.adminFilterSite.length > 0;
  const hasDeptFilter = activeStandardsCount > 0;
  const hasDepartmentFilter = selectedDepartments.length === 1;
  const hasUserFilter = userStatusFilter !== 'all';
  const hasAnyFilter = hasSiteFilter || hasDeptFilter || hasDepartmentFilter || hasUserFilter;

  const handleClearAllFilters = () => {
    vm.clearAdminFilters?.();
    setSelectedDepartments([]);
    setUserStatusFilter('all');
  };

  const filteredEngineers = vm.adminEngineers.filter((e) => {
    const hasQa = selectedDepartments.includes('QA');
    const hasNonQa = selectedDepartments.includes('Non-QA');
    if ((hasQa && !hasNonQa && e.department !== 'QA') || (!hasQa && hasNonQa && e.department !== 'Non-QA')) {
      return false;
    }
    if (userStatusFilter !== 'all') {
      const hasUser = Boolean(findUserForHost(e, users));
      if (userStatusFilter === 'has_user' && !hasUser) return false;
      if (userStatusFilter === 'no_user' && hasUser) return false;
    }
    return true;
  });

  return (
    <div style={css('background:#fff;border:1px solid #e2e5de;border-radius:14px;box-shadow:0 1px 3px rgba(0,0,0,0.02);overflow:visible;position:relative;z-index:10')}>
      <div style={css('display:flex;align-items:center;justify-content:space-between;padding:14px 20px;border-bottom:1px solid #eef1ea;flex-wrap:wrap;gap:10px;position:relative;z-index:40;border-top-left-radius:14px;border-top-right-radius:14px;background:#fff;overflow:visible')}>
        <div style={css('font-size:13.5px;font-weight:700;color:#15191e')}>QMS Host <span style={css('color:#9aa097;font-weight:500')}>· {filteredEngineers.length}</span></div>
        <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
          <AdminFilterDropdown
            label="Site"
            count={vm.adminFilterSite.length}
            selected={vm.adminFilterSite}
            items={vm.siteCodeOptions.map((s) => ({ value: s, label: s }))}
            onToggle={vm.toggleAdminFilterSite}
            onClear={vm.clearAdminFilterSite}
          />
          <AdminFilterDropdown
            label="Standard"
            count={activeStandardsCount}
            selected={vm.adminFilterDept}
            items={vm.adminDeptOptions.map((d) => ({ value: d, label: d }))}
            onToggle={vm.toggleAdminFilterDept}
            onClear={vm.clearAdminFilterDept}
          />
          <DepartmentFilterDropdown
            selected={selectedDepartments}
            onToggle={handleToggleDepartment}
            onClear={handleClearDepartment}
          />
          <select
            aria-label="Filter by User status"
            value={userStatusFilter}
            onChange={(ev) => setUserStatusFilter(ev.target.value as 'all' | 'has_user' | 'no_user')}
            style={css(
              'padding:6px 10px;border-radius:7px;border:1px solid ' +
                (hasUserFilter ? '#2756d6' : '#dde0d9') +
                ';background:' +
                (hasUserFilter ? '#eef2fd' : '#fff') +
                ';font-size:11.5px;font-weight:' +
                (hasUserFilter ? '600' : '500') +
                ';color:' +
                (hasUserFilter ? '#2756d6' : '#4a504a') +
                ";cursor:pointer;font-family:'Archivo',sans-serif"
            )}
          >
            <option value="all">User: All</option>
            <option value="has_user">Has User</option>
            <option value="no_user">No User</option>
          </select>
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
          <HButton className="tap" onClick={onNewQmsHost} style={css("background:#15191e;color:#fff;border:none;border-radius:7px;padding:7px 14px;font-size:12px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif")} hover={{ background: '#23282e' }}>+ New QMS Host</HButton>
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
              <div onClick={() => vm.openEditEngineer(e.id)} style={css('display:flex;align-items:center;gap:12px;min-width:0;cursor:pointer;flex:1')}>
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
                    {matchedUser ? (
                      <span
                        style={css(
                          "font-size:10.5px;font-weight:600;padding:2px 7.5px;border-radius:5px;font-family:'IBM Plex Mono',monospace;line-height:1.2;user-select:none;" +
                            (isMatchedAdmin
                              ? 'background:#eef2fd;color:#2756d6;border:1px solid #c7d5fa;'
                              : 'background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;')
                        )}
                        title={`Linked user account: ${matchedUser.username} (${isMatchedAdmin ? 'Admin' : 'User'})`}
                      >
                        Has User · {matchedUser.username} ({isMatchedAdmin ? 'Admin' : 'User'})
                      </span>
                    ) : (
                      <span
                        style={css(
                          "font-size:10.5px;font-weight:600;padding:2px 7.5px;border-radius:5px;font-family:'IBM Plex Mono',monospace;line-height:1.2;user-select:none;background:#fff7ed;color:#9a3412;border:1px solid #fed7aa;"
                        )}
                      >
                        No User
                      </span>
                    )}
                  </div>
                  <div style={css('font-size:11px;color:#8a9088;margin-top:2px')}>{e.site || 'UTL1'}{e.subDepartments.length > 0 ? ' · ' + e.subDepartments.join(', ') : ''}</div>
                </div>
              </div>
            </div>
            <button className="tap-square"
              onClick={e.onDelete}
              title="Remove QMS Host"
              style={css("background:none;border:none;cursor:pointer;color:#9aa097;font-size:16px;padding:6px 10px;border-radius:6px;transition:all 0.12s;line-height:1;display:flex;align-items:center;justify-content:center;flex-shrink:0")}
              onMouseEnter={(evt) => {
                evt.currentTarget.style.color = '#ef4444';
                evt.currentTarget.style.background = '#fef2f2';
              }}
              onMouseLeave={(evt) => {
                evt.currentTarget.style.color = '#9aa097';
                evt.currentTarget.style.background = 'none';
              }}
            >
              ×
            </button>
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
