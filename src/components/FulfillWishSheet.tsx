import { useState } from 'react'
import type { Genre, GoalRow, Wallet } from '../types'
import Sheet from './Sheet'
import { GenreSelect } from './Pickers'
import { todayStr, yen } from '../utils'
import { firstError, positive, required, selected } from '../validation'

/** ウィッシュを叶えたときにまとめて行う内容（家計簿への記録・貯金の取り崩し・ウィッシュの削除） */
export interface FulfillDraft {
  goalId: string
  label: string
  amount: number
  date: string
  walletId: string
  genreId: string
}

interface Props {
  goal: GoalRow
  wallets: Wallet[]
  genres: Genre[]
  accent: string
  onCreateGenre: (g: { name: string; color: string; icon: string }) => string
  onSubmit: (draft: FulfillDraft) => void
  onClose: () => void
}

/**
 * ウィッシュの「達成」。定期支出の記録と同じく、金額は登録した額を最初から入れておき、
 * 実際に払った額が違えばその場で書き換えてもらう
 */
export default function FulfillWishSheet({ goal, wallets, genres, accent, onCreateGenre, onSubmit, onClose }: Props) {
  // 金額が未定のウィッシュは、貯めた額を目安として入れておく
  const hint = goal.targetAmount > 0 ? goal.targetAmount : goal.kept
  const [draft, setDraft] = useState<FulfillDraft>({
    goalId: goal.id, label: goal.name, amount: hint, date: todayStr(),
    walletId: wallets[0]?.id ?? '', genreId: '',
  })
  const [error, setError] = useState('')
  const today = todayStr()

  // 使った額までを貯金から取り崩す。余った分は「行き先が未定のお金」に戻る
  const withdraw = Math.min(goal.kept, Math.max(0, draft.amount))
  const leftover = goal.kept - withdraw

  function submit() {
    const e = firstError(
      required(draft.label, '項目名'),
      selected(draft.walletId, '口座'),
      positive(draft.amount, '金額'),
      required(draft.date, '日付'),
      () => draft.date > today ? '先の日付では記録できません' : null,
    )
    if (e) { setError(e); return }
    onSubmit({ ...draft, label: draft.label.trim() })
  }

  return (
    <Sheet onClose={onClose} sheetClassName="modal">
      {requestClose => (
        <>
          <div className="modal-title">{goal.icon} {goal.name} を達成</div>

          {error && <p className="form-error" role="alert">{error}</p>}

          {wallets.length === 0 ? (
            <>
              <p className="summary" style={{ lineHeight: 1.8, marginBottom: '1rem' }}>
                家計簿に記録する口座がまだありません。先に「家計簿 &gt; 口座」で口座を作ってください。
              </p>
              <div className="form-actions">
                <button className="btn-sub" onClick={requestClose}>閉じる</button>
              </div>
            </>
          ) : (
            <>
              <div className="form-row">
                <label htmlFor="fw-label">項目名</label>
                <input
                  id="fw-label"
                  type="text"
                  value={draft.label}
                  onChange={e => setDraft({ ...draft, label: e.target.value })}
                />
              </div>

              <div className="form-row">
                <label htmlFor="fw-amount">金額</label>
                <input
                  id="fw-amount"
                  type="number"
                  inputMode="numeric"
                  value={draft.amount || ''}
                  onChange={e => setDraft({ ...draft, amount: Number(e.target.value) })}
                  placeholder={hint > 0 ? `目安 ${hint.toLocaleString()}` : '0'}
                  min={0}
                />
              </div>
              {hint > 0 && (
                <p className="summary" style={{ margin: '-0.3rem 0 0.6rem' }}>
                  {draft.amount === hint
                    ? `${goal.targetAmount > 0 ? '登録した金額' : '貯めた額'}を入れています。実際の額が違えば書き換えてください`
                    : `${goal.targetAmount > 0 ? '登録した金額' : '貯めた額'}は${yen(hint)}です`}
                </p>
              )}

              <div className="form-row">
                <label htmlFor="fw-date">日付</label>
                <input
                  id="fw-date"
                  type="date"
                  value={draft.date}
                  max={today}
                  onChange={e => setDraft({ ...draft, date: e.target.value })}
                />
              </div>

              <div className="form-row">
                <label htmlFor="fw-wallet">口座</label>
                <select id="fw-wallet" value={draft.walletId} onChange={e => setDraft({ ...draft, walletId: e.target.value })}>
                  {wallets.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>

              <div className="form-row">
                <label>ジャンル</label>
                <GenreSelect
                  genres={genres} value={draft.genreId} onChange={v => setDraft({ ...draft, genreId: v })}
                  accent={accent} onCreate={onCreateGenre}
                />
              </div>

              <div className="stat-card" style={{ margin: '0.75rem 0', padding: '0.6rem 0.8rem', lineHeight: 1.8 }}>
                <p className="summary">達成すると、まとめて次のことを行います。</p>
                <p className="summary">・家計簿に支出 {yen(Math.max(0, draft.amount))} を記録</p>
                {goal.kept > 0 && (
                  <p className="summary">
                    ・貯めた {yen(goal.kept)} から {yen(withdraw)} を取り崩し
                    {leftover > 0 && `（残りの ${yen(leftover)} は行き先が未定のお金に戻ります）`}
                  </p>
                )}
                <p className="summary">・ウィッシュ「{goal.name}」を一覧から削除</p>
              </div>

              <div className="form-actions">
                <button className="btn-sub" onClick={requestClose}>キャンセル</button>
                <button style={{ background: accent }} onClick={submit}>達成する</button>
              </div>
            </>
          )}
        </>
      )}
    </Sheet>
  )
}
