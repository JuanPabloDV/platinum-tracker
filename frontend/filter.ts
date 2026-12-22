// Adds a filter menu for trophy grades and missable achievements to Steam's
// achievements page, next to Steam's own menus.
//
// The list reads the game's achievements from a query observer that lives in
// its own React hooks. Filtering that one observer's result keeps Steam's
// counts and virtual scrolling right, changes nothing outside the open page,
// and disappears with it.

import { fiberOf } from './steam';
import type { Text } from './text';

interface Observer {
  getOptimisticResult(options: unknown): any;
  options?: { queryKey?: unknown[] };
}

export interface FilterOption {
  key: string;
  label: string;
  /** Shown on the closed menu. */
  short: string;
  icon: string;
  /** Which achievements it shows. Must stay the same object until they change. */
  ids: ReadonlySet<string>;
}

interface Hook { chosen?: FilterOption }

const hooks = new WeakMap<Observer, Hook>();

export function filterSchema(schema: any, ids: ReadonlySet<string>) {
  return {
    ...schema,
    groups: schema.groups.map((group: any) => ({
      ...group,
      achievements: group.achievements.filter((item: any) => ids.has(item.api_name)),
    })).filter((group: any) => group.achievements.length),
  };
}

function hookInto(observer: Observer): Hook {
  const existing = hooks.get(observer);
  if (existing) return existing;
  const hook: Hook = {};
  const original = observer.getOptimisticResult;
  let source: unknown;
  let shown: ReadonlySet<string> | undefined;
  let filtered: unknown;
  observer.getOptimisticResult = function (options) {
    const result = original.call(this, options);
    if (!hook.chosen || !Array.isArray(result?.data?.groups)) return result;
    // The same input must give the same object, or the list would rebuild on every render.
    if (source !== result.data || shown !== hook.chosen.ids) {
      source = result.data;
      shown = hook.chosen.ids;
      filtered = filterSchema(result.data, shown);
    }
    return { ...result, data: filtered };
  };
  hooks.set(observer, hook);
  return hook;
}

function search(fiber: any, test: (props: any) => boolean, budget: { left: number }): any {
  for (let node = fiber; node && budget.left-- > 0; node = node.sibling) {
    const props = node.memoizedProps;
    if (props && typeof props === 'object' && test(props)) return node;
    const found = search(node.child, test, budget);
    if (found) return found;
  }
  return undefined;
}

interface Toolbar { sort: HTMLElement; rerender: () => void; observer: Observer }

function findToolbar(root: Document): Toolbar | undefined {
  for (const sort of root.querySelectorAll<HTMLElement>('[role="combobox"][aria-haspopup="listbox"]')) {
    let fiber = fiberOf(sort);
    // The sort menu gets setUnlockedSort; the filter menus get setTypeFilter.
    for (let step = 0; step < 20 && fiber && !fiber.memoizedProps?.setUnlockedSort && !fiber.memoizedProps?.setTypeFilter; step++) fiber = fiber.return;
    const setSort = fiber?.memoizedProps?.setUnlockedSort;
    if (typeof setSort !== 'function' || fiber.memoizedProps.setTypeFilter) continue;
    for (let step = 0; step < 25 && fiber; step++, fiber = fiber.return) {
      if (!fiber.memoizedProps?.setTypeFilter) continue;
      // The achievement list is rendered next to the toolbar.
      let list: any;
      for (let up = fiber.return, tries = 0; up && tries < 8 && !list; up = up.return, tries++) {
        list = search(up.child, props => props.typeFilter && props.unlockedSort && 'compareTo' in props, { left: 400 });
      }
      for (let hook = list?.memoizedState, tries = 0; hook && tries < 60; hook = hook.next, tries++) {
        const value = hook.memoizedState;
        if (typeof value?.getOptimisticResult === 'function' && value.options?.queryKey?.[2] === 'schema_v2') {
          return { sort, observer: value, rerender: () => setSort((sort: object) => ({ ...sort })) };
        }
      }
      break;
    }
  }
  return undefined;
}

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12.5 10 17.5 19 7"/></svg>';

/** Removes the open list's listeners. Only one list is open at a time. */
let closeOpenList: (() => void) | undefined;

export function closeFilterMenu() { closeOpenList?.(); }

interface MenuState { hook: Hook; signature: string }

const states = new WeakMap<Element, MenuState>();

function buildMenu(root: Document, sort: HTMLElement, options: FilterOption[], chosen: FilterOption | undefined, text: Text, choose: (option: FilterOption | undefined) => void) {
  const menu = root.createElement('div');
  menu.className = 'pt-filter';
  // A copy of Steam's sort menu, without its icon, follows the active theme.
  const trigger = sort.cloneNode(true) as HTMLElement;
  for (const name of ['title', 'id', 'aria-controls', 'aria-hidden', 'data-floating-ui-inert', 'aria-activedescendant']) trigger.removeAttribute(name);
  while (trigger.children.length > 2) trigger.firstElementChild!.remove();
  trigger.setAttribute('aria-expanded', 'false');
  const label = trigger.querySelector('span') ?? trigger.firstElementChild ?? trigger;
  label.textContent = chosen?.short ?? text.filter;
  if (chosen) {
    const icon = root.createElement('span');
    icon.className = `pt-filter-icon pt-${chosen.key}`;
    icon.innerHTML = chosen.icon;
    trigger.prepend(icon);
  }

  const list = root.createElement('div');
  list.className = 'pt-filter-list';
  list.setAttribute('role', 'listbox');
  // In the browser's top layer, so the achievements window cannot cut it off.
  list.setAttribute('popover', 'manual');
  const items = [undefined, ...options].map(option => {
    const item = root.createElement('div');
    item.className = 'pt-filter-item';
    item.tabIndex = -1;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(option?.key === chosen?.key));
    const icon = root.createElement('span');
    icon.className = `pt-filter-icon${option ? ` pt-${option.key}` : ''}`;
    icon.innerHTML = option?.icon ?? '';
    const name = root.createElement('span');
    name.className = 'pt-filter-name';
    name.textContent = option ? `${option.label} (${option.ids.size})` : text.noFilter;
    const check = root.createElement('span');
    check.className = 'pt-filter-icon pt-filter-check';
    check.innerHTML = CHECK;
    item.append(icon, name, check);
    item.addEventListener('click', event => { event.stopPropagation(); close(); choose(option); });
    list.appendChild(item);
    return item;
  });

  const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';
  const outside = (event: Event) => { if (!menu.contains(event.target as Node)) close(); };
  // The list does not follow its button, so it closes when scrolling moves the button.
  let openedAt = 0;
  const scrolled = () => { if (Math.abs(trigger.getBoundingClientRect().top - openedAt) > 2) close(); };
  const view = root.defaultView;
  const close = () => {
    if (closeOpenList === close) closeOpenList = undefined;
    trigger.setAttribute('aria-expanded', 'false');
    root.removeEventListener('pointerdown', outside, true);
    root.removeEventListener('scroll', scrolled, true);
    view?.removeEventListener('blur', close);
    view?.removeEventListener('resize', close);
    if (list.isConnected && list.matches(':popover-open')) list.hidePopover();
  };
  const open = () => {
    closeOpenList?.();
    closeOpenList = close;
    trigger.setAttribute('aria-expanded', 'true');
    list.showPopover();
    const anchor = trigger.getBoundingClientRect();
    openedAt = anchor.top;
    const width = Math.max(anchor.width, list.offsetWidth);
    const below = (view?.innerHeight ?? 0) - anchor.bottom - 8;
    const above = anchor.top - 8;
    const up = below < Math.min(list.scrollHeight, 200) && above > below;
    list.style.minWidth = `${anchor.width}px`;
    list.style.maxHeight = `${up ? above : below}px`;
    list.style.left = `${Math.max(4, Math.min(anchor.left, (view?.innerWidth ?? 0) - width - 4))}px`;
    list.style.top = `${up ? anchor.top - Math.min(list.scrollHeight, above) - 4 : anchor.bottom + 4}px`;
    root.addEventListener('pointerdown', outside, true);
    root.addEventListener('scroll', scrolled, true);
    view?.addEventListener('blur', close);
    view?.addEventListener('resize', close);
    items.find(item => item.getAttribute('aria-selected') === 'true')?.focus({ preventScroll: true });
  };
  trigger.addEventListener('click', event => { event.stopPropagation(); if (isOpen()) close(); else open(); });
  menu.addEventListener('keydown', event => {
    const { key } = event;
    const current = items.indexOf(root.activeElement as HTMLDivElement);
    if (!isOpen()) {
      if (key !== 'Enter' && key !== ' ' && key !== 'ArrowDown') return;
      open();
    } else if (key === 'Escape') { close(); trigger.focus(); }
    else if (key === 'Tab') { close(); return; }
    else if (key === 'Enter' || key === ' ') items[current]?.click();
    else {
      const next = key === 'ArrowDown' ? current + 1 : key === 'ArrowUp' ? current - 1 : key === 'Home' ? 0 : key === 'End' ? items.length - 1 : undefined;
      if (next === undefined) return;
      items[Math.max(0, Math.min(items.length - 1, next))].focus();
    }
    // Escape would otherwise also close the achievements window.
    event.preventDefault();
    event.stopPropagation();
  });
  menu.append(trigger, list);
  return { menu, trigger };
}

export function scanFilterMenu(root: Document, options: FilterOption[], text: Text) {
  const toolbar = findToolbar(root);
  if (!toolbar) return;
  const hook = options.length ? hookInto(toolbar.observer) : hooks.get(toolbar.observer);
  if (hook?.chosen) {
    // A setting can take the chosen option away.
    const current = options.find(option => option.key === hook.chosen!.key);
    if (current?.ids !== hook.chosen.ids) { hook.chosen = current; toolbar.rerender(); }
  }

  const bar = toolbar.sort.parentElement;
  const existing = bar?.querySelector<HTMLElement>(':scope > .pt-filter');
  if (!bar?.firstElementChild || !hook || !options.length) {
    if (existing) { closeFilterMenu(); existing.remove(); }
    return;
  }
  const signature = [hook.chosen?.key, ...options.map(option => `${option.key}:${option.ids.size}`)].join();
  const state = existing && states.get(existing);
  if (state?.hook === hook && state.signature === signature) return;
  const focused = existing?.contains(root.activeElement);
  if (existing) { closeFilterMenu(); existing.remove(); }
  const { menu, trigger } = buildMenu(root, toolbar.sort, options, hook.chosen, text, option => {
    hook.chosen = option;
    toolbar.rerender();
    scanFilterMenu(root, options, text);
  });
  states.set(menu, { hook, signature });
  bar.firstElementChild.before(menu);
  if (focused) trigger.focus({ preventScroll: true });
}

/** Shows every achievement again on the open page. */
export function clearFilter(root: Document) {
  const toolbar = findToolbar(root);
  const hook = toolbar && hooks.get(toolbar.observer);
  if (hook?.chosen) { hook.chosen = undefined; toolbar!.rerender(); }
}
