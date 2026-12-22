// The parts of Steam's internal API this plugin reads.

import { findModuleExport } from 'millennium';

export interface Progress {
  appid: number;
  unlocked: number;
  total: number;
  all_unlocked: boolean;
  groups_completed_base?: number;
  groups_total_base?: number;
  groups_total_dlc?: number;
}

interface AppOverview {
  appid: number;
  display_name?: string;
  minutes_playtime_forever?: number;
  rt_original_release_date?: number;
  rt_steam_release_date?: number;
}

const steam = window as any;

/** Every open Steam window. The in-game overlay opens its own. */
export function steamDocuments(): Document[] {
  return [...steam.g_PopupManager?.GetPopups?.() ?? []].flatMap(popup => {
    try {
      const view: Window | undefined = popup.m_popup;
      return view && !view.closed && view.document?.body ? [view.document] : [];
    } catch { return []; }
  });
}

export function overviewOf(appid: number): AppOverview | undefined {
  try { return steam.appStore?.GetAppOverviewByAppID(appid) ?? undefined; } catch { return undefined; }
}

export function libraryAppIds(): number[] {
  const apps: AppOverview[] = steam.collectionStore?.allGamesCollection?.allApps ?? [];
  // Non-Steam shortcuts use IDs above the signed 32-bit range.
  return apps.map(app => app.appid).filter(id => id > 0 && id < 2147483648);
}

const progressCache = () => steam.appAchievementProgressCache;

export function progressMap(): Map<number, Progress> | undefined {
  return progressCache()?.m_achievementProgress?.mapCache;
}

export function steamId(): string {
  try { return String(progressCache()?.m_CMInterface?.steamid?.ConvertTo64BitString?.() ?? ''); } catch { return ''; }
}

export function isLoggedOn(): boolean {
  return progressCache()?.m_CMInterface?.m_bLoggedOn === true;
}

// Steam groups everything queued within 100 ms into a single request.
export function queueProgress(appids: number[]) {
  const cache = progressCache();
  for (const id of appids) cache?.QueueCacheUpdate?.(id);
}

export interface ServerProgress {
  unlocks: number[];
  /** When the base game's achievement group was completed, or 0. */
  baseCompleted: number;
}

let userStats: any;

async function callUserStats(method: string, request: object): Promise<any> {
  userStats ??= findModuleExport((value: any) => typeof value === 'object' && typeof value?.GetUserAchievements === 'function');
  if (!userStats) throw new Error('Steam achievement service not found');
  const response = await userStats[method](progressCache().m_CMInterface.GetServiceTransport(), request);
  if (response.GetEResult() !== 1) throw new Error(`${method} returned ${response.GetEResult()}`);
  return response.Body().toObject();
}

// The dates on Steam's own achievements page. SteamClient's
// GetMyAchievementsForApp reads a local copy that can hold placeholder dates
// (all 61 achievements of Assassin's Creed Mirage say 2007 there).
export async function serverProgress(appid: number): Promise<ServerProgress> {
  const body = await callUserStats('GetUserAchievements', { appid, steamid: steamId() });
  const base = (body.groups ?? []).find((group: any) => !group.groupid);
  return {
    unlocks: (body.achievements ?? []).filter((item: any) => item.unlocked).map((item: any) => Number(item.unlock_time) || 0),
    baseCompleted: base?.is_completed ? Number(base.time_completed) || 0 : 0,
  };
}

/** IDs of the achievements this account still has to unlock. */
export async function lockedAchievements(appid: number): Promise<Set<string>> {
  const response = await steam.SteamClient.Apps.GetMyAchievementsForApp(String(appid));
  const list: any[] = response?.data?.rgAchievements ?? [];
  return new Set(list.filter(item => !item.bAchieved).map(item => String(item.strID)));
}

export interface GameAchievement { id: string; name: string; description: string }

export async function englishAchievements(appid: number): Promise<GameAchievement[]> {
  const body = await callUserStats('GetGameAchievements', { appid, language: 'english' });
  return (body.achievements ?? []).filter((item: any) => !item.archived && item.internal_name && item.localized_name)
    .map((item: any) => ({ id: String(item.internal_name), name: String(item.localized_name), description: String(item.localized_desc ?? '') }));
}

export async function rarestAchievement(appid: number, language: string): Promise<{ name: string; percent: number } | undefined> {
  const body = await callUserStats('GetGameAchievements', { appid, language });
  return (body.achievements ?? []).filter((item: any) => !item.archived && item.localized_name && Number(item.player_percent_unlocked) > 0)
    .map((item: any) => ({ name: String(item.localized_name), percent: Number(item.player_percent_unlocked) }))
    .sort((left: { percent: number }, right: { percent: number }) => left.percent - right.percent)[0];
}

// Millennium turns a backend string that contains JSON into an object.
export function fromJson(value: unknown): any {
  if (typeof value !== 'string') return value;
  return value ? JSON.parse(value) : undefined;
}

export function fiberOf(element: Element): any {
  const key = Object.keys(element).find(name => name.startsWith('__reactFiber'));
  return key ? (element as any)[key] : undefined;
}

export function propsAbove(element: Element, depth: number, test: (props: any) => boolean): any {
  let fiber = fiberOf(element);
  for (let step = 0; step < depth && fiber; step++, fiber = fiber.return) {
    const props = fiber.memoizedProps;
    if (props && typeof props === 'object' && test(props)) return props;
  }
  return undefined;
}

// React keeps two copies of each fiber, and an element may point to the outdated
// one. Going down from the root finds the copy that is on screen.
function currentFiber(fiber: any): any {
  const path: any[] = [];
  for (let node = fiber; node; node = node.return) path.push(node);
  let current = path.pop()?.stateNode?.current;
  while (current && path.length) {
    const target = path.pop();
    current = current.child;
    while (current && current !== target && current.alternate !== target) current = current.sibling;
  }
  return current;
}

/** True while an achievement row still says "hidden achievement". Clicking it reveals the name. */
export function isConcealed(row: Element): boolean {
  const pending = [currentFiber(fiberOf(row))?.child];
  for (let seen = 0; pending.length && seen < 200;) {
    const fiber = pending.pop();
    if (!fiber) continue;
    seen++;
    const props = fiber.memoizedProps;
    // achievement.hidden stays true after revealing; this component's own prop does not.
    if (props?.achievement && 'forceVisible' in props) return props.hidden === true;
    pending.push(fiber.sibling, fiber.child);
  }
  return false;
}
