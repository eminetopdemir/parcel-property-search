import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { compactMoney, money } from '@/lib/filters'
import { shortDate } from '@/lib/time'

type Point = { price: number; changed_at: string }

/** Step line of the asking price. A single point is stated in words, not charted. */
export function PriceHistoryChart({ points, currentPrice }: { points: Point[]; currentPrice: number }) {
  if (points.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        No price changes since it was listed at {money(points[0]?.price ?? currentPrice)}.
      </p>
    )
  }

  // Extend the last price to today so the final step is visible.
  const data = [...points, { price: currentPrice, changed_at: new Date().toISOString() }].map((p) => ({
    t: new Date(p.changed_at).getTime(),
    price: p.price,
  }))
  const first = points[0]!.price
  const change = currentPrice - first

  return (
    <figure>
      <div className="h-48" role="img" aria-label={`Price went from ${money(first)} to ${money(currentPrice)} over ${points.length - 1} changes`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              tick={{ fontSize: 12, fill: 'var(--color-muted)' }}
              axisLine={{ stroke: 'var(--color-rule)' }}
              tickLine={false}
              minTickGap={32}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => compactMoney(v)}
              tick={{ fontSize: 12, fill: 'var(--color-muted)' }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip
              formatter={(v) => [money(Number(v)), 'Price']}
              labelFormatter={(t) => shortDate(new Date(Number(t)).toISOString())}
              contentStyle={{
                borderRadius: 10,
                border: '1px solid var(--color-rule)',
                background: 'var(--color-paper-white)',
                fontSize: 13,
              }}
            />
            <Line type="stepAfter" dataKey="price" stroke="var(--color-chart-line)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 text-sm text-muted-foreground">
        {change < 0 ? `Down ${money(-change)}` : `Up ${money(change)}`} since first listed at {money(first)}.
      </figcaption>
    </figure>
  )
}
