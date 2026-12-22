import { useId, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { money } from '@/lib/filters'
import { mortgage, MortgageInput } from '@/lib/mortgage'

const TERMS = [
  { value: '30', label: '30 years' },
  { value: '20', label: '20 years' },
  { value: '15', label: '15 years' },
]

export function MortgageCalculator({ price }: { price: number }) {
  const id = useId()
  const [down, setDown] = useState('20')
  const [rate, setRate] = useState('6.5')
  const [term, setTerm] = useState('30')

  const parsed = MortgageInput.safeParse({
    price,
    downPaymentPct: Number(down),
    ratePct: Number(rate),
    years: Number(term),
  })
  const result = parsed.success ? mortgage(parsed.data) : null
  const issue = parsed.success ? null : parsed.error.issues[0]

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border bg-card p-5">
      <h2 id={`${id}-title`}>Monthly payment</h2>
      <p className="mt-1 text-sm text-muted-foreground">An estimate. Your lender's figures will differ.</p>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-down`}>Down payment, %</Label>
          <Input
            id={`${id}-down`}
            inputMode="decimal"
            value={down}
            aria-invalid={issue?.path[0] === 'downPaymentPct'}
            onChange={(e) => setDown(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-rate`}>Interest, %</Label>
          <Input
            id={`${id}-rate`}
            inputMode="decimal"
            value={rate}
            aria-invalid={issue?.path[0] === 'ratePct'}
            onChange={(e) => setRate(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-term`}>Term</Label>
          <Select items={TERMS} value={term} onValueChange={(v) => setTerm(String(v))}>
            <SelectTrigger id={`${id}-term`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TERMS.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div aria-live="polite" className="mt-5">
        {result ? (
          <>
            <p className="font-heading text-3xl font-bold tabular">
              {money(result.total)}
              <span className="ml-1 font-sans text-base font-normal text-muted-foreground">a month</span>
            </p>
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
              <dt className="text-muted-foreground">Principal and interest</dt>
              <dd className="text-right tabular">{money(result.principalAndInterest)}</dd>
              <dt className="text-muted-foreground">Property tax, 1.1% a year</dt>
              <dd className="text-right tabular">{money(result.tax)}</dd>
              <dt className="text-muted-foreground">Home insurance</dt>
              <dd className="text-right tabular">{money(result.insurance)}</dd>
              <dt className="text-muted-foreground">Loan amount</dt>
              <dd className="text-right tabular">{money(result.loan)}</dd>
            </dl>
          </>
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {issue?.path[0] === 'downPaymentPct'
              ? 'Enter a down payment between 0 and 100%.'
              : issue?.path[0] === 'ratePct'
                ? 'Enter an interest rate between 0 and 25%.'
                : 'Check the numbers above.'}
          </p>
        )}
      </div>
    </section>
  )
}
