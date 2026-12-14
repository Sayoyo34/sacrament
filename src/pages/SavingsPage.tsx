import { useEffect, useRef, useState } from 'react'
import {
  PiArrowsClockwise, PiCheck, PiClipboardText, PiClock, PiClockCounterClockwise,
  PiCalendarBlank, PiCaretLeft, PiCaretRight, PiCoins, PiFlagCheckered, PiPiggyBank, PiScissors, PiTag, PiTarget, PiTimer,
} from 'react-icons/pi'
import type { ActiveTimer, FulfilledWish, GoalDraft, GoalRow, SavingsEvent, Tag, Task, TaskRepeat } from '../types'
import { TagList, TagPicker } from '../components/Pickers'
import DetailModal, { DetailBlock, DetailRow, ReadValue } from '../components/DetailModal'
import ConfirmModal from '../components/ConfirmModal'
import Sheet from '../components/Sheet'
import type { LabelDraft } from '../components/LabelListPage'
import EditableList, { EditToolbar, ReorderButton, type EditRow } from '../components/EditableList'
import TimerOverlay from '../components/TimerOverlay'
import WithdrawSheet from '../components/WithdrawSheet'
import FulfillWishSheet, { type FulfillDraft } from '../components/FulfillWishSheet'
import HistoryPage, { type HistoryItem } from '../components/HistoryPage'
import { TIMER_ENABLED } from '../features'
import { useEditSession } from '../useEditSession'
import { ColorSwatches, IconSwatches } from '../components/Swatches'
import { readableColor } from '../palette'
import TopTabs from '../components/TopTabs'
import HabitCalendar from '../components/HabitCalendar'
import { useSwipeTabs } from '../useSwipeNav'
import { themeOf } from '../theme'
import { bestStreak, byDueDate, byNewest, currentStreak, shortDueLabel, fullDateLabel, monthLabel, monthOf, recentAchieved, recentDays, shiftMonth, thisMonth, todayStr, yen } from '../utils'
import { firstError, notNegative, positive, required } from '../validation'

type Tab = 'tasks' | 'goals'

interface TaskDraft {
  id: string | null
  name: string
  bonusAmount: number
  repeat: TaskRepeat
  useTimer: boolean
  timerMinutes: number
  icon: string   // '' = 既定のアイコン
  color: string  // '' = テーマ色
  goalId: string
  dueDate: string  // 完了予定日。'' = 未定（一度きりのタスクだけ）
}

/** タスクを介さずに貯金を足すときの入力内容（給料天引きなど） */
interface SavingsDraft {
  amount: number
  goalId: string
  date: string
  label: string
}

interface Props {
  tasks: Task[]
  savingsEvents: SavingsEvent[]
  goalRows: GoalRow[]
  savingsEarned: number
  savingsWithdrawn: number
  totalBalance: number
  onSaveTask: (draft: TaskDraft) => void
  onRemoveTask: (id: string) => void
  onApplyTaskEdit: (orderedIds: string[], removedIds: string[]) => void
  /** date を渡すとその日の分（デイリーの過去の日）を記録する */
  onCompleteTask: (id: string, date?: string) => void
  /** 取り消せなかったときは理由を返す。date を渡すとその日の分（デイリー）を取り消す */
  onUncompleteTask: (id: string, date?: string) => string | null
  onSaveGoal: (draft: GoalDraft) => void
  tags: Tag[]
  /** ウィッシュのタグをその場で作る。作ったタグの id を返す */
  onSaveTag: (draft: LabelDraft) => string
  onRemoveGoals: (ids: string[]) => void
  onApplyGoalEdit: (orderedIds: string[], removedIds: string[]) => void
  onAddSavings: (draft: SavingsDraft) => void
  onAssignSavings: (eventIds: string[], goalId: string) => void
  onWithdrawSavings: (goalId: string, amount: number, label?: string) => void
  onFulfillWish: (draft: FulfillDraft) => void
  /** 達成済みのウィッシュ（新しい順） */
  fulfilledWishes: FulfilledWish[]
  /** 家計簿のその記録を開く */
  onOpenLedgerEntry: (entryId: string) => void
  /** 渡されたタスクの詳細を開く（分析画面から来たとき） */
  focusTaskId?: string | null
  onFocusHandled?: () => void
  /** 分析から開いた詳細を閉じたとき。元の画面へ戻すのに使う */
  onFocusedTaskClosed?: () => void
}

export default function SavingsPage({
  tasks, savingsEvents, goalRows, savingsEarned, savingsWithdrawn, totalBalance,
  onSaveTask, onRemoveTask, onApplyTaskEdit,
  onCompleteTask, onUncompleteTask, onSaveGoal, tags, onSaveTag, onRemoveGoals, onApplyGoalEdit,
  onAddSavings, onAssignSavings, onWithdrawSavings, onFulfillWish,
  fulfilledWishes, onOpenLedgerEntry, focusTaskId, onFocusHandled, onFocusedTaskClosed,
}: Props) {
  const savingsKept = savingsEarned - savingsWithdrawn
  const theme = themeOf('savings')
  const [goalDraft, setGoalDraft] = useState<GoalDraft | null>(null)
  const [pickIcon, setPickIcon] = useState(false)
  const [pickColor, setPickColor] = useState(false)
  const [deleteGoal, setDeleteGoal] = useState<GoalRow | null>(null)
  const [savingsDraft, setSavingsDraft] = useState<SavingsDraft | null>(null)
  const [savingsError, setSavingsError] = useState('')
  const [withdrawGoalId, setWithdrawGoalId] = useState<string | null>(null)   // 取り崩しシート
  const [fulfillGoalId, setFulfillGoalId] = useState<string | null>(null)     // 達成シート
  const [goalHistoryId, setGoalHistoryId] = useState<string | null>(null)  // ウィッシュ詳細から開く全履歴
  const [breakdown, setBreakdown] = useState(false)                    // つもり貯金額の内訳
  const [sorting, setSorting] = useState(false)                        // 振り分けシート
  const [sortPick, setSortPick] = useState<Set<string>>(new Set())
  const [sortGoalId, setSortGoalId] = useState('')
  const [sortError, setSortError] = useState('')
  const [taskError, setTaskError] = useState('')
  const [goalError, setGoalError] = useState('')
  const [reordering, setReordering] = useState<TaskRepeat | null>(null)
  const [showArchived, setShowArchived] = useState(false)             // 達成済みタスク欄
  const [showFulfilled, setShowFulfilled] = useState(false)           // 達成済みウィッシュ欄
  const [allHistory, setAllHistory] = useState<Tab | null>(null)      // すべての履歴の画面
  const [fulfilledId, setFulfilledId] = useState<string | null>(null)  // 達成済みウィッシュの詳細
  const [fulfilledTags, setFulfilledTags] = useState<string[]>([])     // 達成済みウィッシュのタグ（編集中）
  const [confirmSave, setConfirmSave] = useState(false)
  const [notice, setNotice] = useState('')   // 達成を取り消せなかった理由など
  const session = useEditSession<Task>()

  function startReorder(repeat: TaskRepeat, group: Task[]) {
    setReordering(repeat)
    session.start(group)
  }

  function exitReorder() {
    setReordering(null)
    session.cancel()
  }

  function commitReorder() {
    onApplyTaskEdit(session.draft.map(t => t.id), session.removed)
    exitReorder()
    setConfirmSave(false)
  }

  // 貯金目標の並び替え（「行き先なし」は対象外なので除いて渡す）
  const goalSession = useEditSession<GoalRow>()
  const [confirmGoalSave, setConfirmGoalSave] = useState(false)

  function commitGoalReorder() {
    onApplyGoalEdit(goalSession.draft.map(g => g.id), goalSession.removed)
    goalSession.cancel()
    setConfirmGoalSave(false)
  }
  const [tab, setTab] = useState<Tab>('tasks')
  function changeTab(t: Tab) { setTab(t); exitReorder(); goalSession.cancel() }
  const swipe = useSwipeTabs(['tasks', 'goals'] as const, tab, changeTab)
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  /** 分析から開いた詳細か。閉じたら分析へ戻す */
  const [openedFromFocus, setOpenedFromFocus] = useState(false)
  /** カレンダーから取り消そうとしている日。確認してから取り消す */
  const [uncompleteDate, setUncompleteDate] = useState<{ taskId: string; date: string } | null>(null)
  /** デイリーの詳細で開いているカレンダーの月 */
  const [calMonth, setCalMonth] = useState(thisMonth())
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null)
  const [timer, setTimer] = useState<ActiveTimer | null>(null)
  const [paused, setPaused] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const finishedRef = useRef<string | null>(null)
  const completeRef = useRef(onCompleteTask)
  completeRef.current = onCompleteTask

  useEffect(() => {
    if (timer && !paused) {
      intervalRef.current = setInterval(() => {
        setTimer(prev => {
          if (!prev) return null
          if (prev.remaining <= 1) {
            clearInterval(intervalRef.current!)
            finishedRef.current = prev.taskId
            return null
          }
          return { ...prev, remaining: prev.remaining - 1 }
        })
      }, 1000)
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current)
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [timer?.taskId, paused])

  useEffect(() => {
    if (timer === null && finishedRef.current !== null) {
      const id = finishedRef.current
      finishedRef.current = null
      completeRef.current(id)
    }
  }, [timer])

  const today = todayStr()
  const week = recentDays(7)
  const sorted = tasks.slice().sort((a, b) => a.order - b.order)
  const dailies = sorted.filter(t => t.repeat === 'daily')
  // 一度きりのタスクは、達成した日のうちは一覧に残して間違いを取り消しやすくし、日付が変わったら「達成済み」にしまう
  const onces = sorted.filter(t => t.repeat === 'once' && !isArchived(t))
  // 予定日のあるものは日付が近い順に並べ、予定日が未定のものはその下に自分で決めた順で並べる
  const datedOnces = onces.filter(t => t.dueDate).sort(byDueDate)
  const undatedOnces = onces.filter(t => !t.dueDate)
  // 達成が新しい順。同じ日に達成したものは、あとから作ったタスクを上にする
  const archived = byNewest(tasks.filter(isArchived), doneDate)

  // 「達成済み」欄には今月の分だけ（なければ先月の分）を出し、全部は「すべての履歴を見る」で月ごとに見る
  const curMonth = thisMonth()
  const prevMonth = (() => {
    const [y, m] = curMonth.split('-').map(Number)
    const d = new Date(y, m - 2, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })()
  const recentTasks = recentAchieved(archived, doneDate, curMonth, prevMonth)
  const recentWishes = recentAchieved(fulfilledWishes, w => w.fulfilledAt, curMonth, prevMonth)

  // 実際の所持金のうち、つもり貯金として取り置いていない分
  const freeBalance = totalBalance - savingsKept

  /** タスクのアイコン。選んでいなければタイマーの有無で既定のものを出す */
  function taskIcon(t: Task) {
    return t.icon || (TIMER_ENABLED && t.timerMinutes > 0 ? <PiTimer /> : <PiClipboardText />)
  }

  function isDone(t: Task) {
    return t.repeat === 'daily' ? t.completedDates.includes(today) : t.completedDates.length > 0
  }

  /** 一度きりのタスクを達成した日（YYYY-MM-DD）。未達成・デイリーは '' */
  function doneDate(t: Task) {
    return t.repeat === 'once' ? (t.completedDates.slice().sort().pop() ?? '') : ''
  }

  /** 日付が変わって「達成済み」にしまった一度きりのタスクか */
  function isArchived(t: Task) {
    return t.repeat === 'once' && isDone(t) && doneDate(t) < today
  }

  function openNew() {
    setTaskError('')
    setDraft({ id: null, name: '', bonusAmount: 0, repeat: 'once', useTimer: false, timerMinutes: 25, icon: '', color: '', goalId: '', dueDate: '' })
  }

  function openTask(t: Task) {
    setTaskError('')
    setOpenedFromFocus(false)
    setCalMonth(thisMonth())
    setDraft({
      id: t.id, name: t.name, bonusAmount: t.bonusAmount, repeat: t.repeat,
      useTimer: t.timerMinutes > 0, timerMinutes: t.timerMinutes || 25, icon: t.icon, color: t.color, goalId: t.goalId,
      dueDate: t.dueDate ?? '',
    })
  }

  // 分析画面から来たときは、そのタスクの詳細を開く
  useEffect(() => {
    if (!focusTaskId) return
    const t = tasks.find(x => x.id === focusTaskId)
    if (t) {
      setTab('tasks')
      openTask(t)
      setOpenedFromFocus(true)
    }
    onFocusHandled?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTaskId])

  // 分析から開いた詳細が閉じられたら（削除で閉じた場合も）知らせる。削除の確認などが出ている間は待つ
  useEffect(() => {
    if (!openedFromFocus || draft || deleteTarget || notice) return
    setOpenedFromFocus(false)
    onFocusedTaskClosed?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedFromFocus, draft, deleteTarget, notice])

  /** true を返すと詳細表示に戻る。新規はそのまま閉じて一覧へ */
  function saveTask() {
    if (!draft) return false
    const error = firstError(
      required(draft.name, 'タスク名'),
      notNegative(draft.bonusAmount, 'つもり貯金額'),
      () => draft.useTimer && draft.timerMinutes < 1 ? 'タイマーの時間は1分以上で入力してください' : null,
    )
    if (error) { setTaskError(error); return false }
    onSaveTask({ ...draft, name: draft.name.trim() })
    setTaskError('')
    if (draft.id === null) { setDraft(null); return false }
    setDraft({ ...draft, name: draft.name.trim() })
    return true
  }

  /** 予定日の小さな札。過ぎていてまだ済んでいなければ目立たせる */
  function dueChip(date: string, done: boolean) {
    const overdue = !done && date < today
    return (
      <span className={`row-chip${overdue ? ' overdue' : ''}`} title={overdue ? '予定日を過ぎています' : undefined}>
        {shortDueLabel(date)}
      </span>
    )
  }

  /** 予定日の入力欄。決めた日を消して「未定」に戻すボタン付き */
  function dueInput(value: string, onChange: (v: string) => void, label: string) {
    return (
      <span className="due-input">
        <input type="date" aria-label={label} value={value} onChange={e => onChange(e.target.value)} />
        {value && (
          <button type="button" className="btn-sub due-clear" aria-label="未定にする" title="未定にする" onClick={() => onChange('')}>×</button>
        )}
      </span>
    )
  }

  function startTimer(t: Task) {
    setPaused(false)
    setTimer({ taskId: t.id, totalSeconds: t.timerMinutes * 60, remaining: t.timerMinutes * 60 })
  }

  /**
   * 行の中身。名前・タイマー・つもり貯金額を横に並べて1行に収め、
   * 週のドット列は縦に積まず右端（達成ボタンの手前）に置く。
   * 並び替え中はハンドルの場所を空けるためドット列を隠す。
   */
  function taskBody(t: Task, compact: boolean) {
    const done = isDone(t)
    const daily = t.repeat === 'daily'
    return (
      <>
        <span className="genre-dot" style={{ background: t.color ? `${t.color}33` : theme.soft, width: 28, height: 28, fontSize: 14 }}>
          {taskIcon(t)}
        </span>
        <span className="row-inline">
          <span className={`row-title${done && !daily ? ' struck' : ''}`}>{t.name}</span>
          {TIMER_ENABLED && t.timerMinutes > 0 && <span className="row-chip">⏱{t.timerMinutes}分</span>}
          {t.bonusAmount > 0 && <span className="row-bonus">+{t.bonusAmount.toLocaleString()}円</span>}
          {t.repeat === 'once' && t.dueDate && !isArchived(t) && dueChip(t.dueDate, done)}
          {isArchived(t) && (
            <span className="row-chip">{Number(doneDate(t).slice(5, 7))}/{Number(doneDate(t).slice(8, 10))} 完了</span>
          )}
        </span>
        {daily && !compact && (
          <span className="habit-dots">
            {week.map(d => {
              const on = t.completedDates.includes(d)
              return (
                <span
                  key={d}
                  className={`habit-dot${on ? ' on' : ''}${d === today ? ' today' : ''}`}
                  style={on ? { background: theme.accent } : undefined}
                  title={d === today ? `${d}（今日）` : d}
                />
              )
            })}
          </span>
        )}
      </>
    )
  }

  function renderTask(t: Task) {
    const done = isDone(t)
    const daily = t.repeat === 'daily'
    const body = taskBody(t, false)

    return (
      <li key={t.id}>
        <div className={`row-card task-row${done ? ' done' : ''}`}>
          <button className="row-tap" onClick={() => openTask(t)}>{body}</button>

          {done ? (
            <button
              className="check-btn on"
              style={{ background: theme.accent }}
              onClick={() => setNotice(onUncompleteTask(t.id) ?? '')}
              title={daily ? '本日分を取り消す' : '完了を取り消す'}
            >
              <PiCheck />
            </button>
          ) : TIMER_ENABLED && t.timerMinutes > 0 ? (
            <button
              className="check-btn play"
              style={{ borderColor: theme.accent, color: theme.accent }}
              onClick={() => startTimer(t)}
              title="タイマーを開始"
            >
              ▶
            </button>
          ) : (
            <button
              className="check-btn"
              style={{ borderColor: theme.accent }}
              onClick={() => onCompleteTask(t.id)}
              title="完了"
            />
          )}
        </div>
      </li>
    )
  }

  /** 「行き先なし」は並び替えも削除もできないので、実在する目標だけ扱う */
  const realGoals = goalRows.filter(g => g.id)
  // 一覧では予定日のあるものを日付が近い順に、未定のものをその下に自分で決めた順で出す
  const datedGoals = realGoals.filter(g => g.dueDate).sort(byDueDate)
  const undatedGoals = realGoals.filter(g => !g.dueDate)

  // ── 貯める・記録の後始末 ────────────────
  /** 行き先を決めずに貯めた分。目標ではなく「仕分け待ち」として扱う */
  const inbox = goalRows.find(g => g.id === '') ?? null
  const inboxEvents = byNewest(
    savingsEvents.filter(e => e.goalId === '' && e.amount > 0),
    e => e.date,
  )

  /** 目標の全履歴（貯める・取り崩す）を新しい順に */
  function historyOf(goalId: string) {
    return byNewest(
      savingsEvents.filter(e => e.goalId === goalId),
      e => e.date,
    )
  }

  /** 目標の詳細から開く。行き先はその目標に固定（選び直しはできない） */
  function openAddSavings(goalId: string) {
    setSavingsError('')
    setSavingsDraft({ amount: 0, goalId, date: todayStr(), label: '' })
  }

  function submitSavings() {
    if (!savingsDraft) return
    const error = firstError(positive(savingsDraft.amount, '金額'))
    if (error) { setSavingsError(error); return }
    onAddSavings(savingsDraft)
    setSavingsDraft(null)
    setSavingsError('')
  }

  function openSorting() {
    setSortPick(new Set(inboxEvents.map(e => e.id)))
    setSortGoalId(realGoals[0]?.id ?? '')
    setSortError('')
    setSorting(true)
  }

  function togglePick(id: string) {
    setSortPick(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setSortError('')
  }

  const pickedTotal = inboxEvents.filter(e => sortPick.has(e.id)).reduce((s, e) => s + e.amount, 0)

  function submitSorting() {
    if (sortPick.size === 0) { setSortError('振り分ける記録を選んでください'); return }
    if (!sortGoalId) { setSortError('行き先を選んでください'); return }
    // 未定の分から取り崩し済みがあると、移しすぎたときに残高がマイナスになる
    if (inbox && pickedTotal > inbox.kept) {
      setSortError(`未定から取り崩した分があるため、${yen(inbox.kept)} までしか振り分けられません`)
      return
    }
    onAssignSavings([...sortPick], sortGoalId)
    setSorting(false)
  }

  /**
   * ウィッシュ1行の中身。縦幅を詰めるため2段の格子にする。
   * 上段: 名前 ｜ 貯めた額 / 金額　下段: 進み具合のバー ｜ ％
   */
  function goalBody(g: GoalRow) {
    const ratio = g.targetAmount > 0 ? Math.min(1, g.kept / g.targetAmount) : 0
    return (
      <>
        <span className="genre-dot" style={{ background: `${g.color}33`, width: 32, height: 32, fontSize: 16 }}>
          {g.icon}
        </span>
        <span className="row-main wish-grid">
          <span className="wish-name-cell">
            <span className="row-title wish-name">{g.name}</span>
            {g.dueDate && dueChip(g.dueDate, false)}
          </span>
          <span className="wish-amount">
            {g.targetAmount > 0
              ? `${g.kept.toLocaleString()} / ${g.targetAmount.toLocaleString()} 円`
              : `${g.kept.toLocaleString()} 円（金額未定）`}
          </span>
          <span className="bar wish-bar">
            <span className="bar-fill" style={{ width: `${ratio * 100}%`, background: g.color }} />
          </span>
          <span className="wish-pct" style={{ color: readableColor(g.color) }}>
            {g.targetAmount > 0 ? `${Math.round(ratio * 100)}%` : ''}
          </span>
        </span>
      </>
    )
  }

  function renderGoal(g: GoalRow) {
    return (
      <li key={g.id}>
        <button
          className="row-card"
          onClick={() => {
            setGoalError('')
            setGoalDraft({ id: g.id, name: g.name, icon: g.icon, color: g.color, targetAmount: g.targetAmount, tagIds: g.tagIds, dueDate: g.dueDate })
          }}
        >
          {goalBody(g)}
        </button>
      </li>
    )
  }

  /**
   * ウィッシュ詳細の「履歴」。直近5件だけ出し、「すべての履歴を見る ›」で
   * タスク・ウィッシュの全履歴と同じ月ごとの画面を開く
   */
  /** デイリーの詳細に出す達成カレンダー。日付をタップすると、その日の達成を記録・取り消しできる */
  /** color は編集中の色。色を変えたらすぐカレンダーにも反映する */
  function taskCalendarBlock(t: Task, color: string) {
    const monthDone = t.completedDates.filter(d => monthOf(d) === calMonth).length
    const atLatest = calMonth >= thisMonth()
    function toggle(date: string) {
      if (t.completedDates.includes(date)) setUncompleteDate({ taskId: t.id, date })
      else onCompleteTask(t.id, date)
    }
    return (
      <div className="dashed-card">
        <DetailBlock icon={<PiCalendarBlank />} label="完了カレンダー">
          <div className="cal-nav">
            <button className="btn-sub nav-arrow" aria-label="前の月" onClick={() => setCalMonth(shiftMonth(calMonth, -1))}>
              <PiCaretLeft />
            </button>
            <span className="cal-nav-label">{monthLabel(calMonth)}</span>
            <button className="btn-sub nav-arrow" aria-label="次の月" disabled={atLatest} onClick={() => setCalMonth(shiftMonth(calMonth, 1))}>
              <PiCaretRight />
            </button>
          </div>
          <HabitCalendar month={calMonth} color={color} completedDates={t.completedDates} onToggle={toggle} />
          <div className="cal-stats">
            <span>当月 {monthDone}日</span>
            <span>連続 {currentStreak(t.completedDates)}日</span>
            <span>最長 {bestStreak(t.completedDates)}日</span>
          </div>
          <p className="summary" style={{ textAlign: 'center', marginTop: '0.4rem' }}>
            日付をタップすると、その日の完了を記録・取り消しできます
          </p>
        </DetailBlock>
      </div>
    )
  }

  /** ウィッシュのタグ欄 */
  function wishTagBlock(value: string[], onChange: (ids: string[]) => void, note?: string) {
    return (
      <DetailBlock
        icon={<PiTag />}
        label="タグ"
        value={value.length > 0 ? <TagList tags={tags} ids={value} /> : <span className="summary">なし</span>}
      >
        <TagPicker
          tags={tags} value={value} onChange={onChange} accent={theme.accent}
          onCreate={t => onSaveTag({ id: null, name: t.name, color: t.color, icon: '' })}
        />
        <p className="summary" style={{ marginTop: '0.4rem' }}>
          {note ?? '推しのタグを付けると、分析の「推し・イベント分析」にこのウィッシュが出ます'}
        </p>
      </DetailBlock>
    )
  }

  function goalHistoryBlock(goalId: string, history: SavingsEvent[]) {
    if (history.length === 0) return null
    return (
      <div className="dashed-card">
        <DetailBlock
          icon={<PiClockCounterClockwise />}
          label="履歴"
          headerAction={
            <button
              className="link-btn"
              style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--accent)' }}
              onClick={() => setGoalHistoryId(goalId)}
            >
              すべての履歴を見る ›
            </button>
          }
        >
          <div className="inline-recent">
            {history.slice(0, 5).map(e => (
              <div className="inline-recent-row" key={e.id}>
                <span className="inline-recent-name">{e.label}</span>
                <span className="inline-recent-date">{fullDateLabel(e.date)}</span>
                <span className={`inline-recent-amount${e.amount < 0 ? ' negative' : ''}`}>
                  {e.amount < 0 ? '-' : '+'}{Math.abs(e.amount).toLocaleString()}円
                </span>
              </div>
            ))}
          </div>
        </DetailBlock>
      </div>
    )
  }

  /** ウィッシュの貯金の記録を、全履歴の画面の項目にする */
  function goalHistoryItems(goalId: string): HistoryItem[] {
    return historyOf(goalId).map(e => ({
      id: e.id, date: e.date,
      icon: e.amount < 0 ? <PiScissors /> : <PiPiggyBank />,
      iconBg: e.amount < 0 ? '#e53e3e22' : theme.soft,
      title: e.label, amount: e.amount,
    }))
  }

  /** 達成済みウィッシュ1行の中身 */
  function fulfilledBody(w: FulfilledWish) {
    return (
      <>
        <span className="genre-dot" style={{ background: `${w.color}33`, width: 40, height: 40, fontSize: 20 }}>
          {w.icon}
        </span>
        <span className="row-main">
          <span className="row-title">{w.name}</span>
          <span className="row-sub">{fullDateLabel(w.fulfilledAt)} に達成</span>
        </span>
        <span className="row-amount">{yen(w.spentAmount)}</span>
      </>
    )
  }

  /** そのタスクのその日の達成で貯めた額（記録がなければ 0） */
  function earnedOn(t: Task, date: string) {
    return savingsEvents.find(e => e.taskId === t.id && e.date === date && e.amount > 0)?.amount ?? 0
  }

  const taskHistory: HistoryItem[] = archived.map(t => {
    return {
      id: t.id, date: doneDate(t),
      icon: taskIcon(t),
      iconBg: t.color ? `${t.color}33` : theme.soft,
      title: t.name, amount: earnedOn(t, doneDate(t)),
      onClick: () => openTask(t),
    }
  })

  const wishHistory: HistoryItem[] = fulfilledWishes.map(w => ({
    id: w.id, date: w.fulfilledAt, icon: w.icon, iconBg: `${w.color}33`,
    title: w.name, amount: -w.spentAmount,
    // 家計簿に記録せずに叶えたものは、金額がそのまま取り崩した額なので書き添えない
    sub: w.entryId && w.usedSavings > 0 ? `貯金 ${yen(w.usedSavings)} を使用` : '',
    onClick: () => { setFulfilledId(w.id); setFulfilledTags(w.tagIds) },
  }))

  function renderSection(repeat: TaskRepeat, group: Task[], title: string, emptyHint: string) {
    const inReorder = reordering === repeat
    const rows: EditRow[] = session.draft.map(t => ({ id: t.id, content: taskBody(t, true) }))
    const count = inReorder ? session.draft.length : group.length

    return (
      <>
        <div className="section-header">
          <h3>{title} ({count})</h3>
          {group.length > 1 && reordering === null && (
            <ReorderButton onClick={() => startReorder(repeat, group)} />
          )}
        </div>

        {inReorder && (
          <EditToolbar
            selectedCount={session.selected.size}
            removedCount={session.removed.length}
            accent={theme.accent}
            onCancel={exitReorder}
            onDelete={session.removeSelected}
            onDone={() => session.removed.length > 0 ? setConfirmSave(true) : commitReorder()}
          />
        )}

        {inReorder ? (
          <EditableList
            rows={rows}
            selected={session.selected}
            accent={theme.accent}
            onToggle={session.toggle}
            onReorder={session.reorder}
          />
        ) : group.length === 0 ? (
          <p className="empty-hint">{emptyHint}</p>
        ) : (
          <ul className="item-list">{group.map(renderTask)}</ul>
        )}
      </>
    )
  }

  const timerTask = tasks.find(t => t.id === timer?.taskId)
  // アイコン・色を選ぶシートは、ウィッシュとタスクの詳細で共用する（同時には開かない）
  const look = goalDraft
    ? { icon: goalDraft.icon, color: goalDraft.color, set: (v: { icon?: string; color?: string }) => setGoalDraft({ ...goalDraft, ...v }) }
    : draft
      ? { icon: draft.icon, color: draft.color, set: (v: { icon?: string; color?: string }) => setDraft({ ...draft, ...v }) }
      : null
  // 達成済みの一度きりタスクは見るだけ。貯めた記録と食い違わないよう、直すなら達成を取り消してから
  const draftTask = draft?.id ? tasks.find(t => t.id === draft.id) : undefined
  const draftLocked = !!draftTask && draftTask.repeat === 'once' && isDone(draftTask)

  // 目標詳細シートの表示用データ。新規作成中（goalDraft.id === null）は該当なし
  const goalRow = goalDraft?.id ? goalRows.find(g => g.id === goalDraft.id) : undefined
  const goalHistory = goalRow ? historyOf(goalRow.id) : []
  const goalRemaining = goalRow && goalRow.targetAmount > 0 ? Math.max(0, goalRow.targetAmount - goalRow.kept) : 0

  return (
    <div className="page">
      {timer && timerTask && (
        <TimerOverlay
          taskName={timerTask.name}
          remaining={timer.remaining}
          totalSeconds={timer.totalSeconds}
          paused={paused}
          accent={timerTask.color ? readableColor(timerTask.color) : theme.accent}
          soft={theme.soft}
          onTogglePause={() => setPaused(p => !p)}
          onCancel={() => { setTimer(null); setPaused(false) }}
        />
      )}

      <TopTabs
        tabs={[{ id: 'tasks' as Tab, label: 'タスク' }, { id: 'goals' as Tab, label: 'ウィッシュ' }]}
        active={tab}
        onChange={changeTab}
        accent={theme.accent}
        soft={theme.soft}
      />

      <div className="page-scroll" {...swipe}>
        {tab === 'tasks' ? (
          <>
            {renderSection('daily', dailies, '繰り返し', '続けたいことを登録できます')}
            {/* 日付を決めたものがなければ「日付指定」欄は出さない（一度きりのタスクが1件もないときだけ、空の案内を出す） */}
            {(datedOnces.length > 0 || onces.length === 0) && (
              <div className="section-header">
                <h3>日付指定 ({datedOnces.length})</h3>
              </div>
            )}
            {onces.length === 0 ? (
              <p className="empty-hint">{archived.length > 0 ? 'タスクはすべて完了しました' : '一度きりのタスクがありません'}</p>
            ) : datedOnces.length > 0 && (
              <ul className="item-list">{datedOnces.map(renderTask)}</ul>
            )}
            {undatedOnces.length > 0 && renderSection('once', undatedOnces, '日付未定', '')}

            {archived.length > 0 && reordering === null && (
              <>
                <div className="section-header sub">
                  <h3>完了済み{recentTasks.label ? ` ${recentTasks.label}${recentTasks.items.length}件` : ''}</h3>
                  <button
                    className="reorder-open"
                    style={{ width: 'auto', padding: '0 0.7rem', fontSize: '0.75rem' }}
                    onClick={() => setShowArchived(o => !o)}
                    aria-expanded={showArchived}
                  >
                    {showArchived ? 'たたむ ⌃' : 'ひらく ⌄'}
                  </button>
                </div>
                {showArchived && (
                  <>
                    {recentTasks.items.length > 0
                      ? <ul className="item-list">{recentTasks.items.map(renderTask)}</ul>
                      : <p className="empty-hint">今月と先月に完了したタスクはありません</p>}
                    <button className="link-btn history-link" onClick={() => setAllHistory('tasks')}>
                      すべての履歴を見る ›
                    </button>
                  </>
                )}
              </>
            )}

            <div className="fab-row">
              <button
                className="fab"
                style={{ background: theme.accent, boxShadow: `0 4px 14px ${theme.accent}66` }}
                onClick={openNew}
              >
                +
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="hero-card">
              <div className="hero-top">
                <span className="hero-label">現在のつもり貯金額</span>
                <button className="hero-toggle" onClick={() => setBreakdown(o => !o)} aria-expanded={breakdown}>
                  内訳 {breakdown ? '⌃' : '⌄'}
                </button>
              </div>

              <div className="hero-number">¥{savingsKept.toLocaleString()}</div>

              {breakdown && (
                <div className="hero-breakdown">
                  <div className="hero-calc"><span>貯めた額（累計）</span><span>¥{savingsEarned.toLocaleString()}</span></div>
                  <div className="hero-calc"><span>− 取り崩した額</span><span>¥{savingsWithdrawn.toLocaleString()}</span></div>
                  <div className="hero-rule" />
                  <div className="hero-calc hero-calc-total">
                    <span>= 現在のつもり貯金額</span>
                    <span>¥{savingsKept.toLocaleString()}</span>
                  </div>
                  <div className="hero-rule" />
                  <div className="hero-calc"><span>所持金</span><span>¥{totalBalance.toLocaleString()}</span></div>
                  <div className="hero-calc"><span>− 現在のつもり貯金額</span><span>¥{savingsKept.toLocaleString()}</span></div>
                  <div className="hero-rule" />
                  <div className={`hero-calc hero-calc-total${freeBalance < 0 ? ' hero-negative' : ''}`}>
                    <span>= 貯金を除いた所持金</span>
                    <span>¥{freeBalance.toLocaleString()}</span>
                  </div>
                  {freeBalance < 0 && (
                    <p className="hero-note">
                      ※ 所持金よりつもり貯金の方が多くなっています
                    </p>
                  )}
                </div>
              )}
            </div>

            {inbox && inbox.kept > 0 && !goalSession.editing && (
              <button className="inbox-row" onClick={openSorting}>
                <span className="inbox-main">
                  <span className="inbox-title">行き先が未定のお金</span>
                  <span className="inbox-note">
                    {realGoals.length > 0 ? 'ウィッシュに振り分けられます' : 'まずウィッシュを登録しましょう'}
                  </span>
                </span>
                <span className="inbox-amount">{inbox.kept.toLocaleString()}円</span>
                <span className="row-chevron">›</span>
              </button>
            )}

            {/* 日付を決めたものがなければ「日付指定」欄は出さない（ウィッシュが1件もないときだけ、空の案内を出す） */}
            {(datedGoals.length > 0 || realGoals.length === 0) && (
              <div className="section-header">
                <h3>日付指定 ({datedGoals.length})</h3>
              </div>
            )}

            {realGoals.length === 0 ? (
              <p className="empty-hint">
                欲しいもの・やりたいことをメモできます<br />下の＋から追加できます
              </p>
            ) : datedGoals.length > 0 && (
              <ul className="item-list">{datedGoals.map(renderGoal)}</ul>
            )}

            {undatedGoals.length > 0 && (
              <div className="section-header">
                <h3>日付未定 ({goalSession.editing ? goalSession.draft.length : undatedGoals.length})</h3>
                {!goalSession.editing && undatedGoals.length > 1 && (
                  <div className="header-actions">
                    <ReorderButton onClick={() => goalSession.start(undatedGoals)} />
                  </div>
                )}
              </div>
            )}

            {goalSession.editing && (
              <EditToolbar
                selectedCount={goalSession.selected.size}
                removedCount={goalSession.removed.length}
                accent={theme.accent}
                onCancel={goalSession.cancel}
                onDelete={goalSession.removeSelected}
                onDone={() => goalSession.removed.length > 0 ? setConfirmGoalSave(true) : commitGoalReorder()}
              />
            )}

            {goalSession.editing ? (
              <EditableList
                rows={goalSession.draft.map(g => ({ id: g.id, content: goalBody(g) }))}
                selected={goalSession.selected}
                accent={theme.accent}
                onToggle={goalSession.toggle}
                onReorder={goalSession.reorder}
              />
            ) : undatedGoals.length > 0 && (
              <ul className="item-list">{undatedGoals.map(renderGoal)}</ul>
            )}

            {fulfilledWishes.length > 0 && !goalSession.editing && (
              <>
                <div className="section-header sub">
                  <h3>達成済み{recentWishes.label ? ` ${recentWishes.label}${recentWishes.items.length}件` : ''}</h3>
                  <button
                    className="reorder-open"
                    style={{ width: 'auto', padding: '0 0.7rem', fontSize: '0.75rem' }}
                    onClick={() => setShowFulfilled(o => !o)}
                    aria-expanded={showFulfilled}
                  >
                    {showFulfilled ? 'たたむ ⌃' : 'ひらく ⌄'}
                  </button>
                </div>
                {showFulfilled && (
                  <>
                    {recentWishes.items.length > 0 ? (
                      <ul className="item-list">
                        {recentWishes.items.map(w => (
                          <li key={w.id}>
                            <button className="row-card" onClick={() => { setFulfilledId(w.id); setFulfilledTags(w.tagIds) }}>
                              {fulfilledBody(w)}
                              <span className="row-chevron">›</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="empty-hint">今月と先月に達成したウィッシュはありません</p>
                    )}
                    <button className="link-btn history-link" onClick={() => setAllHistory('goals')}>
                      すべての履歴を見る ›
                    </button>
                  </>
                )}
              </>
            )}

            {!goalSession.editing && (
              <div className="fab-row">
                <button
                  className="fab"
                  style={{ background: theme.accent, boxShadow: `0 4px 14px ${theme.accent}66` }}
                  aria-label="ウィッシュを追加"
                  title="ウィッシュを追加"
                  onClick={() => {
                    setGoalError('')
                    setGoalDraft({ id: null, name: '', icon: '🐷', color: '#f472b6', targetAmount: 0, tagIds: [], dueDate: '' })
                  }}
                >
                  ＋
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {draft && (
        <DetailModal
          icon={draft.icon || (TIMER_ENABLED && draft.useTimer ? <PiTimer /> : <PiClipboardText />)}
          color={draft.color ? `${draft.color}55` : theme.soft}
          accent={draft.color ? readableColor(draft.color) : undefined}
          name={draft.name}
          onNameChange={v => setDraft({ ...draft, name: v })}
          namePlaceholder="例: 部屋の掃除"
          onClose={() => { setDraft(null); setTaskError(''); setPickIcon(false); setPickColor(false) }}
          onEditIcon={draftLocked ? undefined : () => setPickIcon(true)}
          onEditColor={draftLocked ? undefined : () => setPickColor(true)}
          onSave={draftLocked ? undefined : saveTask}
          startInEdit={draft.id === null}
          error={taskError}
          onDelete={draft.id ? () => setDeleteTarget({ id: draft.id!, name: draft.name }) : undefined}
        >
          {draftLocked && draftTask && (
            <p className="summary" style={{ margin: '0 0.25rem 0.75rem', lineHeight: 1.7 }}>
              {Number(doneDate(draftTask).slice(5, 7))}/{Number(doneDate(draftTask).slice(8, 10))} に完了済みのため編集できません。
              直すときは、一覧のチェックを押して完了を取り消してください
            </p>
          )}
          {/*
            繰り返しかどうかは作るときだけ選べる。あとから一度きりにすると、繰り返しで達成した日が
            すべて「達成済み」と判定されて編集も取り消しもできなくなるため、作ったあとは表示だけにする
          */}
          <DetailRow
            icon={<PiArrowsClockwise />}
            label="繰り返し"
            value={<ReadValue>{draft.repeat === 'daily' ? 'オン' : 'オフ'}</ReadValue>}
          >
            {draft.id === null ? (
              <span className="switch-locked">
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.repeat === 'daily'}
                  aria-label="繰り返し"
                  className={`switch${draft.repeat === 'daily' ? ' on' : ''}`}
                  style={draft.repeat === 'daily' ? { background: theme.accent } : undefined}
                  onClick={() => setDraft({ ...draft, repeat: draft.repeat === 'daily' ? 'once' : 'daily' })}
                >
                  <span className="switch-knob" />
                </button>
                <span className="switch-note">作成後は変更できません</span>
              </span>
            ) : (
              <span className="switch-locked">
                <ReadValue>{draft.repeat === 'daily' ? 'オン' : 'オフ'}</ReadValue>
                <span className="switch-note">作成後は変更できません</span>
              </span>
            )}
          </DetailRow>

          {draft.repeat === 'once' && (
            <DetailRow
              icon={<PiCalendarBlank />}
              label="完了予定日"
              value={<ReadValue muted={!draft.dueDate}>{draft.dueDate ? fullDateLabel(draft.dueDate) : '未定'}</ReadValue>}
            >
              {dueInput(draft.dueDate, v => setDraft({ ...draft, dueDate: v }), '完了予定日')}
            </DetailRow>
          )}

          <DetailRow icon={<PiCoins />} label="つもり貯金額" value={<ReadValue>{yen(draft.bonusAmount)}</ReadValue>}>
            <input
              type="number"
              value={draft.bonusAmount || ''}
              onChange={e => setDraft({ ...draft, bonusAmount: Number(e.target.value) })}
              placeholder="0"
              min={0}
            />
          </DetailRow>

          {TIMER_ENABLED && <DetailRow
            icon={<PiTimer />}
            label="タイマー"
            value={
              <ReadValue muted={!draft.useTimer}>
                {draft.useTimer ? `${draft.timerMinutes}分` : 'なし'}
              </ReadValue>
            }
          >
            <div className="type-toggle">
              <button
                className={draft.useTimer ? 'btn-sub' : ''}
                onClick={() => setDraft({ ...draft, useTimer: false })}
              >なし</button>
              <button
                className={!draft.useTimer ? 'btn-sub' : ''}
                onClick={() => setDraft({ ...draft, useTimer: true })}
              >使う</button>
            </div>
          </DetailRow>}

          {TIMER_ENABLED && draft.useTimer && (
            <DetailRow icon={<PiClock />} label="時間（分）" value={null}>
              <input
                type="number"
                value={draft.timerMinutes || ''}
                onChange={e => setDraft({ ...draft, timerMinutes: Number(e.target.value) })}
                min={1}
              />
            </DetailRow>
          )}

          <DetailRow
            icon={<PiTarget />}
            label="貯金先"
            value={
              <ReadValue muted={!draft.goalId}>
                {goalRows.find(g => g.id === draft.goalId && g.id)
                  ? `${goalRows.find(g => g.id === draft.goalId)!.icon} ${goalRows.find(g => g.id === draft.goalId)!.name}`
                  : '指定なし'}
              </ReadValue>
            }
          >
            {realGoals.length === 0 ? (
              <p className="summary">
                貯金先は「ウィッシュ」タブの＋から作れます。決めずに進めても、あとから振り分けられます
              </p>
            ) : (
              <select value={draft.goalId} onChange={e => setDraft({ ...draft, goalId: e.target.value })}>
                <option value="">指定なし</option>
                {realGoals.map(g => (
                  <option key={g.id} value={g.id}>{g.icon} {g.name}</option>
                ))}
              </select>
            )}
          </DetailRow>

          {draftTask && draftTask.repeat === 'daily' && taskCalendarBlock(draftTask, draft.color || theme.accent)}
        </DetailModal>
      )}

      {goalDraft && (
        <DetailModal
          icon={goalDraft.icon || '🐷'}
          color={`${goalDraft.color}55`}
          accent={readableColor(goalDraft.color)}
          name={goalDraft.name}
          onNameChange={v => setGoalDraft({ ...goalDraft, name: v })}
          namePlaceholder="例: イヤホン、台湾旅行、一人暮らし"
          onClose={() => { setGoalDraft(null); setGoalError(''); setPickIcon(false); setPickColor(false) }}
          onEditIcon={() => setPickIcon(true)}
          onEditColor={() => setPickColor(true)}
          error={goalError}
          onSave={() => {
            const error = firstError(
              required(goalDraft.name, '名前'),
              notNegative(goalDraft.targetAmount, '金額'),
            )
            if (error) { setGoalError(error); return false }
            onSaveGoal({ ...goalDraft, name: goalDraft.name.trim() })
            setGoalError('')
            if (goalDraft.id === null) { setGoalDraft(null); return false }
            setGoalDraft({ ...goalDraft, name: goalDraft.name.trim() })
            return true
          }}
          startInEdit={goalDraft.id === null}
        >
          {goalRow && goalRow.targetAmount > 0 && goalRow.kept >= goalRow.targetAmount && (
            // 目標額に届いたときだけ、達成を目立たせて案内する
            <button className="wish-reached" onClick={() => setFulfillGoalId(goalRow.id)}>
              <span>
                <PiFlagCheckered style={{ verticalAlign: '-0.15em' }} /> 目標額に届きました！叶えましたか？
              </span>
              <span className="wish-reached-go">達成する ›</span>
            </button>
          )}
          {goalRow && (
            // 達成は下へ離して置き、ここには日々使う「取り崩す」「貯金を追加」だけを並べる
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
              {goalRow.kept > 0 && (
                <button
                  className="btn-sub btn-pill"
                  style={{ flex: 1, border: '1px solid var(--accent)', color: 'var(--accent)' }}
                  onClick={() => setWithdrawGoalId(goalRow.id)}
                >
                  － 取り崩す
                </button>
              )}
              <button
                className="btn-pill"
                style={{ flex: 1, background: theme.accent, border: `1px solid ${theme.accent}` }}
                onClick={() => openAddSavings(goalRow.id)}
              >
                ＋ 貯金を追加
              </button>
            </div>
          )}

          <div className="stat-card">
            {goalRow && (
              <DetailRow icon={<PiPiggyBank />} label="現在の貯金額" value={<ReadValue>{yen(goalRow.kept)}</ReadValue>}>
                <span className="detail-value">{yen(goalRow.kept)}</span>
              </DetailRow>
            )}

            <DetailRow
              icon={<PiTarget />}
              label="金額（目安）"
              value={
                <ReadValue muted={goalDraft.targetAmount === 0}>
                  {goalDraft.targetAmount > 0 ? yen(goalDraft.targetAmount) : '未定'}
                </ReadValue>
              }
            >
              <input
                type="number"
                value={goalDraft.targetAmount || ''}
                onChange={e => setGoalDraft({ ...goalDraft, targetAmount: Number(e.target.value) })}
                placeholder="わからなければ空欄でOK"
                min={0}
              />
            </DetailRow>

            {goalRow && goalRow.targetAmount > 0 && (
              <DetailRow icon={<PiFlagCheckered />} label="残り" value={<ReadValue>{yen(goalRemaining)}</ReadValue>}>
                <span className="detail-value">{yen(goalRemaining)}</span>
              </DetailRow>
            )}

            <DetailRow
              icon={<PiCalendarBlank />}
              label="達成予定日"
              value={<ReadValue muted={!goalDraft.dueDate}>{goalDraft.dueDate ? fullDateLabel(goalDraft.dueDate) : '未定'}</ReadValue>}
            >
              {dueInput(goalDraft.dueDate, v => setGoalDraft({ ...goalDraft, dueDate: v }), '達成予定日')}
            </DetailRow>
          </div>

          {wishTagBlock(goalDraft.tagIds, ids => setGoalDraft({ ...goalDraft, tagIds: ids }))}

          {goalRow && goalHistoryBlock(goalRow.id, goalHistory)}

          {goalRow && (
            <div className="wish-fulfill-area">
              <button
                className="btn-pill"
                style={{ display: 'block', width: '80%', margin: '0 auto', background: theme.accent, border: `1px solid ${theme.accent}` }}
                onClick={() => setFulfillGoalId(goalRow.id)}
              >
                <PiFlagCheckered style={{ verticalAlign: '-0.15em' }} /> このウィッシュを叶えた
              </button>
            </div>
          )}

          {goalRow && (
            <button
              className="btn-danger btn-pill"
              style={{ display: 'block', margin: '0.75rem auto 0', padding: '0.55rem 1.75rem' }}
              onClick={() => setDeleteGoal(goalRow)}
            >
              削除
            </button>
          )}
        </DetailModal>
      )}

      {pickIcon && look && (
        <Sheet onClose={() => setPickIcon(false)} sheetClassName="modal">
          {requestClose => (
            <>
              <div className="modal-title">アイコンを選ぶ</div>
              <IconSwatches
                value={look.icon}
                onChange={icon => look.set({ icon })}
                accent={theme.accent}
              />
              <div className="form-actions">
                <button className="btn-sub" onClick={requestClose}>閉じる</button>
              </div>
            </>
          )}
        </Sheet>
      )}

      {pickColor && look && (
        <Sheet onClose={() => setPickColor(false)} sheetClassName="modal">
          {requestClose => (
            <>
              <div className="modal-title">背景の色を選ぶ</div>
              <ColorSwatches value={look.color} onChange={color => look.set({ color })} allowDefault={!goalDraft} />
              <div className="form-actions">
                <button className="btn-sub" onClick={requestClose}>閉じる</button>
              </div>
            </>
          )}
        </Sheet>
      )}

      {savingsDraft && (
        <Sheet onClose={() => { setSavingsDraft(null); setSavingsError('') }} sheetClassName="modal">
          {requestClose => (
            <>
              <div className="modal-title">貯金を追加</div>

              {savingsError && <p className="form-error" role="alert">{savingsError}</p>}

              <div className="form-row">
                <label htmlFor="sv-amount">金額</label>
                <input
                  id="sv-amount"
                  type="number"
                  inputMode="numeric"
                  value={savingsDraft.amount || ''}
                  onChange={e => setSavingsDraft({ ...savingsDraft, amount: Number(e.target.value) })}
                  placeholder="0"
                  min={0}
                />
              </div>

              <div className="form-row">
                <label htmlFor="sv-date">日付</label>
                <input
                  id="sv-date"
                  type="date"
                  value={savingsDraft.date}
                  onChange={e => setSavingsDraft({ ...savingsDraft, date: e.target.value })}
                />
              </div>

              <div className="form-row">
                <label htmlFor="sv-label">名目</label>
                <input
                  id="sv-label"
                  type="text"
                  value={savingsDraft.label}
                  onChange={e => setSavingsDraft({ ...savingsDraft, label: e.target.value })}
                  placeholder="給料天引き"
                />
              </div>

              <p className="summary" style={{ lineHeight: 1.7 }}>
                口座のお金は動きません。「使えるお金」から取り置くだけです。
              </p>

              <div className="form-actions">
                <button className="btn-sub" onClick={requestClose}>
                  キャンセル
                </button>
                <button style={{ background: theme.accent }} onClick={submitSavings}>追加する</button>
              </div>
            </>
          )}
        </Sheet>
      )}

      {withdrawGoalId !== null && (() => {
        const row = goalRows.find(g => g.id === withdrawGoalId)
        if (!row) return null
        return (
          <WithdrawSheet
            goal={row}
            accent={theme.accent}
            onSubmit={(amount, label) => { onWithdrawSavings(row.id, amount, label); setWithdrawGoalId(null) }}
            onClose={() => setWithdrawGoalId(null)}
          />
        )
      })()}

      {allHistory === 'tasks' && (
        <HistoryPage
          title="完了したタスク"
          accent={theme.accent}
          soft={theme.soft}
          items={taskHistory}
          monthSummary={items => {
            const sum = items.reduce((s, i) => s + i.amount, 0)
            return `${items.length}件${sum > 0 ? `・+${sum.toLocaleString()}円` : ''}`
          }}
          emptyText="完了した一度きりのタスクはまだありません"
          onClose={() => setAllHistory(null)}
        />
      )}

      {allHistory === 'goals' && (
        <HistoryPage
          title="叶えたウィッシュ"
          accent={theme.accent}
          soft={theme.soft}
          items={wishHistory}
          monthSummary={items => {
            const sum = items.reduce((s, i) => s - i.amount, 0)
            return `${items.length}件・−${sum.toLocaleString()}円`
          }}
          emptyText="達成したウィッシュはまだありません"
          onClose={() => setAllHistory(null)}
        />
      )}

      {fulfilledId !== null && (() => {
        const w = fulfilledWishes.find(x => x.id === fulfilledId)
        if (!w) return null
        const history = historyOf(w.id)
        return (
          <DetailModal
            icon={w.icon}
            color={`${w.color}55`}
            accent={readableColor(w.color)}
            name={w.name}
            onClose={() => setFulfilledId(null)}
            onSave={() => {
              // 叶えたウィッシュで直せるのはタグだけ。ほかはそのまま渡す
              onSaveGoal({ id: w.id, name: w.name, icon: w.icon, color: w.color, targetAmount: w.targetAmount, tagIds: fulfilledTags, dueDate: w.dueDate })
              return true
            }}
          >
            <div className="stat-card">
              <DetailRow icon={<PiFlagCheckered />} label="達成日" value={<ReadValue>{fullDateLabel(w.fulfilledAt)}</ReadValue>}>
                <span className="detail-value">{fullDateLabel(w.fulfilledAt)}</span>
              </DetailRow>
              {w.entryId && (
                // 家計簿にも記録して叶えたもの（前の達成のしかた）だけ、記録の額を出す
                <DetailRow icon={<PiCoins />} label="使った額" value={<ReadValue>{yen(w.spentAmount)}</ReadValue>}>
                  <span className="detail-value">{yen(w.spentAmount)}</span>
                </DetailRow>
              )}
              <DetailRow icon={<PiPiggyBank />} label="取り崩した貯金" value={<ReadValue>{yen(w.usedSavings)}</ReadValue>}>
                <span className="detail-value">{yen(w.usedSavings)}</span>
              </DetailRow>
              {w.targetAmount > 0 && (
                <DetailRow icon={<PiTarget />} label="金額（目安）" value={<ReadValue>{yen(w.targetAmount)}</ReadValue>}>
                  <span className="detail-value">{yen(w.targetAmount)}</span>
                </DetailRow>
              )}
            </div>

            {wishTagBlock(
              fulfilledTags,
              setFulfilledTags,
              w.entryExists
                ? '推しのタグを付けると、分析の「推し・イベント分析」にこのウィッシュが出ます。家計簿の記録のタグも一緒に付け直します'
                : undefined,
            )}

            {goalHistoryBlock(w.id, history)}

            {w.entryExists && (
              <button
                className="btn-sub"
                style={{ width: '100%', margin: '0.75rem 0 0.5rem', border: '1px solid var(--accent)', color: 'var(--accent)' }}
                onClick={() => { setFulfilledId(null); onOpenLedgerEntry(w.entryId) }}
              >
                家計簿の記録を見る ›
              </button>
            )}
            <p className="summary" style={{ lineHeight: 1.7, padding: '0 0.25rem' }}>
              {w.entryExists
                ? '達成は取り消せません。金額を間違えたときは、家計簿の記録を直してください。使った額は家計簿の記録に合わせて変わります。'
                : w.entryId
                  ? '達成は取り消せません。家計簿の記録は削除されています。'
                  : '達成は取り消せません。'}
            </p>
          </DetailModal>
        )
      })()}

      {goalHistoryId !== null && (() => {
        const g = goalRows.find(x => x.id === goalHistoryId) ?? fulfilledWishes.find(x => x.id === goalHistoryId)
        return (
          <HistoryPage
            title={g ? `${g.name}の履歴` : '履歴'}
            accent={theme.accent}
            soft={theme.soft}
            items={goalHistoryItems(goalHistoryId)}
            monthSummary={items => {
              const plus = items.reduce((s, i) => s + Math.max(0, i.amount), 0)
              const minus = items.reduce((s, i) => s + Math.max(0, -i.amount), 0)
              return [`${items.length}件`, plus > 0 ? `+${plus.toLocaleString()}円` : '', minus > 0 ? `−${minus.toLocaleString()}円` : '']
                .filter(Boolean).join('・')
            }}
            emptyText="記録はまだありません"
            overSheet
            onClose={() => setGoalHistoryId(null)}
          />
        )
      })()}

      {fulfillGoalId !== null && (() => {
        const row = goalRows.find(g => g.id === fulfillGoalId)
        if (!row) return null
        return (
          <FulfillWishSheet
            goal={row}
            linkedTasks={tasks.filter(t => t.goalId === row.id && !(t.repeat === 'once' && isDone(t)))}
            otherGoals={realGoals.filter(g => g.id !== row.id)}
            accent={theme.accent}
            onSubmit={d => { onFulfillWish(d); setFulfillGoalId(null); setGoalDraft(null) }}
            onClose={() => setFulfillGoalId(null)}
          />
        )
      })()}

      {sorting && (
        <Sheet onClose={() => setSorting(false)} sheetClassName="modal">
          {requestClose => (
            <>
              <div className="modal-title">行き先を決める</div>

              {sortError && <p className="form-error" role="alert">{sortError}</p>}

              {realGoals.length === 0 ? (
                <>
                  <p className="summary" style={{ lineHeight: 1.8, marginBottom: '1rem' }}>
                    振り分け先のウィッシュがまだありません。先にウィッシュを登録してください。
                  </p>
                  <div className="form-actions">
                    <button className="btn-sub" onClick={requestClose}>閉じる</button>
                    <button
                      style={{ background: theme.accent }}
                      onClick={() => {
                        setSorting(false)
                        setGoalError('')
                        setGoalDraft({ id: null, name: '', icon: '🐷', color: '#f472b6', targetAmount: 0, tagIds: [], dueDate: '' })
                      }}
                    >
                      ウィッシュを登録
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="sort-list">
                    {inboxEvents.map(e => {
                      const on = sortPick.has(e.id)
                      return (
                        <button
                          key={e.id}
                          className={`sort-row${on ? ' on' : ''}`}
                          style={on ? { borderColor: theme.accent } : undefined}
                          onClick={() => togglePick(e.id)}
                        >
                          <span
                            className={`sort-check${on ? ' on' : ''}`}
                            style={on ? { background: theme.accent, borderColor: theme.accent } : undefined}
                          >
                            {on ? <PiCheck /> : ''}
                          </span>
                          <span className="sort-main">
                            <span className="sort-name">{e.label}</span>
                            <span className="sort-date">{e.date}</span>
                          </span>
                          <span className="sort-amount">{e.amount.toLocaleString()}円</span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="form-row" style={{ marginTop: '0.9rem' }}>
                    <label htmlFor="sort-goal">行き先</label>
                    <select id="sort-goal" value={sortGoalId} onChange={e => { setSortGoalId(e.target.value); setSortError('') }}>
                      {realGoals.map(g => <option key={g.id} value={g.id}>{g.icon} {g.name}</option>)}
                    </select>
                  </div>

                  <div className="form-actions">
                    <button className="btn-sub" onClick={requestClose}>キャンセル</button>
                    <button style={{ background: theme.accent }} onClick={submitSorting}>
                      {sortPick.size > 0 ? `${yen(pickedTotal)} を振り分ける` : '振り分ける'}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </Sheet>
      )}

      {uncompleteDate && (
        <ConfirmModal
          message={`${fullDateLabel(uncompleteDate.date)}の完了を取り消します。${
            (tasks.find(t => t.id === uncompleteDate.taskId)?.bonusAmount ?? 0) > 0
              ? `この日に貯めた ${yen(tasks.find(t => t.id === uncompleteDate.taskId)!.bonusAmount)} も消えます。`
              : ''
          }よろしいですか？`}
          confirmText="取り消す"
          onCancel={() => setUncompleteDate(null)}
          onConfirm={() => {
            setNotice(onUncompleteTask(uncompleteDate.taskId, uncompleteDate.date) ?? '')
            setUncompleteDate(null)
          }}
        />
      )}

      {notice && (
        <Sheet onClose={() => setNotice('')} sheetClassName="modal">
          {requestClose => (
            <>
              <div className="modal-title">取り消せません</div>
              <p style={{ fontSize: '0.9rem', lineHeight: 1.7, marginBottom: '1.25rem', color: 'var(--text-h)' }}>{notice}</p>
              <div className="form-actions">
                <button style={{ background: theme.accent }} onClick={requestClose}>閉じる</button>
              </div>
            </>
          )}
        </Sheet>
      )}

      {deleteGoal && (
        <ConfirmModal
          message={`ウィッシュ「${deleteGoal.name}」を削除します。貯めた ${yen(deleteGoal.kept)} は行き先なしとして残ります。よろしいですか？`}
          onCancel={() => setDeleteGoal(null)}
          onConfirm={() => { onRemoveGoals([deleteGoal.id]); setDeleteGoal(null); setGoalDraft(null) }}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          message={`「${deleteTarget.name}」を削除します。貯めた分の記録とつもり貯金はそのまま残ります。よろしいですか？`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => { onRemoveTask(deleteTarget.id); setDeleteTarget(null); setDraft(null) }}
        />
      )}

      {confirmSave && (
        <ConfirmModal
          message={`${session.removed.length}件のタスクを削除して並び順を保存します。貯めた分の記録は残りますが、タスクは元に戻せません。よろしいですか？`}
          confirmText="保存する"
          onCancel={() => setConfirmSave(false)}
          onConfirm={commitReorder}
        />
      )}

      {confirmGoalSave && (
        <ConfirmModal
          message={`${goalSession.removed.length}件のウィッシュを削除して並び順を保存します。貯めた分は行き先なしとして残りますが、ウィッシュは元に戻せません。よろしいですか？`}
          confirmText="保存する"
          onCancel={() => setConfirmGoalSave(false)}
          onConfirm={commitGoalReorder}
        />
      )}
    </div>
  )
}

export type { SavingsDraft, TaskDraft }
