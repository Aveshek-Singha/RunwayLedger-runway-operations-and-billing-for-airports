/** Share the current operation across tabs. Starting a separate operation advances the slot. */
export function invoiceSubmissionKey(
  kind: "payment" | "credit-note",
  invoiceId: string,
  startNew = false,
  completedKey?: string,
): Promise<string> {
  const slot = `runwayledger:${kind}:${invoiceId}`;
  const resolve = () => {
    const existing = localStorage.getItem(slot);
    if (existing && !startNew) return existing;
    // A late replay can finish after another tab has already prepared the next operation.
    if (existing && completedKey && existing !== completedKey) return existing;
    const key = crypto.randomUUID();
    localStorage.setItem(slot, key);
    return key;
  };
  return navigator.locks ? navigator.locks.request(slot, resolve) : Promise.resolve().then(resolve);
}
