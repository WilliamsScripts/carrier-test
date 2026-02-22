export type ErrorCode =
  | "VALIDATION_ERROR"
  | "AUTH_ERROR"
  | "RATE_LIMITED"
  | "UPSTREAM_ERROR"
  | "MALFORMED_RESPONSE"
  | "NETWORK_TIMEOUT"
  | "NETWORK_ERROR";

export class IntegrationError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = "IntegrationError";
  }
}
