// Finds the PlayStation version of a Steam game on PSN Trophy Leaders and maps
// each Steam achievement to its trophy grade. The page parsing and the name
// matching are adapted from Achievement Styles by Lokalizator (MIT, see
// THIRD-PARTY-LICENSES.md).

import { englishAchievements, fromJson, overviewOf, type GameAchievement } from './steam';

export type Grade = 'bronze' | 'silver' | 'gold' | 'platinum';
export type Grades = Record<string, Grade>;

interface PsnGame { slug: string; name: string; ps5: boolean }
interface PsnTrophy { id: string; name: string; description: string; grade: Grade }
interface CachedGrades { version: 1; fetchedAt: number; slug: string; grades: Grades }

const DAY = 86400000;
const gradeNames: Grade[] = ['bronze', 'silver', 'gold', 'platinum'];

export function normalize(value: string) {
  return value.replace(/[™®©]/g, '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function baseTitle(name: string) {
  return name.replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s*(?:[:–—-]\s*)?(?:remastered|director['’]s cut|game of the year(?: edition)?|definitive edition|complete edition|deluxe edition)\s*$/i, '').trim();
}

// The site's search is a literal "contains", so a ™ in the middle of its title
// hides the game from a full-name search. Shorter pieces find it.
export function searchQueries(name: string): string[] {
  const straight = name.replace(/[‘’ʼ]/g, "'").replace(/[‐‑–—]/g, '-').trim();
  const clean = straight.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
  const base = baseTitle(clean);
  return [...new Set([clean, base, straight.split(/[™®©]/)[0], clean.split(/:| - /)[0], base.split(' ').slice(0, 2).join(' ')]
    .map(query => query.trim()))].filter(query => query.length >= 3 && query.length <= 100);
}

// Only needed when Steam shows a translated game name that PSN does not know.
async function englishName(appid: number): Promise<string> {
  const page = await backend.getSteamAchievementsPage(appid);
  const data = new DOMParser().parseFromString(page, 'text/html').querySelector('#valve-ssr-data')?.textContent;
  const queries: any[] = JSON.parse(JSON.parse(data ?? 'null')?.renderContext?.queryData ?? 'null')?.queries ?? [];
  return String(queries.find(query => query.queryKey?.[0] === 'StoreItem' && query.state?.data?.id === appid)?.state.data?.name ?? '');
}

function parseSearch(raw: unknown): PsnGame[] {
  const data = fromJson(raw)?.data;
  if (!Array.isArray(data)) return [];
  // Platform bits: 4 = PS4, 8 = PS5.
  return data.filter(item => (Number(item?.platform) & 12) && typeof item.display_title === 'string' && /^[a-z0-9][a-z0-9-]{1,179}$/.test(item.sort_title))
    .map(item => ({ slug: item.sort_title, name: item.display_title, ps5: (Number(item.platform) & 8) !== 0 }));
}

function parseTrophies(page: string): PsnTrophy[] {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  return [...doc.querySelectorAll('a[id^="trophytitle"]')].flatMap(link => {
    const row = link.closest('tr');
    const grade = gradeNames.find(name => row?.querySelector(`span.title.${name}`));
    const name = link.textContent?.trim();
    return row && grade && name ? [{ id: link.id, name, grade, description: row.querySelector('[id^="trophydescription"]')?.textContent?.trim() ?? '' }] : [];
  });
}

// Only one-to-one matches count: an ambiguous name gets no trophy at all.
export function matchTrophies(achievements: GameAchievement[], trophies: PsnTrophy[]): Grades {
  const pairs = achievements.flatMap(item => {
    let found = trophies.filter(trophy => normalize(trophy.name) === normalize(item.name));
    if (!found.length && item.description.length >= 20) found = trophies.filter(trophy => normalize(trophy.description) === normalize(item.description));
    return found.length === 1 ? [{ id: item.id, trophy: found[0] }] : [];
  });
  const uses = new Map<string, number>();
  for (const { trophy } of pairs) uses.set(trophy.id, (uses.get(trophy.id) ?? 0) + 1);
  return Object.fromEntries(pairs.filter(({ trophy }) => uses.get(trophy.id) === 1).map(({ id, trophy }) => [id, trophy.grade]));
}

async function findGames(name: string): Promise<PsnGame[]> {
  const exact = normalize(name);
  const base = normalize(baseTitle(name));
  for (const query of searchQueries(name)) {
    const found = parseSearch(await politely(() => backend.searchPsnGames(query))).filter(game => normalize(baseTitle(game.name)) === base);
    const score = (game: PsnGame) => (normalize(game.name) === exact ? 2 : 0) + (game.ps5 ? 1 : 0);
    if (found.length) return found.sort((left, right) => score(right) - score(left)).slice(0, 5);
  }
  return [];
}

async function fetchGrades(appid: number): Promise<CachedGrades> {
  const name = (overviewOf(appid)?.display_name ?? '').trim();
  const [achievements, byName] = await Promise.all([englishAchievements(appid), name ? findGames(name) : []]);
  const result: CachedGrades = { version: 1, fetchedAt: Date.now(), slug: '', grades: {} };
  if (!achievements.length) return result;
  let games = byName;
  if (!games.length) {
    const english = await englishName(appid);
    if (english && normalize(english) !== normalize(name)) games = await findGames(english);
  }
  let best = 0;
  // Different games can share a title, so the trophy lists decide.
  for (const game of games) {
    const grades = matchTrophies(achievements, parseTrophies(await politely(() => backend.getPsnGamePage(game.slug))));
    const ratio = Object.keys(grades).length / achievements.length;
    if (ratio > best && ratio >= 0.2) { best = ratio; result.slug = game.slug; result.grades = grades; }
    if (best >= 0.9) break;
  }
  return result;
}

// PSN Trophy Leaders answers 503 to bursts, so its requests go one at a time.
let queue: Promise<unknown> = Promise.resolve();

function politely<T>(request: () => Promise<T>): Promise<T> {
  const retry = () => new Promise<void>(resolve => window.setTimeout(resolve, 1500)).then(request);
  const result = queue.then(request).catch(retry);
  queue = result.catch(() => undefined).then(() => new Promise(resolve => window.setTimeout(resolve, 150)));
  return result;
}

const requests = new Map<number, Promise<Grades>>();

async function loadGrades(appid: number): Promise<Grades> {
  let cached: CachedGrades | undefined;
  try {
    const saved = fromJson(await backend.readCache(`trophies_${appid}`));
    if (saved?.version === 1 && saved.grades && typeof saved.grades === 'object') cached = saved;
  } catch { /* fetch again */ }
  if (cached && Date.now() - cached.fetchedAt < (cached.slug ? 30 : 7) * DAY) return cached.grades;
  try {
    const fresh = await fetchGrades(appid);
    await backend.writeCache(`trophies_${appid}`, JSON.stringify(fresh)).catch(() => false);
    return fresh.grades;
  } catch (error) {
    if (cached) return cached.grades;
    throw error;
  }
}

export function gradesFor(appid: number): Promise<Grades> {
  let request = requests.get(appid);
  if (!request) {
    request = loadGrades(appid).catch(error => {
      console.warn('[Platinum Tracker] PSN trophies unavailable for', appid, error);
      // Leave the empty answer in place for a while so a site outage is not hammered.
      window.setTimeout(() => requests.delete(appid), 300000);
      return {};
    });
    requests.set(appid, request);
  }
  return request;
}
