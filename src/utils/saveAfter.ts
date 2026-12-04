/**
 * Runs `save` once `first` has finished, and reports a failure of `save` with `onError`.
 *
 * Use it when a save refers to a record created in the same action, for example an appointment
 * that points at a QMS Host typed in for the first time: D1 rejects the appointment ("FOREIGN KEY
 * constraint failed") if it arrives before the host. If `first` fails, `save` is skipped, because
 * it would only fail again; `first` reports its own failure.
 */
export function saveAfter(first: Promise<unknown>, save: () => Promise<unknown>, onError: (err: unknown) => void): Promise<void> {
  return first.then(
    () => save().then(() => undefined, onError),
    () => undefined,
  );
}
