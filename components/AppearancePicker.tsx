'use client';

import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { setThemeChoice, type Theme, type ThemeChoice } from '@/lib/theme';
import { useThemeChoice } from '@/lib/use-theme';

const options: Array<{ value: ThemeChoice; label: string; icon: typeof Sun; shown: Theme[] }> = [
  { value: 'system', label: '跟随系统', icon: Monitor, shown: ['light', 'dark'] },
  { value: 'light', label: '浅色', icon: Sun, shown: ['light'] },
  { value: 'dark', label: '深色', icon: Moon, shown: ['dark'] },
];

/** Each option draws a small window in its own theme. The choice applies at once. */
export default function AppearancePicker() {
  useLocale();
  const choice = useThemeChoice();
  return <fieldset className="appearance-picker">
    <legend>{t('外观')}<small>{t('更改会立即生效。')}</small></legend>
    <div className="appearance-options">{options.map(({ value, label, icon: Icon, shown }) => <label key={value}>
      <input type="radio" name="appearance" value={value} checked={choice === value} onChange={() => setThemeChoice(value)} />
      <span className="appearance-art" aria-hidden="true">{shown.map(theme => <i key={theme} data-theme={theme}><b /><b /><b /></i>)}</span>
      <span className="appearance-name"><Icon size={15} aria-hidden="true" />{t(label)}{choice === value && <Check className="appearance-tick" size={15} aria-hidden="true" />}</span>
    </label>)}</div>
  </fieldset>;
}
