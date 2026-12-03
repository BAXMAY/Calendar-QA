import { Fragment, useEffect, useRef, useState, useMemo } from 'react';
import type { VM } from '../useScheduler';
import { getApptCardColors } from '../useScheduler';
import { isAuditResultCompleted, formatCardSubtitle, STATUS_COLOR_MAP, STATUS_COLOR_LIST, formatAreaString } from '../types';
import { css, HButton, HInput } from '../ui';
import { getHolidayStyle, isOfficialHoliday } from '../holidays';

function getSiteStripBackground(chip: any): string {
  const colors = Array.isArray(chip?.colors) ? chip.colors.filter((color: unknown) => typeof color === 'string' && color) : [];
  if (colors.length === 0 && chip?.color) colors.push(chip.color);
  if (colors.length < 2) return colors[0] || '#9aa097';
  const stops = colors.map((color: string, index: number) => {
    const start = Math.round((index / colors.length) * 100);
    const end = Math.round(((index + 1) / colors.length) * 100);
    return `${color} ${start}%, ${color} ${end}%`;
  }).join(', ');
  return `linear-gradient(180deg, ${stops})`;
}

function renderApptCode(code: string, overrideColor?: string) {
  if (typeof code === 'string' && (code.startsWith('CA') || code.startsWith('CS') || code.startsWith('IA'))) {
    const spaceDotIdx = code.indexOf(' · ');
    if (spaceDotIdx !== -1) {
      const prefix = code.slice(0, spaceDotIdx);
      const rest = code.slice(spaceDotIdx);
      const prefixColor = overrideColor || ((code.startsWith('CA') || code.startsWith('CS')) ? '#2756d6' : '#004F10');
      return (
        <>
          <span style={{ color: prefixColor, fontWeight: 700 }}>{prefix}</span>
          <span style={{ color: prefixColor }}>{rest}</span>
        </>
      );
    }
  }
  return code;
}

function renderApptSubtitle(
  chip: any,
  isInc?: boolean,
  color?: string
) {
  let host = '';
  let purp = '';

  if (typeof chip === 'string') {
    let trimmed = chip.trim();
    if (!trimmed || trimmed.toLowerCase() === 'unassigned') {
      return (
        <span
          className="font-normal text-white/90"
          style={{
            color: isInc ? 'rgba(255, 255, 255, 0.9)' : '#71717a',
            fontStyle: 'normal',
            fontWeight: 400,
          }}
        >
          Unassigned
        </span>
      );
    }
    if (trimmed.toLowerCase().endsWith(' - unassigned')) {
      const p = trimmed.slice(0, -14).trim();
      return (
        <span style={{ color }}>
          {p ? <span>{p} - </span> : null}
          <span
            className="font-normal text-white/90"
            style={{
              color: isInc ? 'rgba(255, 255, 255, 0.9)' : '#71717a',
              fontStyle: 'normal',
              fontWeight: 400,
            }}
          >
            Unassigned
          </span>
        </span>
      );
    }

    // Collapse duplicate parts joined by " - " (e.g. "Viroj, Marc - Viroj, Marc")
    const parts = trimmed.split(/\s*-\s*/);
    if (parts.length > 1 && parts.every((p) => p.toLowerCase() === parts[0].toLowerCase())) {
      trimmed = parts[0];
    }

    return <span style={{ color }}>{trimmed}</span>;
  }

  if (chip && typeof chip === 'object') {
    host = (
      chip.qmsHost ||
      chip.auditor ||
      chip.engName ||
      (chip.isInternal ? chip.auditor2 : chip.auditor1) ||
      chip.auditor1 ||
      chip.auditor2 ||
      ''
    ).trim();

    purp = (
      chip.rawPurpose ||
      chip.apptPurpose ||
      chip.purpose ||
      ''
    ).trim();

    if (purp.toLowerCase().endsWith(' - unassigned')) {
      purp = purp.slice(0, -14).trim();
    } else if (purp.toLowerCase() === 'unassigned') {
      purp = '';
    }

    // Strip trailing " - ${host}" from purpose if already present
    if (host && host.toLowerCase() !== 'unassigned') {
      const escapedHost = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      purp = purp.replace(new RegExp(`\\s*-\\s*${escapedHost}$`, 'i'), '').trim();
      // Prevent accidental duplication if fallback values match
      if (purp.toLowerCase() === host.toLowerCase()) {
        purp = '';
      }
    }
  }

  const isHostUnassigned = !host || host.toLowerCase() === 'unassigned';

  // Case 4: Both are empty / unassigned
  if (!purp && isHostUnassigned) {
    return (
      <span
        className="font-normal text-white/90"
        style={{
          color: isInc ? 'rgba(255, 255, 255, 0.9)' : '#71717a',
          fontStyle: 'normal',
          fontWeight: 400,
        }}
      >
        Unassigned
      </span>
    );
  }

  // Case 3: Purpose exists, but Host is empty / unassigned
  if (purp && isHostUnassigned) {
    return (
      <span style={{ color }}>
        <span>{purp} - </span>
        <span
          className="font-normal text-white/90"
          style={{
            color: isInc ? 'rgba(255, 255, 255, 0.9)' : '#71717a',
            fontStyle: 'normal',
            fontWeight: 400,
          }}
        >
          Unassigned
        </span>
      </span>
    );
  }

  // Case 2: Purpose is empty / null / undefined, but Host exists -> ONLY host once
  if (!purp && !isHostUnassigned) {
    return <span style={{ color }}>{host}</span>;
  }

  // Case 1: Both Purpose and Host exist -> "${purpose} - ${host}"
  return (
    <span style={{ color }}>
      {`${purp} - ${host}`}
    </span>
  );
}

function MultiSelect({ label, items, selected, onToggle }: { label: string; items: { value: string; label: string }[]; selected: string[]; onToggle: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  const selCount = selected.length;
  return (
    <div ref={ref} style={css('position:relative')}>
      <button className="tap" onClick={() => setOpen(!open)} style={css('width:100%;padding:6px 8px;border:1px solid #dde0d9;border-radius:6px;background:#fff;cursor:pointer;font-size:11px;font-family:\'Archivo\',sans-serif;font-weight:600;color:#3c423d;text-align:left;display:flex;align-items:center;justify-content:space-between')}>
        <span>{label}{selCount > 0 ? <span style={css('color:#2756d6;margin-left:3px')}>({selCount})</span> : ''}</span>
        <span style={css('font-size:8px;color:#9aa097')}>{open ? '\u25B2' : '\u25BC'}</span>
      </button>
      {open && (
        <div style={css('position:absolute;top:100%;left:0;right:0;z-index:30;margin-top:3px;background:#fff;border:1px solid #dde0d9;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.08);overflow:hidden')}>
          <div style={css('max-height:200px;overflow-y:auto;padding:4px')}>
            {items.length === 0 ? (
              <div style={css('padding:8px;text-align:center;font-size:11px;color:#8a9088;font-style:italic')}>
                No options
              </div>
            ) : (
              items.map((item) => {
                const on = selected.includes(item.value);
                return (
                  <div key={item.value} onClick={() => onToggle(item.value)} style={css('display:flex;align-items:center;gap:6px;padding:5px 6px;border-radius:4px;cursor:pointer;font-size:11px;font-family:\'Archivo\',sans-serif;color:#3c423d;background:' + (on ? '#eef2fd' : '#fff') + ';font-weight:' + (on ? '600' : '400'))}>
                    <span style={css('width:14px;height:14px;border-radius:3px;border:1px solid ' + (on ? '#2756d6' : '#cdd2c9') + ';background:' + (on ? '#2756d6' : '#fff') + ';display:flex;align-items:center;justify-content:center;font-size:9px;color:#fff;flex-shrink:0')}>{on ? '\u2713' : ''}</span>
                    {item.label}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const gridBase = css('display:inline-grid;min-width:100%');

export function Schedule({ vm }: { vm: VM }) {
  const [, setTick] = useState(0);
  const [incompleteOpen, setIncompleteOpen] = useState(false);
  const [pendingResultOpen, setPendingResultOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!incompleteOpen && !pendingResultOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIncompleteOpen(false);
        setPendingResultOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [incompleteOpen, pendingResultOpen]);

  return (
    <div style={css('flex:1;display:flex;min-height:0;overflow:hidden;position:relative')}>
      {vm.showSidebarBackdrop && (
        <div onClick={vm.closeSidebar} style={css('position:fixed;inset:0;background:rgba(20,25,30,.42);z-index:70;animation:fadeIn .15s ease')} />
      )}

      <Sidebar
        vm={vm}
        onOpenIncomplete={() => setIncompleteOpen(true)}
        onOpenPendingResult={() => setPendingResultOpen(true)}
      />

      <div style={css('flex:1;min-width:0;display:flex;flex-direction:column;min-height:0')}>
        <Toolbar vm={vm} />

        <main className="scrl" style={css('flex:1;min-width:0;overflow:auto;background:#eef0ea;position:relative')}>
          <div style={css('position:absolute;inset:0;pointer-events:none;opacity:.35;background-image:radial-gradient(circle,#bcc2b4 1px,transparent 1px);background-size:22px 22px')} />
          {vm.showWeekCalendar && <WeekCalendar vm={vm} />}
          {vm.mobilePerson && <MobilePerson vm={vm} />}
          {vm.mobileSite && <MobileSite vm={vm} />}
          {vm.mobileSiteDept && <MobileSiteDept vm={vm} />}
          {vm.monthDesktop && <MonthGrid vm={vm} />}
          {vm.monthMobile && <MonthMobile vm={vm} />}
          {vm.isYear && <YearGrid vm={vm} />}
          {vm.isSearch && <SearchView vm={vm} />}

        </main>
      </div>

      <DayDialogModal vm={vm} />

      {pendingResultOpen && (
        <div onClick={() => setPendingResultOpen(false)} style={vm.modalOverlayStyle}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pending Result"
            onClick={vm.stop}
            style={css('position:relative;background:#fff;border-radius:14px;width:100%;max-width:480px;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.18);margin:20px;overflow:hidden')}
          >
            <div style={css('padding:15px 18px;border-bottom:1px solid #eef1ea;display:flex;align-items:center;justify-content:space-between;gap:10px')}>
              <div style={css('display:flex;align-items:center;gap:8px')}>
                <div style={css('font-size:15px;font-weight:700;letter-spacing:-.2px;color:#15191e')}>Pending Result</div>
                <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;padding:2px 7px;border-radius:10px;${
                  (vm.pendingResultAppointments || []).length > 0
                    ? 'background:#fffbeb;color:#b45309;border:1px solid #fde047;'
                    : 'background:#f0f2ec;color:#5c625c;'
                }`)}>
                  {(vm.pendingResultAppointments || []).length}
                </span>
              </div>
              <HButton
                className="tap-square"
                onClick={() => setPendingResultOpen(false)}
                aria-label="Close"
                style={css('width:28px;height:28px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px')}
                hover={{ background: '#f1f3ee' }}
              >
                ✕
              </HButton>
            </div>

            <div className="scrl" style={css('overflow-y:auto;padding:14px 18px;flex:1')}>
              {(!vm.pendingResultAppointments || vm.pendingResultAppointments.length === 0) ? (
                <div style={css('font-size:13px;color:#8a9088;font-style:italic;padding:24px 0;text-align:center')}>
                  No pending audit results ✨
                </div>
              ) : (
                <div style={css('display:flex;flex-direction:column;gap:8px')}>
                  {vm.pendingResultAppointments.map((item: any) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setPendingResultOpen(false);
                        item.onClick?.();
                      }}
                      style={css('display:flex;align-items:center;gap:10px;padding:10px 12px;background:#fffbeb;border:1px solid #fde047;border-radius:8px;cursor:pointer;transition:all .15s ease')}
                      title="Click to record audit results"
                    >
                      <span style={css('width:8px;height:8px;border-radius:50%;background:#d97706;flex-shrink:0')} />
                      <div style={css('flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;line-height:1.25')}>
                        {item.creatorName && (
                          <div style={css('font-size:10.5px;font-weight:700;color:#92400e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:4px')}>
                            <span aria-hidden="true" style={css('font-size:10px;color:#b45309')}>👤</span>
                            <span>{item.creatorName}</span>
                          </div>
                        )}
                        <div style={css('font-size:12px;font-weight:700;color:#92400e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                          {renderApptCode(item.code, '#92400e')}
                        </div>
                        <div style={css("font-size:10.5px;color:#b45309;font-family:'IBM Plex Mono',monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>
                          {item.dateStr}
                        </div>
                      </div>
                      <span style={css('flex-shrink:0;align-self:center;display:flex;align-items:center')}>
                        <ClipboardCheckIcon size={15} color="#b45309" />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {incompleteOpen && (
        <div onClick={() => setIncompleteOpen(false)} style={vm.modalOverlayStyle}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Incomplete Appointments"
            onClick={vm.stop}
            style={css('position:relative;background:#fff;border-radius:14px;width:100%;max-width:480px;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.18);margin:20px;overflow:hidden')}
          >
            <div style={css('padding:15px 18px;border-bottom:1px solid #eef1ea;display:flex;align-items:center;justify-content:space-between;gap:10px')}>
              <div style={css('display:flex;align-items:center;gap:8px')}>
                <div style={css('font-size:15px;font-weight:700;letter-spacing:-.2px;color:#15191e')}>Incomplete Appointments</div>
                <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;padding:2px 7px;border-radius:10px;${
                  (vm.incompleteAppointments || []).length > 0
                    ? 'background:#fef2f2;color:#dc2626;border:1px solid #fca5a5;'
                    : 'background:#f0f2ec;color:#5c625c;'
                }`)}>
                  {(vm.incompleteAppointments || []).length}
                </span>
              </div>
              <HButton
                className="tap-square"
                onClick={() => setIncompleteOpen(false)}
                aria-label="Close"
                style={css('width:28px;height:28px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px')}
                hover={{ background: '#f1f3ee' }}
              >
                ✕
              </HButton>
            </div>

            <div className="scrl" style={css('overflow-y:auto;padding:14px 18px;flex:1')}>
              {(!vm.incompleteAppointments || vm.incompleteAppointments.length === 0) ? (
                <div style={css('font-size:13px;color:#8a9088;font-style:italic;padding:24px 0;text-align:center')}>
                  All appointments complete ✨
                </div>
              ) : (
                <div style={css('display:flex;flex-direction:column;gap:8px')}>
                  {vm.incompleteAppointments.map((item: any) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setIncompleteOpen(false);
                        item.onClick?.();
                      }}
                      style={css('display:flex;align-items:center;gap:10px;padding:10px 12px;background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;cursor:pointer;transition:all .15s ease')}
                      title="Click to edit and complete required appointment details"
                    >
                      <span style={css('width:8px;height:8px;border-radius:50%;background:#ef4444;flex-shrink:0')} />
                      <div style={css('flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;line-height:1.25')}>
                        {item.creatorName && (
                          <div style={css('font-size:10.5px;font-weight:700;color:#991b1b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:4px')}>
                            <span aria-hidden="true" style={css('font-size:10px;color:#b91c1c')}>👤</span>
                            <span>{item.creatorName}</span>
                          </div>
                        )}
                        <div style={css('font-size:12px;font-weight:700;color:#991b1b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                          {renderApptCode(item.code, '#991b1b')}
                        </div>
                        <div style={css("font-size:10.5px;color:#b91c1c;font-family:'IBM Plex Mono',monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>
                          {item.dateStr}
                        </div>
                      </div>
                      <span style={css('font-size:12px;color:#ef4444;flex-shrink:0;align-self:center')}>✏️</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {vm.showTimetable && (
        <div style={vm.modalOverlayStyle}>
          <div onClick={vm.stop} style={css('position:relative;background:#fff;border-radius:14px;width:100%;max-width:1200px;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.18);margin:20px')}>
            <div style={css('display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #e7eae3')}>
              <div style={css('display:flex;align-items:center;gap:10px')}>
                <span style={css('font-size:15px;font-weight:700;color:#23282a')}>{vm.timetableEngName}</span>
                <span style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;color:#9aa097")}>WEEKLY TIMETABLE</span>
              </div>
              <button onClick={vm.closeTimetable} style={css('width:30px;height:30px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0')}>✕</button>
            </div>
            <div className="scrl" style={css('flex:1;overflow:auto;padding:4px')}>
              {vm.isMobile ? <MobileTimetable vm={vm} /> : <TimetableGrid vm={vm} />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EyeOffIcon({ size = 15, color = '#5c625c' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function ClipboardCheckIcon({ size = 15, color = '#5c625c' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

function EyeOnIcon({ size = 15, color = '#2756d6' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function ApptCard({ chip }: { chip: any }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; code: string; onDelete: () => void } | null>(null);

  const toggleExpand = () => setIsExpanded((prev) => !prev);
  const requestDelete = () => setConfirmDelete({ id: chip.id, code: chip.code, onDelete: chip.onDelete });
  const confirmDeleteAction = () => {
    confirmDelete?.onDelete();
    setConfirmDelete(null);
  };
  const cancelDelete = () => setConfirmDelete(null);

  const cardColors = getApptCardColors(chip, Date.now(), false);
  const isInc = cardColors.priority === 'incomplete';
  const barBg = cardColors.barBg;
  const siteStrip = getSiteStripBackground(chip);
  const titleColor = cardColors.titleColor;
  const purposeColor = cardColors.purposeColor;
  const cardBorder = cardColors.cardBorder;
  const hasResults = isAuditResultCompleted(chip);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', background: barBg, border: cardBorder, borderRadius: '8px', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'stretch' }}>
        <div style={{ width: '5px', background: siteStrip, flexShrink: 0, alignSelf: 'stretch' }} />
        {/* The buttons drop to their own row when the card is too narrow for them (phones, with 44px touch targets). */}
        <div style={css('min-width:0;flex:1;padding:9px 11px;display:flex;align-items:center;justify-content:space-between;gap:8px 10px;flex-wrap:wrap')}>
          <div
            onClick={toggleExpand}
            style={{ minWidth: 0, flex: '1 1 180px', cursor: 'pointer' }}
            title="Click to expand embedded details"
          >
            <div style={css(`font-size:12.5px;font-weight:600;color:${titleColor}`)}>{renderApptCode(chip.code, cardColors.overrideCodeColor)}</div>
            <div style={css(`font-size:11px;color:${purposeColor};margin-top:2px`)}>
              {renderApptSubtitle(chip, false, purposeColor)}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, marginLeft: 'auto' }}>
            <button
              type="button"
              className="tap-square"
              aria-label="Audit Results"
              onClick={(e) => { e.stopPropagation(); chip.onResults?.(); }}
              title="Audit Results"
              style={css('width:30px;height:30px;border:1px solid ' + (hasResults ? '#b8cbf7' : '#dde0d9') + ';background:' + (hasResults ? '#f0f4fe' : '#f4f6f1') + ';border-radius:7px;cursor:pointer;display:flex;align-items:center;justify-content:center')}
            >
              <ClipboardCheckIcon size={15} color={hasResults ? '#2756d6' : '#5c625c'} />
            </button>
            <button
              type="button"
              className="tap-square"
              aria-label={isExpanded ? 'Hide details' : 'Show details'}
              aria-expanded={isExpanded}
              onClick={(e) => { e.stopPropagation(); toggleExpand(); }}
              title={isExpanded ? 'Hide embedded details' : 'Show embedded details'}
              style={css('width:30px;height:30px;border:1px solid ' + (isExpanded ? '#9bb0e8' : '#dde0d9') + ';background:' + (isExpanded ? '#eef2fd' : '#f4f6f1') + ';border-radius:7px;cursor:pointer;display:flex;align-items:center;justify-content:center')}
            >
              {isExpanded ? <EyeOnIcon size={15} color="#2756d6" /> : <EyeOffIcon size={15} color="#5c625c" />}
            </button>
            <button
              type="button"
              className="tap-square"
              aria-label="Edit appointment"
              onClick={(e) => { e.stopPropagation(); chip.onEdit(); }}
              title="Edit appointment details"
              style={css('width:30px;height:30px;border:1px solid #dde0d9;background:#f4f6f1;border-radius:7px;cursor:pointer;color:#3c423d;font-size:13px;display:flex;align-items:center;justify-content:center')}
            >
              ✏️
            </button>
            <button
              type="button"
              className="tap-square"
              aria-label="Delete appointment"
              onClick={(e) => { e.stopPropagation(); requestDelete(); }}
              title="Delete appointment"
              style={css('width:30px;height:30px;border:1px solid #fecaca;background:#fef2f2;border-radius:7px;cursor:pointer;color:#dc2626;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center')}
            >
              ✕
            </button>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div style={css('border-top:1px solid #e7eae3;background:#fafbf8;padding:12px 14px;display:flex;flex-direction:column;gap:8px')}>
          <div style={css('display:flex;align-items:center;gap:8px')}>
            <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;${
              chip.isInternal
                ? 'color:#0f9d8c;background:#eef8f3;border:1px solid #ccebe2;'
                : 'color:#2756d6;background:#eef2fd;border:1px solid #d8e2fa;'
            }`)}>
              {chip.isInternal ? 'Internal Audit' : 'Customer Audit'}
            </span>
            {isInc && (
              <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;color:${STATUS_COLOR_MAP.incomplete.color};background:${STATUS_COLOR_MAP.incomplete.bg};border:1px solid ${STATUS_COLOR_MAP.incomplete.border};`)}>
                Incomplete Data
              </span>
            )}
            {cardColors.priority === 'recently_created' && (
              <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;color:${STATUS_COLOR_MAP.new.color};background:${STATUS_COLOR_MAP.new.bg};border:1px solid ${STATUS_COLOR_MAP.new.border};`)}>
                New
              </span>
            )}
            {cardColors.priority === 'recently_updated' && (
              <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;color:#0369a1;background:${STATUS_COLOR_MAP.updated.bg};border:1px solid ${STATUS_COLOR_MAP.updated.border};`)}>
                Updated
              </span>
            )}
            {cardColors.priority === 'pending_result' && (
              <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;color:#78350f;background:${STATUS_COLOR_MAP.pending.bg};border:1px solid ${STATUS_COLOR_MAP.pending.border};`)}>
                Pending Results
              </span>
            )}
            {chip.site && (
              <span style={css('font-size:11.5px;color:#23282a;font-weight:600')}>
                Site: <span style={css('color:#15191e')}>{chip.site}</span>
              </span>
            )}
          </div>

          <div style={css('display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:#5c625c')}>
            {!chip.isInternal ? (
              <>
                {chip.customer && <div>Customer: <span style={css('color:#15191e;font-weight:600')}>{chip.customer}</span></div>}
                {chip.endCustomer && <div>End customer: <span style={css('color:#3c423d')}>{chip.endCustomer}</span></div>}
                {chip.apptPurpose && <div>Purpose: <span style={css('color:#3c423d')}>{chip.apptPurpose}</span></div>}
                {chip.targetPackage && <div>Target Package: <span style={css('color:#3c423d')}>{chip.targetPackage}</span></div>}
                {chip.customerNames && <div>Customer Name: <span style={css('color:#3c423d')}>{chip.customerNames}</span></div>}
                <div>
                  QMS Host: {chip.auditor && chip.auditor !== 'Unassigned' ? (
                    <span style={css('color:#3c423d')}>{chip.auditor}</span>
                  ) : (
                    <span style={css('color:#dc2626;font-style:normal;font-weight:500')}>Unassigned</span>
                  )}
                </div>
                {chip.department && <div>Standard: <span style={css('color:#3c423d')}>{chip.department}</span></div>}
              </>
            ) : (
              <>
                {chip.auditCategory && <div>Audit Category: <span style={css('color:#3c423d')}>{chip.auditCategory}</span></div>}
                {chip.area && <div>Area: <span style={css('color:#15191e;font-weight:600')}>{formatAreaString(chip.area)}</span></div>}
                <div>
                  QMS Host: {chip.auditor && chip.auditor !== 'Unassigned' ? (
                    <span style={css('color:#3c423d')}>{chip.auditor}</span>
                  ) : (
                    <span style={css('color:#dc2626;font-style:normal;font-weight:500')}>Unassigned</span>
                  )}
                </div>
                {chip.department && <div>Standard: <span style={css('color:#3c423d')}>{chip.department}</span></div>}
              </>
            )}
          </div>

          {(() => {
            const resObj = chip.results || {};
            const resSites = Object.keys(resObj);
            if (resSites.length > 0) {
              let rMajor = 0, rMinor = 0, rOfi = 0, rObs = 0, rFindings = 0;
              for (const s of resSites) {
                const item = resObj[s];
                if (item) {
                  rMajor += Number(item.major) || 0;
                  rMinor += Number(item.minor) || 0;
                  rOfi += Number(item.ofi) || 0;
                  rObs += Number(item.obs) || 0;
                  rFindings += Number(item.findings) || 0;
                }
              }
              if (rFindings > 0 || rMajor > 0 || rMinor > 0 || rOfi > 0 || rObs > 0) {
                return (
                  <div style={css('display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;align-items:center;background:#f8faf6;padding:5px 8px;border-radius:6px;border:1px solid #eef1ea')}>
                    <span style={css('font-size:10.5px;color:#15191e;font-weight:700')}>Results: {rFindings} Findings</span>
                    {!!rMajor && <span style={css('font-size:10px;color:#b32f2f;font-weight:600')}>Major: {rMajor}</span>}
                    {!!rMinor && <span style={css('font-size:10px;color:#c2620c;font-weight:600')}>Minor: {rMinor}</span>}
                    {!!rOfi && <span style={css('font-size:10px;color:#2563eb;font-weight:600')}>OFI: {rOfi}</span>}
                    {!!rObs && <span style={css('font-size:10px;color:#0d9488;font-weight:600')}>OBS: {rObs}</span>}
                  </div>
                );
              }
            }
            if (chip.major || chip.minor || chip.ofi || chip.request) {
              return (
                <div style={css('display:flex;gap:8px;flex-wrap:wrap;margin-top:2px')}>
                  {!!chip.major && <span style={css('font-size:10px;color:#b32f2f;font-weight:600')}>Major: {chip.major}</span>}
                  {!!chip.minor && <span style={css('font-size:10px;color:#c2620c;font-weight:600')}>Minor: {chip.minor}</span>}
                  {!!chip.ofi && <span style={css('font-size:10px;color:#5b7fd6;font-weight:600')}>OFI: {chip.ofi}</span>}
                  {!!chip.request && <span style={css('font-size:10px;color:#1f8a5b;font-weight:600')}>Request: {chip.request}</span>}
                </div>
              );
            }
            return null;
          })()}

          <EmbeddedNotes notes={chip.notes || []} onAddNote={chip.onAddNote} />
        </div>
      )}

      {confirmDelete && (
        <div
          onClick={cancelDelete}
          style={css('position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:rgba(15,20,25,0.55);animation:fadeIn .12s ease')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={css('background:#fff;border-radius:14px;padding:26px 28px 22px;width:100%;max-width:380px;box-shadow:0 12px 48px rgba(0,0,0,.22);display:flex;flex-direction:column;gap:18px;margin:20px')}
          >
            <div style={css('display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center')}>
              <div style={css('width:48px;height:48px;border-radius:50%;background:#fef2f2;border:1.5px solid #fecaca;display:flex;align-items:center;justify-content:center;font-size:20px')}>🗑️</div>
              <div style={css('font-size:15px;font-weight:700;color:#15191e')}>
                {chip.isMultiDay ? 'Delete multi-day appointment?' : 'Delete this appointment?'}
              </div>
              <div style={css('font-size:12px;color:#6a706a;line-height:1.5')}>
                <span style={css('font-weight:600;color:#23282a')}>{confirmDelete.code}</span>
                {chip.isMultiDay ? (
                  <span>
                    {' '}spans multiple days (<strong style={{ color: '#2756d6' }}>{chip.dateRangeStr}</strong>). Choose whether to delete only <strong>{chip.singleDateStr}</strong> or the whole appointment.
                  </span>
                ) : (
                  ' will be permanently removed. This action cannot be undone.'
                )}
              </div>
            </div>

            {chip.isMultiDay ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (chip.onDeleteDay) chip.onDeleteDay();
                    else confirmDeleteAction();
                    setConfirmDelete(null);
                  }}
                  style={{
                    padding: '10px 14px',
                    border: '1px solid #fca5a5',
                    background: '#fef2f2',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#b91c1c',
                    fontFamily: "'Archivo',sans-serif",
                    textAlign: 'center',
                  }}
                >
                  Delete this day only ({chip.singleDateStr})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (chip.onDeleteAll) chip.onDeleteAll();
                    else confirmDeleteAction();
                    setConfirmDelete(null);
                  }}
                  style={{
                    padding: '10px 14px',
                    border: 'none',
                    background: '#dc2626',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#fff',
                    fontFamily: "'Archivo',sans-serif",
                    textAlign: 'center',
                  }}
                >
                  Delete entire appointment ({chip.dateRangeStr})
                </button>
                <button
                  type="button"
                  onClick={cancelDelete}
                  style={{
                    padding: '8px 14px',
                    border: '1px solid #dde0d9',
                    background: '#f4f6f1',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#3c423d',
                    fontFamily: "'Archivo',sans-serif",
                    marginTop: '2px',
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div style={css('display:flex;gap:10px')}>
                <button
                  onClick={cancelDelete}
                  style={css("flex:1;padding:9px 0;border:1px solid #dde0d9;background:#f4f6f1;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600;color:#3c423d;font-family:'Archivo',sans-serif")}
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDeleteAction}
                  style={css("flex:1;padding:9px 0;border:none;background:#dc2626;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600;color:#fff;font-family:'Archivo',sans-serif")}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DayDialogModal({ vm }: { vm: VM }) {
  if (!vm.dayDialogOpen) return null;

  return (
    <div style={vm.modalOverlayStyle}>
      <div onClick={vm.stop} style={css('position:relative;background:#fff;border-radius:14px;width:100%;max-width:500px;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.18);margin:20px')}>
        <div style={css('display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #e7eae3')}>
          <div style={css('display:flex;align-items:center;gap:10px')}>
            <span style={css('font-size:15px;font-weight:700;color:#23282a')}>{vm.dayDialogInfo?.label}</span>
            <span style={css("font-family:'IBM Plex Mono',monospace;font-size:10.5px;color:#9aa097")}>{vm.dayDialogDate}</span>
          </div>
          <div style={css('display:flex;align-items:center;gap:8px')}>
            {vm.dayDialogCanCreate && <HButton
              onClick={() => vm.openCreateWithDate(vm.dayDialogDateISO)}
              title="Create New Appointment for this date"
              style={css("padding:6px 12px;border:1px solid #15191e;background:#15191e;color:#fff;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;display:flex;align-items:center;gap:4px;font-family:'Archivo',sans-serif")}
              hover={{ background: '#23282e' }}
            >
              <span style={{ fontSize: '14px', fontWeight: 700, lineHeight: 1 }}>+</span> New Appointment
            </HButton>}
            <HButton aria-label="Close" title="Close" onClick={vm.closeDayDialog} style={css('width:30px;height:30px;border:1px solid #e2e5de;background:#fff;border-radius:7px;cursor:pointer;color:#6a706a;font-size:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0')} hover={{ background: '#f1f3ee' }}>✕</HButton>
          </div>
        </div>
        <div className="scrl" style={css('flex:1;overflow:auto;padding:12px 16px')}>
          {vm.dayDialogChips.length === 0 ? (
            <div style={css('text-align:center;padding:24px 0;color:#9aa097;font-size:12px;font-style:italic')}>No appointments this day</div>
          ) : (
            <div style={css('display:flex;flex-direction:column;gap:8px')}>
              {vm.dayDialogChips.map((chip) => (
                <ApptCard key={chip.id} chip={chip} />
              ))}
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

function EmbeddedNotes({ notes, onAddNote }: { notes: any[]; onAddNote: (t: string) => void }) {
  const [text, setText] = useState('');
  const handlePost = () => {
    if (!text.trim()) return;
    onAddNote(text);
    setText('');
  };
  return (
    <div style={css('margin-top:6px;border-top:1px dashed #e2e5de;padding-top:8px')}>
      <div style={css("font-family:'IBM Plex Mono',monospace;font-size:9.5px;font-weight:600;color:#9aa097;letter-spacing:.5px;margin-bottom:6px")}>
        NOTES - {notes.length}
      </div>
      <div style={css('display:flex;flex-direction:column;gap:8px;margin-bottom:8px')}>
        {notes.map((m, i) => (
          <div key={i} style={css('display:flex;gap:7px;align-items:flex-start')}>
            <div style={m.avatarStyle}>{m.initials}</div>
            <div style={css('min-width:0;flex:1')}>
              <div style={css('display:flex;align-items:baseline;gap:6px')}>
                <span style={css('font-size:11px;font-weight:600;color:#23282a')}>{m.who}</span>
                <span style={css("font-size:9px;color:#a6aca2;font-family:'IBM Plex Mono',monospace")}>{m.ago}</span>
                <span style={css('flex:1')} />
                <span onClick={m.onDelete} style={css('font-size:10.5px;color:#bcc1b8;cursor:pointer;line-height:1')} title="Delete note">✕</span>
              </div>
              <div style={css('font-size:11px;color:#3c423d;line-height:1.3;margin-top:1px')}>{m.text}</div>
            </div>
          </div>
        ))}
        {notes.length === 0 && <div style={css('font-size:10.5px;color:#a6aca2;font-style:italic')}>No notes yet.</div>}
      </div>
      <div style={css('display:flex;gap:6px')}>
        <HInput
          value={text}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setText(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') handlePost(); }}
          placeholder="Add a note…"
          style={css("flex:1;border:1px solid #dde0d9;border-radius:6px;padding:6px 9px;font-size:11px;font-family:'Archivo',sans-serif;color:#23282a;outline:none")}
          focus={{ borderColor: '#9bb0e8' }}
        />
        <button onClick={handlePost} style={css('background:#15191e;color:#fff;border:none;border-radius:6px;padding:0 11px;font-size:11px;font-weight:600;cursor:pointer')}>Post</button>
      </div>
    </div>
  );
}

function Sidebar({ vm, onOpenIncomplete, onOpenPendingResult }: { vm: VM; onOpenIncomplete: () => void; onOpenPendingResult: () => void }) {
  const incompleteCount = (vm.incompleteAppointments || []).length;
  const pendingResultCount = (vm.pendingResultAppointments || []).length;
  return (
    <aside className="scrl" style={vm.sidebarStyle}>
      <div style={css('padding:13px 15px 12px;border-bottom:1px solid #e7eae3')}>
        <div style={css('display:flex;align-items:center;justify-content:space-between')}>
          <HButton className="tap-square" onClick={vm.prevWeek} style={css('width:26px;height:26px;border:1px solid #dde0d9;background:#fff;border-radius:6px;cursor:pointer;color:#4a504a;font-size:13px;display:flex;align-items:center;justify-content:center')} hover={{ background: '#f1f3ee' }}>‹</HButton>
          <div style={css('text-align:center;line-height:1.15')}>
            <div style={css('font-size:13px;font-weight:700;letter-spacing:-.1px')}>{vm.periodLabel}</div>
            <div style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;color:#8a9088;letter-spacing:.3px;margin-top:1px")}>{vm.periodTag}</div>
          </div>
          <HButton className="tap-square" onClick={vm.nextWeek} style={css('width:26px;height:26px;border:1px solid #dde0d9;background:#fff;border-radius:6px;cursor:pointer;color:#4a504a;font-size:13px;display:flex;align-items:center;justify-content:center')} hover={{ background: '#f1f3ee' }}>›</HButton>
        </div>
      </div>

      <div style={css('padding:13px 15px 12px;border-bottom:1px solid #e7eae3')}>
        <div style={css('display:flex;align-items:center;justify-content:space-between;margin-bottom:9px')}>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#9aa097;letter-spacing:.6px")}>FILTERS</div>
          <button
            type="button"
            onClick={vm.clearFilters}
            disabled={!vm.hasFilters}
            title="Clear all active filters"
            style={css(
              "font-size:10.5px;font-family:'Archivo',sans-serif;font-weight:600;padding:2px 8px;border-radius:5px;transition:all .15s ease;" +
              (vm.hasFilters
                ? 'color:#2756d6;background:#eef2fd;border:1px solid #c7d6fa;cursor:pointer;'
                : 'color:#9aa097;background:#f6f7f4;border:1px solid #e4e7e0;cursor:default;opacity:.75;')
            )}
          >
            Clear all
          </button>
        </div>
        <div style={css('display:flex;flex-direction:column;gap:6px')}>
          <MultiSelect label="Audit Type" items={vm.apptTypeOptions} selected={vm.filterApptType} onToggle={vm.toggleFilterApptType} />
          <MultiSelect label="QMS Host" items={vm.employeeOptions.filter((o) => o.value).map((o) => ({ value: o.value, label: o.label }))} selected={vm.filterEmp} onToggle={vm.toggleFilterEmp} />
          <MultiSelect label="Standard" items={vm.standardFilterOptions.map((o) => ({ value: o, label: o }))} selected={vm.filterAuditTopic} onToggle={vm.toggleFilterAuditTopic} />
          <MultiSelect label="Site" items={vm.siteOptions.filter((o) => o.value).map((o) => ({ value: o.value, label: o.label }))} selected={vm.filterSite} onToggle={vm.toggleFilterSite} />
          {!vm.isFilterIA && (
            <MultiSelect label="Customer" items={vm.companyNames.map((o) => ({ value: o, label: o }))} selected={vm.filterCompany} onToggle={vm.toggleFilterCompany} />
          )}
          {!vm.isFilterIA && (
            <MultiSelect label="Purpose" items={vm.auditTypes.map((o) => ({ value: o, label: o }))} selected={vm.filterAuditType} onToggle={vm.toggleFilterAuditType} />
          )}
          {!vm.isFilterIA && (
            <MultiSelect label="Target Package" items={(vm.targetPackageFilterOptions || []).map((o: string) => ({ value: o, label: o }))} selected={vm.filterTargetPackage} onToggle={vm.toggleFilterTargetPackage} />
          )}
          {!vm.isFilterIA && (
            <MultiSelect label="Customer Name" items={(vm.customerNameFilterOptions || []).map((o: string) => ({ value: o, label: o }))} selected={vm.filterCustomerName} onToggle={vm.toggleFilterCustomerName} />
          )}
          {!vm.isFilterCS && (
            <MultiSelect label="Audit Category" items={(vm.auditCategoryFilterOptions || []).map((o: string) => ({ value: o, label: o }))} selected={vm.filterAuditCategory} onToggle={vm.toggleFilterAuditCategory} />
          )}
        </div>
      </div>

      <div style={css('padding:11px 15px;border-bottom:1px solid #e7eae3;display:flex;flex-direction:column;gap:7px')}>
        <button
          type="button"
          className="tap"
          onClick={onOpenIncomplete}
          title="View incomplete appointments"
          style={css(
            `width:100%;display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:8px;cursor:pointer;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;letter-spacing:.5px;transition:all .15s ease;` +
            (incompleteCount > 0
              ? 'background:#fef2f2;color:#dc2626;border:1px solid #fca5a5;'
              : 'background:#f6f7f4;color:#5c625c;border:1px solid #e4e7e0;')
          )}
        >
          <span>INCOMPLETE APPOINTMENTS</span>
          <span style={css(
            `font-size:10px;font-weight:700;padding:1px 7px;border-radius:10px;` +
            (incompleteCount > 0
              ? 'background:#dc2626;color:#fff;'
              : 'background:#e4e7e0;color:#5c625c;')
          )}>
            {incompleteCount}
          </span>
        </button>

        <button
          type="button"
          className="tap"
          onClick={onOpenPendingResult}
          title="View appointments pending audit results"
          style={css(
            `width:100%;display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:8px;cursor:pointer;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;letter-spacing:.5px;transition:all .15s ease;` +
            (pendingResultCount > 0
              ? 'background:#fffbeb;color:#b45309;border:1px solid #fde047;'
              : 'background:#f6f7f4;color:#5c625c;border:1px solid #e4e7e0;')
          )}
        >
          <span>PENDING RESULT</span>
          <span style={css(
            `font-size:10px;font-weight:700;padding:1px 7px;border-radius:10px;` +
            (pendingResultCount > 0
              ? 'background:#d97706;color:#fff;'
              : 'background:#e4e7e0;color:#5c625c;')
          )}>
            {pendingResultCount}
          </span>
        </button>
      </div>

      <div style={css('padding:13px 12px 14px;border-bottom:1px solid #e7eae3;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:10px')}>
        <div>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:600;color:#9aa097;letter-spacing:.45px;margin-bottom:8px")}>STATUS COLOR</div>
          <div style={css('display:flex;flex-direction:column;gap:7px')}>
            {STATUS_COLOR_LIST.map((sc) => (
              <div key={sc.key} style={css('display:flex;align-items:center;gap:6px')}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', flexShrink: 0, background: sc.color }} />
                <span style={css('font-size:10.5px;color:#3c423d;line-height:1.25')}>{sc.label}</span>
              </div>
            ))}
          </div>
          {/* Card title colour: a Customer Audit stays red until it is confirmed (see getApptCardColors). */}
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:600;color:#9aa097;letter-spacing:.45px;margin:12px 0 8px")}>TEXT COLOR</div>
          <div style={css('display:flex;flex-direction:column;gap:7px')}>
            {([['#15191e', 'Confirmed'], ['#dc2626', 'Tentative']] as const).map(([color, label]) => (
              <div key={label} style={css('display:flex;align-items:center;gap:6px')}>
                <span aria-hidden="true" style={css(`width:10px;flex-shrink:0;text-align:center;font-size:11px;font-weight:700;line-height:1;color:${color}`)}>A</span>
                <span style={css(`font-size:10.5px;line-height:1.25;font-weight:600;color:${color}`)}>{label}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:600;color:#9aa097;letter-spacing:.35px;margin-bottom:8px")}>SITE COLOR CODE</div>
          <div style={css('display:flex;flex-direction:column;gap:7px')}>
            {vm.siteColorList.map((s) => (
              <div key={s.site} style={css('display:flex;align-items:center;gap:6px')}>
                <span style={css('width:10px;height:10px;border-radius:3px;flex-shrink:0;background:' + s.color)} />
                <span style={css('font-size:10.5px;color:#3c423d;line-height:1.25')}>{s.site}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}

function TimetableGrid({ vm }: { vm: VM }) {
  return (
    <div style={{ ...gridBase, gridTemplateColumns: vm.timetableGridCols }}>
      <div style={css('position:sticky;top:0;left:0;z-index:4;background:#f3f5ef;border-bottom:1px solid #d8dcd4;border-right:1px solid #e2e5de;padding:10px 14px')}>
        <span style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#9aa097;letter-spacing:.5px")}>TIME</span>
      </div>
      <DayHeaders vm={vm} />
      {vm.timetableRows.map((r) => (
        <Fragment key={r.slotId}>
          <div style={css('border-bottom:1px solid #e2e5de;border-right:1px solid #e2e5de;padding:12px 14px;background:#fff;position:sticky;left:0;z-index:2')}>
            <span style={css('font-size:11.5px;font-weight:700;color:#23282a')}>{r.label}</span>
          </div>
          {r.cells.map((cell, ci) => (
            <div key={ci} style={cell.style}>
              {cell.chips.map((chip) => {
                return (
                  <div key={chip.aid} onClick={chip.onClick} style={chip.style}>
                    <div style={css('display:flex;align-items:center;gap:6px')}>
                      <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:600;color:#15191e`)}>{renderApptCode(chip.code)}</span>
                      <span style={css('flex:1')} />
                    </div>
                    <div style={css(`font-size:10.5px;color:#5c625c;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis`)}>
                      {renderApptSubtitle(chip, false, '#5c625c')}
                    </div>
                  </div>
                );
              })}
              {cell.empty && <div style={css('font-size:10.5px;color:#bcc1b8;text-align:center;padding:8px 0')}>-</div>}
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}

function MobileTimetable({ vm }: { vm: VM }) {
  return (
    <div style={css('padding:4px 0;display:flex;flex-direction:column;gap:10px')}>
      <div style={css('display:flex;flex-direction:column;gap:8px')}>
        {vm.mobileTimetableRows.map((r) => (
          <div key={r.slotId}>
            <div style={css('font-size:11px;font-weight:700;color:#9aa097;margin-bottom:5px;padding-left:2px')}>{r.label}</div>
            <div style={css('display:flex;flex-direction:column;gap:6px')}>
              {r.cell.chips.map((chip) => {
                return (
                  <div key={chip.aid} onClick={chip.onClick} style={chip.style}>
                    <div style={css('display:flex;align-items:center;gap:6px')}>
                      <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:11.5px;font-weight:600;color:#15191e`)}>{renderApptCode(chip.code)}</span>
                      <span style={css('flex:1')} />
                    </div>
                    <div style={css(`font-size:10.5px;color:#5c625c;margin-top:2px`)}>
                      {renderApptSubtitle(chip, false, '#5c625c')}
                    </div>
                  </div>
                );
              })}
              {r.cell.empty && <div style={css('font-size:11px;color:#a6aca2;text-align:center;padding:8px 0;font-style:italic')}>No appointments</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SearchRowItem({ dateLabel, chip, isLast }: { dateLabel: string; chip: any; isLast: boolean }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; code: string; onDelete: () => void } | null>(null);

  const toggleExpand = () => setIsExpanded((prev) => !prev);
  const requestDelete = () => setConfirmDelete({ id: chip.id, code: chip.code, onDelete: chip.onDelete });
  const confirmDeleteAction = () => {
    confirmDelete?.onDelete();
    setConfirmDelete(null);
  };
  const cancelDelete = () => setConfirmDelete(null);

  const cardColors = getApptCardColors(chip, Date.now(), false);
  const isInc = cardColors.priority === 'incomplete';
  const siteStrip = getSiteStripBackground(chip);
  const rowBg = cardColors.barBg;
  const hasResults = isAuditResultCompleted(chip);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', borderBottom: isLast ? 'none' : '1px solid #e8ebe4', background: rowBg }}>
      <div style={{ display: 'flex', alignItems: 'stretch', minHeight: '52px' }}>
        {/* Left-Aligned Date Column */}
        <div style={{
          width: '125px',
          minWidth: '105px',
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          background: rowBg,
          borderRight: '1px solid #e8ebe4',
          flexShrink: 0,
        }}>
          <span style={{
            fontFamily: "'IBM Plex Mono',monospace",
            fontSize: '12px',
            fontWeight: 700,
            color: '#15191e',
            letterSpacing: '0.2px',
          }}>
            {dateLabel}
          </span>
        </div>

        {/* Site color accent strip */}
        <div style={{ width: '5px', background: siteStrip, flexShrink: 0, alignSelf: 'stretch' }} />

        {/* Main Appointment Content Strip */}
        <div style={{ flex: 1, minWidth: 0, padding: '9px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div onClick={toggleExpand} style={{ minWidth: 0, flex: 1, cursor: 'pointer' }} title="Click to expand embedded details">
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
              <div style={css(`font-size:12.5px;font-weight:600;color:${cardColors.titleColor}`)}>
                {renderApptCode(chip.code, cardColors.overrideCodeColor)}
              </div>
              {isInc && (
                <span style={{ fontSize: '10px', fontWeight: 700, color: '#dc2626', background: '#FFFFFF', border: '1px solid #fee2e2', padding: '1px 5px', borderRadius: '4px', textTransform: 'uppercase', lineHeight: 1 }}>
                  Incomplete
                </span>
              )}
            </div>
            <div style={css(`font-size:11px;color:${cardColors.purposeColor};margin-top:2px`)}>
              {renderApptSubtitle(chip, false, cardColors.purposeColor)}
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); chip.onResults?.(); }}
              title="Audit Results"
              style={css('width:30px;height:30px;border:1px solid ' + (hasResults ? '#b8cbf7' : '#dde0d9') + ';background:' + (hasResults ? '#f0f4fe' : '#f4f6f1') + ';border-radius:7px;cursor:pointer;display:flex;align-items:center;justify-content:center')}
            >
              <ClipboardCheckIcon size={15} color={hasResults ? '#2756d6' : '#5c625c'} />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); toggleExpand(); }}
              title={isExpanded ? 'Hide embedded details' : 'Show embedded details'}
              style={css('width:30px;height:30px;border:1px solid ' + (isExpanded ? '#9bb0e8' : '#dde0d9') + ';background:' + (isExpanded ? '#eef2fd' : '#f4f6f1') + ';border-radius:7px;cursor:pointer;display:flex;align-items:center;justify-content:center')}
            >
              {isExpanded ? <EyeOnIcon size={15} color="#2756d6" /> : <EyeOffIcon size={15} color="#5c625c" />}
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); chip.onEdit(); }}
              title="Edit appointment details"
              style={css('width:30px;height:30px;border:1px solid #dde0d9;background:#f4f6f1;border-radius:7px;cursor:pointer;color:#3c423d;font-size:13px;display:flex;align-items:center;justify-content:center')}
            >
              ✏️
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); requestDelete(); }}
              title="Delete appointment"
              style={css('width:30px;height:30px;border:1px solid #fecaca;background:#fef2f2;border-radius:7px;cursor:pointer;color:#dc2626;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center')}
            >
              ✕
            </button>
          </div>
        </div>
      </div>

      {/* Embedded Details Panel */}
      {isExpanded && (
        <div style={css('border-top:1px solid #e7eae3;background:#fafbf8;padding:12px 14px 12px 143px;display:flex;flex-direction:column;gap:8px')}>
          <div style={css('display:flex;align-items:center;gap:8px')}>
            <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;${
              chip.isInternal
                ? 'color:#0f9d8c;background:#eef8f3;border:1px solid #ccebe2;'
                : 'color:#2756d6;background:#eef2fd;border:1px solid #d8e2fa;'
            }`)}>
              {chip.isInternal ? 'Internal Audit' : 'Customer Audit'}
            </span>
            {chip.site && (
              <span style={css('font-size:11.5px;color:#23282a;font-weight:600')}>
                Site: <span style={css('color:#15191e')}>{chip.site}</span>
              </span>
            )}
          </div>

          <div style={css('display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:#5c625c')}>
            {!chip.isInternal ? (
              <>
                {chip.customer && <div>Customer: <span style={css('color:#15191e;font-weight:600')}>{chip.customer}</span></div>}
                {chip.endCustomer && <div>End customer: <span style={css('color:#3c423d')}>{chip.endCustomer}</span></div>}
                {chip.apptPurpose && <div>Purpose: <span style={css('color:#3c423d')}>{chip.apptPurpose}</span></div>}
                {chip.targetPackage && <div>Target Package: <span style={css('color:#3c423d')}>{chip.targetPackage}</span></div>}
                {chip.customerNames && <div>Customer Name: <span style={css('color:#3c423d')}>{chip.customerNames}</span></div>}
                <div>
                  QMS Host: {chip.auditor && chip.auditor !== 'Unassigned' ? (
                    <span style={css('color:#3c423d')}>{chip.auditor}</span>
                  ) : (
                    <span style={css('color:#dc2626;font-style:normal;font-weight:500')}>Unassigned</span>
                  )}
                </div>
                {chip.department && <div>Standard: <span style={css('color:#3c423d')}>{chip.department}</span></div>}
              </>
            ) : (
              <>
                {chip.auditCategory && <div>Audit Category: <span style={css('color:#3c423d')}>{chip.auditCategory}</span></div>}
                {chip.area && <div>Area: <span style={css('color:#15191e;font-weight:600')}>{formatAreaString(chip.area)}</span></div>}
                <div>
                  QMS Host: {chip.auditor && chip.auditor !== 'Unassigned' ? (
                    <span style={css('color:#3c423d')}>{chip.auditor}</span>
                  ) : (
                    <span style={css('color:#dc2626;font-style:normal;font-weight:500')}>Unassigned</span>
                  )}
                </div>
                {chip.department && <div>Standard: <span style={css('color:#3c423d')}>{chip.department}</span></div>}
              </>
            )}
          </div>

          {(() => {
            const resObj = chip.results || {};
            const resSites = Object.keys(resObj);
            if (resSites.length > 0) {
              let rMajor = 0, rMinor = 0, rOfi = 0, rObs = 0, rFindings = 0;
              for (const s of resSites) {
                const item = resObj[s];
                if (item) {
                  rMajor += Number(item.major) || 0;
                  rMinor += Number(item.minor) || 0;
                  rOfi += Number(item.ofi) || 0;
                  rObs += Number(item.obs) || 0;
                  rFindings += Number(item.findings) || 0;
                }
              }
              if (rFindings > 0 || rMajor > 0 || rMinor > 0 || rOfi > 0 || rObs > 0) {
                return (
                  <div style={css('display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;align-items:center;background:#f8faf6;padding:5px 8px;border-radius:6px;border:1px solid #eef1ea')}>
                    <span style={css('font-size:10.5px;color:#15191e;font-weight:700')}>Results: {rFindings} Findings</span>
                    {!!rMajor && <span style={css('font-size:10px;color:#b32f2f;font-weight:600')}>Major: {rMajor}</span>}
                    {!!rMinor && <span style={css('font-size:10px;color:#c2620c;font-weight:600')}>Minor: {rMinor}</span>}
                    {!!rOfi && <span style={css('font-size:10px;color:#2563eb;font-weight:600')}>OFI: {rOfi}</span>}
                    {!!rObs && <span style={css('font-size:10px;color:#0d9488;font-weight:600')}>OBS: {rObs}</span>}
                  </div>
                );
              }
            }
            if (chip.major || chip.minor || chip.ofi || chip.request) {
              return (
                <div style={css('display:flex;gap:8px;flex-wrap:wrap;margin-top:2px')}>
                  {!!chip.major && <span style={css('font-size:10px;color:#b32f2f;font-weight:600')}>Major: {chip.major}</span>}
                  {!!chip.minor && <span style={css('font-size:10px;color:#c2620c;font-weight:600')}>Minor: {chip.minor}</span>}
                  {!!chip.ofi && <span style={css('font-size:10px;color:#5b7fd6;font-weight:600')}>OFI: {chip.ofi}</span>}
                  {!!chip.request && <span style={css('font-size:10px;color:#1f8a5b;font-weight:600')}>Request: {chip.request}</span>}
                </div>
              );
            }
            return null;
          })()}

          <EmbeddedNotes notes={chip.notes || []} onAddNote={chip.onAddNote} />
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(15,20,25,0.45)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#fff',
              border: '1px solid #dde0d9',
              borderRadius: '14px',
              padding: '24px',
              maxWidth: '380px',
              width: '100%',
              boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#dc2626', fontSize: '15px', fontWeight: 700 }}>
              <span>⚠️ {chip.isMultiDay ? 'Delete Multi-Day Appointment?' : 'Delete Appointment?'}</span>
            </div>
            <div style={{ fontSize: '13px', color: '#3c423d', lineHeight: '1.4' }}>
              Are you sure you want to delete <strong style={{ color: '#15191e' }}>{confirmDelete.code}</strong>?
              {chip.isMultiDay ? (
                <span>
                  {' '}This appointment spans multiple days (<strong style={{ color: '#2756d6' }}>{chip.dateRangeStr}</strong>). Choose whether to delete only <strong>{chip.singleDateStr}</strong> or the full appointment.
                </span>
              ) : (
                ' This action cannot be undone.'
              )}
            </div>

            {chip.isMultiDay ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (chip.onDeleteDay) chip.onDeleteDay();
                    else confirmDeleteAction();
                    setConfirmDelete(null);
                  }}
                  style={{
                    padding: '9px 14px',
                    border: '1px solid #fca5a5',
                    background: '#fef2f2',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#b91c1c',
                    fontFamily: "'Archivo',sans-serif",
                    textAlign: 'center',
                  }}
                >
                  Delete this day only ({chip.singleDateStr})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (chip.onDeleteAll) chip.onDeleteAll();
                    else confirmDeleteAction();
                    setConfirmDelete(null);
                  }}
                  style={{
                    padding: '9px 14px',
                    border: 'none',
                    background: '#dc2626',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#fff',
                    fontFamily: "'Archivo',sans-serif",
                    textAlign: 'center',
                  }}
                >
                  Delete entire appointment ({chip.dateRangeStr})
                </button>
                <button
                  type="button"
                  onClick={cancelDelete}
                  style={{
                    padding: '8px 14px',
                    border: '1px solid #dde0d9',
                    background: '#f4f6f1',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#3c423d',
                    fontFamily: "'Archivo',sans-serif",
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={cancelDelete}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '7px',
                    border: '1px solid #dde0d9',
                    background: '#f4f6f1',
                    color: '#3c423d',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteAction}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '7px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MaskedDateInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const parts = (value || '').split('/');
  const initialDD = parts[0] || '';
  const initialMM = parts[1] || '';
  const initialYYYY = parts[2] || '';

  const [dd, setDd] = useState(initialDD);
  const [mm, setMm] = useState(initialMM);
  const [yyyy, setYyyy] = useState(initialYYYY);

  const ddRef = useRef<HTMLInputElement>(null);
  const mmRef = useRef<HTMLInputElement>(null);
  const yyyyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const p = (value || '').split('/');
    setDd(p[0] || '');
    setMm(p[1] || '');
    setYyyy(p[2] || '');
  }, [value]);

  const updateAll = (nextDd: string, nextMm: string, nextYyyy: string) => {
    setDd(nextDd);
    setMm(nextMm);
    setYyyy(nextYyyy);
    if (!nextDd && !nextMm && !nextYyyy) {
      onChange('');
    } else {
      onChange(`${nextDd}/${nextMm}/${nextYyyy}`);
    }
  };

  const handleDdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
    updateAll(digits, mm, yyyy);
    if (digits.length === 2) {
      mmRef.current?.focus();
    }
  };

  const handleMmChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
    updateAll(dd, digits, yyyy);
    if (digits.length === 2) {
      yyyyRef.current?.focus();
    }
  };

  const handleYyyyChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
    updateAll(dd, mm, digits);
  };

  const handleMmKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !mm) {
      ddRef.current?.focus();
    }
  };

  const handleYyyyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !yyyy) {
      mmRef.current?.focus();
    }
  };

  const handleBoxClick = () => {
    if (!dd) {
      ddRef.current?.focus();
    } else if (!mm) {
      mmRef.current?.focus();
    } else if (!yyyy) {
      yyyyRef.current?.focus();
    } else {
      ddRef.current?.focus();
    }
  };

  return (
    <div
      onClick={handleBoxClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        padding: '6px 10px',
        border: '1px solid #dde0d9',
        background: '#fff',
        borderRadius: '6px',
        fontFamily: "'IBM Plex Mono',monospace",
        fontSize: '12.5px',
        color: '#15191e',
        cursor: 'text',
      }}
    >
      <input
        ref={ddRef}
        type="text"
        placeholder="DD"
        value={dd}
        onChange={handleDdChange}
        style={{ width: '24px', border: 'none', outline: 'none', background: 'transparent', textAlign: 'center', fontSize: '12.5px', fontFamily: "'IBM Plex Mono',monospace", padding: 0 }}
      />
      <span style={{ color: '#a6aca2', margin: '0 2px' }}>/</span>
      <input
        ref={mmRef}
        type="text"
        placeholder="MM"
        value={mm}
        onChange={handleMmChange}
        onKeyDown={handleMmKeyDown}
        style={{ width: '26px', border: 'none', outline: 'none', background: 'transparent', textAlign: 'center', fontSize: '12.5px', fontFamily: "'IBM Plex Mono',monospace", padding: 0 }}
      />
      <span style={{ color: '#a6aca2', margin: '0 2px' }}>/</span>
      <input
        ref={yyyyRef}
        type="text"
        placeholder="YYYY"
        value={yyyy}
        onChange={handleYyyyChange}
        onKeyDown={handleYyyyKeyDown}
        style={{ width: '44px', border: 'none', outline: 'none', background: 'transparent', textAlign: 'center', fontSize: '12.5px', fontFamily: "'IBM Plex Mono',monospace", padding: 0 }}
      />
    </div>
  );
}

function DurationDropdown({ vm }: { vm: VM }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasRange = Boolean(vm.searchDateFrom || vm.searchDateTo);
  let label = 'Duration';
  if (vm.searchDateFrom && vm.searchDateTo) {
    label = `Duration: ${vm.searchDateFrom} - ${vm.searchDateTo}`;
  } else if (vm.searchDateFrom) {
    label = `Duration: From ${vm.searchDateFrom}`;
  } else if (vm.searchDateTo) {
    label = `Duration: To ${vm.searchDateTo}`;
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '5px 11px',
          background: hasRange ? '#eef2fd' : '#fff',
          border: '1px solid ' + (hasRange ? '#9bb0e8' : '#dde0d9'),
          borderRadius: '7px',
          cursor: 'pointer',
          fontSize: '12px',
          fontFamily: "'Archivo',sans-serif",
          color: hasRange ? '#2756d6' : '#3c423d',
          fontWeight: 600,
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
        }}
      >
        <span>📅</span>
        <span>{label}</span>
        <span style={{ fontSize: '9px', color: hasRange ? '#2756d6' : '#8a9088', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>▼</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '4px',
            background: '#fff',
            border: '1px solid #dde0d9',
            borderRadius: '10px',
            boxShadow: '0 10px 28px rgba(0,0,0,0.14)',
            zIndex: 100,
            width: '220px',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#15191e', letterSpacing: '0.4px', textTransform: 'uppercase', fontFamily: "'IBM Plex Mono',monospace" }}>
            Date Duration Range
          </div>

          {/* First row: From date input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={{ fontSize: '11.5px', fontWeight: 600, color: '#3c423d' }}>From</label>
            <MaskedDateInput
              value={vm.searchDateFrom}
              onChange={(val) => vm.setSearchDateRange(val, vm.searchDateTo)}
            />
          </div>

          {/* Second row: To date input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={{ fontSize: '11.5px', fontWeight: 600, color: '#3c423d' }}>To</label>
            <MaskedDateInput
              value={vm.searchDateTo}
              onChange={(val) => vm.setSearchDateRange(vm.searchDateFrom, val)}
            />
          </div>

          {hasRange && (
            <button
              type="button"
              onClick={() => vm.setSearchDateRange('', '')}
              style={{
                marginTop: '2px',
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid #fecaca',
                background: '#fef2f2',
                color: '#dc2626',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              Clear Range
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SearchSortDropdown({ vm }: { vm: VM }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentSort = vm.searchSort || 'oldest';
  const label = currentSort === 'newest' ? 'Sorted: Newest → Oldest' : 'Sorted: Oldest → Newest';

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '5px 11px',
          background: '#fff',
          border: '1px solid #dde0d9',
          borderRadius: '7px',
          cursor: 'pointer',
          fontSize: '12px',
          fontFamily: "'Archivo',sans-serif",
          color: '#3c423d',
          fontWeight: 600,
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
        }}
      >
        <span>{label}</span>
        <span style={{ fontSize: '9px', color: '#8a9088', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>▼</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '4px',
            background: '#fff',
            border: '1px solid #dde0d9',
            borderRadius: '8px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            zIndex: 100,
            minWidth: '170px',
            padding: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          <button
            type="button"
            onClick={() => {
              vm.setSearchSort('oldest');
              setOpen(false);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '6px',
              border: 'none',
              background: currentSort === 'oldest' ? '#eef2fd' : 'transparent',
              color: currentSort === 'oldest' ? '#2756d6' : '#23282a',
              fontSize: '12px',
              fontFamily: "'Archivo',sans-serif",
              fontWeight: currentSort === 'oldest' ? 700 : 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              textAlign: 'left',
            }}
          >
            <span>Oldest (Default)</span>
            {currentSort === 'oldest' && <span style={{ color: '#2756d6', fontWeight: 700 }}>✓</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              vm.setSearchSort('newest');
              setOpen(false);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '6px',
              border: 'none',
              background: currentSort === 'newest' ? '#eef2fd' : 'transparent',
              color: currentSort === 'newest' ? '#2756d6' : '#23282a',
              fontSize: '12px',
              fontFamily: "'Archivo',sans-serif",
              fontWeight: currentSort === 'newest' ? 700 : 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              textAlign: 'left',
            }}
          >
            <span>Newest</span>
            {currentSort === 'newest' && <span style={{ color: '#2756d6', fontWeight: 700 }}>✓</span>}
          </button>
        </div>
      )}
    </div>
  );
}

function SearchView({ vm }: { vm: VM }) {
  const totalResults = vm.searchResults.reduce((n: number, g: any) => n + g.items.length, 0);

  const allItems = useMemo(() => {
    const list: { dateLabel: string; dateISO: string; item: any }[] = [];
    for (const group of vm.searchResults) {
      for (const item of group.items) {
        list.push({ dateLabel: group.dateLabel, dateISO: group.dateISO, item });
      }
    }
    return list;
  }, [vm.searchResults]);

  return (
    <div style={css('padding:20px;max-width:980px;margin:0 auto;display:flex;flex-direction:column;gap:16px')}>
      {/* Header bar */}
      <div style={css('display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px')}>
        <div style={css('display:flex;align-items:center;gap:10px')}>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#2756d6;letter-spacing:.6px")}>ALL APPOINTMENTS · SEARCH</div>
          <div style={css('display:flex;align-items:center;gap:5px;padding:3px 8px;background:#f0f4fa;border:1px solid #d4def0;border-radius:6px')}>
            <span style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#3a6bc4")}>{totalResults}</span>
            <span style={css('font-size:9.5px;color:#6a7da8')}>results</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <DurationDropdown vm={vm} />
          <SearchSortDropdown vm={vm} />
        </div>
      </div>

      {allItems.length === 0 ? (
        <div style={css('display:flex;flex-direction:column;align-items:center;justify-content:center;padding:60px 20px;background:#fff;border:1px solid #e4e7e0;border-radius:14px;gap:10px')}>
          <div style={css('font-size:32px')}>🔍</div>
          <div style={css('font-size:15px;font-weight:700;color:#3c423d')}>
            {vm.searchQuery ? 'No results found' : 'No appointments match active filters'}
          </div>
          <div style={css('font-size:12.5px;color:#8a9088;text-align:center;max-width:300px;line-height:1.5')}>
            {vm.searchQuery ? `No appointments match "${vm.searchQuery}"` : 'Try adjusting the sidebar filters or clear them.'}
          </div>
        </div>
      ) : (
        /* Compact Bordered List Container */
        <div style={{ display: 'flex', flexDirection: 'column', background: '#fff', border: '1px solid #dde0d9', borderRadius: '10px', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          {allItems.map((entry, index) => (
            <SearchRowItem
              key={entry.item.id + '-' + index}
              dateLabel={entry.dateLabel}
              chip={entry.item}
              isLast={index === allItems.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}


function Toolbar({ vm }: { vm: VM }) {
  return (
    <div style={vm.toolbarStyle}>
      {vm.isMobile && (
        <button className="tap-square" onClick={vm.toggleSidebar} style={css('width:34px;height:34px;border:1px solid #dde0d9;background:#fff;border-radius:8px;cursor:pointer;color:#3c423d;font-size:15px;display:flex;align-items:center;justify-content:center;flex-shrink:0')}>☰</button>
      )}
      <div style={css('display:flex;background:#f1f3ee;border:1px solid #e0e3dc;border-radius:8px;padding:2px;gap:2px')}>
        <button className="tap" onClick={vm.setWeekScale} style={vm.weekScaleStyle}>Week</button>
        <button className="tap" onClick={vm.setMonthScale} style={vm.monthScaleStyle}>Month</button>
        <button className="tap" onClick={vm.setYearScale} style={vm.yearScaleStyle}>Year</button>
      </div>
      <div style={css('flex:1')} />
      {vm.showStats && (
        <div style={css('display:flex;align-items:center;gap:7px')}>
          <div style={css('display:flex;align-items:center;gap:6px;padding:5px 10px;background:#f6f7f4;border:1px solid #e4e7e0;border-radius:8px')}>
            <span style={css("font-family:'IBM Plex Mono',monospace;font-size:13.5px;font-weight:600")}>{vm.stats.assignments}</span><span style={css('font-size:10.5px;color:#7a8079')}>appointments</span>
          </div>
          <div style={css('display:flex;align-items:center;gap:6px;padding:5px 10px;background:#f0f4fa;border:1px solid #d4def0;border-radius:8px')}>
            <span style={css("font-family:'IBM Plex Mono',monospace;font-size:13.5px;font-weight:600;color:#3a6bc4")}>
              {vm.isYear ? vm.stats.yearCustomers : vm.isMonth ? vm.stats.monthCustomers : vm.stats.weekCustomers}
            </span>
            <span style={css('font-size:10.5px;color:#6a7da8')}>
              {vm.isYear ? 'customers this year' : vm.isMonth ? 'customers this month' : 'customers this week'}
            </span>
          </div>
          <div style={css('display:flex;align-items:center;gap:6px;padding:5px 10px;background:#eef3ea;border:1px solid #c7d8bf;border-radius:8px')}>
            <span style={css("font-family:'IBM Plex Mono',monospace;font-size:13.5px;font-weight:600;color:#3d7840")}>
              {vm.isYear ? vm.stats.yearInternals : vm.isMonth ? vm.stats.monthInternals : vm.stats.weekInternals}
            </span>
            <span style={css('font-size:10.5px;color:#477349')}>
              {vm.isYear ? 'internals this year' : vm.isMonth ? 'internals this month' : 'internals this week'}
            </span>
          </div>
        </div>
      )}
      <HButton aria-label="New appointment" className="tap" onClick={vm.openCreate} style={css("background:#15191e;color:#fff;border:none;border-radius:8px;padding:8px 13px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:'Archivo',sans-serif;display:flex;align-items:center;gap:6px;flex-shrink:0")} hover={{ background: '#23282e' }}>
        <span style={css('font-size:14px;line-height:1')}>＋</span>{vm.isMobile ? 'New' : 'New appointment'}
      </HButton>
      {vm.isMobile && <PhonePeriodBar vm={vm} />}
      {vm.showDayStrip && (
        <div style={css('width:100%;display:flex;gap:5px')}>
          {vm.daySel.map((d, i) => (
            <button className="tap" key={i} onClick={d.onClick} style={d.style} aria-current={d.isToday ? 'date' : undefined}>
              <div style={d.labelStyle}>{d.label}</div>
              <div style={d.dateStyle}>{d.date}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function WeekCalendar({ vm }: { vm: VM }) {
  return (
    <div style={css('display:grid;grid-template-columns:repeat(5,minmax(120px,1fr));gap:0;min-width:100%;background:#fff;border-top:1px solid #e6e9e2')}>
      {vm.days.map((d: any, i: number) => {
        const holiday = d.holiday;
        const holStyle = holiday ? getHolidayStyle(holiday) : null;
        const bg = holStyle ? holStyle.bg : '#fbfcfa';
        const borderR = holStyle ? `1px solid ${holStyle.borderColor}` : '1px solid #e6e9e2';
        const borderB = holStyle ? `1px solid ${holStyle.borderColor}` : '1px solid #e6e9e2';

        return (
          <div key={i} style={css(`gridRow:1/-1;border-right:${borderR};border-bottom:${borderB};vertical-align:top;background:${bg};padding:6px 8px;${holiday ? 'cursor:default;' : ''}`)}>
            <div style={css('text-align:center;margin-bottom:6px')}>
              <div style={css(`font-size:12px;font-weight:700;color:${holStyle ? holStyle.textColor : '#9aa097'};letter-spacing:.5px`)}>{d.label}</div>
              <div style={css(`font-family:'IBM Plex Mono',monospace;font-size:15px;font-weight:700;color:${holStyle ? holStyle.textColor : '#23282a'};margin-top:2px`)}>{d.date.split(' ').pop()}</div>
              {holiday && holStyle && holiday.name && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    marginTop: '4px',
                    lineHeight: '1.25',
                    textAlign: 'center',
                    wordBreak: 'break-word',
                  }}
                  title={holiday.subtitle ? `${holiday.name}\n${holiday.subtitle}` : holiday.name}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: holStyle.textColor }}>
                    {holiday.name}
                  </div>
                  {holiday.subtitle && (
                    <div style={{ fontSize: '10.5px', fontWeight: 600, color: holStyle.textColor, marginTop: '2px', opacity: 0.9 }}>
                      {holiday.subtitle}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div style={css('display:flex;flex-direction:column;gap:2px')}>
              {vm.weekCalendarDays[i].chips.map((chip) => {
                const cardColors = getApptCardColors(chip, Date.now(), true);
                const barBg = cardColors.barBg;
                const titleColor = cardColors.titleColor;
                const purposeColor = cardColors.purposeColor;
                const siteStrip = getSiteStripBackground(chip);
                const border = cardColors.cardBorder;

                return (
                  <div key={chip.id} onClick={chip.onClick} title={[chip.customer, formatCardSubtitle(chip.rawPurpose || chip.purpose, chip.qmsHost || chip.auditor || (chip.isInternal ? chip.auditor2 : chip.auditor1) || chip.auditor1)].filter(Boolean).join(' - ')} style={{
                    display: 'flex', alignItems: 'stretch',
                    background: barBg, borderRadius: '6px',
                    border,
                    boxShadow: '0 1px 2px rgba(0,0,0,.06)',
                    cursor: 'pointer', overflow: 'hidden',
                  }}>
                    <div style={{ width: '4px', background: siteStrip, flexShrink: 0, alignSelf: 'stretch' }} />
                    <div style={{ padding: '6px 8px', minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 600, color: titleColor }}>{renderApptCode(chip.customer)}</div>
                      <div style={{ fontSize: '10px', color: purposeColor, marginTop: '1px' }}>
                        {renderApptSubtitle(chip, false, purposeColor)}
                      </div>
                    </div>
                  </div>
                );
              })}
              {vm.weekCalendarDays[i].chips.length === 0 && vm.weekMergedSpans.every((s) => s.startDay > i || s.startDay + s.span <= i) && (
                isOfficialHoliday(holiday) ? (
                  <div style={css(`font-size:10px;color:${holStyle ? holStyle.textColor : '#bcc1b8'};font-style:italic;padding:4px 0;text-align:center`)}>
                    Holiday
                  </div>
                ) : !holiday ? (
                  <div style={css('font-size:10px;color:#bcc1b8;font-style:italic;padding:4px 0;text-align:center')}>
                    –
                  </div>
                ) : null
              )}
            </div>
          </div>
        );
      })}
      {vm.weekMergedSpans.map((sp) => {
        const cardColors = getApptCardColors(sp, Date.now(), true);
        const barBg = cardColors.barBg;
        const titleColor = cardColors.titleColor;
        const purposeColor = cardColors.purposeColor;
        const siteStrip = getSiteStripBackground(sp);
        const border = cardColors.cardBorder;

        return (
          <div key={sp.id} onClick={sp.onClick} title={[sp.customer, formatCardSubtitle(sp.rawPurpose || sp.purpose, sp.qmsHost || sp.auditor || (sp.isInternal ? sp.auditor2 : sp.auditor1) || sp.auditor1)].filter(Boolean).join(' - ')} style={{
            gridColumn: `${sp.startDay + 1} / span ${sp.span}`,
            gridRow: `${sp.gridRow + 2}`,
            zIndex: 2,
            display: 'flex', alignItems: 'stretch',
            background: barBg, borderRadius: '6px',
            border,
            boxShadow: '0 1px 2px rgba(0,0,0,.06)',
            cursor: 'pointer', overflow: 'hidden',
            margin: '2px 0',
          }}>
            <div style={{ width: '4px', background: siteStrip, flexShrink: 0, alignSelf: 'stretch' }} />
            <div style={{ padding: '6px 8px', minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: '11.5px', fontWeight: 600, color: titleColor }}>{renderApptCode(sp.customer)}</div>
              <div style={{ fontSize: '10px', color: purposeColor, marginTop: '1px' }}>
                {renderApptSubtitle(sp, false, purposeColor)}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DayHeaders({ vm }: { vm: VM }) {
  return (
    <>
      {vm.days.map((d: any, i: number) => {
        const holiday = d.holiday;
        const holStyle = holiday ? getHolidayStyle(holiday) : null;
        const bg = holStyle ? holStyle.bg : '#f3f5ef';
        const borderB = holStyle ? `1px solid ${holStyle.borderColor}` : '1px solid #d8dcd4';
        const borderR = holStyle ? `1px solid ${holStyle.borderColor}` : '1px solid #e2e5de';
        const labelColor = holStyle ? holStyle.textColor : '#23282a';
        const dateColor = holStyle ? holStyle.textColor : '#8a9088';

        return (
          <div
            key={i}
            style={css(
              `position:sticky;top:0;z-index:3;background:${bg};border-bottom:${borderB};border-right:${borderR};padding:10px 12px 9px;transition:background .15s ease;${
                holiday ? 'cursor:default;' : ''
              }`
            )}
            onMouseEnter={(e) => {
              if (holStyle) e.currentTarget.style.background = holStyle.hoverBg;
            }}
            onMouseLeave={(e) => {
              if (holStyle) e.currentTarget.style.background = holStyle.bg;
            }}
          >
            <div>
              <div style={css(`font-size:13px;font-weight:700;color:${labelColor};letter-spacing:.2px`)}>{d.label}</div>
              <div style={css(`font-family:'IBM Plex Mono',monospace;font-size:11px;color:${dateColor};margin-top:2px`)}>{d.date}</div>
              {holiday && holStyle && holiday.name && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    marginTop: '4px',
                    lineHeight: '1.25',
                    wordBreak: 'break-word',
                  }}
                  title={holiday.subtitle ? `${holiday.name}\n${holiday.subtitle}` : holiday.name}
                >
                  <div style={{ fontSize: '13px', fontWeight: 700, color: holStyle.textColor }}>
                    {holiday.name}
                  </div>
                  {holiday.subtitle && (
                    <div style={{ fontSize: '11px', fontWeight: 600, color: holStyle.textColor, marginTop: '2px', opacity: 0.9 }}>
                      {holiday.subtitle}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

function MobileSiteDept({ vm }: { vm: VM }) {
  return (
    <div style={css('padding:11px 11px 24px;display:flex;flex-direction:column;gap:10px')}>
      {vm.mobileSiteDeptRows.map((r, ri) => (
        <div key={ri} style={css('background:#fff;border:1px solid #e4e7e0;border-radius:12px;padding:12px 13px')}>
          <div style={css('display:flex;align-items:center;gap:9px;margin-bottom:10px')}>
            <div style={css('width:12px;height:12px;border-radius:3px;background:' + r.color + ';flex-shrink:0')} />
            <div>
              <div style={css('font-size:13px;font-weight:700;color:#23282a')}>{r.name}</div>
              <div style={css('font-size:10.5px;color:#8a9088')}>{r.engCount + ' engineer' + (r.engCount > 1 ? 's' : '')}</div>
            </div>
          </div>
          <div style={css('display:flex;flex-direction:column;gap:6px')}>
            {r.cell.chips.map((chip) => {
              return (
                <div key={chip.aid} onClick={chip.onClick} style={chip.style}>
                  <div style={chip.avatarStyle}>{chip.initials}</div>
                  <div style={css('min-width:0;flex:1')}>
                    <div style={css(`font-size:11.5px;font-weight:600;color:#23282a`)}>{chip.name}</div>
                    <div style={css(`font-family:'IBM Plex Mono',monospace;font-size:9.5px;color:#7a807a`)}>{renderApptCode(chip.code)}</div>
                    <div style={css(`font-size:9.5px;color:#a6aca2`)}>{renderApptSubtitle(chip, false, '#a6aca2')}</div>
                  </div>
                </div>
              );
            })}
            {r.cell.chips.length === 0 && <div style={css('font-size:11px;color:#a6aca2;text-align:center;padding:8px 0;font-style:italic')}>No appointments</div>}
          </div>
        </div>
      ))}
    </div>
  );
}


function MobilePerson({ vm }: { vm: VM }) {
  return (
    <div style={css('padding:11px 11px 24px;display:flex;flex-direction:column;gap:10px')}>
      {vm.mobilePersonRows.map((r) => (
        <div key={r.engId} style={css('background:#fff;border:1px solid #e4e7e0;border-radius:12px;padding:12px 13px')}>
          <div onClick={r.onNameClick} style={css('display:flex;align-items:center;gap:10px;margin-bottom:10px;cursor:pointer')} title="View weekly timetable">
            <div style={r.avatarStyle}>{r.initials}</div>
            <div style={css('min-width:0;flex:1')}>
              <div style={css('font-size:13px;font-weight:600;color:#23282a')}>{r.name}</div>
              <div style={css('font-size:10.5px;color:#8a9088')}>{r.department}{r.subDepartments.length > 0 ? ' - ' + r.subDepartments.join(', ') : ''}</div>
            </div>
          </div>
          <div style={css('display:flex;flex-direction:column;gap:6px')}>
            {r.cell.chips.map((chip) => {
              return (
                <div key={chip.aid} onClick={chip.onClick} style={chip.style}>
                  <div style={css('display:flex;align-items:center;gap:6px')}>
                    <span style={css(`font-family:'IBM Plex Mono',monospace;font-size:11.5px;font-weight:600;color:#15191e`)}>{renderApptCode(chip.code)}</span>
                    <span style={css('flex:1')} />
                  </div>
                  <div style={css(`font-size:10.5px;color:#5c625c;margin-top:2px`)}>{renderApptSubtitle(chip, false, '#5c625c')}</div>
                </div>
              );
            })}
            {r.cell.chips.length === 0 && (
              r.cell.isHoliday && r.cell.holiday ? (
                <div style={{ width: '100%', padding: '10px', border: '1px solid ' + (getHolidayStyle(r.cell.holiday).borderColor), background: getHolidayStyle(r.cell.holiday).bg, borderRadius: '9px', color: getHolidayStyle(r.cell.holiday).textColor, fontSize: '13.5px', fontWeight: 700, textAlign: 'center', cursor: 'default' }}>
                  {r.cell.holiday.name}{isOfficialHoliday(r.cell.holiday) ? ' (Holiday)' : ''}
                </div>
              ) : (
                <button className="tap" onClick={r.cell.onHintClick} style={css("width:100%;padding:10px;border:1px dashed #cdd2c9;background:#fbfcfa;border-radius:9px;color:#7a807a;font-size:12px;font-weight:600;font-family:'Archivo',sans-serif;cursor:pointer")}>＋ Assign appointment</button>
              )
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function MobileSite({ vm }: { vm: VM }) {
  return (
    <div style={css('padding:11px 11px 24px;display:flex;flex-direction:column;gap:10px')}>
      {vm.mobileSiteRows.map((r, ri) => (
        <div key={ri} style={css('background:#fff;border:1px solid #e4e7e0;border-radius:12px;padding:12px 13px')}>
          <div style={css('display:flex;align-items:center;gap:9px;margin-bottom:10px')}>
            <div><div style={css('font-size:13px;font-weight:700;color:#23282a')}>{r.name}</div><div style={css('font-size:10.5px;color:#8a9088')}>{r.loc}</div></div>
          </div>
          <div style={css('display:flex;flex-direction:column;gap:6px')}>
            {r.cell.chips.map((chip) => {
              return (
                <div key={chip.aid} onClick={chip.onClick} style={chip.style}>
                  <div style={chip.avatarStyle}>{chip.initials}</div>
                  <div style={css('min-width:0;flex:1')}>
                    <div style={css(`font-size:11.5px;font-weight:600;color:#23282a`)}>{chip.name}</div>
                    <div style={css(`font-family:'IBM Plex Mono',monospace;font-size:9.5px;color:#7a807a`)}>{renderApptCode(chip.code)}</div>
                    <div style={css(`font-size:9.5px;color:#a6aca2`)}>{renderApptSubtitle(chip, false, '#a6aca2')}</div>
                  </div>
                </div>
              );
            })}
            {r.cell.empty && <div style={css('font-size:11px;color:#a6aca2;text-align:center;padding:8px 0;font-style:italic')}>No coverage scheduled</div>}
          </div>
        </div>
      ))}
    </div>
  );
}



function MonthGrid({ vm }: { vm: VM }) {
  return (
    <div style={css('height:100%;display:flex;flex-direction:column')}>
      <div style={css('display:grid;grid-template-columns:repeat(7,1fr);border-top:1px solid #e6e9e2;border-left:1px solid #e6e9e2')}>
        {vm.monthWeekdayHeads.map((h, i) => (
          <div key={i} style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;color:#9aa097;letter-spacing:.5px;text-align:center;padding:7px 0;border-right:1px solid #e6e9e2")}>{h}</div>
        ))}
      </div>
      <div style={css('flex:1;display:grid;grid-template-columns:repeat(7,1fr);grid-auto-rows:1fr;border-left:1px solid #e6e9e2;border-bottom:1px solid #e6e9e2')}>
        {vm.monthCells.map((c, i) =>
          c.blank ? (
            <div key={i} style={c.style} />
          ) : (
            <div
              key={i}
              onClick={c.onClick}
              style={c.style}
              onMouseEnter={(e) => {
                if (c.holiday) e.currentTarget.style.background = getHolidayStyle(c.holiday).hoverBg;
              }}
              onMouseLeave={(e) => {
                if (c.holiday) e.currentTarget.style.background = getHolidayStyle(c.holiday).bg;
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%', gap: '4px' }}>
                <span style={c.numStyle}>{c.dateNum}</span>
                {c.holiday && c.holiday.name && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      textAlign: 'right',
                      minWidth: 0,
                      overflow: 'hidden',
                    }}
                    title={c.holiday.subtitle ? `${c.holiday.name}\n${c.holiday.subtitle}` : c.holiday.name}
                  >
                    {/* Narrow cells clamp the label (full text in the tooltip) instead of breaking it letter by letter. */}
                    <span
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: getHolidayStyle(c.holiday).textColor,
                        lineHeight: '1.2',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {c.holiday.name}
                    </span>
                    {c.holiday.subtitle && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          color: getHolidayStyle(c.holiday).textColor,
                          lineHeight: '1.2',
                          marginTop: '1px',
                          opacity: 0.9,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {c.holiday.subtitle}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div style={css('display:flex;flex-direction:column;gap:3px;margin-top:2px')}>
                {(c.chips ?? []).map((ch, ci) => {
                  const cardColors = getApptCardColors(ch, Date.now(), true);
                  const barBg = cardColors.barBg;
                  const titleColor = cardColors.titleColor;
                  const purposeColor = cardColors.purposeColor;
                  const siteStrip = getSiteStripBackground(ch);
                  const border = cardColors.cardBorder;

                  return (
                    <div
                      key={ci}
                      onClick={() => {
                        if (ch.onClick) ch.onClick();
                      }}
                      style={{
                        display: 'flex', alignItems: 'stretch',
                        background: barBg, borderRadius: '5px',
                        border,
                        boxShadow: '0 1px 2px rgba(0,0,0,.05)',
                        cursor: 'pointer',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ width: '4px', background: siteStrip, flexShrink: 0, alignSelf: 'stretch' }} />
                      <div style={{ padding: '3px 5px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
                        <div style={{ fontSize: '10.5px', fontWeight: 600, color: titleColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{renderApptCode(ch.code, cardColors.overrideCodeColor)}</div>
                        <div style={{ fontSize: '9.5px', color: purposeColor, marginTop: '1px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {renderApptSubtitle(ch, false, purposeColor)}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {(c.more ?? 0) > 0 && <span style={css('font-size:10px;color:#5b7fd6;font-weight:600')}>{c.moreTxt}</span>}
              </div>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

const Chevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
);

/** Phones: where you are in time (week, month or year), Today, and previous / next. Sits in the toolbar. */
function PhonePeriodBar({ vm }: { vm: VM }) {
  const unit = vm.isYear ? 'year' : vm.isMonth ? 'month' : 'week';
  const navBtn = css('width:38px;height:38px;border:1px solid #dde0d9;background:#fff;border-radius:9px;cursor:pointer;color:#3c423d;display:flex;align-items:center;justify-content:center;flex-shrink:0');
  return (
    <div style={css('width:100%;display:flex;align-items:center;gap:8px')}>
      <div aria-live="polite" style={css('flex:1;min-width:0')}>
        <div style={css('font-size:16px;font-weight:700;letter-spacing:-.2px;color:#15191e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>{vm.periodLabel}</div>
        <div style={css("margin-top:2px;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:600;letter-spacing:.3px;color:#6a706a")}>
          {vm.periodTag}{vm.periodYear ? ' · ' + vm.periodYear : ''}
        </div>
      </div>
      <HButton
        className="tap"
        onClick={vm.goToday}
        style={css("height:38px;padding:0 13px;border:1px solid #dde0d9;background:#fff;border-radius:9px;cursor:pointer;color:#23282a;font-size:13px;font-weight:600;font-family:'Archivo',sans-serif;flex-shrink:0")}
        hover={{ background: '#f4f6f1' }}
      >
        Today
      </HButton>
      <HButton className="tap-square" aria-label={`Previous ${unit}`} onClick={vm.prevWeek} style={navBtn} hover={{ background: '#f4f6f1' }}><Chevron dir="left" /></HButton>
      <HButton className="tap-square" aria-label={`Next ${unit}`} onClick={vm.nextWeek} style={navBtn} hover={{ background: '#f4f6f1' }}><Chevron dir="right" /></HButton>
    </div>
  );
}

/**
 * Month view on phones: a compact grid where each day shows one dot per appointment in its status
 * color, and the chosen day's appointments listed underneath as full cards (no dialog).
 */
function MonthMobile({ vm }: { vm: VM }) {
  const heads = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const agenda = vm.monthAgenda;

  return (
    <div style={css('position:relative;padding:12px 10px 20px;display:flex;flex-direction:column;gap:12px')}>
      <div style={css('background:#fff;border:1px solid #d8dcd4;border-radius:12px;padding:6px 6px 8px;box-shadow:0 1px 3px rgba(0,0,0,0.03)')}>
        <div aria-hidden="true" style={css('display:grid;grid-template-columns:repeat(7,minmax(0,1fr));padding:4px 0 6px')}>
          {heads.map((h, i) => (
            <div key={i} style={css("text-align:center;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:600;color:" + (i === 0 || i === 6 ? '#9aa097' : '#6a706a'))}>{h}</div>
          ))}
        </div>
        <div style={css('display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px')}>
          {vm.monthCells.map((c, i) => {
            if (c.blank) return <div key={i} />;
            const hol = c.holiday ? getHolidayStyle(c.holiday) : null;
            const count = c.count || 0;
            const label = `${c.dateNum} ${vm.monthName}` +
              (count ? `, ${count} appointment${count === 1 ? '' : 's'}` : '') +
              (c.holiday?.name ? `, ${c.holiday.name}` : '');
            return (
              <button
                key={i}
                type="button"
                onClick={c.onSelect}
                aria-label={label}
                aria-pressed={!!c.isAgendaDay}
                aria-current={c.isToday ? 'date' : undefined}
                title={c.holiday?.name || undefined}
                style={{
                  height: '50px',
                  padding: '5px 0 6px',
                  border: 'none',
                  borderRadius: '9px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: hol ? hol.bg : 'transparent',
                  boxShadow: c.isAgendaDay ? 'inset 0 0 0 2px #15191e' : 'none',
                  transition: 'box-shadow .2s cubic-bezier(.16,1,.3,1)',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <span
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: "'IBM Plex Mono',monospace",
                    fontSize: '14px',
                    fontWeight: c.isToday ? 700 : 600,
                    background: c.isToday ? '#15191e' : 'transparent',
                    color: c.isToday ? '#fff' : hol ? hol.textColor : c.isWeekend ? '#a6aca2' : '#23282a',
                  }}
                >
                  {c.dateNum}
                </span>
                <span aria-hidden="true" style={css('display:flex;align-items:center;gap:3px;height:8px')}>
                  {(c.dots || []).map((color, di) => (
                    <span key={di} style={{ width: '6px', height: '6px', borderRadius: '50%', background: color }} />
                  ))}
                  {count > 3 && <span style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;line-height:1;color:#6a706a")}>+</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <section aria-label="Appointments on the selected day" style={css('display:flex;flex-direction:column;gap:8px')}>
        {agenda ? (
          <>
            <div style={css('display:flex;align-items:center;gap:10px;padding:2px 2px 0')}>
              <div style={css('flex:1;min-width:0')}>
                <h3 style={css('margin:0;font-size:16px;font-weight:700;color:#15191e;display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
                  {agenda.title}
                  {agenda.isToday && <span style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:600;color:#fff;background:#15191e;border-radius:6px;padding:2px 6px")}>Today</span>}
                </h3>
                <div style={css('margin-top:3px;font-size:13px;line-height:1.35;color:' + (agenda.holiday ? getHolidayStyle(agenda.holiday).textColor : '#6a706a'))}>
                  {agenda.holiday?.name
                    ? agenda.holiday.name + (agenda.holiday.subtitle ? ' · ' + agenda.holiday.subtitle : '')
                    : agenda.isWeekend
                    ? 'Weekend: no audits are booked'
                    : `${agenda.chips.length} appointment${agenda.chips.length === 1 ? '' : 's'}`}
                </div>
              </div>
              {agenda.canCreate && (
                <HButton
                  className="tap"
                  onClick={() => vm.openCreateWithDate(agenda.iso)}
                  style={css("display:flex;align-items:center;gap:5px;height:38px;padding:0 13px;border:none;background:#15191e;color:#fff;border-radius:9px;cursor:pointer;font-size:13px;font-weight:600;font-family:'Archivo',sans-serif;flex-shrink:0")}
                  hover={{ background: '#23282e' }}
                >
                  <span aria-hidden="true" style={css('font-size:15px;line-height:1')}>＋</span>New
                </HButton>
              )}
            </div>
            {agenda.chips.length === 0 ? (
              <div style={css('background:#fff;border:1px dashed #cdd2c9;border-radius:10px;padding:18px 14px;text-align:center;font-size:13px;color:#6a706a')}>
                No appointments on this day.
              </div>
            ) : (
              agenda.chips.map((chip) => <ApptCard key={chip.id} chip={chip} />)
            )}
          </>
        ) : (
          <div style={css('background:#fff;border:1px dashed #cdd2c9;border-radius:10px;padding:18px 14px;text-align:center;font-size:13px;color:#6a706a')}>
            Tap a day to see its appointments.
          </div>
        )}
      </section>
    </div>
  );
}

function YearGrid({ vm }: { vm: VM }) {
  const WEEKDAY_MINI = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <div style={css('padding:20px;max-width:1440px;margin:0 auto;display:flex;flex-direction:column;gap:20px')}>
      {/* Year Header Banner */}
      <div style={css('display:flex;align-items:center;justify-content:space-between;background:#fff;border:1px solid #e2e5de;border-radius:12px;padding:14px 18px;box-shadow:0 2px 8px rgba(0,0,0,.03);flex-wrap:wrap;gap:12px')}>
        <div>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#2756d6;letter-spacing:.6px")}>
            YEAR OVERVIEW · {vm.yearYear}
          </div>
          <div style={css('font-size:13px;font-weight:600;color:#5c625c;margin-top:2px')}>
            Click any month block to jump to Month View
          </div>
        </div>
      </div>

      {/* 12 Month Grid Cards */}
      <div style={css('display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px')}>
        {vm.yearMonths.map((m: any) => {
          const isCurrentMonth = m.year === new Date().getFullYear() && m.monthIndex === new Date().getMonth();

          return (
            <div
              key={m.monthIndex}
              onClick={() => vm.jumpToMonth(m.year, m.monthIndex)}
              style={css(
                `background:#fff;border:1px solid ${isCurrentMonth ? '#2756d6' : '#e4e7e0'};border-radius:12px;padding:14px;cursor:pointer;transition:all .15s ease;display:flex;flex-direction:column;gap:10px;box-shadow:${
                  isCurrentMonth ? '0 4px 14px rgba(39,86,214,.12)' : '0 2px 6px rgba(0,0,0,.02)'
                }`
              )}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = '#2756d6';
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.boxShadow = '0 6px 18px rgba(0,0,0,.08)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = isCurrentMonth ? '#2756d6' : '#e4e7e0';
                e.currentTarget.style.transform = 'none';
                e.currentTarget.style.boxShadow = isCurrentMonth ? '0 4px 14px rgba(39,86,214,.12)' : '0 2px 6px rgba(0,0,0,.02)';
              }}
            >
              {/* Card Month Title & Pill Badge */}
              <div style={css('display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #f0f2ed;padding-bottom:8px')}>
                <div style={css('display:flex;align-items:center;gap:6px')}>
                  <span style={css(`font-size:14px;font-weight:700;color:${isCurrentMonth ? '#2756d6' : '#15191e'}`)}>
                    {m.monthName}
                  </span>
                  {isCurrentMonth && (
                    <span style={css("font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:700;background:#eef2fd;color:#2756d6;border:1px solid #d8e2fa;padding:1px 5px;border-radius:4px")}>
                      NOW
                    </span>
                  )}
                </div>
                <span
                  style={css(
                    `font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;padding:2px 7px;border-radius:12px;${
                      m.totalAppts > 0
                        ? 'background:#f3e8ff;color:#7c3aed;border:1px solid #ddd6fe;'
                        : 'background:#f4f6f1;color:#8a9088;border:1px solid #e2e5de;'
                    }`
                  )}
                >
                  {m.totalAppts > 0 ? `${m.totalAppts} ${m.totalAppts === 1 ? 'Appt' : 'Appts'}` : 'Clear'}
                </span>
              </div>

              {/* Mini Calendar Weekday Headers */}
              <div style={css('display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center')}>
                {WEEKDAY_MINI.map((w, idx) => (
                  <div
                    key={`${m.monthIndex}-head-${idx}`}
                    style={css(
                      `font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:600;${
                        idx >= 5 ? 'color:#b0b5ab;' : 'color:#8a9088;'
                      }`
                    )}
                  >
                    {w}
                  </div>
                ))}
              </div>

              {/* Mini Calendar Days Grid */}
              <div style={css('display:grid;grid-template-columns:repeat(7,1fr);gap:3px')}>
                {m.days.map((d: any, dIdx: number) => {
                  if (d.blank) {
                    return <div key={`blank-${m.monthIndex}-${dIdx}`} style={css('height:22px')} />;
                  }

                  let bg = '#fafbf8';
                  let border = '1px solid #eef1ea';
                  let textColor = '#3c423d';

                  if (d.holiday) {
                    const hs = getHolidayStyle(d.holiday);
                    bg = hs.bg;
                    border = `1px solid ${hs.borderColor}`;
                    textColor = hs.textColor;
                  } else if (d.isWeekend) {
                    bg = '#f4f6f1';
                    textColor = '#a6aca2';
                    border = '1px solid #e8ebe4';
                  } else if (d.hasAppts) {
                    textColor = '#15191e';
                    if (d.customerApptsCount > 0 && d.internalApptsCount > 0) {
                      bg = 'linear-gradient(135deg, #ADCEFF 50%, #CCEDD0 50%)';
                      border = '1px solid #93c5fd';
                    } else if (d.customerApptsCount > 0) {
                      bg = '#ADCEFF';
                      border = '1px solid #93c5fd';
                    } else {
                      bg = '#CCEDD0';
                      border = '1px solid #a7f3d0';
                    }
                  }

                  return (
                    <div
                      key={d.dateISO}
                      title={
                        d.holiday
                          ? `${d.dayNum} ${m.monthName}: ${d.holiday.name}${d.hasAppts ? ` (${d.totalApptsCount} appts)` : ''}`
                          : d.hasAppts
                          ? `${d.dayNum} ${m.monthName}: ${d.totalApptsCount} appointments (${d.customerApptsCount} CA, ${d.internalApptsCount} IA)`
                          : `${d.dayNum} ${m.monthName}`
                      }
                      style={css(
                        `height:22px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:4px;font-size:10px;font-family:'Archivo',sans-serif;font-weight:${
                          d.hasAppts || d.isToday ? '700' : '500'
                        };position:relative;${
                          d.isToday ? 'outline:2px solid #2756d6;outline-offset:-1px;' : ''
                        };background:${bg};color:${textColor};border:${border};cursor:${d.holiday || d.isWeekend ? 'default' : 'pointer'}`
                      )}
                    >
                      <span>{d.dayNum}</span>
                    </div>
                  );
                })}
              </div>

              {/* Card Footer / Quick Action */}
              <div style={css('display:flex;align-items:center;justify-content:space-between;border-top:1px solid #f0f2ed;padding-top:8px;margin-top:2px')}>
                <div style={css('display:flex;align-items:center;gap:5px')}>
                  {m.customerAppts > 0 || m.internalAppts > 0 ? (
                    <>
                      <div style={css('display:flex;align-items:center;gap:4px;padding:3px 7px;background:#f0f4fa;border:1px solid #d4def0;border-radius:6px')}>
                        <span style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#3a6bc4")}>{m.customerAppts}</span>
                        <span style={css('font-size:9.5px;color:#6a7da8')}>CA</span>
                      </div>
                      <div style={css('display:flex;align-items:center;gap:4px;padding:3px 7px;background:#eef3ea;border:1px solid #c7d8bf;border-radius:6px')}>
                        <span style={css("font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#3d7840")}>{m.internalAppts}</span>
                        <span style={css('font-size:9.5px;color:#477349')}>IA</span>
                      </div>
                    </>
                  ) : (
                    <span style={css('font-size:10px;color:#a6aca2')}>No scheduled audits</span>
                  )}
                </div>
                <span style={css("font-family:'Archivo',sans-serif;font-size:11px;font-weight:700;color:#2756d6;display:flex;align-items:center;gap:3px")}>
                  View Month →
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

