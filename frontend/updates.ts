// Tells the user when GitHub has a newer release. It never downloads anything.

import { toaster } from 'millennium';
import { fromJson } from './steam';
import type { Text } from './text';

const RELEASES = 'https://github.com/JuanPabloDV/platinum-tracker/releases/tag/';
const CACHE = 'release';
const DAY = 86400000;

export interface Update { version: string; current: string; url: string }

interface CachedRelease { version: 1; checkedAt: number; tag: string; notified: string }

function parts(version: string): number[] | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? match.slice(1).map(Number) : undefined;
}

/** Compares by number, so 0.10.0 is newer than 0.9.0. Anything but x.y.z is ignored. */
export function isNewer(tag: string, current: string): boolean {
  const left = parts(tag), right = parts(current);
  if (!left || !right) return false;
  const index = left.findIndex((value, position) => value !== right[position]);
  return index >= 0 && left[index] > right[index];
}

export function openRelease(update: Update) {
  (window as any).SteamClient?.System?.OpenInSystemBrowser?.(update.url);
}

async function readRelease(): Promise<CachedRelease> {
  try {
    const saved = fromJson(await backend.readCache(CACHE));
    if (saved?.version === 1) return { version: 1, checkedAt: Number(saved.checkedAt) || 0, tag: String(saved.tag ?? ''), notified: String(saved.notified ?? '') };
  } catch { /* start over */ }
  return { version: 1, checkedAt: 0, tag: '', notified: '' };
}

export function startUpdates(enabled: () => boolean, text: () => Text) {
  const listeners = new Set<() => void>();
  let release: CachedRelease | undefined;
  let update: Update | undefined;
  let stopped = false;
  let busy = false;

  const show = (next: Update | undefined) => { update = next; listeners.forEach(listener => listener()); };

  /** Also called when the setting changes: turned off, it hides the notice. */
  const check = async () => {
    if (!enabled()) { show(undefined); return; }
    if (busy || stopped) return;
    busy = true;
    try {
      release ??= await readRelease();
      const save = () => backend.writeCache(CACHE, JSON.stringify(release)).catch(() => false);
      const age = Date.now() - release.checkedAt;
      if (age < 0 || age >= DAY) {
        // Saved before asking, so a failure also waits a day.
        release.checkedAt = Date.now();
        await save();
        const tag = String(await backend.getLatestTag());
        if (parts(tag)) { release.tag = tag; await save(); }
      }
      const current = String(await backend.getPluginVersion());
      const found = isNewer(release.tag, current) ? { version: release.tag.replace(/^v/, ''), current, url: RELEASES + release.tag } : undefined;
      if (stopped || !enabled()) return;
      show(found);
      if (!found || release.notified === release.tag) return;
      release.notified = release.tag;
      await save();
      toaster.toast({
        title: 'Platinum Tracker',
        body: text().newVersion(found.version),
        duration: 10000,
        onClick: () => openRelease(found),
      });
    } catch { /* offline or rate limited: try again tomorrow */ } finally { busy = false; }
  };

  // Steam can stay open for days, so look again every hour whether a day has passed.
  const first = window.setTimeout(() => void check(), 15000);
  const timer = window.setInterval(() => void check(), 3600000);
  return {
    check,
    current: () => update,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    stop() { stopped = true; window.clearTimeout(first); window.clearInterval(timer); listeners.clear(); },
  };
}
