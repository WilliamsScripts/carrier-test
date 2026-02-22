import { describe, expect, it } from "vitest";
import { UpsAuthClient } from "../src/carriers/ups/auth.js";
import { UpsRateClient } from "../src/carriers/ups/client.js";
import { HttpClient } from "../src/core/http.js";
import { RateService } from "../src/core/rate-service.js";
import { IntegrationError } from "../src/errors/integration-error.js";
import { RateRequest } from "../src/domain/models.js";

class StubHttpClient implements HttpClient {
  public calls: Array<{
    url: string;
    headers?: Record<string, string>;
    body: string;
    timeoutMs: number;
  }> = [];

  constructor(
    private readonly responder: (
      callIndex: number,
      url: string,
    ) => { status: number; body: string } | never,
  ) {}

  async post(args: {
    url: string;
    headers?: Record<string, string>;
    body: string;
    timeoutMs: number;
  }) {
    this.calls.push(args);
    const result = this.responder(this.calls.length - 1, args.url);
    return { ...result, headers: {} };
  }
}

const sampleRequest: RateRequest = {
  shipper: {
    city: "New York",
    stateProvinceCode: "NY",
    postalCode: "10001",
    countryCode: "US",
  },
  recipient: {
    city: "Los Angeles",
    stateProvinceCode: "CA",
    postalCode: "90001",
    countryCode: "US",
  },
  packages: [
    {
      packagingType: "YOUR_PACKAGING",
      weight: { value: 5, unit: "LBS" },
      dimensions: { length: 10, width: 8, height: 6, unit: "IN" },
    },
  ],
};

describe("UPS integration flow", () => {
  it("builds request payload and normalizes successful response", async () => {
    const http = new StubHttpClient((i) => {
      if (i === 0) {
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "token-1",
            token_type: "Bearer",
            expires_in: 3600,
          }),
        };
      }

      return {
        status: 200,
        body: JSON.stringify({
          RateResponse: {
            RatedShipment: [
              {
                Service: { Code: "03", Description: "UPS Ground" },
                TotalCharges: { CurrencyCode: "USD", MonetaryValue: "12.34" },
                GuaranteedDelivery: { BusinessDaysInTransit: "4" },
              },
            ],
          },
        }),
      };
    });

    const auth = new UpsAuthClient(http, {
      clientId: "id",
      clientSecret: "secret",
      baseUrl: "https://ups.test",
      timeoutMs: 5000,
    });
    const upsClient = new UpsRateClient(http, auth, {
      baseUrl: "https://ups.test",
      timeoutMs: 5000,
      shipperNumber: "A1B2C3",
    });
    const service = new RateService(new Map([["UPS", upsClient]]));

    const quotes = await service.getRates("UPS", sampleRequest);

    expect(quotes).toEqual([
      {
        carrier: "UPS",
        serviceCode: "03",
        serviceName: "UPS Ground",
        totalCharge: { amount: 12.34, currencyCode: "USD" },
        deliveryDays: 4,
      },
    ]);

    expect(http.calls).toHaveLength(2);
    const payload = JSON.parse(http.calls[1].body);
    expect(payload.RateRequest.Shipment.Shipper.ShipperNumber).toBe("A1B2C3");
    expect(payload.RateRequest.Shipment.Package[0].PackagingType.Code).toBe(
      "02",
    );
    expect(payload.RateRequest.Shipment.ShipTo.Address.PostalCode).toBe(
      "90001",
    );
  });

  it("reuses token and refreshes after expiry", async () => {
    let now = 1_000;

    const http = new StubHttpClient((i, url) => {
      if (url.includes("/oauth/token")) {
        return {
          status: 200,
          body: JSON.stringify({
            access_token: `token-${i}`,
            token_type: "Bearer",
            expires_in: 10,
          }),
        };
      }

      return {
        status: 200,
        body: JSON.stringify({
          RateResponse: {
            RatedShipment: {
              Service: { Code: "03" },
              TotalCharges: { CurrencyCode: "USD", MonetaryValue: "20.00" },
            },
          },
        }),
      };
    });

    const auth = new UpsAuthClient(http, {
      clientId: "id",
      clientSecret: "secret",
      baseUrl: "https://ups.test",
      timeoutMs: 5000,
      nowMs: () => now,
    });

    const client = new UpsRateClient(http, auth, {
      baseUrl: "https://ups.test",
      timeoutMs: 5000,
    });

    await client.getRates(sampleRequest);
    await client.getRates(sampleRequest);
    now += 20_000;
    await client.getRates(sampleRequest);

    const tokenCalls = http.calls.filter((c) => c.url.includes("/oauth/token"));
    expect(tokenCalls).toHaveLength(2);
  });

  it("maps upstream errors into structured IntegrationError", async () => {
    const http = new StubHttpClient((i) => {
      if (i === 0) {
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "token-1",
            token_type: "Bearer",
            expires_in: 3600,
          }),
        };
      }

      return {
        status: 429,
        body: JSON.stringify({
          response: { errors: [{ code: "TOO_MANY_REQUESTS" }] },
        }),
      };
    });

    const client = new UpsRateClient(
      http,
      new UpsAuthClient(http, {
        clientId: "id",
        clientSecret: "secret",
        baseUrl: "https://ups.test",
        timeoutMs: 5000,
      }),
      { baseUrl: "https://ups.test", timeoutMs: 5000 },
    );

    await expect(client.getRates(sampleRequest)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
    });
  });

  it("throws MALFORMED_RESPONSE for bad JSON", async () => {
    const http = new StubHttpClient((i) => {
      if (i === 0) {
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "token-1",
            token_type: "Bearer",
            expires_in: 3600,
          }),
        };
      }

      return {
        status: 200,
        body: "{invalid",
      };
    });

    const client = new UpsRateClient(
      http,
      new UpsAuthClient(http, {
        clientId: "id",
        clientSecret: "secret",
        baseUrl: "https://ups.test",
        timeoutMs: 5000,
      }),
      { baseUrl: "https://ups.test", timeoutMs: 5000 },
    );

    await expect(client.getRates(sampleRequest)).rejects.toMatchObject({
      code: "MALFORMED_RESPONSE",
    });
  });

  it("maps timeout and 5xx errors", async () => {
    const timeoutHttp = new StubHttpClient((i) => {
      if (i === 0) {
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "token-1",
            token_type: "Bearer",
            expires_in: 3600,
          }),
        };
      }

      const abort = new Error("aborted");
      abort.name = "AbortError";
      throw abort;
    });

    const timeoutClient = new UpsRateClient(
      timeoutHttp,
      new UpsAuthClient(timeoutHttp, {
        clientId: "id",
        clientSecret: "secret",
        baseUrl: "https://ups.test",
        timeoutMs: 5000,
      }),
      { baseUrl: "https://ups.test", timeoutMs: 5000 },
    );

    await expect(timeoutClient.getRates(sampleRequest)).rejects.toMatchObject({
      code: "NETWORK_TIMEOUT",
    });

    const errorHttp = new StubHttpClient((i) => {
      if (i === 0) {
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "token-1",
            token_type: "Bearer",
            expires_in: 3600,
          }),
        };
      }
      return { status: 500, body: JSON.stringify({ message: "internal" }) };
    });

    const errorClient = new UpsRateClient(
      errorHttp,
      new UpsAuthClient(errorHttp, {
        clientId: "id",
        clientSecret: "secret",
        baseUrl: "https://ups.test",
        timeoutMs: 5000,
      }),
      { baseUrl: "https://ups.test", timeoutMs: 5000 },
    );

    await expect(errorClient.getRates(sampleRequest)).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
      statusCode: 500,
    });
  });

  it("validates input before external calls", async () => {
    const http = new StubHttpClient(() => ({
      status: 500,
      body: "unexpected",
    }));
    const service = new RateService(
      new Map([
        [
          "UPS",
          new UpsRateClient(
            http,
            new UpsAuthClient(http, {
              clientId: "id",
              clientSecret: "secret",
              baseUrl: "https://ups.test",
              timeoutMs: 5000,
            }),
            { baseUrl: "https://ups.test", timeoutMs: 5000 },
          ),
        ],
      ]),
    );

    const invalid = { ...sampleRequest, packages: [] };
    await expect(
      service.getRates("UPS", invalid as RateRequest),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    expect(http.calls).toHaveLength(0);
  });
});
