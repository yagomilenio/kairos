/** El plugin nativo WidgetBridge. Capacitor solo deja registrarlo una vez. */
import { registerPlugin } from '@capacitor/core';
import type { TorontoQuote } from './eodhd';

interface WidgetBridge {
  loadKeys(): Promise<Record<string, string>>;
  saveKey(data: { name: string; value: string }): Promise<void>;
  torontoQuote(data: { ticker: string }): Promise<TorontoQuote>;
  /** Código HTTP con el que EODHD responde a la clave; 0 si no se ha podido llegar. */
  checkEodhdKey(data: { value: string }): Promise<{ status: number }>;
  alphaDaily(data: { ticker: string }): Promise<{ body: string; at: number }>;
  sync(data: { symbols: string; alerts: string; api: string }): Promise<{ fired: Record<string, number> }>;
  askNotifications(): Promise<void>;
  addListener(event: 'openSymbol', listener: (data: { symbol?: string }) => void): Promise<unknown>;
}

export const widgetBridge = registerPlugin<WidgetBridge>('WidgetBridge');
