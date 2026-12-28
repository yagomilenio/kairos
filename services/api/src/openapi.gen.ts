import { writeFileSync } from 'node:fs';
import { openapi } from './openapi';

writeFileSync('packages/contract/openapi.json', `${JSON.stringify(openapi, null, 2)}\n`);
