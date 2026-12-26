/** Sonido del arranque, sintetizado con Web Audio. Devuelve la función que lo corta. */

// [frecuencia en Hz, inicio y duración en segundos], acompasado con la animación acelerada.
const NOTES = [
  [523.25, 0.5, 0.18], // Do5: entra la orden de compra
  [783.99, 2.05, 0.55], // Sol5: aparece el nombre
] as const;
const VOLUME = 0.12;

export function playSplashSound(): () => void {
  if (typeof AudioContext === 'undefined') return () => {};
  const ctx = new AudioContext();
  for (const [freq, at, length] of NOTES) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(VOLUME, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + length);
  }
  return () => void ctx.close();
}
