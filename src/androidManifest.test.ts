import { describe, expect, it } from 'vitest';
import manifest from '../android/app/src/main/AndroidManifest.xml?raw';

describe('AndroidManifest', () => {
  it('la configuración del widget no se recrea al cambiar la pantalla o la fuente', () => {
    const activity = manifest.split('<activity').find((a) => a.includes('.widget.ConfigActivity'));
    const handled = activity?.match(/android:configChanges="([^"]*)"/)?.[1].split('|') ?? [];
    // Recrearla descarta lo que el usuario lleva escrito en el formulario.
    expect(handled).toEqual(
      expect.arrayContaining(['orientation', 'screenSize', 'uiMode', 'fontScale', 'density']),
    );
  });
});
