import type { PropertyType } from '@/lib/filters'

/**
 * A neutral, generated stand-in for a listing photo. Deterministic per listing
 * id, drawn from the property type. No stock photography.
 */
const TINTS = ['var(--thumb-1)', 'var(--thumb-2)', 'var(--thumb-3)', 'var(--thumb-4)']

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function ListingThumb({
  id,
  type,
  className,
  label,
  fit = 'slice',
}: {
  id: string
  type: PropertyType
  className?: string
  label?: string
  /** 'slice' fills small thumbnails; 'meet' keeps the whole drawing on the detail page. */
  fit?: 'slice' | 'meet'
}) {
  const h = hash(id)
  const tint = TINTS[h % TINTS.length]
  const shift = (h >> 3) % 24
  const stroke = 'var(--color-ink-2)'
  const fill = 'var(--color-paper-white)'

  return (
    <svg
      viewBox="0 0 160 120"
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      preserveAspectRatio={`xMidYMid ${fit}`}
    >
      <rect width="160" height="120" fill={tint} />
      <line x1="0" y1="96" x2="160" y2="96" stroke={stroke} strokeOpacity="0.25" />
      <g stroke={stroke} strokeOpacity="0.55" strokeWidth="1.25" fill={fill} strokeLinejoin="round">
        {type === 'house' && (
          <g transform={`translate(${shift},0)`}>
            <path d="M42 96V58l34-24 34 24v38z" />
            <rect x="68" y="72" width="16" height="24" />
            <rect x="50" y="64" width="12" height="10" />
            <rect x="92" y="64" width="12" height="10" />
          </g>
        )}
        {type === 'condo' && (
          <g transform={`translate(${shift},0)`}>
            <rect x="52" y="22" width="56" height="74" />
            {[0, 1, 2, 3, 4].map((r) =>
              [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={60 + c * 15} y={30 + r * 13} width="9" height="7" />),
            )}
          </g>
        )}
        {type === 'townhouse' && (
          <g transform={`translate(${shift / 2},0)`}>
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${i * 30},0)`}>
                <path d="M34 96V52l15-12 15 12v44z" />
                <rect x="44" y="78" width="10" height="18" />
                <rect x="43" y="58" width="12" height="9" />
              </g>
            ))}
          </g>
        )}
        {type === 'multi_family' && (
          <g transform={`translate(${shift / 2},0)`}>
            <path d="M30 96V46h100v50z" />
            <path d="M26 46l54-16 54 16" fill="none" />
            {[0, 1, 2, 3].map((c) => (
              <g key={c}>
                <rect x={40 + c * 22} y="54" width="12" height="10" />
                <rect x={40 + c * 22} y="74" width="12" height="10" />
              </g>
            ))}
          </g>
        )}
        {type === 'land' && (
          <g fill="none">
            <path d={`M20 96 Q${60 + shift} ${78 - shift / 3} 140 90`} />
            <path d="M40 96v-14M120 96v-12" />
            <path d="M36 82h8M116 84h8" />
          </g>
        )}
      </g>
    </svg>
  )
}
