/** Texto de un error capturado, sea o no un Error. */
export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
