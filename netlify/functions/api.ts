import { createApiHandler } from '../../services/api/src/handler';
import { netlifyEnv } from '../env';

const { handle } = createApiHandler(netlifyEnv());

export default (request: Request, context: { ip: string }): Promise<Response> => {
  const url = new URL(request.url);
  return handle({
    method: request.method,
    path: url.pathname + url.search,
    remoteAddress: context.ip,
    origin: request.headers.get('origin') ?? undefined,
    authorization: request.headers.get('authorization') ?? undefined,
    apiKey: request.headers.get('x-api-key') ?? undefined,
  });
};

export const config = { path: ['/health', '/v1/*', '/relay/*'] };
