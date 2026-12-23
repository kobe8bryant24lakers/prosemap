import { english, modelErrorTemplates } from './translations.ts';

export type Locale = 'en' | 'zh-CN';
export const LOCALE_STORAGE_KEY = 'prosemap.locale';
const listeners = new Set<() => void>();

/** A saved choice wins. Until there is one, the system's language decides. */
export function firstLocale(saved: string | null | undefined, system: string | undefined): Locale {
  if (saved === 'en' || saved === 'zh-CN') return saved;
  return /^zh(-|$)/i.test(system ?? '') ? 'zh-CN' : 'en';
}

export function readSavedLocale(): Locale {
  const system = typeof document === 'undefined' ? undefined : navigator.language;
  try {
    return firstLocale(globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY), system);
  } catch {
    return firstLocale(null, system);
  }
}

let locale: Locale = readSavedLocale();
export function getLocale(): Locale { return locale; }
export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setLocale(next: Locale) {
  if (next !== 'en' && next !== 'zh-CN') return;
  locale = next;
  try { globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, next); } catch { /* In-memory fallback. */ }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

const uiCopy = { ...modelErrorTemplates, ...english };
const reverse = new Map(Object.entries(uiCopy).map(([zh, en]) => [en, zh]));
const templates = Object.entries(uiCopy).filter(([key]) => /\{\d+\}/.test(key)).map(([zh, en]) => {
  // Diagnostics and Content-Type values can contain their own trailing labels.
  const greedySlot = zh === '无法解析 API 主机名 {0}：{1}。请求地址：{2}' ? '{1}'
    : zh === '模型服务返回了无法识别的内容（Content-Type: {0}）。请检查 API 地址与服务类型。请求地址：{1}' ? '{0}' : null;
  const compile = (value: string) => new RegExp('^' + value.split(/(\{\d+\})/).map((part) => /\{\d+\}/.test(part) ? (part === greedySlot ? '([\\s\\S]*)' : '([\\s\\S]*?)') : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$');
  return { zh, en, zhPattern: compile(zh), enPattern: compile(en) };
});

export function translate(key: string, target: Locale, ...values: Array<string | number>): string {
  const source = target === 'en' ? (uiCopy[key] ?? key) : (reverse.get(key) ?? key);
  return source.replace(/\{(\d+)\}/g, (placeholder, index: string) => values[Number(index)] === undefined ? placeholder : String(values[Number(index)]));
}

/** Translate known UI copy. Interpolated values are never recursively translated. */
export function t(key: string, ...values: Array<string | number>): string {
  return translate(key, locale, ...values);
}

/** Re-localize stored UI notices and backend errors, without touching document text. */
export function uiMessage(message: string): string {
  if (uiCopy[message] !== undefined || reverse.has(message)) return t(message);
  for (const entry of templates) {
    const pattern = locale === 'en' ? entry.zhPattern : entry.enPattern;
    const match = message.match(pattern);
    if (!match) continue;
    const source = locale === 'en' ? entry.zh : entry.en;
    const indices = [...source.matchAll(/\{(\d+)\}/g)].map((part) => Number(part[1]));
    const values: string[] = [];
    indices.forEach((index, offset) => { values[index] = match[offset + 1]; });
    return translate(entry.zh, locale, ...values);
  }
  return message;
}
