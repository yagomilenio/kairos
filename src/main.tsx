import { Capacitor } from '@capacitor/core';
import { setReserve } from './rateLimit';
import { widgetBridge } from './widgetBridge';
import './storageFallback';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ALPHA_KEY_STORAGE } from './alphavantage';
import { EODHD_KEY_STORAGE } from './eodhd';
import { MANSA_KEY_STORAGE } from './mansa';
import { SAHMK_KEY_STORAGE } from './sahmk';
import { INDIAN_KEY_STORAGE } from './indianapi';
import { JQUANTS_KEY_STORAGE } from './jquants';
import { NZX_KEY_STORAGE } from './nzxplorer';
import { purgeStoredCache } from './coingecko';
import { SPARCERO_KEY_STORAGE } from './sparcero';
import { lang } from './i18n';
import { initKeys } from './keys';
import { initNativeBack } from './native-back';
import { applyPageMeta } from './pageMeta';
import { Root } from './Root';
import './styles.css';
import { TWELVE_KEY_STORAGE } from './twelvedata';
import { initWidgetSync } from './widgetSync';
import { OANOR_KEY_STORAGE } from './oanor';

purgeStoredCache(localStorage);
initNativeBack();
applyPageMeta(lang);
void initKeys([TWELVE_KEY_STORAGE, ALPHA_KEY_STORAGE, EODHD_KEY_STORAGE, MANSA_KEY_STORAGE, SAHMK_KEY_STORAGE, SPARCERO_KEY_STORAGE, INDIAN_KEY_STORAGE, OANOR_KEY_STORAGE, JQUANTS_KEY_STORAGE, NZX_KEY_STORAGE]).then(() => {
  initWidgetSync();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
});

if (Capacitor.getPlatform() === 'android') setReserve((used) => widgetBridge.reserve({ used }).then((r) => r.calls));
