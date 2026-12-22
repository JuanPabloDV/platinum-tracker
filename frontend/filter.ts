// Adds the trophy grades to the sort menu of Steam's achievements page.
//
// The list reads the game's achievements from a query observer that lives in
// its own React hooks. Filtering that one observer's result keeps Steam's
// counts and virtual scrolling right, changes nothing outside the open page,
// and disappears with it.

import type { Grade, Grades } from './psn';
import { fiberOf } from './steam';
import type { Text } from './text';

interface Observer {
  getOptimisticResult(options: unknown): any;
  options?: { queryKey?: unknown[] };
}

interface Hook { grade?: Grade; grades: Grades }

const order: Grade[] = ['platinum', 'gold', 'silver', 'bronze'];
const hooks = new WeakMap<Observer, Hook>();

export function filterSchema(schema: any, grade: Grade, grades: Grades) {
  return {
    ...schema,
    groups: schema.groups.map((group: any) => ({
      ...group,
      achievements: group.achievements.filter((item: any) => grades[item.api_name] === grade),
    })).filter((group: any) => group.achievements.length),
  };
}

function hookInto(observer: Observer, grades: Grades): Hook {
  const existing = hooks.get(observer);
  if (existing) { existing.grades = grades; return existing; }
  const hook: Hook = { grades };
  const original = observer.getOptimisticResult;
  let source: unknown;
  let shownGrade: Grade | undefined;
  let filtered: unknown;
  observer.getOptimisticResult = function (options) {
    const result = original.call(this, options);
    if (!hook.grade || !Array.isArray(result?.data?.groups)) return result;
    // The same input must give the same object, or the list would rebuild on every render.
    if (source !== result.data || shownGrade !== hook.grade) {
      source = result.data;
      shownGrade = hook.grade;
      filtered = filterSchema(result.data, hook.grade, hook.grades);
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

interface SortMenu { trigger: HTMLElement; rerender: () => void; observer: Observer }

function findSortMenu(root: Document): SortMenu | undefined {
  for (const trigger of root.querySelectorAll<HTMLElement>('[role="combobox"][aria-haspopup="listbox"]')) {
    let fiber = fiberOf(trigger);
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
          return { trigger, observer: value, rerender: () => setSort((sort: object) => ({ ...sort })) };
        }
      }
      break;
    }
  }
  return undefined;
}

export function scanSortMenu(root: Document, grades: Grades | undefined, text: Text, icon: string) {
  const available = grades ? order.map(grade => ({ grade, count: Object.values(grades).filter(value => value === grade).length })).filter(item => item.count) : [];
  const menu = findSortMenu(root);
  if (!menu) return;
  const hook = grades && available.length ? hookInto(menu.observer, grades) : hooks.get(menu.observer);
  if (!available.length || !hook) {
    if (hook?.grade) { hook.grade = undefined; menu.rerender(); }
    root.querySelectorAll('.pt-option, .pt-active').forEach(element => element.remove());
    return;
  }

  const active = menu.trigger.querySelector<HTMLElement>('.pt-active');
  if ((active?.dataset.grade ?? '') !== (hook.grade ?? '')) {
    active?.remove();
    if (hook.grade) {
      const mark = root.createElement('span');
      mark.className = `pt-active pt-${hook.grade}`;
      mark.dataset.grade = hook.grade;
      mark.title = text.gradeFilter[hook.grade];
      mark.innerHTML = icon;
      menu.trigger.appendChild(mark);
    }
  }

  if (menu.trigger.getAttribute('aria-expanded') !== 'true') return;
  const id = menu.trigger.getAttribute('aria-controls');
  const boxes = [...root.querySelectorAll<HTMLElement>('[role="listbox"]')];
  const box = boxes.find(item => id && item.id === id) ?? (boxes.length === 1 ? boxes[0] : undefined);
  const native = box?.querySelector<HTMLElement>('[role="option"]:not(.pt-option)');
  if (!box || !native || box.querySelector('.pt-option')) return;
  const add = (grade: Grade | undefined, label: string) => {
    const option = root.createElement('div');
    option.className = `${native.className} pt-option`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(hook.grade === grade));
    if (grade) {
      const image = root.createElement('span');
      image.className = `pt-${grade}`;
      image.innerHTML = icon;
      option.appendChild(image);
    }
    option.append(label);
    option.addEventListener('click', event => {
      event.stopPropagation();
      hook.grade = grade;
      menu.rerender();
      // Choosing the current sort again closes the menu the way Steam does.
      box.querySelector<HTMLElement>('[role="option"][data-selected="true"]')?.click();
    });
    box.appendChild(option);
  };
  if (hook.grade) add(undefined, text.allTrophies);
  for (const { grade, count } of available) add(grade, `${text.gradeFilter[grade]} (${count})`);
}

/** Shows every achievement again on the open page. */
export function clearFilter(root: Document) {
  const menu = findSortMenu(root);
  const hook = menu && hooks.get(menu.observer);
  if (hook?.grade) { hook.grade = undefined; menu!.rerender(); }
}
