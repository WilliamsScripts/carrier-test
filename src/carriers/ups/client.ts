import { CarrierClient } from "../../core/carrier.js";
import { HttpClient } from "../../core/http.js";
import {
  RateQuote,
  RateQuoteSchema,
  RateRequest,
} from "../../domain/models.js";
import { IntegrationError } from "../../errors/integration-error.js";
import { UpsAuthClient } from "./auth.js";
import { UpsRatingResponseSchema } from "./schemas.js";

const UPS_SERVICE_NAMES: Record<string, string> = {
  "01": "UPS Next Day Air",
  "02": "UPS 2nd Day Air",
  "03": "UPS Ground",
};

export class UpsRateClient implements CarrierClient {
  readonly carrierCode = "UPS";

  constructor(
    private readonly http: HttpClient,
    private readonly auth: UpsAuthClient,
    private readonly cfg: {
      baseUrl: string;
      timeoutMs: number;
      shipperNumber?: string;
    },
  ) {}

  async getRates(request: RateRequest): Promise<RateQuote[]> {
    const token = await this.auth.getAccessToken();
    const payload = buildUpsRatePayload(request, this.cfg.shipperNumber);

    let response;
    try {
      response = await this.http.post({
        url: `${this.cfg.baseUrl}/api/rating/v2409/Rate`,
        timeoutMs: this.cfg.timeoutMs,
        headers: {
          Authorization: `Bearer ${token}`,
          transId: `rate-${Date.now()}`,
          transactionSrc: "carrier-integration-service",
        },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new IntegrationError(
          "NETWORK_TIMEOUT",
          "UPS rate request timed out",
        );
      }
      throw new IntegrationError(
        "NETWORK_ERROR",
        "UPS rate request failed",
        error,
      );
    }

    if (response.status === 429) {
      throw new IntegrationError(
        "RATE_LIMITED",
        "UPS rate limit exceeded",
        response.body,
        response.status,
      );
    }

    if (response.status >= 400) {
      throw new IntegrationError(
        "UPSTREAM_ERROR",
        "UPS rate request failed",
        response.body,
        response.status,
      );
    }

    const json = parseJson(response.body);
    const parsed = UpsRatingResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new IntegrationError(
        "MALFORMED_RESPONSE",
        "UPS rating response schema mismatch",
        parsed.error.flatten(),
      );
    }

    const ratedShipments = Array.isArray(parsed.data.RateResponse.RatedShipment)
      ? parsed.data.RateResponse.RatedShipment
      : [parsed.data.RateResponse.RatedShipment];

    return ratedShipments.map((shipment: any) => {
      const quote: RateQuote = {
        carrier: this.carrierCode,
        serviceCode: shipment.Service.Code,
        serviceName:
          shipment.Service.Description ??
          UPS_SERVICE_NAMES[shipment.Service.Code] ??
          "Unknown UPS Service",
        totalCharge: {
          amount: Number(shipment.TotalCharges.MonetaryValue),
          currencyCode: shipment.TotalCharges.CurrencyCode,
        },
        deliveryDays: shipment.GuaranteedDelivery?.BusinessDaysInTransit
          ? Number(shipment.GuaranteedDelivery.BusinessDaysInTransit)
          : null,
      };

      return RateQuoteSchema.parse(quote);
    });
  }
}

export function buildUpsRatePayload(
  request: RateRequest,
  shipperNumber?: string,
) {
  return {
    RateRequest: {
      Request: {
        RequestOption: "Shop",
      },
      Shipment: {
        Shipper: {
          Name: "Shipper",
          ShipperNumber: shipperNumber,
          Address: {
            City: request.shipper.city,
            StateProvinceCode: request.shipper.stateProvinceCode,
            PostalCode: request.shipper.postalCode,
            CountryCode: request.shipper.countryCode,
          },
        },
        ShipTo: {
          Name: "Recipient",
          Address: {
            City: request.recipient.city,
            StateProvinceCode: request.recipient.stateProvinceCode,
            PostalCode: request.recipient.postalCode,
            CountryCode: request.recipient.countryCode,
          },
        },
        Service: request.serviceCode
          ? {
              Code: request.serviceCode,
            }
          : undefined,
        Package: request.packages.map((pkg) => ({
          PackagingType: {
            Code: mapPackagingCode(pkg.packagingType),
          },
          Dimensions: {
            UnitOfMeasurement: {
              Code: pkg.dimensions.unit,
            },
            Length: pkg.dimensions.length.toString(),
            Width: pkg.dimensions.width.toString(),
            Height: pkg.dimensions.height.toString(),
          },
          PackageWeight: {
            UnitOfMeasurement: {
              Code: pkg.weight.unit,
            },
            Weight: pkg.weight.value.toString(),
          },
        })),
      },
    },
  };
}

function mapPackagingCode(
  type: RateRequest["packages"][number]["packagingType"],
) {
  switch (type) {
    case "YOUR_PACKAGING":
      return "02";
    case "UPS_PAK":
      return "04";
    case "UPS_BOX":
      return "21";
  }
}

function parseJson(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    throw new IntegrationError(
      "MALFORMED_RESPONSE",
      "UPS rate response was not valid JSON",
      raw,
    );
  }
}
