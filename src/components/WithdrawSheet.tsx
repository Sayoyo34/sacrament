import { useState, type ReactNode } from 'react'
import type { GoalRow } from '../types'
import Sheet from './Sheet'
import { yen } from '../utils'
import { firstError, withinAmount } from '../validation'

interface Props {
  goal: GoalRow
  accent: string
  /** 金額欄の下に足す説明（計算タブでは「このあと使える金額」を出す） */
  note?: (amount: number) => ReactNode
  onSubmit: (amount: number, label: string) => void
  onClose: () => void
}

/**
 * つもり貯金の取り崩し。ウィッシュ詳細と計算タブの両方からこの同じシートを開く。
 * 戻す手段はないので、金額は現在の貯金額までに制限する
 */
export default function WithdrawSheet({ goal, accent, note, onSubmit, onClose }: Props) {
  const [amount, setAmount] = useState(0)
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const max = goal.kept

  function submit() {
    const e = firstError(withinAmount(amount, max))
    if (e) { setError(e); return }
    onSubmit(amount, label)
  }

  return (
    <Sheet onClose={onClose} sheetClassName="modal">
      {requestClose => (
        <>
          <div className="modal-title">取り崩す{goal.id ? `（${goal.icon} ${goal.name}）` : '（行き先なし）'}</div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <p className="summary" style={{ lineHeight: 1.7 }}>
            現在の貯金額 {yen(max)} まで取り崩せます。一度確定すると取り消せません。
          </p>

          <div className="form-row">
            <label htmlFor="wd-amount">金額</label>
            <input
              id="wd-amount"
              type="number"
              inputMode="numeric"
              value={amount || ''}
              onChange={e => setAmount(Number(e.target.value))}
              placeholder="0"
              min={0}
              max={max}
            />
          </div>

          <div className="form-row">
            <label htmlFor="wd-label">件名</label>
            <input
              id="wd-label"
              type="text"
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder="取り崩し"
            />
          </div>

          {note && <p className="summary" style={{ lineHeight: 1.7 }}>{note(Math.min(Math.max(0, amount), max))}</p>}

          <div className="form-actions">
            <button className="btn-sub" onClick={requestClose}>キャンセル</button>
            <button style={{ background: accent }} onClick={submit}>取り崩す</button>
          </div>
        </>
      )}
    </Sheet>
  )
}
