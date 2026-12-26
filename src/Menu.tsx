import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  label: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}

/** Desplegable que se cierra con Escape, con un clic fuera y al sacar el foco. */
export function Menu({ label, className, children }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const menu = ref.current;
      if (menu?.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Cierra y devuelve el foco al botón del menú, para no perderlo al ocultar las opciones.
  const close = () => {
    const menu = ref.current;
    if (!menu) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  };

  return (
    <details
      ref={ref}
      className={className ? `menu ${className}` : 'menu'}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !ref.current?.open) return;
        // Que no llegue al manejador global de App, que cambiaría de herramienta y deseleccionaría.
        e.stopPropagation();
        close();
      }}
      onBlur={(e) => {
        // Sin destino (p. ej. Safari al pulsar un botón) no se cierra: de eso se ocupa pointerdown.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary>{label}</summary>
      <div className="menu-body">{children(close)}</div>
    </details>
  );
}
