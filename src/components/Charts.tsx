import type { ReactNode } from 'react'

export interface Slice {
  id: string
  name: string
  icon: ReactNode
  value: number
  color: string
}

/** 中心 (cx,cy) 半径 r・角度 angle（12時方向を0、時計回り）の円周上の点 */
function pointOnCircle(cx: number, cy: number, r: number, angle: number) {
  return { x: cx + r * Math.sin(angle), y: cy - r * Math.cos(angle) }
}

/** ドーナツグラフ。外部ライブラリを使わず SVG の円弧で描く */
export function Donut({ slices, total, caption, size = 190, thickness = 34 }: {
  slices: Slice[]
  total: number
  caption: string
  size?: number
  thickness?: number
}) {
  const cx = size / 2
  const cy = size / 2
  const r = (size - thickness) / 2
  const full = total > 0 && slices.length === 1
  let acc = 0

  return (
    <svg className="donut" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img">
      <circle
        cx={cx} cy={cy} r={r}
        fill="none" stroke="var(--border)" strokeWidth={thickness}
      />
      {full ? (
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={slices[0].color} strokeWidth={thickness} />
      ) : (
        slices.map(s => {
          if (total <= 0 || s.value <= 0) return null
          const startAngle = (acc / total) * 2 * Math.PI
          acc += s.value
          const endAngle = (acc / total) * 2 * Math.PI
          const start = pointOnCircle(cx, cy, r, startAngle)
          const end = pointOnCircle(cx, cy, r, endAngle)
          const largeArc = endAngle - startAngle > Math.PI ? 1 : 0
          return (
            <path
              key={s.id}
              d={`M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`}
              fill="none" stroke={s.color} strokeWidth={thickness} strokeLinecap="butt"
            />
          )
        })
      )}
      <text x={cx} y={cy - 2} textAnchor="middle" className="donut-total">
        {total.toLocaleString()}円
      </text>
      <text x={cx} y={cy + 18} textAnchor="middle" className="donut-caption">
        {caption}
      </text>
    </svg>
  )
}

/** 月別などの棒グラフ */
/** 1.4万 のように縮めた金額。1万未満はそのまま */
function shortYen(n: number) {
  if (n < 10000) return n.toLocaleString()
  const man = n / 10000
  return `${man >= 10 ? Math.round(man) : Math.round(man * 10) / 10}万`
}

export function Bars({ data, color, highlight }: {
  data: { key: string; label: string; value: number }[]
  color: string
  highlight?: string
}) {
  const max = Math.max(1, ...data.map(d => d.value))
  // 本数が多いとスマホ幅で数字が重なるので、万単位に縮めて出す
  const compact = data.length > 6

  return (
    <div className="bar-chart">
      {data.map(d => (
        <div key={d.key} className="bar-col">
          <span className="bar-value">{d.value > 0 ? (compact ? shortYen(d.value) : d.value.toLocaleString()) : ''}</span>
          <span className="bar-stack">
            <span
              className="bar-bar"
              style={{
                height: `${(d.value / max) * 100}%`,
                background: color,
                opacity: highlight && highlight !== d.key ? 0.45 : 1,
              }}
            />
          </span>
          <span className="bar-label">{d.label}</span>
        </div>
      ))}
    </div>
  )
}

export const INCOME_COLOR = '#38a169'
export const EXPENSE_COLOR = '#e53e3e'

export interface FlowPoint {
  key: string
  label: string
  income: number
  expense: number
}

/**
 * 期間ごとの収入と支出を左右に並べた棒グラフ。
 * 赤と緑は色覚によって見分けにくいので、並び順（収入が左）と凡例でも区別できるようにしている。
 * 列をタップするとその期間を選ぶ。
 */
export function FlowBars({ data, highlight, onSelect }: {
  data: FlowPoint[]
  highlight?: string
  onSelect?: (key: string) => void
}) {
  const max = Math.max(1, ...data.map(d => Math.max(d.income, d.expense)))

  return (
    <div className="flow-chart">
      <div className="flow-legend">
        <span><i style={{ background: INCOME_COLOR }} />収入</span>
        <span><i style={{ background: EXPENSE_COLOR }} />支出</span>
      </div>
      <div className="bar-chart flow-bars">
        {data.map(d => {
          const dim = highlight !== undefined && highlight !== d.key
          return (
            <button
              key={d.key}
              type="button"
              className={`bar-col flow-col${highlight === d.key ? " active" : ""}`}
              title={`${d.label}　収入 ${d.income.toLocaleString()}円 ／ 支出 ${d.expense.toLocaleString()}円 ／ 収支 ${(d.income - d.expense).toLocaleString()}円`}
              onClick={() => onSelect?.(d.key)}
            >
              <span className="bar-stack flow-pair" style={{ opacity: dim ? 0.4 : 1 }}>
                <span className="flow-bar" style={{ height: `${(d.income / max) * 100}%`, background: INCOME_COLOR }} />
                <span className="flow-bar" style={{ height: `${(d.expense / max) * 100}%`, background: EXPENSE_COLOR }} />
              </span>
              <span className="bar-label">{d.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
