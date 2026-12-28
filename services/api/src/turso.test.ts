import { describe, expect, it, vi } from 'vitest';
import { emptyState } from './storage';
import { createTursoStorage } from './turso';

const reply = (rows: unknown[], affected = 0, type = 'ok') =>
  Response.json({ results: [{ type: 'ok' }, { type, response: { result: { rows, affected_row_count: affected } } }, { type: 'ok' }] });

function setup(response: () => Response) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => response());
  const storage = createTursoStorage({ url: 'libsql://db.turso.io', token: 't', fetch });
  const sent = () => JSON.parse(String(fetch.mock.calls.at(-1)![1]!.body)).requests[1].stmt;
  return { storage, fetch, sent };
}

describe('Turso', () => {
  it('sin fila devuelve un estado vacío y la crea al escribir', async () => {
    const { storage, fetch, sent } = setup(() => reply([], 1));
    expect(await storage.read()).toEqual({ version: 0, state: emptyState() });
    expect(fetch.mock.calls[0]![0]).toBe('https://db.turso.io/v2/pipeline');
    expect(await storage.write(0, emptyState())).toBe(true);
    expect(sent().sql).toContain('INSERT OR IGNORE');
  });

  it('lee la versión guardada y solo escribe encima de ella', async () => {
    const row = [{ type: 'integer', value: '3' }, { type: 'text', value: JSON.stringify(emptyState()) }];
    const { storage, sent } = setup(() => reply([row]));
    expect((await storage.read()).version).toBe(3);
    expect(await storage.write(3, emptyState())).toBe(false);
    expect(sent().args[1]).toEqual({ type: 'integer', value: '3' });
  });

  it.each([() => new Response(null, { status: 401 }), () => reply([], 0, 'error')])('falla sin dar nada por guardado', async (response) => {
    await expect(setup(response).storage.read()).rejects.toThrow('Turso');
  });
});
