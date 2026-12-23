// First, so a chosen theme marks the page before anything renders.
import { subscribeTheme, themeChoice } from '../lib/theme';
import { setNativeTheme, trackWindowButtons } from '../lib/desktop-window';
import { getLocale } from '../lib/i18n';
import { trackPointer } from '../lib/pointer-in-use';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Home from '../app/page';
import '../app/globals.css';

const root = document.getElementById('root');
if (!root) throw new Error('Desktop root element is missing');

document.documentElement.lang = getLocale();
if (themeChoice() !== 'system') void setNativeTheme(themeChoice());
subscribeTheme(() => void setNativeTheme(themeChoice()));
void trackWindowButtons();
trackPointer();

createRoot(root).render(
  <StrictMode>
    <Home />
  </StrictMode>,
);
