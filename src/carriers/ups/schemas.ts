import { z } from "zod";

export const UpsTokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
  expires_in: z.number().positive(),
});

const MonetaryValueSchema = z.object({
  CurrencyCode: z.string().length(3),
  MonetaryValue: z.string(),
});

const ServiceSchema = z.object({
  Code: z.string(),
  Description: z.string().optional(),
});

const RatedShipmentSchema = z.object({
  Service: ServiceSchema,
  TotalCharges: MonetaryValueSchema,
  GuaranteedDelivery: z
    .object({
      BusinessDaysInTransit: z.string().optional(),
    })
    .optional(),
});

export const UpsRatingResponseSchema = z.object({
  RateResponse: z.object({
    RatedShipment: z.union([RatedShipmentSchema, z.array(RatedShipmentSchema)]),
  }),
});

export type UpsRatingResponse = z.infer<typeof UpsRatingResponseSchema>;
