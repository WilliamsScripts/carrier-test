import { CarrierClient } from "./carrier.js";
import { RateRequest, RateRequestSchema } from "../domain/models.js";
import { IntegrationError } from "../errors/integration-error.js";

export class RateService {
  constructor(private readonly carriers: Map<string, CarrierClient>) {}

  async getRates(carrierCode: string, request: RateRequest) {
    const parsed = RateRequestSchema.safeParse(request);
    if (!parsed.success) {
      throw new IntegrationError(
        "VALIDATION_ERROR",
        "Invalid rate request",
        parsed.error.flatten(),
      );
    }

    const carrier = this.carriers.get(carrierCode);
    if (!carrier) {
      throw new IntegrationError(
        "VALIDATION_ERROR",
        `Unsupported carrier ${carrierCode}`,
      );
    }

    return carrier.getRates(parsed.data);
  }
}
