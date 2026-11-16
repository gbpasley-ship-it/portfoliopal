/**
 * What to do when a signed-in browser meets its account's saved portfolio.
 * Pure and tested. The rule: never overwrite anything the user changed
 * unless it's provably safe — otherwise ask.
 */

/** What this browser remembers about its last successful sync. */
export interface SyncMemo {
  userId: string;
  /** server version the browser last saw / wrote */
  version: number;
  /** content hash at that moment */
  hash: string;
}

export interface CloudState {
  version: number;
  hash: string;
  empty: boolean;
}

export type SyncAction =
  | { kind: "none" } // nothing anywhere
  | { kind: "adopt" } // identical content — just remember the version
  | { kind: "upload" } // send this device's portfolio up
  | { kind: "download" } // replace this device's portfolio with the account's
  | { kind: "conflict" }; // both changed — the user chooses

export function decideSync(opts: {
  userId: string;
  localHash: string;
  localEmpty: boolean;
  cloud: CloudState | null;
  memo: SyncMemo | null;
}): SyncAction {
  const { userId, localHash, localEmpty, cloud } = opts;
  const memo = opts.memo && opts.memo.userId === userId ? opts.memo : null;

  if (!cloud || cloud.empty) {
    if (localEmpty) return cloud ? { kind: "adopt" } : { kind: "none" };
    // Account is empty. If this browser previously synced a NON-empty account
    // and the account was emptied elsewhere (version moved on), don't silently
    // resurrect — ask. Otherwise uploading is safe.
    if (cloud && memo && memo.version !== cloud.version && memo.hash === localHash) return { kind: "download" };
    return { kind: "upload" };
  }
  if (cloud.hash === localHash) return { kind: "adopt" };
  if (localEmpty) return { kind: "download" };
  if (memo) {
    // nothing changed here since the last sync → the account is simply newer
    if (memo.hash === localHash) return { kind: "download" };
    // the account hasn't moved since the last sync → this device is newer
    if (memo.version === cloud.version) return { kind: "upload" };
  }
  return { kind: "conflict" };
}
