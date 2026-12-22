import { z } from 'zod'

export const MortgageInput = z.object({
  price: z.number().positive().max(100_000_000),
  downPaymentPct: z.number().min(0).max(100),
  ratePct: z.number().min(0).max(25),
  years: z.union([z.literal(15), z.literal(20), z.literal(30)]),
  taxPct: z.number().min(0).max(5).default(1.1),
  insurancePerYear: z.number().min(0).max(100_000).default(1500),
})
export type MortgageInput = z.input<typeof MortgageInput>

/** Standard amortized monthly payment, plus property tax and insurance. */
export function mortgage(input: MortgageInput) {
  const i = MortgageInput.parse(input)
  const loan = i.price * (1 - i.downPaymentPct / 100)
  const n = i.years * 12
  const r = i.ratePct / 100 / 12
  const principalAndInterest = loan === 0 ? 0 : r === 0 ? loan / n : (loan * r) / (1 - Math.pow(1 + r, -n))
  const tax = (i.price * i.taxPct) / 100 / 12
  const insurance = i.insurancePerYear / 12
  return {
    loan: Math.round(loan),
    principalAndInterest: Math.round(principalAndInterest),
    tax: Math.round(tax),
    insurance: Math.round(insurance),
    total: Math.round(principalAndInterest + tax + insurance),
    totalInterest: Math.round(principalAndInterest * n - loan),
  }
}
