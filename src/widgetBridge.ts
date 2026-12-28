/** El plugin nativo WidgetBridge. Capacitor solo deja registrarlo una vez. */
import { registerPlugin } from '@capacitor/core';
import type { TorontoQuote } from './eodhd';

interface WidgetBridge {
  reserve(data: { used: number }): Promise<{ calls: number }>;
  fitsAlert(data: { symbol: string; used: number }): Promise<{ fits: boolean }>;
  loadKeys(): Promise<Record<string, string>>;
  saveKey(data: { name: string; value: string }): Promise<void>;
  torontoQuote(data: { ticker: string }): Promise<TorontoQuote>;
  alphaDaily(data: { ticker: string }): Promise<{ body: string; at: number }>;
  sync(data: { symbols: string; alerts: string; drawings: string; api: string; lang: string }): Promise<{ fired: Record<string, number> }>;
  askNotifications(): Promise<void>;
  addListener(event: 'openSymbol', listener: (data: { symbol?: string }) => void): Promise<unknown>;
}

export const widgetBridge = registerPlugin<WidgetBridge>('WidgetBridge');
