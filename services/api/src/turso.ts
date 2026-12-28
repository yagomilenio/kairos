import { emptyState, parseState, type AlertStorage } from './storage';

export interface TursoOptions {
  url: string;
  token: string;
  fetch?: typeof globalThis.fetch;
}

type Cell = { type: string; value?: string };
interface Result {
  type: 'ok' | 'error';
  response?: { result?: { rows: Cell[][]; affected_row_count: number } };
}

const CREATE = 'CREATE TABLE IF NOT EXISTS kairos_alerts (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, data TEXT NOT NULL)';
const integer = (value: number) => ({ type: 'integer', value: String(value) });
const text = (value: string) => ({ type: 'text', value });

/** Todo el estado en una fila con versión, por la API HTTP de Turso. */
export function createTursoStorage({ url, token, fetch = globalThis.fetch }: TursoOptions): AlertStorage {
  const endpoint = `${url.replace(/^libsql:/, 'https:').replace(/\/$/, '')}/v2/pipeline`;

  async function execute(sql: string, args: object[] = []) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql: CREATE } }, { type: 'execute', stmt: { sql, args } }, { type: 'close' }] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Turso respondió ${response.status}`);
    const { results } = (await response.json()) as { results: Result[] };
    const result = results[1]?.response?.result;
    if (results.some((r) => r.type !== 'ok') || !result) throw new Error('Turso rechazó la consulta');
    return result;
  }

  return {
    async read() {
      const [row] = (await execute('SELECT version, data FROM kairos_alerts WHERE id = 1')).rows;
      if (!row) return { version: 0, state: emptyState() };
      return { version: Number(row[0]?.value), state: parseState(row[1]?.value ?? '') };
    },
    async write(version, state) {
      const data = text(JSON.stringify(state));
      const result = version
        ? await execute('UPDATE kairos_alerts SET version = version + 1, data = ? WHERE id = 1 AND version = ?', [data, integer(version)])
        : await execute('INSERT OR IGNORE INTO kairos_alerts (id, version, data) VALUES (1, 1, ?)', [data]);
      return result.affected_row_count === 1;
    },
  };
}
