// Which achievements the SteamHunters community marked as missable.

import { fromJson, lockedAchievements } from './steam';

interface CachedMissable { version: 1; fetchedAt: number; ids: string[]; notified: boolean }

const WEEK = 7 * 86400000;
const RETRY = 600000;
const MISSABLE_TAG = 1;

/** The API uses Steam's own achievement names, so nothing has to be matched. */
export function missableIds(raw: unknown): string[] {
  const list = fromJson(raw);
  if (!Array.isArray(list)) throw new Error('Unexpected SteamHunters answer');
  return list.filter(item => typeof item?.apiName === 'string' && Array.isArray(item.tagIds) && item.tagIds.includes(MISSABLE_TAG) && !item.isArchived)
    .map(item => item.apiName);
}

const cacheName = (appid: number) => `missable_${appid}`;

function save(appid: number, cached: CachedMissable) {
  return backend.writeCache(cacheName(appid), JSON.stringify(cached)).catch(() => false);
}

// One request at a time, however many games are opened.
let queue: Promise<unknown> = Promise.resolve();
const failedAt = new Map<number, number>();
const known = new Map<number, CachedMissable>();
const loading = new Map<number, Promise<CachedMissable | undefined>>();

async function loadList(appid: number): Promise<CachedMissable | undefined> {
  let cached = known.get(appid);
  if (!cached) try {
    const saved = fromJson(await backend.readCache(cacheName(appid)));
    if (saved?.version === 1 && Array.isArray(saved.ids)) cached = saved;
  } catch { /* fetch again */ }
  if (cached && Date.now() - cached.fetchedAt < WEEK) return cached;
  if (Date.now() - (failedAt.get(appid) ?? 0) < RETRY) return cached;
  try {
    const request = queue.then(() => backend.getSteamHuntersAchievements(appid));
    queue = request.catch(() => undefined);
    const fresh: CachedMissable = { version: 1, fetchedAt: Date.now(), ids: missableIds(await request), notified: cached?.notified === true };
    await save(appid, fresh);
    return fresh;
  } catch {
    failedAt.set(appid, Date.now());
    return cached;
  }
}

function listFor(appid: number): Promise<CachedMissable | undefined> {
  // Two callers at once share the same request.
  let list = loading.get(appid);
  if (!list) {
    list = loadList(appid).then(cached => {
      if (cached) known.set(appid, cached);
      return cached;
    }).finally(() => loading.delete(appid));
    loading.set(appid, list);
  }
  return list;
}

/** Every missable achievement, unlocked or not. Undefined when there is no answer. */
export async function missableFor(appid: number): Promise<ReadonlySet<string> | undefined> {
  const list = await listFor(appid);
  return list && new Set(list.ids);
}

/** Calls back the first time a game starts with missable achievements still locked. */
export function watchLaunches(enabled: () => boolean, notify: (appid: number, count: number) => void) {
  let stopped = false;
  const launched = async (appid: number) => {
    try {
      const locked = await lockedAchievements(appid);
      // A completed game needs no request.
      if (!locked.size) return;
      const list = await listFor(appid);
      const pending = list?.ids.filter(id => locked.has(id)).length;
      if (stopped || !enabled() || !list || !pending || list.notified) return;
      list.notified = true;
      await save(appid, list);
      notify(appid, pending);
    } catch { /* the notice is optional */ }
  };
  const registration = (window as any).SteamClient?.GameSessions?.RegisterForAppLifetimeNotifications?.((event: any) => {
    // Shortcuts to other games have no Steam app ID.
    if (event?.bRunning && enabled() && event.unAppID > 0 && event.unAppID < 2147483648) void launched(event.unAppID);
  });
  return () => { stopped = true; registration?.unregister?.(); };
}
