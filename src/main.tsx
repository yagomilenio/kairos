import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { purgeStoredCache } from './coingecko';
import { initNativeBack } from './native-back';
import { Root } from './Root';
import './styles.css';

purgeStoredCache(localStorage);
initNativeBack();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
