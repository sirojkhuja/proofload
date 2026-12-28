import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource-variable/golos-text';
import '@xyflow/react/dist/base.css';
import './styles.css';
import { current, loadTexts } from './app/language.ts';

document.documentElement.lang = current.info.locale;
// Load the translations first, so every module can use them from its first line.
await loadTexts('interface', 'catalogue');
const { App } = await import('./app/App.tsx');
const { startAccount } = await import('./account/account.ts');
void startAccount();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
