import { createServices } from '../../services/api/src/setup';
import { netlifyEnv } from '../env';

/** Revisa las alertas sin despertar al servidor. */
export default async () => {
  const { adapters, alerts } = createServices(netlifyEnv());
  await alerts.checkAll(new Map(adapters.map((a) => [a.id, a])));
};

export const config = { schedule: '*/15 * * * *' };
