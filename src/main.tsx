import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { purgeStoredCache } from './coingecko';
import './styles.css';

purgeStoredCache(localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
