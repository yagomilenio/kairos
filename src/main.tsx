import './storageFallback';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ALPHA_KEY_STORAGE } from './alphavantage';
import { EODHD_KEY_STORAGE } from './eodhd';
import { purgeStoredCache } from './coingecko';
import { initKeys } from './keys';
import { API_TOKEN_STORAGE } from './apiSource';
import { initNativeBack } from './native-back';
import { Root } from './Root';
import './styles.css';
import { TWELVE_KEY_STORAGE } from './twelvedata';
import { initWidgetSync } from './widgetSync';

purgeStoredCache(localStorage);
initNativeBack();
void initKeys([TWELVE_KEY_STORAGE, ALPHA_KEY_STORAGE, EODHD_KEY_STORAGE, API_TOKEN_STORAGE]).then(() => {
  initWidgetSync();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
});
