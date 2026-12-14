import { useState } from 'react'
import type { GoalRow, Task } from '../types'
import Sheet from './Sheet'
import { todayStr, yen } from '../utils'

/** ウィッシュを叶えたときに行う内容（貯金の取り崩し・余りの行き先・ウィッシュを達成済みにする） */
export interface FulfillDraft {
  goalId: string
  date: string
  /** 貯めた額のうち、使ったので取り崩す額 */
  withdraw: number
  /** 取り崩さなかった残りの移し先。'' = 行き先なし */
  leftoverGoalId: string
  /** このウィッシュに貯めていたタスクの、次の貯金先。'' = 指定なし */
  nextGoalId: string
}

interface Props {
  goal: GoalRow
  /** このウィッシュに貯めていて、これからも貯まるタスク（デイリーと未完了の一度きり） */
  linkedTasks: Task[]
  /** 余りの移し先・タスクの次の貯金先として選べるほかのウィッシュ */
  otherGoals: GoalRow[]
  accent: string
  onSubmit: (draft: FulfillDraft) => void
  onClose: () => void
}

/**
 * ウィッシュの「達成」。家計簿はレシートやカードの履歴から別に入れるので、ここでは記録しない。
 * 貯めた額をどれだけ取り崩すかと、残りをどこへ移すかだけを決める
 */
export default function FulfillWishSheet({ goal, linkedTasks, otherGoals, accent, onSubmit, onClose }: Props) {
  const [withdraw, setWithdraw] = useState(goal.kept)
  const [leftoverGoalId, setLeftoverGoalId] = useState('')
  const [nextGoalId, setNextGoalId] = useState('')

  const [error, setError] = useState('')

  // 貯めた額より多いときは丸めずにエラーにする（打ち間違いをそのまま通さない）
  const over = withdraw > goal.kept
  const used = over ? 0 : Math.max(0, withdraw)
  const leftover = over ? 0 : goal.kept - used
  const goalName = (id: string) => otherGoals.find(g => g.id === id)?.name ?? '行き先なし'

  function submit() {
    if (over) {
      setError(`取り崩す額は、貯めた額（${yen(goal.kept)}）以下で入力してください`)
      return
    }
    onSubmit({ goalId: goal.id, date: todayStr(), withdraw: used, leftoverGoalId, nextGoalId })
  }

  return (
    <Sheet onClose={onClose} sheetClassName="modal">
      {requestClose => (
        <>
          <div className="modal-title">{goal.icon} {goal.name} を達成</div>

          {error && <p className="form-error" role="alert">{error}</p>}

          {goal.kept > 0 && (
            <>
              <div className="form-row">
                <label htmlFor="fw-withdraw">取り崩す額</label>
                <input
                  id="fw-withdraw"
                  type="number"
                  inputMode="numeric"
                  value={withdraw || ''}
                  onChange={e => {
                    const v = Number(e.target.value)
                    setWithdraw(v)
                    if (v <= goal.kept) setError('')
                  }}
                  placeholder="0"
                  min={0}
                  max={goal.kept}
                  className={over ? 'input-error' : undefined}
                  aria-invalid={over}
                />
              </div>
              <p className={over ? 'summary text-error' : 'summary'} style={{ margin: '-0.3rem 0 0.6rem' }}>
                {over
                  ? `貯めた額は${yen(goal.kept)}です。それより多くは取り崩せません`
                  : `貯めた額は${yen(goal.kept)}です。使ったのが一部なら書き換えてください`}
              </p>

              {leftover > 0 && (
                <div className="form-row">
                  <label htmlFor="fw-leftover">残り {yen(leftover)} の行き先</label>
                  <select id="fw-leftover" value={leftoverGoalId} onChange={e => setLeftoverGoalId(e.target.value)}>
                    <option value="">行き先なし</option>
                    {otherGoals.map(g => <option key={g.id} value={g.id}>{g.icon} {g.name}</option>)}
                  </select>
                </div>
              )}
            </>
          )}

          {linkedTasks.length > 0 && (
            <div className="form-row" style={{ marginTop: '0.25rem' }}>
              <label htmlFor="fw-next">今後の貯金先</label>
              <p className="summary" style={{ lineHeight: 1.7, marginBottom: '0.4rem' }}>
                このウィッシュが貯金対象の未完了タスクが{linkedTasks.length}件あります。
              </p>
              <select id="fw-next" value={nextGoalId} onChange={e => setNextGoalId(e.target.value)}>
                <option value="">指定なし</option>
                {otherGoals.map(g => <option key={g.id} value={g.id}>{g.icon} {g.name}</option>)}
              </select>
            </div>
          )}

          <div className="stat-card" style={{ margin: '0.75rem 0', padding: '0.6rem 0.8rem', lineHeight: 1.8 }}>
            <p className="summary">達成すると、まとめて次のことを行います。</p>
            {used > 0 && <p className="summary">・貯めた {yen(goal.kept)} から {yen(used)} を取り崩し</p>}
            {leftover > 0 && <p className="summary">・残りの {yen(leftover)} を「{goalName(leftoverGoalId)}」へ移す</p>}
            <p className="summary">・ウィッシュ「{goal.name}」を「達成済み」に移す（取り消しはできません）</p>
            {linkedTasks.length > 0 && (
              <p className="summary">
                ・未完了タスク{linkedTasks.length}件の今後の貯金先を「{nextGoalId ? goalName(nextGoalId) : '指定なし'}」に変更
              </p>
            )}
            <p className="summary">家計簿には記録しません。使ったお金はいつもどおり家計簿で入れてください。</p>
          </div>

          <div className="form-actions">
            <button className="btn-sub" onClick={requestClose}>キャンセル</button>
            <button style={{ background: accent }} onClick={submit}>達成する</button>
          </div>
        </>
      )}
    </Sheet>
  )
}
