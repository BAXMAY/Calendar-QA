/**
 * A new id for an appointment ('a'), order ('o'), QMS Host ('e') or note ('c'): the type letter and
 * 128 random bits as hex. Ids used to come from a counter in each browser, so two people creating
 * at the same moment could get the same id and one save would fail or merge into the other.
 * Older ids ('a123') stay as they are.
 */
export function newRecordId(prefix: 'a' | 'o' | 'e' | 'c'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
