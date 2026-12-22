import { useSyncExternalStore } from 'react';
import { resolvedTheme, subscribeTheme, themeChoice } from './theme';

export const useTheme = () => useSyncExternalStore(subscribeTheme, resolvedTheme, () => 'light' as const);
export const useThemeChoice = () => useSyncExternalStore(subscribeTheme, themeChoice, () => 'system' as const);
