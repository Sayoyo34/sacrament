import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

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

/**
 * 棒グラフの列に指を置く／カーソルを合わせると、その列の金額をふきだしで出す。
 * パソコンはカーソルを合わせている間だけ、スマホはタップで出して、もう一度タップかグラフの外で消す。
 */
function useBarTip() {
  const [active, setActive] = useState<string | null>(null)
  // 消すときもふわっと消えるよう、最後に出した列を覚えておき、中身を残したまま透明にする
  const [last, setLast] = useState<string | null>(null)
  if (active && active !== last) setLast(active)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    function onDown(e: globalThis.PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setActive(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [active])

  function colProps(key: string) {
    return {
      onPointerEnter: (e: PointerEvent) => { if (e.pointerType === 'mouse') setActive(key) },
      onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') setActive(null) },
      onPointerUp: (e: PointerEvent) => { if (e.pointerType !== 'mouse') setActive(a => (a === key ? null : key)) },
    }
  }
  return { active, shown: active ?? last, ref, colProps }
}

/** ふきだしの見出し。軸は「○月」だけなので、ここでは年まで入れて YYYY-MM → 2026年11月、YYYY → 2026年 とする */
function tipTitle(key: string, label: string) {
  const ym = key.match(/^(\d{4})-(\d{2})$/)
  if (ym) return `${ym[1]}年${Number(ym[2])}月`
  if (/^\d{4}$/.test(key)) return `${key}年`
  return label
}

/** ふきだし。列の中心に合わせ、端の列ではグラフからはみ出さないよう寄せる */
function BarTip({ index, count, visible, children }: { index: number; count: number; visible: boolean; children: ReactNode }) {
  const center = ((index + 0.5) / count) * 100
  const align = index === 0 && count > 1 ? 'left' : index === count - 1 && count > 1 ? 'right' : 'center'
  const style = align === 'left'
    ? { left: 0 }
    : align === 'right'
      ? { right: 0 }
      : { left: `${center}%`, transform: 'translateX(-50%)' }
  return <div className={`bar-tip${visible ? '' : ' hide'}`} role="status" aria-hidden={!visible} style={style}>{children}</div>
}

/** 月別などの棒グラフ。金額は列に触れたときだけ出す */
export function Bars({ data, color, highlight }: {
  data: { key: string; label: string; value: number }[]
  color: string
  highlight?: string
}) {
  const max = Math.max(1, ...data.map(d => d.value))
  const { active, shown, ref, colProps } = useBarTip()
  const tipIndex = data.findIndex(d => d.key === shown)

  return (
    <div className={`bar-chart has-tip${data.length > 6 ? ' many' : ''}`} ref={ref}>
      {tipIndex >= 0 && (
        <BarTip index={tipIndex} count={data.length} visible={active !== null}>
          <span className="bar-tip-label">{tipTitle(data[tipIndex].key, data[tipIndex].label)}</span>
          <span className="bar-tip-value">{data[tipIndex].value.toLocaleString()}円</span>
        </BarTip>
      )}
      {data.map(d => (
        <div key={d.key} className={`bar-col${active === d.key ? ' tip-on' : ''}`} {...colProps(d.key)}>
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
 * 列をタップするとその期間を選び、その列の金額をふきだしで出す（パソコンはカーソルを合わせると出る）。
 */
export function FlowBars({ data, highlight, onSelect }: {
  data: FlowPoint[]
  highlight?: string
  onSelect?: (key: string) => void
}) {
  const max = Math.max(1, ...data.map(d => Math.max(d.income, d.expense)))
  const { active, shown, ref, colProps } = useBarTip()
  const tipIndex = data.findIndex(d => d.key === shown)
  const tip = tipIndex >= 0 ? data[tipIndex] : null

  return (
    <div className="flow-chart">
      <div className="flow-legend">
        <span><i style={{ background: INCOME_COLOR }} />収入</span>
        <span><i style={{ background: EXPENSE_COLOR }} />支出</span>
      </div>
      <div className="bar-chart flow-bars has-tip" ref={ref}>
        {tip && (
          <BarTip index={tipIndex} count={data.length} visible={active !== null}>
            <span className="bar-tip-label">{tipTitle(tip.key, tip.label)}</span>
            <span className="bar-tip-row"><i style={{ background: INCOME_COLOR }} />{tip.income.toLocaleString()}円</span>
            <span className="bar-tip-row"><i style={{ background: EXPENSE_COLOR }} />{tip.expense.toLocaleString()}円</span>
          </BarTip>
        )}
        {data.map(d => {
          const dim = highlight !== undefined && highlight !== d.key
          return (
            <button
              key={d.key}
              type="button"
              className={`bar-col flow-col${highlight === d.key ? " active" : ""}`}
              aria-label={`${d.label}　収入 ${d.income.toLocaleString()}円 ／ 支出 ${d.expense.toLocaleString()}円`}
              {...colProps(d.key)}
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
