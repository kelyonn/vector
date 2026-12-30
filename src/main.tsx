import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@fontsource/unbounded/latin-500.css';
import '@fontsource/unbounded/latin-800.css';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import './app.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
