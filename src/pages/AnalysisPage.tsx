import { useState } from 'react'
import { PiCaretLeft, PiCaretRight, PiClipboardText, PiFire, PiPiggyBank, PiQuestion } from 'react-icons/pi'
import type { Genre, Goal, LedgerEntry, SavingsEvent, Tag, Task } from '../types'
import TopTabs from '../components/TopTabs'
import { useSwipeTabs } from '../useSwipeNav'
import { Bars, Donut, EXPENSE_COLOR, FlowBars, INCOME_COLOR, type FlowPoint, type Slice } from '../components/Charts'
import { TagFilter } from '../components/Pickers'
import { readableColor } from '../palette'
import { themeOf } from '../theme'
import { bestStreak, currentStreak, daysBetween, daysCounted, matchesTags, monthLabel, monthOf, shiftMonth, thisMonth, todayStr, yearOf } from '../utils'

type Tab = 'balance' | 'savings'
type Span = 'month' | 'year' | 'all'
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
  /** 貯金タブでそのタスクの詳細を開く */
  onOpenTask: (taskId: string) => void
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

export default function AnalysisPage({ entries, genres, tags, tasks, goals, savingsEvents, onOpenTask }: Props) {
  const theme = themeOf('analysis')
  const [tab, setTab] = useState<Tab>('balance')
  const swipe = useSwipeTabs(['balance', 'savings'] as const, tab, setTab)
  const [month, setMonth] = useState(thisMonth())
  const [span, setSpan] = useState<Span>('month')
  const [year, setYear] = useState(yearOf(thisMonth()))
  const [filterTags, setFilterTags] = useState<string[]>([])
  const [kind, setKind] = useState<Kind>('expense')
  const [openGenre, setOpenGenre] = useState<string | null>(null)

  // いちばん古い記録の月から今月までを、記録のない月も含めて選択肢にする（新しい順）
  const recordMonths = [...entries.map(e => monthOf(e.date)), ...savingsEvents.map(e => monthOf(e.date))].filter(Boolean)
  const oldestMonth = recordMonths.reduce((a, b) => (b < a ? b : a), thisMonth())
  const monthOptions: string[] = []
  for (let m = thisMonth(); m >= oldestMonth; m = shiftMonth(m, -1)) monthOptions.push(m)

  const yearOptions = Array.from(new Set(monthOptions.map(yearOf))).sort().reverse()

  /** 選んだ集計期間に入るか */
  function inSpan(date: string) {
    if (span === 'all') return true
    if (span === 'year') return yearOf(date) === year
    return monthOf(date) === month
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

  // 前の期間との比較。全期間には前がない
  const prevKey = span === 'month' ? shiftMonth(month, -1) : span === 'year' ? String(Number(year) - 1) : ''
  const prevFlow = span === 'all'
    ? null
    : sumFlow(flows.filter(e => (span === 'month' ? monthOf(e.date) : yearOf(e.date)) === prevKey))
  const prev = prevFlow && (prevFlow.income > 0 || prevFlow.expense > 0) ? prevFlow : null
  const prevName = span === 'month' ? '前月' : '前年'

  // 推移：月表示は選んだ月までの12か月、年表示はその年の1〜12月、全期間は年ごと
  const trendKeys = span === 'month'
    ? Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11))
    : span === 'year'
      ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
      : [...yearOptions].reverse()
  const keyOf = (date: string) => (span === 'all' ? yearOf(date) : monthOf(date))
  const trend: FlowPoint[] = trendKeys.map(k => {
    const f = sumFlow(flows.filter(e => keyOf(e.date) === k))
    const label = span === 'all'
      ? `${k}年`
      : span === 'month' && (k.endsWith('-01') || k === trendKeys[0])
        ? `${k.slice(2, 4)}/${Number(k.split('-')[1])}`
        : `${Number(k.split('-')[1])}月`
    return { key: k, label, income: f.income, expense: f.expense }
  })
  const trendTotal = trend.reduce((s, t) => ({ income: s.income + t.income, expense: s.expense + t.expense }), { income: 0, expense: 0 })
  const isFuture = (k: string) => span !== 'all' && k > thisMonth()
  const rowLabel = (k: string) => (span === 'all' ? `${k}年` : span === 'year' ? `${Number(k.split('-')[1])}月` : monthLabel(k))

  /** 推移の列や表の行を選んだら、その期間に絞り込む */
  function selectPeriod(k: string) {
    if (span === 'all') {
      setSpan('year')
      setYear(k)
    } else {
      setSpan('month')
      setMonth(k)
    }
    setOpenGenre(null)
  }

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
  // 収支分析と同じく、選んだ期間に貯めた額・使った額と、その差し引きを出す
  function sumSavings(list: SavingsEvent[]) {
    let earned = 0
    let used = 0
    for (const e of list) {
      if (e.amount > 0) earned += e.amount
      else used += -e.amount
    }
    return { earned, used, net: earned - used }
  }
  const savingsCurrent = sumSavings(savingsEvents.filter(e => inSpan(e.date)))
  const savingsPrevSum = span === 'all'
    ? null
    : sumSavings(savingsEvents.filter(e => (span === 'month' ? monthOf(e.date) : yearOf(e.date)) === prevKey))
  const savingsPrev = savingsPrevSum && (savingsPrevSum.earned > 0 || savingsPrevSum.used > 0) ? savingsPrevSum : null
  const fulfilledCount = goals.filter(g => g.fulfilledAt).length
  const activeWishCount = goals.length - fulfilledCount

  // 推移：月表示は選んだ月までの6か月（12本だとスマホ幅で数字が重なる）、年表示はその年の1〜12月、全期間は年ごと
  const savingsTrendKeys = span === 'month'
    ? Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5))
    : span === 'year'
      ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
      : [...yearOptions].reverse()
  const savingsTrend = savingsTrendKeys.map((k, i) => ({
    key: k,
    label: span === 'all'
      ? `${k}年`
      : span === 'year'
        ? `${Number(k.split('-')[1])}`
        : i === 0 || k.endsWith('-01') ? `${k.slice(2, 4)}/${Number(k.split('-')[1])}` : `${Number(k.split('-')[1])}月`,
    value: savingsEvents
      .filter(e => keyOf(e.date) === k && e.amount > 0)
      .reduce((s, e) => s + e.amount, 0),
  }))

  // タスク別の貢献額（選んだ期間に貯めた分）
  const byTask = new Map<string, number>()
  savingsEvents
    .filter(e => inSpan(e.date) && e.amount > 0)
    .forEach(e => { byTask.set(e.label, (byTask.get(e.label) ?? 0) + e.amount) })
  const taskRanking = [...byTask.entries()].sort((a, b) => b[1] - a[1])

  // ── 繰り返しタスクの達成率 ──
  // 分母：月はその月の日数。年と全期間は登録した日から数え、年はその年の終わりまで、全期間と今年は本日まで
  const today = todayStr()
  const dailyStats = tasks
    .filter(t => t.repeat === 'daily')
    .sort((a, b) => a.order - b.order)
    .map(t => {
      // 登録日を持たない古いタスクは、最初に達成した日を登録日の代わりにする
      const since = t.createdAt ?? [...t.completedDates].sort()[0] ?? today
      const yearFrom = since > `${year}-01-01` ? since : `${year}-01-01`
      const yearTo = today < `${year}-12-31` ? today : `${year}-12-31`
      const denominator = span === 'month'
        ? daysCounted(month)
        : span === 'year'
          ? Math.max(0, daysBetween(yearFrom, yearTo) + 1)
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
  const dailyNote = span === 'month'
    ? (month === thisMonth() ? '達成率は本日までの日数で計算しています' : `達成率は${monthLabel(month)}の日数で計算しています`)
    : span === 'year'
      ? (year === yearOf(today) ? '達成率はタスクを登録した日（今年より前なら1月1日）から本日までの日数で計算しています' : `達成率はタスクを登録した日（${year}年より前なら1月1日）から${year}年末までの日数で計算しています`)
      : '達成率はタスクを登録した日から本日までの日数で計算しています'

  // 期間の前後移動。選択肢の並び（新しい順）の中で動かす
  const navList = span === 'month' ? monthOptions : yearOptions
  const navIndex = navList.indexOf(span === 'month' ? month : year)
  function step(dir: -1 | 1) {
    const next = navList[navIndex - dir]
    if (!next) return
    if (span === 'month') setMonth(next)
    else setYear(next)
    setOpenGenre(null)
  }

  const spanPicker = (
    <div className="span-picker">
      <div className="type-toggle">
        <button className={span !== 'month' ? 'btn-sub' : ''} style={span === 'month' ? { background: theme.accent } : undefined} onClick={() => setSpan('month')}>月</button>
        <button className={span !== 'year' ? 'btn-sub' : ''} style={span === 'year' ? { background: theme.accent } : undefined} onClick={() => setSpan('year')}>年</button>
        <button className={span !== 'all' ? 'btn-sub' : ''} style={span === 'all' ? { background: theme.accent } : undefined} onClick={() => setSpan('all')}>全期間</button>
      </div>
      {span !== 'all' && (
        <div className="period-nav">
          <button className="btn-sub nav-arrow" aria-label="前へ" disabled={navIndex < 0 || navIndex >= navList.length - 1} onClick={() => step(-1)}>
            <PiCaretLeft />
          </button>
          {span === 'month' ? (
            <select value={month} onChange={e => { setMonth(e.target.value); setOpenGenre(null) }}>
              {monthOptions.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          ) : (
            <select value={year} onChange={e => { setYear(e.target.value); setOpenGenre(null) }}>
              {yearOptions.map(y => <option key={y} value={y}>{y}年</option>)}
            </select>
          )}
          <button className="btn-sub nav-arrow" aria-label="次へ" disabled={navIndex <= 0} onClick={() => step(1)}>
            <PiCaretRight />
          </button>
        </div>
      )}
    </div>
  )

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
                {prev ? `${prevName}の収支 ${signed(prev.balance)}` : span === 'all' ? '記録のある全期間の合計' : `${prevName}の記録はありません`}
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

            <div className="section-header">
              <h3>{span === 'month' ? '12か月の推移' : span === 'year' ? `${year}年の月別` : '年別の推移'}</h3>
            </div>
            <div className="card">
              <FlowBars data={trend} highlight={span === 'month' ? month : undefined} onSelect={selectPeriod} />
            </div>
            <div className="card">
              <table className="flow-table">
                <thead>
                  <tr><th>{span === 'all' ? '年' : '月'}</th><th>収入</th><th>支出</th><th>収支</th></tr>
                </thead>
                <tbody>
                  {[...trend].reverse().map(t => {
                    const empty = t.income === 0 && t.expense === 0
                    const b = t.income - t.expense
                    return (
                      <tr key={t.key} className={span === 'month' && t.key === month ? 'selected' : ''} onClick={() => selectPeriod(t.key)}>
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

            <div className="card balance-card">
              <div className="balance-label">{span === 'all' ? 'いま貯まっている額' : '増えた貯金'}</div>
              <div className={`balance-main ${savingsCurrent.net < 0 ? 'remaining-negative' : savingsCurrent.net > 0 ? 'remaining-positive' : ''}`}>
                {span === 'all' ? `${savingsCurrent.net.toLocaleString()}円` : signed(savingsCurrent.net)}
              </div>
              <div className="balance-delta">
                {span === 'all'
                  ? `叶えたウィッシュ ${fulfilledCount}件・貯金中 ${activeWishCount}件`
                  : savingsPrev ? `${prevName}は ${signed(savingsPrev.net)}` : `${prevName}の記録はありません`}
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
              <h3>{span === 'month' ? '6か月の推移' : span === 'year' ? `${year}年の月別` : '年別の推移'}</h3>
            </div>
            <div className="card">
              <Bars data={savingsTrend} color={theme.accent} highlight={span === 'month' ? month : undefined} />
            </div>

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
              <p className="empty-hint">繰り返しタスクがありません</p>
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
    </div>
  )
}
