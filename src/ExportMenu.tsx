import { useEffect, useRef } from 'react';

interface Props {
  disabled: boolean;
  onCsv: () => void;
  onPng: () => void;
}

export function ExportMenu({ disabled, onCsv, onPng }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);

  // Un clic fuera cierra el menú.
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

  const choose = (action: () => void) => {
    action();
    close();
  };

  return (
    <details
      ref={ref}
      className="menu export-menu"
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
      <summary>Exportar</summary>
      <div className="menu-body">
        <button onClick={() => choose(onCsv)} disabled={disabled}>
          CSV
        </button>
        <button onClick={() => choose(onPng)} disabled={disabled}>
          PNG
        </button>
      </div>
    </details>
  );
}
