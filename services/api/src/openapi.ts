/** Fuente de packages/contract/openapi.json. Tras cambiarlo: npm run contract:generate */
import { INTERVALS } from '../../../src/binance';
import { ROUTES, type RelayProvider } from './relay';

const ref = (path: string) => ({ $ref: `#/components/${path}` });
const schema = (name: string) => ref(`schemas/${name}`);
const string = { type: 'string' };
const number = { type: 'number' };
const epoch = (description: string) => ({ type: 'integer', format: 'int64', description });
const object = (required: string[], properties: object) => ({ type: 'object', required, properties });
const list = (name: string) => ({ type: 'array', items: schema(name) });
const json = (body: object) => ({ 'application/json': { schema: body } });
const ok = (description: string, body: object) => ({ description, content: json(body) });
const error = ref('responses/Error');
const query = (name: string, body: object, extra: object = {}) => ({ name, in: 'query', schema: body, ...extra });
const path = (name: string) => ({ name, in: 'path', required: true, schema: string });
const device = [{ device: [], apiToken: [] }];

/** Rutas del relé que se documentan; el test comprueba que el relé las acepta. */
export const RELAY_PATHS: Record<RelayProvider, readonly string[]> = {
  binance: ['api/v3/klines', 'api/v3/ticker/24hr', 'api/v3/ticker/price'],
  coingecko: ['coins/markets'],
  twelvedata: ['time_series', 'quote', 'symbol_search'],
  alphavantage: ['query'],
  eodhd: ['real-time/{ticker}.TO'],
};

const relayPaths = Object.fromEntries(
  (Object.keys(ROUTES) as RelayProvider[]).flatMap((provider) =>
    RELAY_PATHS[provider].map((route) => [
      `/relay/${provider}/${route}`,
      {
        get: {
          operationId: `relay_${provider}_${route.replace(/\W+/g, '_')}`,
          tags: ['relay'],
          description: 'Mismos parámetros y respuesta que el proveedor. La clave la pone el servidor.',
          ...(route.includes('{ticker}') && { parameters: [path('ticker')] }),
          responses: { '200': ok('Respuesta del proveedor', {}), default: error },
        },
      },
    ]),
  ),
);

export const openapi = {
  openapi: '3.1.0',
  info: { title: 'Kairos API', version: '0.1.0', license: { name: 'MIT', identifier: 'MIT' } },
  security: [{ apiToken: [] }],
  paths: {
    '/health': {
      get: {
        operationId: 'getHealth',
        security: [],
        responses: { '200': ok('Servicio disponible', object(['status'], { status: { type: 'string', const: 'ok' } })) },
      },
    },
    '/v1/search': {
      get: {
        operationId: 'searchSymbols',
        parameters: [query('q', { type: 'string', minLength: 1, maxLength: 40 }, { required: true })],
        responses: { '200': ok('Coincidencias', list('SymbolMatch')), default: error },
      },
    },
    '/v1/quote': {
      get: {
        operationId: 'getQuote',
        parameters: [ref('parameters/Provider'), ref('parameters/Symbol')],
        responses: { '200': ok('Ultimo precio', schema('Quote')), default: error },
      },
    },
    '/v1/candles': {
      get: {
        operationId: 'getCandles',
        parameters: [
          ref('parameters/Provider'),
          ref('parameters/Symbol'),
          query('interval', { type: 'string', enum: [...INTERVALS] }, { required: true }),
          query('limit', { type: 'integer', minimum: 1, maximum: 1000, default: 300 }),
          query('before', { type: 'integer', format: 'int64' }, { description: 'Epoch en milisegundos (devuelve velas anteriores)' }),
        ],
        responses: { '200': ok('Velas en orden ascendente', list('Candle')), default: error },
      },
    },
    '/v1/devices': {
      post: {
        operationId: 'registerDevice',
        responses: { '201': ok('Token del dispositivo, solo se entrega una vez', object(['token'], { token: string })), default: error },
      },
    },
    '/v1/alerts': {
      get: { operationId: 'listAlerts', security: device, responses: { '200': ok('Alertas del dispositivo', list('Alert')), default: error } },
      post: {
        operationId: 'createAlert',
        security: device,
        requestBody: { required: true, content: json(schema('NewAlert')) },
        responses: { '201': ok('Alerta creada', schema('Alert')), default: error },
      },
    },
    '/v1/alerts/{id}': {
      delete: {
        operationId: 'deleteAlert',
        security: device,
        parameters: [path('id')],
        responses: { '204': { description: 'Borrada' }, default: error },
      },
    },
    ...relayPaths,
    '/stream/ws/{stream}': {
      get: {
        operationId: 'streamKlines',
        tags: ['stream'],
        description: 'WebSocket de velas de Binance. El token va como segundo subprotocolo (kairos, base64url).',
        security: [],
        parameters: [path('stream')],
        responses: { '101': { description: 'Conexión WebSocket' } },
      },
    },
  },
  components: {
    securitySchemes: { device: { type: 'http', scheme: 'bearer' }, apiToken: { type: 'apiKey', in: 'header', name: 'x-api-token' } },
    parameters: {
      Provider: query('provider', schema('Provider'), { required: true }),
      Symbol: query('symbol', { type: 'string', minLength: 1, maxLength: 40, pattern: '^[A-Za-z0-9._:/-]+$' }, { required: true }),
    },
    responses: { Error: ok('Error', schema('Error')) },
    schemas: {
      Provider: { type: 'string', enum: Object.keys(ROUTES) },
      SymbolMatch: object(['provider', 'symbol', 'name'], {
        provider: schema('Provider'),
        symbol: string,
        name: string,
        exchange: string,
        type: string,
        currency: string,
      }),
      Quote: object(['price', 'time'], {
        price: number,
        time: epoch('Epoch en milisegundos'),
        changePercent: number,
        currency: string,
        open: number,
        high: number,
        low: number,
        previousClose: number,
      }),
      Candle: object(['time', 'open', 'high', 'low', 'close', 'volume'], {
        time: epoch('Apertura en epoch de milisegundos'),
        open: number,
        high: number,
        low: number,
        close: number,
        volume: number,
      }),
      NewAlert: object(['provider', 'symbol', 'direction', 'price'], {
        provider: schema('Provider'),
        symbol: string,
        direction: { type: 'string', enum: ['above', 'below'] },
        price: { type: 'number', exclusiveMinimum: 0 },
      }),
      Alert: {
        allOf: [
          schema('NewAlert'),
          object(['id'], {
            id: string,
            triggeredAt: epoch('Epoch en milisegundos'),
            checkedAt: epoch('Última comprobación del precio en epoch de milisegundos'),
          }),
        ],
      },
      Error: object(['code', 'message'], {
        code: {
          type: 'string',
          enum: ['bad_request', 'unauthorized', 'forbidden', 'not_found', 'no_data', 'plan_restricted', 'quota_exceeded', 'not_configured', 'upstream_error'],
        },
        message: string,
      }),
    },
  },
};
