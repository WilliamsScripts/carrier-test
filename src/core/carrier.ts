import { RateQuote, RateRequest } from "../domain/models.js";

export interface CarrierClient {
  readonly carrierCode: string;
  getRates(request: RateRequest): Promise<RateQuote[]>;
}
