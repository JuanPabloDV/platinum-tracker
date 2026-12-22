// Draws the badges in Steam's windows, including the in-game overlay. Elements are found through React
// props, never through Steam's hashed class names, and only our own nodes are
// ever added or removed.

import { clearFilter, scanSortMenu } from './filter';
import { completionOf, type PlatinumRecord } from './platinums';
import { gradesFor, type Grade, type Grades } from './psn';
import type { Settings } from './settings';
import { fiberOf, overviewOf, progressMap, propsAbove, steamDocuments } from './steam';
import type { Text } from './text';

const STYLE_ID = 'platinum-tracker-style';

const css = `
/* Pinned to the edge so badges line up even when Steam shows its friends icon there. */
[draggable="true"]:has(> .pt-badge){position:relative;padding-right:30px!important;box-sizing:border-box}
[draggable="true"]:has(> .pt-badge[data-key$="percent"]){padding-right:46px!important}
.pt-badge{position:absolute!important;right:0;top:0;bottom:0;margin:0!important;padding:0 6px;display:flex!important;align-items:center}
.pt-mark{display:block;color:#b9d6f2!important;font-size:11px;font-weight:700;line-height:1}
.pt-mark svg{display:block;width:15px;height:15px}
.pt-grade{order:-1;flex:none;align-self:center;display:inline-flex}
.pt-grade svg{display:block;width:16px;height:16px}
/* Themes often recolor every icon in the library, hence !important. */
.pt-mark path,.pt-platinum path{fill:#b9d6f2!important}.pt-gold path{fill:#e5b53a!important}
.pt-silver path{fill:#c3c9d0!important}.pt-bronze path{fill:#c57f4b!important}
[role="listbox"]:has(> .pt-option){min-width:max-content}
.pt-option{display:flex!important;align-items:center;gap:6px;white-space:nowrap;cursor:pointer}
.pt-option:hover,.pt-option[aria-selected="true"]{background:rgba(255,255,255,.12)}
.pt-option svg,.pt-active svg{display:block;width:14px;height:14px}
.pt-active{flex:none;display:inline-flex;margin-left:2px}
.pt-tip{position:fixed;z-index:99999;pointer-events:none;max-width:300px;padding:8px 10px;border-radius:4px;background:#e3e6ea;color:#23262e;
  font:400 12px/1.45 "Motiva Sans",Arial,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.5);white-space:pre-line}
.pt-tip b{display:block;font-weight:700}
`;

const trophy = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 2h12v2h4v3a5 5 0 0 1-5 5 6 6 0 0 1-3.5 2.8V18H17v3H7v-3h3.5v-3.2A6 6 0 0 1 7 12a5 5 0 0 1-5-5V4h4zm0 4H4v1a3 3 0 0 0 2 2.8zm12 0v3.8A3 3 0 0 0 20 7V6z"/></svg>';

interface Surface {
  observer: MutationObserver;
  dirty: boolean;
  lastPage?: number;
}

interface Options {
  settings: () => Settings;
  text: () => Text;
  recordOf: (appid: number) => PlatinumRecord | undefined;
}

export function startView({ settings, text, recordOf }: Options) {
  const surfaces = new Map<Document, Surface>();
  let tip: HTMLElement | undefined;
  let tipOwner: Element | undefined;
  let scheduled = 0;
  const grades = new Map<number, Grades>();
  const waiting = new Set<number>();

  const hideTip = () => { tip?.remove(); tip = tipOwner = undefined; };

  const withTip = (element: HTMLElement, content: () => [string, string]) => {
    element.addEventListener('mouseenter', () => {
      hideTip();
      const owner = element.ownerDocument;
      const [title, body] = content();
      tip = owner.createElement('div');
      tip.className = 'pt-tip';
      const heading = owner.createElement('b');
      heading.textContent = title;
      tip.append(heading, body);
      owner.body.appendChild(tip);
      tipOwner = element;
      const anchor = element.getBoundingClientRect();
      const size = tip.getBoundingClientRect();
      const view = owner.defaultView ?? window;
      tip.style.left = `${Math.max(4, Math.min(anchor.right + 8, view.innerWidth - size.width - 4))}px`;
      tip.style.top = `${Math.max(4, Math.min(anchor.top - 6, view.innerHeight - size.height - 4))}px`;
    });
    element.addEventListener('mouseleave', hideTip);
  };

  const completion = (appid: number) => {
    const { minAchievements, keepWithDlc, badgeStyle } = settings();
    const state = completionOf(progressMap()?.get(appid), minAchievements);
    // "100%" would be false for a game with unfinished DLC achievements.
    return state === 'base' && (!keepWithDlc || badgeStyle === 'percent') ? undefined : state;
  };

  const details = (appid: number): [string, string] => {
    const words = text();
    const record = recordOf(appid);
    const lines: string[] = [];
    if (completion(appid) === 'base') lines.push(words.baseOnly);
    const minutes = overviewOf(appid)?.minutes_playtime_forever ?? 0;
    if (minutes) lines.push(words.hours(minutes / 60));
    if (record?.rarest && record.rarestPercent) lines.push(words.rarest(record.rarest, record.rarestPercent));
    return [words.completedOn(settings().badgeStyle, record?.date), lines.join('\n')];
  };

  const wantGrades = (appid: number) => {
    if (grades.has(appid) || waiting.has(appid)) return;
    waiting.add(appid);
    void gradesFor(appid).then(result => {
      // An empty answer may be a temporary failure: gradesFor retries later.
      if (Object.keys(result).length) { grades.set(appid, result); refresh(); }
    }).finally(() => waiting.delete(appid));
  };

  const scanLibrary = (root: Document) => {
    const { badgeStyle } = settings();
    for (const row of root.querySelectorAll('[draggable="true"]')) {
      const props = propsAbove(row, 20, value => typeof value.appid === 'number' && typeof value.fnSelectAppsInRange === 'function');
      const badge = row.querySelector<HTMLElement>(':scope > .pt-badge');
      const key = props && completion(props.appid) ? `${props.appid}:${badgeStyle}` : '';
      if ((badge?.dataset.key ?? '') === key) continue;
      badge?.remove();
      if (!key) continue;
      const appid: number = props.appid;
      const element = root.createElement('span');
      element.className = 'pt-badge';
      element.dataset.key = key;
      const mark = root.createElement('span');
      mark.className = 'pt-mark';
      if (badgeStyle === 'percent') mark.textContent = '100%';
      else mark.innerHTML = trophy;
      withTip(mark, () => details(appid));
      element.appendChild(mark);
      row.appendChild(element);
    }
  };

  // The play bar shows "Play time" and "Achievements" blocks; ours copies the
  // achievements block's classes so it follows the active Steam theme.
  const scanGamePage = (root: Document) => {
    const { showDate, showGrades, badgeStyle } = settings();
    const kept = new Set<Element>();
    for (const bar of root.querySelectorAll('[role="progressbar"]')) {
      let fiber = fiberOf(bar);
      for (let step = 0; step < 14 && fiber && !(fiber.memoizedProps?.overview && 'strGameActionDetailsOverride' in fiber.memoizedProps); step++) fiber = fiber.return;
      const appid = fiber?.memoizedProps?.overview?.appid;
      // Get the trophies ready before the achievements page is opened.
      if (showGrades && typeof appid === 'number') wantGrades(appid);
      if (!showDate) continue;
      const block = bar.parentElement?.parentElement?.parentElement;
      const [icon, info] = block ? [...block.children] : [];
      const [label, value] = info ? [...info.children] : [];
      if (typeof appid !== 'number' || !block?.parentElement || !value?.firstElementChild || !completion(appid)) continue;
      const words = text();
      const record = recordOf(appid);
      const key = `${appid}:${badgeStyle}:${record?.date}`;
      const existing = block.parentElement.querySelector<HTMLElement>(':scope > .pt-stat');
      if (existing?.dataset.key === key) { kept.add(existing); continue; }
      existing?.remove();
      if (!record) continue;
      const make = (className: string, ...children: (Node | string)[]) => {
        const element = root.createElement('div');
        element.className = className;
        element.append(...children);
        return element;
      };
      const image = make(`${icon.className} pt-platinum`);
      image.innerHTML = trophy;
      const stat = make(`${block.className} pt-stat`, image,
        make(info.className, make(label.className, words.statLabel(badgeStyle)), make(value.firstElementChild.className, words.shortDate(record.date))));
      stat.dataset.key = key;
      withTip(stat, () => details(appid));
      block.after(stat);
      kept.add(stat);
    }
    for (const stat of root.querySelectorAll('.pt-stat')) if (!kept.has(stat)) stat.remove();
  };

  const scanAchievements = (root: Document) => {
    const { showGrades } = settings();
    let page: number | undefined;
    for (const row of root.querySelectorAll('[data-tableindex]')) {
      const props = propsAbove(row, 5, value => typeof value.appid === 'number' && typeof value.achievement?.api_name === 'string');
      const existing = row.querySelector<HTMLElement>('.pt-grade');
      let grade: Grade | undefined;
      if (showGrades && props) {
        const appid: number = props.appid;
        page = appid;
        grade = grades.get(appid)?.[props.achievement.api_name];
        wantGrades(appid);
      }
      if ((existing?.dataset.grade ?? '') === (grade ?? '')) continue;
      existing?.remove();
      const title = row.querySelector('h1, h2, h3');
      if (!grade || !title) continue;
      const shown = grade;
      const element = root.createElement('span');
      element.className = `pt-grade pt-${shown}`;
      element.dataset.grade = shown;
      element.innerHTML = trophy;
      withTip(element, () => [text().grades[shown], text().gradeSource]);
      title.after(element);
    }
    // A filter can leave the list empty; the menu must still work then.
    const surface = surfaces.get(root);
    if (surface && page) surface.lastPage = page;
    scanSortMenu(root, showGrades && surface?.lastPage ? grades.get(surface.lastPage) : undefined, text(), trophy);
  };

  const scan = () => {
    scheduled = 0;
    if (tipOwner && !tipOwner.isConnected) hideTip();
    for (const [root, surface] of surfaces) {
      if (!surface.dirty) continue;
      surface.dirty = false;
      for (const part of [scanLibrary, scanGamePage, scanAchievements]) {
        try { part(root); } catch (error) { console.warn('[Platinum Tracker]', error); }
      }
    }
  };

  // Timers instead of animation frames, which stop while the window is hidden.
  const schedule = () => { scheduled ||= window.setTimeout(scan, 30); };

  const refresh = () => {
    for (const surface of surfaces.values()) surface.dirty = true;
    schedule();
  };

  const attach = () => {
    const open = new Set(steamDocuments());
    for (const [root, surface] of surfaces) {
      if (open.has(root)) continue;
      surface.observer.disconnect();
      surfaces.delete(root);
    }
    for (const root of open) {
      if (surfaces.has(root)) continue;
      const style = root.createElement('style');
      style.id = STYLE_ID;
      style.textContent = css;
      root.head.appendChild(style);
      const surface: Surface = {
        dirty: true,
        observer: new MutationObserver(() => { surface.dirty = true; schedule(); }),
      };
      surface.observer.observe(root.body, { childList: true, characterData: true, subtree: true });
      surfaces.set(root, surface);
      schedule();
    }
  };

  attach();
  const timer = window.setInterval(attach, 1000);
  return {
    refresh,
    stop() {
      window.clearInterval(timer);
      window.clearTimeout(scheduled);
      hideTip();
      for (const [root, surface] of surfaces) {
        surface.observer.disconnect();
        clearFilter(root);
        root.getElementById(STYLE_ID)?.remove();
        root.querySelectorAll('.pt-badge, .pt-stat, .pt-grade, .pt-option, .pt-active').forEach(element => element.remove());
      }
      surfaces.clear();
    },
  };
}
