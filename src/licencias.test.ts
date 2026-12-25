import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('public/licencias.txt cubre todas las dependencias de la app con su versión', () => {
  const texto = readFileSync('public/licencias.txt', 'utf8');
  const rutas = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8' }).trim().split('\n').slice(1);
  for (const ruta of rutas) {
    const { name, version } = JSON.parse(readFileSync(`${ruta}/package.json`, 'utf8'));
    expect(texto).toContain(`== ${name} ${version} `);
  }
});
