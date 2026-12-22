import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  PROPERTY_TYPES,
  SearchFilters,
  STATUSES,
  STATUS_LABEL,
  TYPE_LABEL,
  type PropertyType,
} from '@/lib/filters'

const BED_ITEMS = [
  { value: '0', label: 'Any' },
  { value: '1', label: '1+' },
  { value: '2', label: '2+' },
  { value: '3', label: '3+' },
  { value: '4', label: '4+' },
  { value: '5', label: '5+' },
]
const BATH_ITEMS = [
  { value: '0', label: 'Any' },
  { value: '1', label: '1+' },
  { value: '1.5', label: '1.5+' },
  { value: '2', label: '2+' },
  { value: '3', label: '3+' },
]
const STATUS_ITEMS = STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))

type Draft = {
  min_price: string
  max_price: string
  min_beds: string
  min_baths: string
  types: PropertyType[]
  status: (typeof STATUSES)[number]
}

function toDraft(f: SearchFilters): Draft {
  return {
    min_price: f.min_price !== undefined ? String(f.min_price) : '',
    max_price: f.max_price !== undefined ? String(f.max_price) : '',
    min_beds: String(f.min_beds ?? 0),
    min_baths: String(f.min_baths ?? 0),
    types: f.types ?? [],
    status: f.status ?? 'active',
  }
}

/** The secondary filters. Edits a draft and applies it in one go, validated with zod. */
export function FilterPanel({
  value,
  onApply,
  idPrefix,
}: {
  value: SearchFilters
  onApply: (next: SearchFilters) => void
  idPrefix: string
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(value))
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const id = (s: string) => `${idPrefix}-${s}`

  function apply(e: React.FormEvent) {
    e.preventDefault()
    const parsed = SearchFilters.safeParse({
      ...value,
      min_price: draft.min_price.replace(/[^0-9]/g, '') || undefined,
      max_price: draft.max_price.replace(/[^0-9]/g, '') || undefined,
      min_beds: Number(draft.min_beds) || undefined,
      min_baths: Number(draft.min_baths) || undefined,
      types: draft.types,
      status: draft.status,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the filters')
      return
    }
    setError(null)
    onApply(parsed.data)
  }

  return (
    <form onSubmit={apply} className="space-y-5" noValidate>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Price</legend>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={id('min')}>Minimum</Label>
            <Input
              id={id('min')}
              name="min_price"
              inputMode="numeric"
              autoComplete="off"
              placeholder="No minimum"
              value={draft.min_price}
              onChange={(e) => set('min_price', e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={id('max')}>Maximum</Label>
            <Input
              id={id('max')}
              name="max_price"
              inputMode="numeric"
              autoComplete="off"
              placeholder="No maximum"
              value={draft.max_price}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? id('error') : undefined}
              onChange={(e) => set('max_price', e.target.value)}
            />
          </div>
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={id('beds')}>Bedrooms</Label>
          <Select items={BED_ITEMS} value={draft.min_beds} onValueChange={(v) => set('min_beds', String(v))}>
            <SelectTrigger id={id('beds')} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BED_ITEMS.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id('baths')}>Bathrooms</Label>
          <Select items={BATH_ITEMS} value={draft.min_baths} onValueChange={(v) => set('min_baths', String(v))}>
            <SelectTrigger id={id('baths')} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BATH_ITEMS.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Property type</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {PROPERTY_TYPES.map((t) => (
            <Label key={t} className="flex min-h-9 cursor-pointer items-center gap-2 font-normal">
              <Checkbox
                checked={draft.types.includes(t)}
                onCheckedChange={(on) =>
                  set('types', on ? [...draft.types, t] : draft.types.filter((x) => x !== t))
                }
              />
              {TYPE_LABEL[t]}
            </Label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor={id('status')}>Status</Label>
        <Select items={STATUS_ITEMS} value={draft.status} onValueChange={(v) => set('status', v as Draft['status'])}>
          <SelectTrigger id={id('status')} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ITEMS.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <p id={id('error')} role="alert" className="min-h-5 text-sm text-destructive">
        {error}
      </p>

      <div className="flex gap-2">
        <Button type="submit">Apply filters</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const cleared = toDraft({ status: 'active', sort: value.sort })
            setDraft(cleared)
            setError(null)
          }}
        >
          Clear
        </Button>
      </div>
    </form>
  )
}

/** How many secondary filters are set, for the button label. */
export function countSecondary(f: SearchFilters): number {
  let n = 0
  if (f.min_price !== undefined || f.max_price !== undefined) n++
  if (f.min_beds) n++
  if (f.min_baths) n++
  if (f.types?.length) n++
  if (f.status && f.status !== 'active') n++
  return n
}
