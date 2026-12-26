import { useEffect, useRef, useState } from 'react';

/** Lleva el foco al panel al abrirlo y lo devuelve a quien lo abrió al cerrarlo. */
export function usePanelFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  // Se lee al renderizar, antes de que el panel oculte o desplace nada.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const panel = ref.current;
    panel?.focus();
    return () => {
      const active = document.activeElement;
      // Si el foco ya está en otro control, no se le quita.
      if (active === document.body || panel?.contains(active)) opener?.focus();
    };
  }, [opener]);

  return ref;
}
