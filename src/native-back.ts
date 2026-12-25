import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useId, useRef } from 'react';

/** Paneles abiertos, del más antiguo al más reciente. */
const closers: (() => void)[] = [];

export function pushBackHandler(close: () => void): () => void {
  closers.push(close);
  return () => {
    const i = closers.lastIndexOf(close);
    if (i >= 0) closers.splice(i, 1);
  };
}

/** Atrás cierra el último panel abierto; si no hay, retrocede en el historial o sale de la app. */
export function handleBack(canGoBack: boolean): void {
  const close = closers[closers.length - 1];
  if (close) close();
  else if (canGoBack) window.history.back();
  else void App.exitApp();
}

export function initNativeBack(): void {
  if (Capacitor.isNativePlatform()) void App.addListener('backButton', (e) => handleBack(e.canGoBack));
}

/**
 * Mientras `open` sea true, atrás llama a `close`: el botón de Android o, en la web, el del navegador,
 * para lo que cada panel ocupa una entrada del historial.
 */
export function useBackClose(open: boolean, close: () => void): void {
  const ref = useRef(close);
  ref.current = close;
  const id = useId();
  useEffect(() => {
    if (!open) return;
    if (Capacitor.isNativePlatform()) return pushBackHandler(() => ref.current());
    history.pushState({ panel: id }, '');
    const onPop = () => {
      if (history.state?.panel !== id) ref.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // cerrado desde la propia interfaz: su entrada sobra
      if (history.state?.panel === id) history.back();
    };
  }, [open, id]);
}
