/**
 * Server-side in-memory stash for generated XMP files awaiting phone pickup.
 *
 * The QR flow: the browser POSTs the generated XMP here, receives a
 * LAN-reachable URL, and renders it as a QR code. The phone (on the same
 * Wi-Fi) scans it and GETs the file back. Entries are small, short-lived,
 * and never touch disk.
 *
 * The map lives on `globalThis` so it survives Next.js dev-mode HMR module
 * re-evaluation (a plain module-scope Map would be reset on every edit).
 */

import { networkInterfaces } from "os";

export interface ShareEntry {
  fileName: string;
  xml: string;
  expiresAt: number;
}

/** How long a share link stays valid. */
export const SHARE_TTL_MS = 15 * 60 * 1000; // 15 minutes
/** Cap stored payload size — a develop-preset XMP is ~4KB. */
export const MAX_XML_BYTES = 256 * 1024;
/** Cap concurrent entries to bound memory. */
const MAX_ENTRIES = 100;

const globalStore = globalThis as unknown as {
  __xmpShareStore?: Map<string, ShareEntry>;
};

function store(): Map<string, ShareEntry> {
  if (!globalStore.__xmpShareStore) {
    globalStore.__xmpShareStore = new Map();
  }
  return globalStore.__xmpShareStore;
}

/** Drop expired entries; called lazily on every access. */
function sweep(): void {
  const now = Date.now();
  for (const [id, entry] of store()) {
    if (entry.expiresAt <= now) store().delete(id);
  }
}

/** Stash an XMP payload; returns its pickup id. */
export function putShare(fileName: string, xml: string): string {
  sweep();
  const s = store();
  // Evict oldest entries if we're at capacity.
  while (s.size >= MAX_ENTRIES) {
    const oldest = s.keys().next().value;
    if (oldest === undefined) break;
    s.delete(oldest);
  }
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  s.set(id, { fileName, xml, expiresAt: Date.now() + SHARE_TTL_MS });
  return id;
}

/** Retrieve a stashed XMP, or undefined if unknown/expired. */
export function getShare(id: string): ShareEntry | undefined {
  sweep();
  return store().get(id);
}

/**
 * Best-effort LAN IPv4 of this machine, so the QR URL is reachable from a
 * phone on the same network. Prefers common private ranges over exotic
 * interfaces (VPN tunnels etc.).
 */
export function lanIPv4(): string | null {
  const candidates: string[] = [];
  const ifaces = networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const iface of list ?? []) {
      if (iface.family === "IPv4" && !iface.internal) {
        candidates.push(iface.address);
      }
    }
  }
  if (candidates.length === 0) return null;
  const score = (ip: string): number =>
    ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2;
  candidates.sort((a, b) => score(a) - score(b));
  return candidates[0] ?? null;
}
