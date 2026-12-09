import { useState } from 'react'
import { PiCalendarBlank, PiCaretDown, PiCheck } from 'react-icons/pi'
import Sheet from './Sheet'
import { PRESETS, resolvePeriod, type Period } from '../period'
import { monthOf, todayStr } from '../utils'

/**
 * 分析の集計期間を選ぶボタン。押すとシートでよく使う期間（今月・先月・今年・去年・全期間）と「期間を指定」を選ぶ。
 * 上部のタブや内訳の切り替えと見た目を変え、並んだボタンの押し間違えを防ぐ
 */
export default function PeriodPicker({ period, onChange, accent }: {
  period: Period
  onChange: (p: Period) => void
  accent: string
}) {
  const [open, setOpen] = useState(false)
  const r = resolvePeriod(period)

  return (
    <>
      <div className="period-bar">
        <button className="period-button" onClick={() => setOpen(true)} aria-label={`期間：${r.label}`}>
          <PiCalendarBlank style={{ color: accent }} />
          <span className="period-button-label">{r.label}</span>
          {r.detail && <span className="period-button-detail">{r.detail}</span>}
          <PiCaretDown className="period-button-caret" />
        </button>
      </div>

      {open && (
        <Sheet onClose={() => setOpen(false)} sheetClassName="modal">
          {requestClose => (
            <PeriodSheetBody
              period={period}
              accent={accent}
              onPick={p => { onChange(p); requestClose() }}
              onCancel={requestClose}
            />
          )}
        </Sheet>
      )}
    </>
  )
}

function PeriodSheetBody({ period, accent, onPick, onCancel }: {
  period: Period
  accent: string
  onPick: (p: Period) => void
  onCancel: () => void
}) {
  const today = todayStr()
  const current = resolvePeriod(period, today)
  // 期間を指定するときの初期値は、いま選んでいる期間（全期間なら今月の1日から今日まで）
  const [custom, setCustom] = useState(period.preset === 'custom')
  const [from, setFrom] = useState(current.unit === 'all' ? `${monthOf(today)}-01` : current.from)
  const [to, setTo] = useState(current.unit === 'all' ? today : current.to)

  return (
    <>
      <div className="modal-title">期間を選ぶ</div>
      <ul className="period-options">
        {PRESETS.map(p => {
          const r = resolvePeriod({ preset: p.id, from: '', to: '' }, today)
          const on = !custom && period.preset === p.id
          return (
            <li key={p.id}>
              <button className={`period-option${on ? ' on' : ''}`} onClick={() => onPick({ preset: p.id, from: '', to: '' })}>
                <span className="period-option-label">{p.label}</span>
                {r.detail && <span className="period-option-detail">{r.detail}</span>}
                {on && <PiCheck className="period-option-check" style={{ color: accent }} />}
              </button>
            </li>
          )
        })}
        <li>
          <button className={`period-option${custom ? ' on' : ''}`} onClick={() => setCustom(true)}>
            <span className="period-option-label">期間を指定</span>
            {period.preset === 'custom' && <span className="period-option-detail">{current.label}</span>}
            {custom && <PiCheck className="period-option-check" style={{ color: accent }} />}
          </button>
        </li>
      </ul>

      {custom && (
        <>
          <div className="date-range" style={{ marginTop: '0.75rem' }}>
            <input type="date" aria-label="開始日" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
            <span className="date-range-sep">〜</span>
            <input type="date" aria-label="終了日" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
          </div>
          <div className="form-actions">
            <button className="btn-sub" onClick={onCancel}>キャンセル</button>
            <button
              style={{ background: accent }}
              disabled={!from || !to}
              onClick={() => onPick({ preset: 'custom', from, to })}
            >
              この期間にする
            </button>
          </div>
        </>
      )}
    </>
  )
}
