/** Antes de quitar una fila, pasa el foco a su vecina o, si era la única, a `fallback` dentro del panel. */
export function focusAfterRemove(button: HTMLElement, fallback: string): void {
  const li = button.closest('li');
  const near = li?.nextElementSibling ?? li?.previousElementSibling;
  const panel = button.closest('ul')?.parentElement;
  (near?.querySelector<HTMLElement>('button.x') ?? panel?.querySelector<HTMLElement>(fallback))?.focus();
}
