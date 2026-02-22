import { loadConfig } from "./config/env.js";
import { FetchHttpClient } from "./core/fetch-http-client.js";
import { UpsAuthClient } from "./carriers/ups/auth.js";
import { UpsRateClient } from "./carriers/ups/client.js";
import { RateService } from "./core/rate-service.js";

export * from "./domain/models.js";
export * from "./errors/integration-error.js";
export * from "./core/rate-service.js";

export function buildRateServiceFromEnv() {
  const config = loadConfig();
  const http = new FetchHttpClient();
  const upsAuth = new UpsAuthClient(http, {
    clientId: config.UPS_CLIENT_ID,
    clientSecret: config.UPS_CLIENT_SECRET,
    baseUrl: config.UPS_BASE_URL,
    timeoutMs: config.UPS_TIMEOUT_MS,
  });

  const upsClient = new UpsRateClient(http, upsAuth, {
    baseUrl: config.UPS_BASE_URL,
    timeoutMs: config.UPS_TIMEOUT_MS,
  });

  return new RateService(new Map([["UPS", upsClient]]));
}
