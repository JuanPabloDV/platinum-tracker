export type BadgeStyle = 'trophy' | 'percent';

export interface Settings {
  badgeStyle: BadgeStyle;
  minAchievements: number;
  keepWithDlc: boolean;
  showDate: boolean;
  showGrades: boolean;
  notifyUpdates: boolean;
}

export const defaults: Settings = { badgeStyle: 'trophy', minAchievements: 5, keepWithDlc: true, showDate: true, showGrades: true, notifyUpdates: true };

export function withSetting(settings: Settings, key: string, value: unknown): Settings {
  if (key === 'badgeStyle') return { ...settings, badgeStyle: value === 'percent' ? 'percent' : 'trophy' };
  if (key === 'minAchievements') return { ...settings, minAchievements: Number(value) || defaults.minAchievements };
  if (key === 'keepWithDlc' || key === 'showDate' || key === 'showGrades' || key === 'notifyUpdates') return { ...settings, [key]: value !== false };
  return settings;
}
