// Which games are complete, and when that happened.

import { fromJson, isLoggedOn, libraryAppIds, progressMap, queueProgress, rarestAchievement, serverProgress, steamId, type Progress } from './steam';

export interface PlatinumRecord {
  /** Unix time of the last unlock; 0 when Steam has no date. */
  date: number;
  total: number;
  rarest?: string;
  rarestPercent?: number;
}

export type Completion = 'full' | 'base' | undefined;

/** 'base': the base game is complete, but a later DLC added achievements. */
export function completionOf(progress: Progress | undefined, minimum: number): Completion {
  if (!progress || progress.total < Math.max(1, minimum)) return undefined;
  if (progress.all_unlocked) return 'full';
  const base = progress.groups_total_base ?? 0;
  return (progress.groups_total_dlc ?? 0) > 0 && base > 0 && (progress.groups_completed_base ?? 0) >= base ? 'base' : undefined;
}

const CHUNK = 500;
const TICK = 5000;

export function startPlatinums(onChange: () => void, language: string) {
  let records: Record<string, PlatinumRecord> = {};
  let owner = '';
  let stopped = false;
  let busy = false;
  let signature = '';
  const asked = new Set<number>();
  const failedAt = new Map<number, number>();

  const save = () => backend.writeCache(`platinums_${owner}`, JSON.stringify({ version: 3, records })).catch(() => false);

  const load = async (id: string) => {
    let loaded: Record<string, PlatinumRecord> = {};
    try {
      const saved = fromJson(await backend.readCache(`platinums_${id}`));
      if (saved?.version === 3 && saved.records && typeof saved.records === 'object') loaded = saved.records;
    } catch { /* start over */ }
    records = loaded;
    owner = id;
    asked.clear();
    failedAt.clear();
    signature = '';
  };

  const collectDates = async (complete: Progress[]) => {
    let changed = false;
    for (const progress of complete) {
      if (stopped || steamId() !== owner) break;
      if (records[progress.appid] || Date.now() - (failedAt.get(progress.appid) ?? 0) < 600000) continue;
      try {
        const server = await serverProgress(progress.appid);
        if (server.unlocks.length < progress.unlocked) throw new Error('The server does not have every unlock yet');
        const rarest = progress.all_unlocked ? await rarestAchievement(progress.appid, language).catch(() => undefined) : undefined;
        // The first date is kept for good, even if a DLC is completed later.
        records[progress.appid] = {
          date: progress.all_unlocked ? Math.max(0, ...server.unlocks) : server.baseCompleted,
          total: server.unlocks.length,
          ...(rarest ? { rarest: rarest.name, rarestPercent: rarest.percent } : {}),
        };
        changed = true;
        onChange();
      } catch { failedAt.set(progress.appid, Date.now()); }
    }
    if (changed && owner) await save();
  };

  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const id = steamId();
      if (!/^\d+$/.test(id)) return;
      if (id !== owner) await load(id);
      if (isLoggedOn()) {
        // Refresh every game once per session, then only games added later.
        const next = libraryAppIds().filter(appid => !asked.has(appid)).slice(0, CHUNK);
        next.forEach(appid => asked.add(appid));
        if (next.length) queueProgress(next);
      }
      const complete = [...progressMap()?.values() ?? []].filter(progress => completionOf(progress, 1));
      const current = complete.map(progress => `${progress.appid}:${progress.all_unlocked}`).sort().join();
      if (current !== signature) { signature = current; onChange(); }
      await collectDates(complete);
    } catch (error) {
      console.warn('[Platinum Tracker]', error);
    } finally { busy = false; }
  };

  void tick();
  const timer = window.setInterval(() => void tick(), TICK);
  return {
    recordOf: (appid: number): PlatinumRecord | undefined => records[appid],
    stop() { stopped = true; window.clearInterval(timer); },
  };
}
