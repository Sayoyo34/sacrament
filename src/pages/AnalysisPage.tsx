import { useState, type TouchEvent as ReactTouchEvent } from 'react'
import { PiClipboardText, PiFire, PiHeart, PiPiggyBank, PiQuestion } from 'react-icons/pi'
import type { Genre, Goal, LedgerEntry, OshiEvent, SavingsEvent, Tag, Task } from '../types'
import TopTabs from '../components/TopTabs'
import SubPage from '../components/SubPage'
import PeriodPicker from '../components/PeriodPicker'
import EventSheet, { type EventDraft } from '../components/EventSheet'
import { LabelSheet, type LabelDraft } from '../components/LabelListPage'
import { EventDetail, OshiDetail, OshiOverview, type WishInfo } from '../components/OshiAnalysis'
import { useSwipeNav, useSwipeTabs } from '../useSwipeNav'
import { Bars, Donut, EXPENSE_COLOR, FlowBars, INCOME_COLOR, type FlowPoint, type Slice } from '../components/Charts'
import { TagFilter } from '../components/Pickers'
import { PALETTE, readableColor } from '../palette'
import { themeOf } from '../theme'
import { DEFAULT_PERIOD, inPeriod, resolvePeriod, trendAxis, type Period } from '../period'
import { eventsIn, oshiContext, oshiTotals } from '../oshi'
import { bestStreak, currentStreak, daysBetween, daysCounted, matchesTags, monthLabel, monthOf, shiftMonth, thisMonth, todayStr, yearOf, yen } from '../utils'

type Tab = 'balance' | 'savings'
type Kind = 'expense' | 'income'

const UNSET_COLOR = '#a8a29e'
/** ジャンルを開いたときに並べる明細の上限 */
const GENRE_ENTRY_LIMIT = 10

interface Props {
  entries: LedgerEntry[]
  genres: Genre[]
  tags: Tag[]
  tasks: Task[]
  goals: Goal[]
  savingsEvents: SavingsEvent[]
  oshiEvents: OshiEvent[]
  /** 貯金タブでそのタスクの詳細を開く */
  onOpenTask: (taskId: string) => void
  onSaveEvent: (draft: EventDraft) => string
  onRemoveEvent: (id: string) => void
  /** 推し（推しのタグ）を作る・直す */
  onSaveTag: (draft: LabelDraft) => string
}

/** 収入と支出の合計。振替は呼び出し側で除いておく */
function sumFlow(list: LedgerEntry[]) {
  let income = 0
  let expense = 0
  for (const e of list) {
    if (e.amount > 0) income += e.amount
    else expense += -e.amount
  }
  return { income, expense, balance: income - expense }
}

/** 符号つきの金額。マイナスは全角の − で揃える */
function signed(n: number) {
  if (n === 0) return '±0円'
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString()}円`
}

export default function AnalysisPage({
  entries, genres, tags, tasks, goals, savingsEvents, oshiEvents, onOpenTask, onSaveEvent, onRemoveEvent, onSaveTag,
}: Props) {
  const theme = themeOf('analysis')
  const [tab, setTab] = useState<Tab>('balance')
  const swipe = useSwipeTabs(['balance', 'savings'] as const, tab, setTab)
  // 期間は収支分析・貯金履歴・推し・イベント分析で共通にする
  const [period, setPeriodState] = useState<Period>(DEFAULT_PERIOD)
  const [filterTags, setFilterTags] = useState<string[]>([])
  const [kind, setKind] = useState<Kind>('expense')
  const [openGenre, setOpenGenre] = useState<string | null>(null)
  // 推移の下の表（月別収支）。開いた状態で始め、たためるようにする
  const [showFlowTable, setShowFlowTable] = useState(true)
  // 推移のグラフと表だけを何年ぶん前後にずらしているか（0 = 選んだ期間のまま、-1 = 12か月前）。上の期間は変えない
  const [trendShift, setTrendShift] = useState(0)
  // 推し・イベント分析（下位ページ）と、そこから開く推し・イベントの詳細
  const [oshiOpen, setOshiOpen] = useState(false)
  const [oshiTagId, setOshiTagId] = useState<string | null>(null)
  const [eventId, setEventId] = useState<string | null>(null)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [oshiDraft, setOshiDraft] = useState<LabelDraft | null>(null)

  function setPeriod(p: Period) {
    setPeriodState(p)
    setOpenGenre(null)
    setTrendShift(0)
  }

  const r = resolvePeriod(period)
  const month = r.unit === 'month' ? r.key : ''
  const year = r.unit === 'year' ? r.key : ''

  // 記録のある年（全期間の推移に使う）。記録が無くても今年は入れる
  const recordMonths = [...entries.map(e => monthOf(e.date)), ...savingsEvents.map(e => monthOf(e.date))].filter(Boolean)
  const yearOptions = Array.from(new Set([...recordMonths.map(yearOf), yearOf(thisMonth())])).sort().reverse()

  /** 選んだ集計期間に入るか */
  function inSpan(date: string) {
    return inPeriod(date, r)
  }


  const filterNames = filterTags
    .map(id => tags.find(t => t.id === id)?.name)
    .filter(Boolean)
    .map(n => `#${n}`)
    .join(' ')

  // ── 収支 ──
  // 口座間の振替（クレカの引き落としなど）は実際の出入りではないため集計から外す
  const flows = entries.filter(e => !e.transfer && matchesTags(e.tagIds, filterTags))
  const current = sumFlow(flows.filter(e => inSpan(e.date)))

  // 前の期間との比較。月と年だけ（全期間と指定した期間には前がない）
  const prevFlow = r.prev ? sumFlow(flows.filter(e => inPeriod(e.date, r.prev!))) : null
  const prev = prevFlow && (prevFlow.income > 0 || prevFlow.expense > 0) ? prevFlow : null
  const prevName = r.prevName
  /** 前の期間と比べられないときに、カードの2行目に出す文 */
  const noPrevText = r.unit === 'all' ? '記録のある全期間の合計' : r.unit === 'custom' ? `${r.label}の合計` : `${prevName}の記録はありません`

  // 推移：月は選んだ月までの12か月、年はその年の1〜12月、全期間は年ごと、指定した期間はかかる月ごと
  const axis = trendAxis(r, yearOptions, 12)
  const keyOf = (date: string) => (axis.byYear ? yearOf(date) : monthOf(date))
  const axisLabel = (k: string) => (axis.byYear ? `${k}年` : `${Number(k.split('-')[1])}月`)
  // 月と年を選んでいるときだけ、グラフと表を12か月ずつ前後にずらせる
  const canShiftTrend = !axis.byYear && (r.unit === 'month' || r.unit === 'year')
  const shift = canShiftTrend ? trendShift : 0
  const trendKeys = shift === 0 ? axis.keys : axis.keys.map(k => shiftMonth(k, shift * 12))
  const firstRecordMonth = [...recordMonths].sort()[0] ?? thisMonth()
  const canTrendOlder = canShiftTrend && trendKeys[0] > firstRecordMonth
  const canTrendNewer = canShiftTrend && trendKeys[trendKeys.length - 1] < thisMonth()
  const trendSwipe = useSwipeNav({
    onSwipeRight: canTrendOlder ? () => setTrendShift(s => s - 1) : undefined,
    onSwipeLeft: canTrendNewer ? () => setTrendShift(s => s + 1) : undefined,
  })
  // 上のタブ切り替え（収支分析／貯金履歴）の横スワイプに渡さない
  const trendSwipeProps = {
    onTouchStart: (e: ReactTouchEvent) => { e.stopPropagation(); trendSwipe.onTouchStart(e) },
    onTouchEnd: (e: ReactTouchEvent) => { e.stopPropagation(); trendSwipe.onTouchEnd(e) },
  }
  const trend: FlowPoint[] = trendKeys.map(k => {
    const f = sumFlow(flows.filter(e => keyOf(e.date) === k))
    // 軸は「○月」だけ。何年かはふきだしで出す
    return { key: k, label: axisLabel(k), income: f.income, expense: f.expense }
  })
  const trendTotal = trend.reduce((s, t) => ({ income: s.income + t.income, expense: s.expense + t.expense }), { income: 0, expense: 0 })
  const isFuture = (k: string) => !axis.byYear && k > thisMonth()
  const rowLabel = (k: string) => (axis.byYear ? `${k}年` : r.unit === 'year' ? `${Number(k.split('-')[1])}月` : monthLabel(k))
  const shiftedTitle = () => {
    const from = trendKeys[0], to = trendKeys[trendKeys.length - 1]
    return yearOf(from) === yearOf(to)
      ? `${yearOf(from)}年の月別`
      : `${monthLabel(from)}〜${monthLabel(to)}`
  }
  const trendTitle = shift !== 0 ? shiftedTitle()
    : r.unit === 'month' ? '12か月の推移' : r.unit === 'year' ? `${year}年の月別` : axis.byYear ? '年別の推移' : '月別の推移'
  // 選んだ月がずらした範囲に無いときは強調しない（全部の棒が薄くなるため）
  const trendHighlight = r.unit === 'month' && trendKeys.includes(month) ? month : undefined

  // ── 推し・イベント分析の入口に出す要約（タグの絞り込みとは関係なく数える） ──
  const oshiCtx = oshiContext(tags, oshiEvents)
  const oshiSum = oshiTotals(entries, oshiCtx, r)
  const oshiEventCount = eventsIn(oshiEvents, r).length

  // 推し・イベント分析に出すウィッシュ。貯まっている額は貯金の記録から、使った額は家計簿の記録（消されていれば叶えたときの額、家計簿に記録せずに叶えたものは取り崩した額）から出す
  const wishes: WishInfo[] = goals
    .filter(g => (g.tagIds ?? []).length > 0)
    .map(g => {
      const entry = g.entryId ? entries.find(e => e.id === g.entryId) : undefined
      return {
        id: g.id, name: g.name, icon: g.icon, color: g.color, targetAmount: g.targetAmount, tagIds: g.tagIds ?? [],
        kept: savingsEvents.filter(e => e.goalId === g.id).reduce((s, e) => s + e.amount, 0),
        fulfilledAt: g.fulfilledAt ?? '',
        spent: entry ? Math.abs(entry.amount) : (g.spentAmount ?? g.usedSavings ?? 0),
      }
    })

  // ── 内訳：ジャンル別（支出／収入） ──
  const scopedKind = flows.filter(e => inSpan(e.date) && (kind === 'expense' ? e.amount < 0 : e.amount > 0))
  const kindTotal = kind === 'expense' ? current.expense : current.income

  const byGenre = new Map<string, number>()
  scopedKind.forEach(e => {
    byGenre.set(e.genreId, (byGenre.get(e.genreId) ?? 0) + Math.abs(e.amount))
  })

  const slices: Slice[] = [...byGenre.entries()]
    .map(([genreId, value]) => {
      const g = genres.find(x => x.id === genreId)
      return {
        id: genreId || 'unset',
        name: g?.name ?? '未分類',
        icon: g?.icon ?? <PiQuestion />,
        value,
        color: g?.color ?? UNSET_COLOR,
      }
    })
    .sort((a, b) => b.value - a.value)

  function genreEntries(sliceId: string) {
    const genreId = sliceId === 'unset' ? '' : sliceId
    return scopedKind
      .filter(e => e.genreId === genreId)
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  }

  // タグ別の合計（支出のみ）。1件が複数タグを持つため合計は支出総額と一致しない
  const spanExpenses = entries.filter(e => inSpan(e.date) && e.amount < 0 && !e.transfer)
  const byTag = tags
    .map(t => ({
      tag: t,
      value: spanExpenses
        .filter(e => e.tagIds.includes(t.id))
        .reduce((s, e) => s + Math.abs(e.amount), 0),
    }))
    .filter(x => x.value > 0)
    .sort((a, b) => b.value - a.value)

  // ── 貯金履歴 ──
  // 収支分析と同じく、選んだ期間に貯めた額・使った額と、その差し引きを出す。
  // タグで絞り込んだときは、そのタグが付いたウィッシュへの貯金だけを数える（行き先なしの貯金は入らない）
  const goalTagsOf = (goalId: string) => goals.find(g => g.id === goalId)?.tagIds ?? []
  const wishMatches = (goalId: string) => filterTags.length === 0 || (goalId !== '' && matchesTags(goalTagsOf(goalId), filterTags))
  const savingsList = savingsEvents.filter(e => wishMatches(e.goalId))
  const shownGoals = goals.filter(g => wishMatches(g.id))
  function sumSavings(list: SavingsEvent[]) {
    let earned = 0
    let used = 0
    for (const e of list) {
      if (e.amount > 0) earned += e.amount
      else used += -e.amount
    }
    return { earned, used, net: earned - used }
  }
  const savingsCurrent = sumSavings(savingsList.filter(e => inSpan(e.date)))
  const savingsPrevSum = r.prev ? sumSavings(savingsList.filter(e => inPeriod(e.date, r.prev!))) : null
  const savingsPrev = savingsPrevSum && (savingsPrevSum.earned > 0 || savingsPrevSum.used > 0) ? savingsPrevSum : null
  const fulfilledCount = shownGoals.filter(g => g.fulfilledAt).length
  const activeWishCount = shownGoals.length - fulfilledCount

  // 推移：月は選んだ月までの6か月（12本だとスマホ幅で数字が重なる）。ほかは収支分析と同じ区切り
  const savingsAxis = trendAxis(r, yearOptions, 6)
  const savingsKeyOf = (date: string) => (savingsAxis.byYear ? yearOf(date) : monthOf(date))
  const savingsTrend = savingsAxis.keys.map(k => ({
    key: k,
    // 軸は「○月」だけ。何年かはふきだしで出す
    label: savingsAxis.byYear ? `${k}年` : `${Number(k.split('-')[1])}月`,
    value: savingsList
      .filter(e => savingsKeyOf(e.date) === k && e.amount > 0)
      .reduce((s, e) => s + e.amount, 0),
  }))
  const savingsTrendTitle = r.unit === 'month' ? '6か月の推移' : r.unit === 'year' ? `${year}年の月別` : savingsAxis.byYear ? '年別の推移' : '月別の推移'

  // タスク別の貢献額（選んだ期間に貯めた分）
  const byTask = new Map<string, number>()
  savingsList
    .filter(e => inSpan(e.date) && e.amount > 0)
    .forEach(e => { byTask.set(e.label, (byTask.get(e.label) ?? 0) + e.amount) })
  const taskRanking = [...byTask.entries()].sort((a, b) => b[1] - a[1])

  // ── 繰り返しタスクの達成率 ──
  // 分母：月はその月の日数。年と全期間は登録した日から数え、年はその年の終わりまで、全期間と今年は本日まで。
  // 指定した期間は、登録した日（期間の始まりより前なら始まりの日）から期間の終わり（今日より先なら今日）まで
  const today = todayStr()
  const dailyStats = tasks
    // タグで絞り込んだときは、そのタグのウィッシュに貯めているタスクだけ
    .filter(t => t.repeat === 'daily' && wishMatches(t.goalId))
    .sort((a, b) => a.order - b.order)
    .map(t => {
      // 登録日を持たない古いタスクは、最初に達成した日を登録日の代わりにする
      const since = t.createdAt ?? [...t.completedDates].sort()[0] ?? today
      const yearFrom = since > `${year}-01-01` ? since : `${year}-01-01`
      const yearTo = today < `${year}-12-31` ? today : `${year}-12-31`
      const customFrom = since > r.from ? since : r.from
      const customTo = today < r.to ? today : r.to
      const denominator = r.unit === 'month'
        ? daysCounted(month)
        : r.unit === 'year'
          ? Math.max(0, daysBetween(yearFrom, yearTo) + 1)
          : r.unit === 'custom'
            ? Math.max(0, daysBetween(customFrom, customTo) + 1)
            : Math.max(1, daysBetween(since, today) + 1)
      const done = t.completedDates.filter(d => d <= today && inSpan(d)).length
      const color = t.color || theme.accent
      // テーマ色は既に読みやすい濃さだが、タスクの色は薄い場合があるので文字用は別に用意する
      return {
        task: t,
        done,
        denominator,
        rate: denominator > 0 ? Math.min(1, done / denominator) : 0,
        color,
        textColor: t.color ? readableColor(color) : color,
        streak: currentStreak(t.completedDates),
        best: bestStreak(t.completedDates),
      }
    })
  const dailyNote = r.unit === 'month'
    ? (month === thisMonth() ? '完了率は本日までの日数で計算しています' : `完了率は${monthLabel(month)}の日数で計算しています`)
    : r.unit === 'year'
      ? (year === yearOf(today) ? '完了率はタスクを登録した日（今年より前なら1月1日）から本日までの日数で計算しています' : `完了率はタスクを登録した日（${year}年より前なら1月1日）から${year}年末までの日数で計算しています`)
      : r.unit === 'custom'
        ? '完了率はタスクを登録した日（期間の始まりより前なら始まりの日）から、期間の終わり（今日より先なら本日）までの日数で計算しています'
        : '完了率はタスクを登録した日から本日までの日数で計算しています'

  const spanPicker = <PeriodPicker period={period} onChange={setPeriod} accent={theme.accent} />

  /** 推し・イベント分析を閉じるときは、上に重ねた詳細もまとめて閉じる */
  function closeOshi() {
    setOshiOpen(false)
    setOshiTagId(null)
    setEventId(null)
  }

  function newEventDraft(): EventDraft {
    // 今月を見ているなら今日、それ以外は期間の始まりの日を開始日の初期値にする
    const start = r.unit === 'all' || inPeriod(today, r) ? today : r.from
    return { id: null, name: '', startDate: start, endDate: start, place: '', tagIds: [], memo: '' }
  }

  const oshiTag = oshiTagId ? tags.find(t => t.id === oshiTagId) : undefined
  const openEvent = eventId ? oshiEvents.find(ev => ev.id === eventId) : undefined

  const hasFlow = current.income > 0 || current.expense > 0

  return (
    <div className="page">
      <TopTabs
        tabs={[{ id: 'balance' as Tab, label: '収支分析' }, { id: 'savings' as Tab, label: '貯金履歴' }]}
        active={tab}
        onChange={setTab}
        accent={theme.accent}
        soft={theme.soft}
      />

      <div className="page-scroll" {...swipe}>
        {tab === 'balance' ? (
          <>
            {spanPicker}
            <TagFilter tags={tags} selected={filterTags} onChange={setFilterTags} />

            <div className="card balance-card">
              <div className="balance-label">{filterNames ? `${filterNames}の収支` : '収支'}</div>
              <div className={`balance-main ${current.balance < 0 ? 'remaining-negative' : current.balance > 0 ? 'remaining-positive' : ''}`}>
                {signed(current.balance)}
              </div>
              <div className="balance-delta">
                {prev ? `${prevName}の収支 ${signed(prev.balance)}` : noPrevText}
              </div>
              <div className="balance-split">
                <div>
                  <div className="k"><i style={{ background: INCOME_COLOR }} />収入</div>
                  <div className="v">{current.income.toLocaleString()}円</div>
                  {prev && <div className="d">{prevName}比 {signed(current.income - prev.income)}</div>}
                </div>
                <div>
                  <div className="k"><i style={{ background: EXPENSE_COLOR }} />支出</div>
                  <div className="v">{current.expense.toLocaleString()}円</div>
                  {prev && <div className="d">{prevName}比 {signed(current.expense - prev.expense)}</div>}
                </div>
              </div>
            </div>

            <button className="row-card oshi-entry" onClick={() => setOshiOpen(true)}>
              <span className="genre-dot" style={{ background: `${theme.accent}22`, color: theme.accent, width: 40, height: 40, fontSize: 20 }}>
                <PiHeart />
              </span>
              <span className="row-main">
                <span className="row-title">推し・イベント分析</span>
                <span className="row-sub">推し活費 {yen(oshiSum.oshi)}・イベント {oshiEventCount}回</span>
              </span>
              <span className="row-chevron">›</span>
            </button>

            <div className="section-header">
              <h3>{trendTitle}</h3>
              {canShiftTrend && (
                <span className="trend-nav">
                  {shift !== 0 && (
                    <button className="link-btn" onClick={() => setTrendShift(0)}>戻す</button>
                  )}
                  <button className="reorder-open" onClick={() => setTrendShift(s => s - 1)} disabled={!canTrendOlder} aria-label="前の12か月">‹</button>
                  <button className="reorder-open" onClick={() => setTrendShift(s => s + 1)} disabled={!canTrendNewer} aria-label="次の12か月">›</button>
                </span>
              )}
            </div>
            <div {...trendSwipeProps}>
            <div className="card">
              <FlowBars data={trend} highlight={trendHighlight} />
            </div>
            <div className="section-header">
              <h3>{axis.byYear ? '年' : '月'}別収支</h3>
              <button
                className="reorder-open"
                style={{ width: 'auto', padding: '0 0.7rem', fontSize: '0.75rem' }}
                onClick={() => setShowFlowTable(o => !o)}
                aria-expanded={showFlowTable}
              >
                {showFlowTable ? 'たたむ ⌃' : 'ひらく ⌄'}
              </button>
            </div>
            {showFlowTable && (
            <div className="card">
              <table className="flow-table">
                <thead>
                  <tr><th>{axis.byYear ? '年' : '月'}</th><th>収入</th><th>支出</th><th>収支</th></tr>
                </thead>
                <tbody>
                  {[...trend].reverse().map(t => {
                    const empty = t.income === 0 && t.expense === 0
                    const b = t.income - t.expense
                    return (
                      <tr key={t.key} className={trendHighlight === t.key ? 'selected' : ''}>
                        <td>{rowLabel(t.key)}</td>
                        {empty ? (
                          <><td>—</td><td>—</td><td>{isFuture(t.key) ? '' : '—'}</td></>
                        ) : (
                          <>
                            <td>{t.income.toLocaleString()}</td>
                            <td>{t.expense.toLocaleString()}</td>
                            <td className={b < 0 ? 'remaining-negative' : 'remaining-positive'}>{b < 0 ? '−' : '+'}{Math.abs(b).toLocaleString()}</td>
                          </>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>合計</td>
                    <td>{trendTotal.income.toLocaleString()}</td>
                    <td>{trendTotal.expense.toLocaleString()}</td>
                    <td className={trendTotal.income - trendTotal.expense < 0 ? 'remaining-negative' : 'remaining-positive'}>
                      {trendTotal.income - trendTotal.expense < 0 ? '−' : '+'}{Math.abs(trendTotal.income - trendTotal.expense).toLocaleString()}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            )}
            </div>

            <div className="section-header"><h3>内訳</h3></div>
            <div className="type-toggle pill-toggle" style={{ marginBottom: '0.75rem' }}>
              <button className={kind !== 'expense' ? 'btn-sub' : ''} style={kind === 'expense' ? { background: theme.accent } : undefined} onClick={() => { setKind('expense'); setOpenGenre(null) }}>支出</button>
              <button className={kind !== 'income' ? 'btn-sub' : ''} style={kind === 'income' ? { background: theme.accent } : undefined} onClick={() => { setKind('income'); setOpenGenre(null) }}>収入</button>
            </div>

            {kindTotal === 0 ? (
              <p className="empty-hint">
                {filterTags.length > 0
                  ? <>絞り込みに一致する{kind === 'expense' ? '支出' : '収入'}がありません<br />タグを外すと全件集計されます</>
                  : !hasFlow
                    ? <>この期間の記録がありません<br />家計簿に記録すると集計されます</>
                    : <>この期間の{kind === 'expense' ? '支出' : '収入'}はありません</>}
              </p>
            ) : (
              <>
                <div className="chart-wrap">
                  <Donut slices={slices} total={kindTotal} caption={filterNames ? `${filterNames}の${kind === 'expense' ? '支出' : '収入'}` : kind === 'expense' ? '支出' : '収入'} />
                </div>

                <ul className="item-list">
                  {slices.map((s, i) => {
                    const pct = Math.round((s.value / kindTotal) * 100)
                    const open = openGenre === s.id
                    const list = open ? genreEntries(s.id) : []
                    return (
                      <li key={s.id}>
                        <button className="row-card" aria-expanded={open} onClick={() => setOpenGenre(open ? null : s.id)}>
                          <span className="genre-dot" style={{ background: `${s.color}33`, width: 34, height: 34, fontSize: 17 }}>
                            {s.icon}
                          </span>
                          <span className="row-main">
                            <span className="row-title">{i + 1}. {s.name}</span>
                            <span className="bar">
                              <span className="bar-fill" style={{ width: `${pct}%`, background: s.color }} />
                            </span>
                          </span>
                          <span className="row-right">
                            <span className="row-amount">{s.value.toLocaleString()}円</span>
                            <span className="row-amount" style={{ color: readableColor(s.color), fontSize: '0.8rem' }}>{pct}%</span>
                          </span>
                        </button>
                        {open && (
                          <ul className="genre-entries">
                            {list.slice(0, GENRE_ENTRY_LIMIT).map(e => (
                              <li key={e.id}>
                                <span className="t">{e.label}<span className="s">{e.date.slice(5).replace('-', '/')}</span></span>
                                <span className="a">{Math.abs(e.amount).toLocaleString()}円</span>
                              </li>
                            ))}
                            {list.length > GENRE_ENTRY_LIMIT && (
                              <li><span className="s">ほか {list.length - GENRE_ENTRY_LIMIT}件</span></li>
                            )}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>

                {kind === 'expense' && byTag.length > 0 && filterTags.length === 0 && (
                  <>
                    <div className="section-header"><h3>タグ別の支出</h3></div>
                    <ul className="item-list">
                      {byTag.map(({ tag, value }) => (
                        <li key={tag.id}>
                          <button className="row-card" onClick={() => setFilterTags([tag.id])}>
                            <span className="genre-dot" style={{ background: `${tag.color}33`, width: 34, height: 34, fontSize: 15, color: readableColor(tag.color), fontWeight: 700 }}>#</span>
                            <span className="row-main">
                              <span className="row-title" style={{ color: readableColor(tag.color) }}>#{tag.name}</span>
                              <span className="bar">
                                <span className="bar-fill" style={{ width: `${(value / byTag[0].value) * 100}%`, background: tag.color }} />
                              </span>
                            </span>
                            <span className="row-amount">{value.toLocaleString()}円</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="summary" style={{ textAlign: 'center', padding: '0 0 0.5rem' }}>
                      1件に複数タグが付くため、合計は支出総額と一致しません
                    </p>
                  </>
                )}
              </>
            )}

            <p className="summary" style={{ textAlign: 'center', padding: '0.5rem 0 1rem' }}>
              口座間の振替（クレカの引き落としなど）は集計に含めていません
            </p>
          </>
        ) : (
          <>
            {spanPicker}
            <TagFilter tags={tags} selected={filterTags} onChange={setFilterTags} />

            <div className="card balance-card">
              <div className="balance-label">
                {filterNames && `${filterNames}の`}{r.unit === 'all' ? 'いま貯まっている額' : '増えた貯金'}
              </div>
              <div className={`balance-main ${savingsCurrent.net < 0 ? 'remaining-negative' : savingsCurrent.net > 0 ? 'remaining-positive' : ''}`}>
                {r.unit === 'all' ? `${savingsCurrent.net.toLocaleString()}円` : signed(savingsCurrent.net)}
              </div>
              <div className="balance-delta">
                {r.unit === 'all'
                  ? `叶えたウィッシュ ${fulfilledCount}件・貯金中 ${activeWishCount}件`
                  : savingsPrev ? `${prevName}は ${signed(savingsPrev.net)}` : noPrevText}
              </div>
              <div className="balance-split">
                <div>
                  <div className="k"><i style={{ background: theme.accent }} />貯めた額</div>
                  <div className="v">{savingsCurrent.earned.toLocaleString()}円</div>
                  {savingsPrev && <div className="d">{prevName}比 {signed(savingsCurrent.earned - savingsPrev.earned)}</div>}
                </div>
                <div>
                  <div className="k"><i style={{ background: EXPENSE_COLOR }} />使った額</div>
                  <div className="v">{savingsCurrent.used.toLocaleString()}円</div>
                  {savingsPrev && <div className="d">{prevName}比 {signed(savingsCurrent.used - savingsPrev.used)}</div>}
                </div>
              </div>
            </div>

            <div className="section-header">
              <h3>{savingsTrendTitle}</h3>
            </div>
            <div className="card">
              <Bars data={savingsTrend} color={theme.accent} highlight={r.unit === 'month' ? month : undefined} />
            </div>

            {filterTags.length > 0 && (
              <p className="summary" style={{ textAlign: 'center', margin: '-0.25rem 0 0.5rem' }}>
                {filterNames}が付いたウィッシュへの貯金だけを数えています
              </p>
            )}

            <div className="section-header"><h3>貯金内訳</h3></div>
            {taskRanking.length === 0 ? (
              <p className="empty-hint">この期間の記録がありません</p>
            ) : (
              <ul className="item-list">
                {taskRanking.map(([label, value]) => (
                  <li key={label}>
                    <div className="row-card" style={{ cursor: 'default' }}>
                      <span className="genre-dot" style={{ background: `${theme.accent}33`, width: 34, height: 34, fontSize: 17 }}><PiPiggyBank /></span>
                      <span className="row-main">
                        <span className="row-title">{label}</span>
                        <span className="bar">
                          <span className="bar-fill" style={{ width: `${(value / savingsCurrent.earned) * 100}%`, background: theme.accent }} />
                        </span>
                      </span>
                      <span className="row-amount">{value.toLocaleString()}円</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="section-header"><h3>繰り返しタスク</h3></div>
            {dailyStats.length === 0 ? (
              <p className="empty-hint">
                {filterTags.length > 0 ? `${filterNames}のウィッシュに貯めている繰り返しタスクはありません` : '繰り返しタスクがありません'}
              </p>
            ) : (
              <>
                <ul className="item-list">
                  {dailyStats.map(({ task, done, denominator, rate, color, textColor, streak, best }) => (
                    <li key={task.id}>
                      <button className="row-card" onClick={() => onOpenTask(task.id)}>
                        <span className="genre-dot" style={{ background: `${color}33`, width: 34, height: 34, fontSize: 17 }}>
                          {task.icon || <PiClipboardText />}
                        </span>
                        <span className="row-main">
                          <span className="row-title">{task.name}</span>
                          <span className="bar">
                            <span className="bar-fill" style={{ width: `${rate * 100}%`, background: color }} />
                          </span>
                          <span className="row-sub">
                            <PiFire style={{ verticalAlign: '-2px' }} /> 連続{streak}日・最長{best}日
                          </span>
                        </span>
                        <span className="row-right">
                          <span className="row-note">{done} / {denominator}日</span>
                          <span className="row-amount" style={{ color: textColor, fontSize: '0.8rem' }}>
                            {Math.round(rate * 100)}%
                          </span>
                        </span>
                        <span className="row-chevron">›</span>
                      </button>
                    </li>
                  ))}
                </ul>

                <p className="summary" style={{ textAlign: 'center', padding: '0.5rem 0 1rem' }}>
                  {dailyNote}<br />タップすると、日ごとの記録をカレンダーで見られます
                </p>
              </>
            )}
          </>
        )}
      </div>

      {oshiOpen && (
        <SubPage title="推し・イベント分析" accent={theme.accent} soft={theme.soft} onClose={closeOshi}>
          <OshiOverview
            entries={entries}
            genres={genres}
            tags={tags}
            events={oshiEvents}
            wishes={wishes}
            period={period}
            onPeriodChange={setPeriod}
            accent={theme.accent}
            onOpenOshi={setOshiTagId}
            onOpenEvent={setEventId}
            onAddEvent={() => setEventDraft(newEventDraft())}
            onAddOshi={() => setOshiDraft({ id: null, name: '', color: PALETTE[0], icon: '', oshi: true })}
          />
        </SubPage>
      )}

      {oshiTag && (
        <SubPage title={`${oshiTag.icon ? `${oshiTag.icon} ` : ''}${oshiTag.name}`} accent={theme.accent} soft={theme.soft} onClose={() => setOshiTagId(null)}>
          <OshiDetail
            tag={oshiTag}
            entries={entries}
            genres={genres}
            tags={tags}
            events={oshiEvents}
            wishes={wishes}
            period={period}
            onPeriodChange={setPeriod}
            accent={theme.accent}
            years={yearOptions}
            onOpenEvent={setEventId}
            onEdit={() => setOshiDraft({ id: oshiTag.id, name: oshiTag.name, color: oshiTag.color, icon: oshiTag.icon ?? '', oshi: !!oshiTag.oshi })}
          />
        </SubPage>
      )}

      {openEvent && (
        <SubPage title="イベントの詳細" accent={theme.accent} soft={theme.soft} onClose={() => setEventId(null)}>
          <EventDetail
            event={openEvent}
            entries={entries}
            genres={genres}
            tags={tags}
            accent={theme.accent}
            onEdit={() => setEventDraft({
              id: openEvent.id, name: openEvent.name, startDate: openEvent.startDate, endDate: openEvent.endDate,
              place: openEvent.place, tagIds: openEvent.tagIds, memo: openEvent.memo,
            })}
          />
        </SubPage>
      )}

      {oshiDraft && (
        <LabelSheet
          initial={oshiDraft}
          kind="タグ"
          items={tags}
          withIcon={false}
          withOshi
          prefix="#"
          namePlaceholder="例: 推しの名前"
          onSave={d => { onSaveTag(d) }}
          onClose={() => setOshiDraft(null)}
        />
      )}

      {eventDraft && (
        <EventSheet
          initial={eventDraft}
          tags={tags}
          accent={theme.accent}
          onSave={onSaveEvent}
          onDelete={eventDraft.id ? () => {
            onRemoveEvent(eventDraft.id!)
            setEventDraft(null)
            setEventId(null)
          } : undefined}
          onClose={() => setEventDraft(null)}
        />
      )}
    </div>
  )
}
