import { memo, useId, useMemo } from 'react'
import './setup.css'

export const SetupCrest = memo(function SetupCrest({ step }: { step: number }) {
  const uid = useId()
  const ribbons = useMemo(
    () =>
      Array.from({ length: 78 }, (_, k) => {
        const t = k / 77
        let d = ''
        for (let i = 0; i <= 390; i++) {
          const x = i / 390,
            g = (c: number, w: number) => Math.exp(-Math.pow((x - c) / w, 2))
          const height = 178 * g(0.5, 0.207) + 24 * g(0.29, 0.22) + 40 * g(0.73, 0.12)
          const phase = x * 13.5 + t * 4 + Math.sin(x * 9 + t * 3) * 1.32 + step * 0.65
          const y =
            275 +
            height * (0.82 * Math.sin(phase) + 0.24 * Math.cos(x * 28 - t * 2.2)) * (0.65 + 0.35 * Math.cos(t * 4 - 2)) +
            (t - 0.5) * 22
          d += (i ? 'L' : 'M') + (x * 700).toFixed(1) + ' ' + y.toFixed(1)
        }
        return d
      }),
    [step],
  )
  return (
    <div className="crest" aria-hidden="true">
      <svg viewBox="0 0 700 550">
        <defs>
          <linearGradient id={uid}>
            <stop stopColor="var(--fg-coral)" stopOpacity="0" />
            {['coral', 'amber', 'mint', 'peri'].map((c, i) => (
              <stop key={c} offset={0.22 + 0.185 * i} stopColor={'var(--fg-' + c + ')'} />
            ))}
            <stop offset="1" stopColor="var(--fg-peri)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[250, 196, 142, 88].map((r) => (
          <circle
            cx="350"
            cy="275"
            key={r}
            r={r}
            fill="none"
            stroke="var(--fg-line)"
            strokeDasharray={r === 196 ? '2 6' : 'none'}
          />
        ))}
        {Array.from({ length: 120 }, (_, i) => (
          <path
            d={'M350 25v' + (i % 5 === 0 ? 10 : 4)}
            transform={'rotate(' + i * 3 + ' 350 275)'}
            key={i}
            stroke="var(--fg-line-strong)"
          />
        ))}
        <g stroke={'url(#' + uid + ')'} fill="none">
          {ribbons.map((d, i) => (
            <path
              key={i}
              d={d}
              strokeWidth={i % 13 === 0 ? 1.6 : 0.93}
              opacity={0.36 + 0.54 * Math.abs(Math.sin(i * 0.087))}
            />
          ))}
        </g>
      </svg>
    </div>
  )
})
