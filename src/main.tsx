import '@fontsource-variable/doto/index.css';
import '@fontsource-variable/geist/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { load } from './app/store';
import { App } from './ui/App';

void load();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
