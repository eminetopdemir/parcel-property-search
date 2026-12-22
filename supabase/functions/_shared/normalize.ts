import { z } from 'npm:zod@3';

/**
 * The raw record shape the (fictional) provider returns. Deliberately messy:
 * prices as "$425,000", areas as "1,850 sqft", status codes, "lat,lng" strings.
 */
export const ProviderListing = z.object({
  listingId: z.string().regex(/^PRV-\d{6}$/),
  addr: z.object({
    line1: z.string().min(1),
    city: z.string().min(1),
    st: z.string().length(2),
    postal: z.union([z.number(), z.string()]),
  }),
  geo: z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/),
  askingPrice: z.string(),
  bedrooms: z.string(),
  bathrooms: z.string(),
  livingArea: z.string(),
  kind: z.enum(['SFR', 'CONDO', 'TH', 'MF', 'LAND']),
  mlsStatus: z.enum(['A', 'P', 'S']),
  remarks: z.string().default(''),
  listDate: z.string(),
  modified: z.string().datetime(),
});
export type ProviderListing = z.infer<typeof ProviderListing>;

const KIND = { SFR: 'house', CONDO: 'condo', TH: 'townhouse', MF: 'multi_family', LAND: 'land' } as const;
const STATUS = { A: 'active', P: 'pending', S: 'sold' } as const;

const digits = (s: string) => Number(s.replace(/[^0-9.]/g, ''));
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** Converts one provider record into a row for public.listings. */
export function normalizeListing(raw: ProviderListing) {
  const [lat, lng] = raw.geo.split(',').map(Number);
  return {
    id: raw.listingId,
    address: raw.addr.line1.trim(),
    city: titleCase(raw.addr.city.trim()),
    state: raw.addr.st.toUpperCase(),
    zip: String(raw.addr.postal).padStart(5, '0'),
    lat,
    lng,
    price: Math.round(digits(raw.askingPrice)),
    beds: Math.round(digits(raw.bedrooms)),
    baths: Math.round(digits(raw.bathrooms) * 2) / 2,
    sqft: Math.round(digits(raw.livingArea)),
    property_type: KIND[raw.kind],
    status: STATUS[raw.mlsStatus],
    description: raw.remarks.trim(),
    listed_at: new Date(raw.listDate + 'T12:00:00Z').toISOString(),
    provider_updated_at: raw.modified,
    synced_at: new Date().toISOString(),
  };
}
