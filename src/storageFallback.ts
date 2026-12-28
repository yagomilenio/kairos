/**
 * Con el almacenamiento bloqueado, el mero acceso a localStorage lanza y la web no llega a pintar.
 * Se sustituye por uno vacío cuyas escrituras fallan, para no dar por guardado lo que se va a perder.
 * Tiene que importarse antes que el resto de la app.
 */
export let storageBlocked = false;

try {
  void window.localStorage;
} catch {
  storageBlocked = true;
  const blocked: Storage = {
    length: 0,
    key: () => null,
    getItem: () => null,
    setItem: () => {
      throw new DOMException('almacenamiento bloqueado', 'SecurityError');
    },
    removeItem: () => {},
    clear: () => {},
  };
  Object.defineProperty(window, 'localStorage', { configurable: true, get: () => blocked });
}
