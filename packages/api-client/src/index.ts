// Generated from every service's OpenAPI (`pnpm gen:api`); do not edit schema.d.ts by hand.
// CI regenerates it and fails when the committed copy is stale.
import createClient, { type Client, type ClientOptions } from "openapi-fetch";

import type { components, paths } from "./schema";

export type { components, paths };
export type Schemas = components["schemas"];
export type User = Schemas["User"];
export type TokenResponse = Schemas["TokenResponse"];

export type ApiClient = Client<paths>;

export function createApiClient(options: ClientOptions): ApiClient {
  return createClient<paths>(options);
}
