import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PwaRoot } from './app/PwaRoot';
import { PwaRuntime } from './pwa/runtime';
import './ui/fonts.css';
import './index.css';

const runtime = new PwaRuntime(window.fetch.bind(window), window.location.origin);
window.fetch = runtime.fetch;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PwaRoot runtime={runtime}>
      <App />
    </PwaRoot>
  </StrictMode>,
);
