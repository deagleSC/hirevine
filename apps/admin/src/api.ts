import { createApiClient } from "@hirevine/api-client";
import { AuthClient, authFetch } from "@hirevine/web-core";

import { API_URL } from "./env";

export const auth = new AuthClient(API_URL);
export const api = createApiClient({ baseUrl: API_URL || window.location.origin, fetch: authFetch(auth) });
