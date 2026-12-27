import { afterEach, expect, it, vi } from 'vitest';
import { leftToPhone } from './widgetSync';

const platform = vi.hoisted(() => ({ name: 'android' }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => platform.name },
  registerPlugin: () => ({}),
}));

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['android', 'hidden', true],
  ['android', 'visible', false],
  ['web', 'hidden', false],
])('%s %s', (name, visibilityState, expected) => {
  platform.name = name;
  vi.stubGlobal('document', { visibilityState });
  expect(leftToPhone()).toBe(expected);
});
