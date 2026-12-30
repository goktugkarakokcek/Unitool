import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { cleanupLegacyServiceWorkers } from './lib/swCleanup';

// Ensure legacy v4.4 Service Worker cache (unitool-static-v4.4) is evicted on startup
void cleanupLegacyServiceWorkers();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
