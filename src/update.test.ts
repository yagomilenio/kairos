import { describe, expect, it } from 'vitest';
import { isNewer, parseVersion, updateFromRelease } from './update';

describe('parseVersion', () => {
  it('acepta con y sin v', () => {
    expect(parseVersion('v1.2')).toEqual([1, 2]);
    expect(parseVersion('1.0')).toEqual([1, 0]);
    expect(parseVersion('v1')).toEqual([1]);
  });

  it('rechaza lo que no es una versión', () => {
    expect(parseVersion('')).toBeNull();
    expect(parseVersion('beta')).toBeNull();
    expect(parseVersion('1.2-beta')).toBeNull();
  });
});

describe('isNewer', () => {
  it('compara por partes, no como texto', () => {
    expect(isNewer('1.9', 'v1.10')).toBe(true);
    expect(isNewer('1.10', 'v1.9')).toBe(false);
    expect(isNewer('1.1', 'v1.1.1')).toBe(true);
    expect(isNewer('1.1', 'v1.1')).toBe(false);
    expect(isNewer('2.0', 'v1.9')).toBe(false);
  });

  it('ante versiones raras no avisa', () => {
    expect(isNewer('1.0', 'beta')).toBe(false);
    expect(isNewer('', 'v9.9')).toBe(false);
  });
});

describe('updateFromRelease', () => {
  const release = {
    tag_name: 'v1.2',
    assets: [
      { name: 'notas.txt', browser_download_url: 'https://example.com/notas.txt' },
      { name: 'kairos-1.2.apk', browser_download_url: 'https://example.com/kairos-1.2.apk' },
    ],
  };

  it('devuelve la versión y el APK si es más nueva', () => {
    expect(updateFromRelease(release, '1.1')).toEqual({ version: '1.2', apkUrl: 'https://example.com/kairos-1.2.apk' });
  });

  it('no avisa si ya está instalada o no hay APK', () => {
    expect(updateFromRelease(release, '1.2')).toBeNull();
    expect(updateFromRelease({ tag_name: 'v1.2', assets: [] }, '1.1')).toBeNull();
    expect(updateFromRelease(null, '1.1')).toBeNull();
    expect(updateFromRelease({}, '1.1')).toBeNull();
  });
});
