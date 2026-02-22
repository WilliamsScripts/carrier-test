import { z } from "zod";

export const AddressSchema = z.object({
  city: z.string().min(1),
  stateProvinceCode: z.string().min(1),
  postalCode: z.string().min(1),
  countryCode: z.string().length(2),
});

export const PackageSchema = z.object({
  packagingType: z.enum(["YOUR_PACKAGING", "UPS_PAK", "UPS_BOX"]),
  weight: z.object({
    value: z.number().positive(),
    unit: z.enum(["LBS", "KGS"]),
  }),
  dimensions: z.object({
    length: z.number().positive(),
    width: z.number().positive(),
    height: z.number().positive(),
    unit: z.enum(["IN", "CM"]),
  }),
});

export const RateRequestSchema = z.object({
  shipper: AddressSchema,
  recipient: AddressSchema,
  packages: z.array(PackageSchema).min(1),
  serviceCode: z.string().optional(),
  shipDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  currencyCode: z.string().length(3).optional(),
});

export const RateQuoteSchema = z.object({
  carrier: z.string(),
  serviceCode: z.string(),
  serviceName: z.string(),
  totalCharge: z.object({
    amount: z.number(),
    currencyCode: z.string().length(3),
  }),
  deliveryDays: z.number().int().nonnegative().nullable(),
});

export type Address = z.infer<typeof AddressSchema>;
export type Parcel = z.infer<typeof PackageSchema>;
export type RateRequest = z.infer<typeof RateRequestSchema>;
export type RateQuote = z.infer<typeof RateQuoteSchema>;
