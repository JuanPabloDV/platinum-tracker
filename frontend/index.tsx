import { useEffect, useState } from 'react';
import { definePlugin, DialogButton, DropdownItem, Field, pluginConfig, subscribePluginConfig, toaster, ToggleField, usePluginConfig } from 'millennium';
import { watchLaunches } from './missable';
import { startPlatinums } from './platinums';
import { defaults, withSetting, type Settings } from './settings';
import { overviewOf } from './steam';
import { textFor } from './text';
import { openRelease, startUpdates } from './updates';
import { startView } from './view';

let settings: Settings = defaults;
let text = textFor('english');
let refresh = () => {};
let updates: ReturnType<typeof startUpdates> | undefined;

function apply(key: string, value: unknown) {
  settings = withSetting(settings, key, value);
  refresh();
  if (key === 'notifyUpdates') void updates?.check();
}

// Millennium saves a change made in the settings panel but does not send it to
// subscribePluginConfig, so the panel also applies it directly.
function useSetting<T>(key: keyof Settings): [T | undefined, (value: T) => void] {
  const [value, setValue] = usePluginConfig<T>(key);
  return [value, next => { apply(key, next); void setValue(next); }];
}

function Toggle({ name, label, description }: { name: Exclude<keyof Settings, 'badgeStyle' | 'minAchievements'>; label: string; description: string }) {
  const [value, setValue] = useSetting<boolean>(name);
  return <ToggleField label={label} description={description} checked={value !== false} onChange={setValue} />;
}

function UpdateLine() {
  const [update, setUpdate] = useState(updates?.current());
  useEffect(() => updates?.subscribe(() => setUpdate(updates?.current())), []);
  if (!update) return null;
  return <Field label={text.newVersion(update.version)} description={text.usingVersion(update.current)}>
    <DialogButton style={{ padding: '0 16px', whiteSpace: 'nowrap' }} onClick={() => openRelease(update)}>{text.openRelease}</DialogButton>
  </Field>;
}

function SettingsPanel() {
  const words = text.settings;
  const [badge, setBadge] = useSetting<string>('badgeStyle');
  const [minimum, setMinimum] = useSetting<number>('minAchievements');
  return <>
    <UpdateLine />
    <DropdownItem label={words.badge} description={words.badgeInfo} selectedOption={badge ?? defaults.badgeStyle}
      rgOptions={[{ data: 'trophy', label: words.trophy }, { data: 'percent', label: words.percent }]}
      onChange={option => setBadge(option.data)} />
    <DropdownItem label={words.minimum} description={words.minimumInfo} selectedOption={Number(minimum ?? defaults.minAchievements)}
      rgOptions={[{ data: 1, label: words.anyAmount }, ...[5, 10, 20].map(amount => ({ data: amount, label: String(amount) }))]}
      onChange={option => setMinimum(option.data)} />
    <Toggle name="keepWithDlc" label={words.dlc} description={words.dlcInfo} />
    <Toggle name="showDate" label={words.date} description={words.dateInfo} />
    <Toggle name="showGrades" label={words.grades} description={words.gradesInfo} />
    <Toggle name="showMissable" label={words.missable} description={words.missableInfo} />
    <Toggle name="missableNotice" label={words.missableNotice} description={words.missableNoticeInfo} />
    <Toggle name="notifyUpdates" label={words.updates} description={words.updatesInfo} />
  </>;
}

export default definePlugin(async () => {
  let language = 'english';
  try { language = String(await (window as any).SteamClient?.Settings?.GetCurrentLanguage?.() || language).toLowerCase(); } catch { /* keep English */ }
  text = textFor(language);
  for (const key of Object.keys(defaults)) {
    try {
      const value = await pluginConfig.get(key);
      if (value !== undefined && value !== null) settings = withSetting(settings, key, value);
    } catch { /* keep the default */ }
  }
  const platinums = startPlatinums(() => view.refresh(), language);
  const view = startView({ settings: () => settings, text: () => text, recordOf: appid => platinums.recordOf(appid) });
  refresh = view.refresh;
  updates = startUpdates(() => settings.notifyUpdates, () => text);
  const stopLaunches = watchLaunches(() => settings.missableNotice, (appid, count) => {
    toaster.toast({ title: overviewOf(appid)?.display_name ?? 'Platinum Tracker', body: text.missableNotice(count), duration: 10000 });
  });
  const unsubscribe = subscribePluginConfig(apply);
  return {
    title: 'Platinum Tracker',
    icon: <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 2h12v2h4v3a5 5 0 0 1-5 5 6 6 0 0 1-3.5 2.8V18H17v3H7v-3h3.5v-3.2A6 6 0 0 1 7 12a5 5 0 0 1-5-5V4h4z" /></svg>,
    content: <SettingsPanel />,
    onDismount() { refresh = () => {}; unsubscribe(); stopLaunches(); platinums.stop(); view.stop(); updates?.stop(); updates = undefined; },
  };
});
