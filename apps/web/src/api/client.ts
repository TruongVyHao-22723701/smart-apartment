import createClient from 'openapi-fetch';
import type { paths } from './schema';

/** Typed API client; paths and bodies come from the generated `schema.ts` (T08-L0A-8). */
export const createApiClient = (baseUrl = '/api/v1') => createClient<paths>({ baseUrl });
