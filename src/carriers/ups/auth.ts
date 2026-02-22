import { HttpClient } from "../../core/http.js";
import { IntegrationError } from "../../errors/integration-error.js";
import { UpsTokenSchema } from "./schemas.js";

interface CachedToken {
  token: string;
  expiresAtMs: number;
}

export class UpsAuthClient {
  private cachedToken: CachedToken | null = null;

  constructor(
    private readonly http: HttpClient,
    private readonly cfg: {
      clientId: string;
      clientSecret: string;
      baseUrl: string;
      timeoutMs: number;
      nowMs?: () => number;
    },
  ) {}

  async getAccessToken(): Promise<string> {
    const now = this.cfg.nowMs?.() ?? Date.now();
    if (this.cachedToken && this.cachedToken.expiresAtMs > now + 5_000) {
      return this.cachedToken.token;
    }

    const basic = Buffer.from(
      `${this.cfg.clientId}:${this.cfg.clientSecret}`,
    ).toString("base64");

    let response;
    try {
      response = await this.http.post({
        url: `${this.cfg.baseUrl}/security/v1/oauth/token`,
        timeoutMs: this.cfg.timeoutMs,
        headers: {
          Authorization: `Basic ${basic}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new IntegrationError(
          "NETWORK_TIMEOUT",
          "UPS token request timed out",
        );
      }
      throw new IntegrationError(
        "NETWORK_ERROR",
        "UPS token request failed",
        error,
      );
    }

    if (response.status >= 400) {
      throw new IntegrationError(
        "AUTH_ERROR",
        "UPS authentication failed",
        response.body,
        response.status,
      );
    }

    const parsedJson = parseJson(
      response.body,
      "UPS token response was not valid JSON",
    );
    const parsedToken = UpsTokenSchema.safeParse(parsedJson);
    if (!parsedToken.success) {
      throw new IntegrationError(
        "MALFORMED_RESPONSE",
        "UPS token response schema mismatch",
        parsedToken.error.flatten(),
      );
    }

    const expiresAtMs = now + parsedToken.data.expires_in * 1000;
    this.cachedToken = {
      token: parsedToken.data.access_token,
      expiresAtMs,
    };

    return this.cachedToken.token;
  }
}

function parseJson(raw: string, errorMessage: string) {
  try {
    return JSON.parse(raw);
  } catch {
    throw new IntegrationError("MALFORMED_RESPONSE", errorMessage, raw);
  }
}
