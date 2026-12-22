import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { purgeStoredCache } from './coingecko';
import { Root } from './Root';
import './styles.css';

purgeStoredCache(localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
