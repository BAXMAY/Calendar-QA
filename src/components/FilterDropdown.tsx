import { useState } from 'react';
import { css } from '../ui';

export type FilterDropdownOption = string | { value: string; label: string };

export interface FilterDropdownGroup {
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
}

interface FilterDropdownProps {
  label: string;
  allLabel: string;
  options?: readonly FilterDropdownOption[];
  groups?: readonly FilterDropdownGroup[];
  selected: string[];
  onChange: (next: string[]) => void;
  caseInsensitive?: boolean;
}

export function FilterDropdown({
  label,
  allLabel,
  options = [],
  groups,
  selected,
  onChange,
  caseInsensitive = false,
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const normalizedOptions = groups
    ? groups.flatMap((g) => [...g.options])
    : options.map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt));

  const matches = (a: string, b: string) =>
    caseInsensitive
      ? a.toLowerCase().trim() === b.toLowerCase().trim()
      : a === b;

  const isSelected = (val: string) => selected.some((s) => matches(s, val));

  const active = selected.length > 0;

  let displayLabel = allLabel;
  if (selected.length === 1) {
    const found = normalizedOptions.find((o) => matches(o.value, selected[0]));
    displayLabel = found ? found.label : selected[0];
  } else if (selected.length > 1) {
    displayLabel = `${label} (${selected.length})`;
  }

  const handleToggle = (val: string) => {
    if (isSelected(val)) {
      onChange(selected.filter((x) => !matches(x, val)));
    } else {
      onChange([...selected, val]);
    }
  };

  const handleToggleGroup = (group: FilterDropdownGroup) => {
    const groupValues = group.options.map((o) => o.value);
    const allChecked = groupValues.length > 0 && groupValues.every((v) => isSelected(v));
    if (allChecked) {
      onChange(selected.filter((s) => !groupValues.some((gv) => matches(s, gv))));
    } else {
      const toAdd = groupValues.filter((gv) => !isSelected(gv));
      onChange([...selected, ...toAdd]);
    }
  };

  const toggleGroupExpand = (groupId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleSelectAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(normalizedOptions.map((o) => o.value));
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange([]);
  };

  const renderOptionRow = (opt: { value: string; label: string }, indented = false) => {
    const isChecked = isSelected(opt.value);
    return (
      <div
        key={opt.value}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleToggle(opt.value)}
        style={css(
          `display:flex;align-items:center;gap:8px;padding:6px 8px 6px ${indented ? '26px' : '8px'};border-radius:5px;cursor:pointer;font-size:11.5px;font-family:'Archivo',sans-serif;color:#23282a;user-select:none;transition:background .1s ease;` +
            (isChecked ? 'background:#eef2fd;font-weight:600;' : 'background:#fff;font-weight:400;')
        )}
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
        <span
          title={opt.label}
          style={css('white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px')}
        >
          {opt.label}
        </span>
      </div>
    );
  };

  return (
    <div style={css('position:relative')}>
      <button
        type="button"
        className="tap"
        onClick={() => setOpen(!open)}
        style={css(
          'display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;border:1px solid ' +
            (active ? '#2756d6' : '#dde0d9') +
            ';background:' +
            (active ? '#eef2fd' : '#fff') +
            ';font-size:12px;font-weight:' +
            (active ? '600' : '500') +
            ';color:' +
            (active ? '#2756d6' : '#23282a') +
            ";cursor:pointer;font-family:'Archivo',sans-serif;transition:all .12s ease;white-space:nowrap"
        )}
      >
        <span
          title={displayLabel}
          style={css('max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}
        >
          {displayLabel}
        </span>
        {active && (
          <span
            role="button"
            onClick={handleClear}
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
          <div onClick={() => setOpen(false)} style={css('position:fixed;inset:0;z-index:99')} />
          <div
            style={css(
              'position:absolute;top:100%;left:0;z-index:100;margin-top:4px;background:#fff;border:1px solid #dde0d9;border-radius:9px;box-shadow:0 6px 20px rgba(0,0,0,.15);min-width:200px;max-width:280px;overflow:hidden'
            )}
          >
            {/* Quick Actions Header: Select All | Clear */}
            <div
              style={css(
                'display:flex;align-items:center;justify-content:space-between;padding:7px 10px;background:#f8f9f7;border-bottom:1px solid #edf0ea;font-size:11px'
              )}
            >
              <button
                type="button"
                onClick={handleSelectAll}
                style={css(
                  "background:none;border:none;color:#2756d6;font-size:11px;font-weight:600;cursor:pointer;padding:2px 4px;font-family:'Archivo',sans-serif"
                )}
              >
                Select All
              </button>
              <span style={css('color:#d4d8d1')}>|</span>
              <button
                type="button"
                onClick={handleClear}
                style={css(
                  "background:none;border:none;color:#7a807a;font-size:11px;font-weight:600;cursor:pointer;padding:2px 4px;font-family:'Archivo',sans-serif"
                )}
              >
                Clear
              </button>
            </div>

            {/* Options list */}
            <div style={css('max-height:260px;overflow-y:auto;padding:4px')}>
              {groups && groups.length > 0 ? (
                groups.map((group) => {
                  const groupValues = group.options.map((o) => o.value);
                  const checkedCount = groupValues.filter((v) => isSelected(v)).length;
                  const allChecked = groupValues.length > 0 && checkedCount === groupValues.length;
                  const someChecked = checkedCount > 0 && !allChecked;
                  const isExpanded = !!expandedGroups[group.id];

                  return (
                    <div key={group.id} style={css('margin-bottom:2px')}>
                      <div
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => toggleGroupExpand(group.id, e)}
                        style={css(
                          "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:5px;cursor:pointer;font-size:11.5px;font-family:'Archivo',sans-serif;color:#15191e;font-weight:600;user-select:none;background:" +
                            (allChecked || someChecked ? '#f5f8ff' : '#fff')
                        )}
                      >
                        <div style={css('display:flex;align-items:center;gap:8px;min-width:0')}>
                          <span
                            role="checkbox"
                            aria-checked={allChecked ? true : someChecked ? 'mixed' : false}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleGroup(group);
                            }}
                            style={css(
                              'width:14px;height:14px;border-radius:3px;border:1px solid ' +
                                (allChecked || someChecked ? '#2756d6' : '#cdd2c9') +
                                ';background:' +
                                (allChecked || someChecked ? '#2756d6' : '#fff') +
                                ';display:flex;align-items:center;justify-content:center;font-size:9.5px;color:#fff;flex-shrink:0;cursor:pointer'
                            )}
                          >
                            {allChecked ? '✓' : someChecked ? '−' : ''}
                          </span>
                          <span style={css('white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                            {group.label}
                          </span>
                        </div>
                        <span style={css('font-size:9px;color:#8a9088;flex-shrink:0')}>
                          {isExpanded ? '▾' : '▸'}
                        </span>
                      </div>
                      {isExpanded && (
                        <div style={css('margin-top:1px')}>
                          {group.options.map((opt) => renderOptionRow(opt, true))}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : normalizedOptions.length === 0 ? (
                <div style={css('padding:10px;text-align:center;color:#8a9088;font-size:11.5px;font-style:italic')}>
                  No options
                </div>
              ) : (
                normalizedOptions.map((opt) => renderOptionRow(opt, false))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
