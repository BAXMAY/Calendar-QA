/**
 * Author and time for notes on an appointment day. The Worker stores the signed-in account's name
 * in `who` and the server time (ISO) in `ago`; notes saved before that hold "You" and "just now",
 * which are shown unchanged.
 */

/** Up to two capital letters from the name ("Jordan Lee" → "JL"); "?" when there is no name. */
export function noteInitials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?';
}

/** "04 Dec 2026 14:05" in local time for a stored time; anything else (such as "just now") as it is. */
export function formatNoteTime(ago: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(ago || '')) return ago || '';
  const d = new Date(ago);
  if (Number.isNaN(d.getTime())) return ago;
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${date} ${time}`;
}
