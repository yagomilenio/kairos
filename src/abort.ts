import { tr } from './i18n';
/** AbortSignal.any y AbortSignal.timeout faltan en WebViews de Android sin actualizar. */
export function timeoutSignal(ms: number, signal?: AbortSignal): AbortSignal {
  const ac = new AbortController();
  if (signal?.aborted) {
    ac.abort(signal.reason);
    return ac.signal;
  }
  const onAbort = () => done(signal?.reason);
  const done = (reason: unknown) => {
    clearTimeout(id);
    signal?.removeEventListener('abort', onAbort);
    ac.abort(reason);
  };
  const id = setTimeout(() => done(new DOMException(tr('La consulta ha tardado demasiado', 'The request took too long'), 'TimeoutError')), ms);
  signal?.addEventListener('abort', onAbort);
  return ac.signal;
}
