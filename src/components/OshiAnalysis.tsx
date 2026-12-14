import { useState } from 'react'
import { PiPencilSimple, PiQuestion } from 'react-icons/pi'
import type { Genre, LedgerEntry, OshiEvent, Tag } from '../types'
import PeriodPicker from './PeriodPicker'
import { Bars } from './Charts'
import { TagList } from './Pickers'
import { readableColor } from '../palette'
import { inPeriod, resolvePeriod, trendAxis, type Period, type ResolvedPeriod } from '../period'
import {
  byEventNewest, eventDateLabel, eventEntries, eventsIn, eventStatus, genreSegments, isSpend, oshiContext, oshiOf,
  oshiTotals, sumSpend, type GenreSegment,
} from '../oshi'
import { monthLabel, monthOf, yearOf, yen } from '../utils'

/** 推し・イベント分析に出すウィッシュ（貯金中・叶えたもの） */
export interface WishInfo {
  id: string
  name: string
  icon: string
  color: string
  targetAmount: number
  tagIds: string[]
  /** いま貯まっている額（貯金中のときだけ使う） */
  kept: number
  /** 叶えた日。'' = 貯金中 */
  fulfilledAt: string
  /** 叶えたときに使った額 */
  spent: number
}

/** ウィッシュの一覧。貯金中は貯まり具合、叶えたものは使った額を出す */
function WishRows({ wishes }: { wishes: WishInfo[] }) {
  return (
    <ul className="item-list">
      {wishes.map(w => {
        const done = w.fulfilledAt !== ''
        const pct = w.targetAmount > 0 ? Math.min(100, Math.round((w.kept / w.targetAmount) * 100)) : 0
        return (
          <li key={w.id}>
            <div className="row-card" style={{ cursor: 'default' }}>
              <span className="genre-dot" style={{ background: `${w.color}33`, width: 34, height: 34, fontSize: 17 }}>{w.icon}</span>
              <span className="row-main">
                <span className="row-title">{w.name}</span>
                {done ? (
                  <span className="row-sub"><span className="row-chip">叶えた</span>{w.fulfilledAt.split('-').join('/')}</span>
                ) : w.targetAmount > 0 ? (
                  <span className="bar"><span className="bar-fill" style={{ width: `${pct}%`, background: w.color }} /></span>
                ) : (
                  <span className="row-sub">金額は未定</span>
                )}
              </span>
              <span className="row-right">
                <span className="row-amount">{(done ? w.spent : w.kept).toLocaleString()}円</span>
                <span className="row-note">{done ? '使った額' : w.targetAmount > 0 ? `/ ${w.targetAmount.toLocaleString()}円` : '貯金中'}</span>
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** その推しのタグが付いたウィッシュ。貯金中はすべて、叶えたものは期間内に叶えた分だけ */
function wishesOf(wishes: WishInfo[], tagId: string, r: ResolvedPeriod) {
  const mine = wishes.filter(w => w.tagIds.includes(tagId))
  return {
    saving: mine.filter(w => w.fulfilledAt === ''),
    fulfilled: mine.filter(w => w.fulfilledAt !== '' && inPeriod(w.fulfilledAt, r)).sort((a, b) => b.fulfilledAt.localeCompare(a.fulfilledAt)),
  }
}

/** 記録の一覧に並べる上限 */
const ENTRY_LIMIT = 20

/** 符号つきの数。0 は ±0 */
function signedCount(n: number, unit: string) {
  if (n === 0) return `±0${unit}`
  return `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit}`
}

function signedYen(n: number) {
  if (n === 0) return '±0円'
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString()}円`
}

/** ジャンルごとの割合を1本の帯で見せる */
function StackBar({ segments }: { segments: GenreSegment[] }) {
  if (segments.length === 0) return <span className="stack-bar empty" />
  return (
    <span className="stack-bar">
      {segments.map(s => <span key={s.id} style={{ flexGrow: s.value, background: s.color }} />)}
    </span>
  )
}

/** 前の期間と比べる文。前の期間に記録が無ければ、何の合計かを出す */
function deltaText(r: ResolvedPeriod, prevValue: number | null, name: string) {
  if (prevValue !== null) return `${r.prevName}の${name} ${yen(prevValue)}`
  if (r.unit === 'all') return '記録のある全期間の合計'
  if (r.unit === 'custom') return `${r.label}の合計`
  return `${r.prevName}の記録はありません`
}

/** イベント1件の行。推しの詳細とイベント一覧の両方で使う */
export function EventRow({ event, entries, genres, tags, onClick }: {
  event: OshiEvent
  entries: LedgerEntry[]
  genres: Genre[]
  tags: Tag[]
  onClick: () => void
}) {
  const list = eventEntries(event.id, entries)
  const status = eventStatus(event)
  return (
    <button className="row-card" onClick={onClick}>
      <span className="row-main">
        <span className="row-sub">
          <span className="event-date">{eventDateLabel(event)}</span>
          {status.state === 'live' && <span className="live-chip">開催中・あと{status.daysLeft}日</span>}
          {status.state === 'upcoming' && <span className="row-chip">これから</span>}
        </span>
        <span className="row-title">{event.name}</span>
        {(event.place || event.tagIds.length > 0) && (
          <span className="row-sub">
            {event.place && <span>{event.place}</span>}
            <TagList tags={tags} ids={event.tagIds} />
          </span>
        )}
        <StackBar segments={genreSegments(list, genres)} />
      </span>
      <span className="row-right">
        <span className="row-amount">{sumSpend(list).toLocaleString()}円</span>
        <span className="row-note">{list.length}件</span>
      </span>
      <span className="row-chevron">›</span>
    </button>
  )
}

/** ジャンルごとの内訳の行（押せない） */
function GenreRows({ segments, total }: { segments: GenreSegment[]; total: number }) {
  return (
    <ul className="item-list">
      {segments.map(s => {
        const pct = total > 0 ? Math.round((s.value / total) * 100) : 0
        return (
          <li key={s.id}>
            <div className="row-card" style={{ cursor: 'default' }}>
              <span className="genre-dot" style={{ background: `${s.color}33`, width: 34, height: 34, fontSize: 17 }}>
                {s.icon || <PiQuestion />}
              </span>
              <span className="row-main">
                <span className="row-title">{s.name}</span>
                <span className="bar"><span className="bar-fill" style={{ width: `${pct}%`, background: s.color }} /></span>
              </span>
              <span className="row-right">
                <span className="row-amount">{s.value.toLocaleString()}円</span>
                <span className="row-amount" style={{ color: readableColor(s.color), fontSize: '0.8rem' }}>{pct}%</span>
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** 記録の一覧（新しい順） */
function EntryLines({ list }: { list: LedgerEntry[] }) {
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <ul className="genre-entries standalone">
      {sorted.slice(0, ENTRY_LIMIT).map(e => (
        <li key={e.id}>
          <span className="t">{e.label}<span className="s">{e.date.split('-').join('/')}</span></span>
          <span className="a">{Math.abs(e.amount).toLocaleString()}円</span>
        </li>
      ))}
      {sorted.length > ENTRY_LIMIT && <li><span className="s">ほか {sorted.length - ENTRY_LIMIT}件</span></li>}
    </ul>
  )
}

interface OverviewProps {
  entries: LedgerEntry[]
  genres: Genre[]
  tags: Tag[]
  events: OshiEvent[]
  wishes: WishInfo[]
  period: Period
  onPeriodChange: (p: Period) => void
  accent: string
  onOpenOshi: (tagId: string) => void
  onOpenEvent: (eventId: string) => void
  onAddEvent: () => void
  onAddOshi: () => void
}

/**
 * 推し・イベント分析（下位ページの中身）。
 * 上のカードは推し別・イベント別を切り替えても変えず、推し活費の合計・支出に占める割合・イベントの回数を出す
 */
export function OshiOverview({
  entries, genres, tags, events, wishes, period, onPeriodChange, accent, onOpenOshi, onOpenEvent, onAddEvent, onAddOshi,
}: OverviewProps) {
  const [view, setView] = useState<'oshi' | 'event'>('oshi')
  const r = resolvePeriod(period)
  const ctx = oshiContext(tags, events)

  const totals = oshiTotals(entries, ctx, r)
  const prevTotals = r.prev ? oshiTotals(entries, ctx, r.prev) : null
  const prev = prevTotals && prevTotals.expense > 0 ? prevTotals : null
  const evs = eventsIn(events, r).sort(byEventNewest)
  const prevEventCount = r.prev ? eventsIn(events, r.prev).length : 0
  const eventSum = evs.reduce((s, ev) => s + sumSpend(eventEntries(ev.id, entries)), 0)
  const pct = totals.expense > 0 ? Math.round((totals.oshi / totals.expense) * 100) : 0

  const spend = entries.filter(e => isSpend(e) && inPeriod(e.date, r))
  const oshiTags = tags.filter(t => t.oshi)
  const oshiRows = oshiTags
    .map(t => {
      const list = spend.filter(e => oshiOf(e, ctx).includes(t.id))
      return {
        tag: t,
        value: sumSpend(list),
        eventCount: evs.filter(ev => ev.tagIds.includes(t.id)).length,
        wishCount: wishes.filter(w => w.fulfilledAt === '' && w.tagIds.includes(t.id)).length,
        segments: genreSegments(list, genres),
      }
    })
    .sort((a, b) => b.value - a.value)

  // イベントは始まった月ごとにまとめる
  const groups: { month: string; items: OshiEvent[] }[] = []
  evs.forEach(ev => {
    const m = monthOf(ev.startDate)
    const g = groups.find(x => x.month === m)
    if (g) g.items.push(ev)
    else groups.push({ month: m, items: [ev] })
  })

  return (
    <>
      <PeriodPicker period={period} onChange={onPeriodChange} accent={accent} />

      <div className="card balance-card">
        <div className="balance-label">推し活費</div>
        <div className="balance-main">{totals.oshi.toLocaleString()}円</div>
        <div className="balance-delta">{deltaText(r, prev ? prev.oshi : null, '推し活費')}</div>
        <div className="balance-split">
          <div>
            <div className="k"><i style={{ background: accent }} />支出に占める割合</div>
            <div className="v">{pct}%</div>
            <div className="d">支出 {yen(totals.expense)}</div>
          </div>
          <div>
            <div className="k"><i style={{ background: accent }} />イベント</div>
            <div className="v">{evs.length}回</div>
            {prev
              ? <div className="d">{r.prevName}比 {signedCount(evs.length - prevEventCount, '回')}</div>
              : evs.length > 0 && <div className="d">1回あたり {yen(Math.round(eventSum / evs.length))}</div>}
          </div>
        </div>
      </div>

      <div className="type-toggle pill-toggle" style={{ marginBottom: '0.75rem' }}>
        <button className={view !== 'oshi' ? 'btn-sub' : ''} style={view === 'oshi' ? { background: accent } : undefined} onClick={() => setView('oshi')}>推し別</button>
        <button className={view !== 'event' ? 'btn-sub' : ''} style={view === 'event' ? { background: accent } : undefined} onClick={() => setView('event')}>イベント別</button>
      </div>

      {view === 'oshi' ? (
        oshiTags.length === 0 ? (
          <>
            <button className="btn-sub add-row-btn" onClick={onAddOshi}>＋ 推しを追加</button>
            <p className="empty-hint">
              推しがまだいません<br />
              推しの名前を追加して、家計簿の記録やイベントにタグとして付けると、推しごとに集計されます
            </p>
          </>
        ) : (
          <>
            <button className="btn-sub add-row-btn" onClick={onAddOshi}>＋ 推しを追加</button>
            <ul className="item-list">
              {oshiRows.map(({ tag, value, eventCount, wishCount, segments }) => {
                const share = totals.oshi > 0 ? Math.round((value / totals.oshi) * 100) : 0
                return (
                  <li key={tag.id}>
                    <button className="row-card" onClick={() => onOpenOshi(tag.id)}>
                      <span className="genre-dot" style={{ background: `${tag.color}33`, width: 34, height: 34, fontSize: tag.icon ? 17 : 15, color: readableColor(tag.color), fontWeight: 700 }}>
                        {/* アイコンが無ければ名前の1文字目 */}
                        {tag.icon || tag.name.slice(0, 1)}
                      </span>
                      <span className="row-main">
                        <span className="row-title" style={{ color: readableColor(tag.color) }}>#{tag.name}</span>
                        <span className="row-sub">イベント {eventCount}回{wishCount > 0 && `・貯金中のウィッシュ ${wishCount}件`}</span>
                        <StackBar segments={segments} />
                      </span>
                      <span className="row-right">
                        <span className="row-amount">{value.toLocaleString()}円</span>
                        <span className="row-amount" style={{ color: readableColor(tag.color), fontSize: '0.8rem' }}>{share}%</span>
                      </span>
                      <span className="row-chevron">›</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <p className="summary" style={{ textAlign: 'center', padding: '0 0 0.5rem' }}>
              複数の推しが付いた記録は、それぞれの推しに数えます
            </p>
          </>
        )
      ) : (
        <>
          <button className="btn-sub add-row-btn" onClick={onAddEvent}>＋ イベントを追加</button>
          {groups.length === 0 ? (
            <p className="empty-hint">
              この期間のイベントはありません<br />
              ライブやゲーム内イベントを追加すると、記録をまとめて集計できます
            </p>
          ) : (
            <>
              {groups.map(g => (
                <div key={g.month}>
                  <div className="section-header">
                    <h3>{monthLabel(g.month)}</h3>
                    <span className="row-note">{g.items.reduce((s, ev) => s + sumSpend(eventEntries(ev.id, entries)), 0).toLocaleString()}円</span>
                  </div>
                  <ul className="item-list">
                    {g.items.map(ev => (
                      <li key={ev.id}>
                        <EventRow event={ev} entries={entries} genres={genres} tags={tags} onClick={() => onOpenEvent(ev.id)} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="summary" style={{ textAlign: 'center', padding: '0 0 0.5rem' }}>
                イベントの金額は、支払った日がいつでも、そのイベントに入れた記録をすべて数えます
              </p>
            </>
          )}
        </>
      )}

      <p className="summary" style={{ textAlign: 'center', padding: '0.5rem 0 1rem' }}>
        推し活費は、推しのタグが付いた支出と、イベントに入れた支出の合計です
      </p>
    </>
  )
}

/** 推し1人の詳細（下位ページの中身） */
export function OshiDetail({ tag, entries, genres, tags, events, wishes, period, onPeriodChange, accent, years, onOpenEvent, onEdit }: {
  tag: Tag
  entries: LedgerEntry[]
  genres: Genre[]
  tags: Tag[]
  events: OshiEvent[]
  wishes: WishInfo[]
  period: Period
  onPeriodChange: (p: Period) => void
  accent: string
  /** 記録のある年（全期間の推移に使う） */
  years: string[]
  onOpenEvent: (eventId: string) => void
  /** 推し（タグ）の名前・色を直す */
  onEdit: () => void
}) {
  const r = resolvePeriod(period)
  const ctx = oshiContext(tags, events)
  const mine = entries.filter(e => isSpend(e) && oshiOf(e, ctx).includes(tag.id))
  const list = mine.filter(e => inPeriod(e.date, r))
  const total = sumSpend(list)
  const prevList = r.prev ? mine.filter(e => inPeriod(e.date, r.prev!)) : []
  const prevTotal = r.prev && prevList.length > 0 ? sumSpend(prevList) : null
  const evs = eventsIn(events, r).filter(ev => ev.tagIds.includes(tag.id)).sort(byEventNewest)
  const prevEventCount = r.prev ? eventsIn(events, r.prev).filter(ev => ev.tagIds.includes(tag.id)).length : 0
  const eventSum = evs.reduce((s, ev) => s + sumSpend(eventEntries(ev.id, entries)), 0)
  const segments = genreSegments(list, genres)
  const color = tag.color
  const myWishes = wishesOf(wishes, tag.id, r)
  const savingTotal = myWishes.saving.reduce((s, w) => s + w.kept, 0)

  const axis = trendAxis(r, years, 12)
  const keyOf = (date: string) => (axis.byYear ? yearOf(date) : monthOf(date))
  const trend = axis.keys.map(k => ({
    key: k,
    label: axis.byYear ? `${k}年` : `${Number(k.split('-')[1])}月`,
    value: sumSpend(mine.filter(e => keyOf(e.date) === k)),
  }))
  const trendTitle = r.unit === 'month' ? '12か月の推移' : r.unit === 'year' ? `${r.key}年の月別` : axis.byYear ? '年別の推移' : '月別の推移'

  return (
    <>
      <div className="detail-toolbar">
        <PeriodPicker period={period} onChange={onPeriodChange} accent={accent} />
        <button className="btn-sub event-edit" style={{ background: readableColor(color), color: '#fff' }} onClick={onEdit}>
          <PiPencilSimple /> 編集
        </button>
      </div>

      <div className="card balance-card">
        <div className="balance-label">{tag.icon && `${tag.icon} `}{tag.name} に使った額</div>
        <div className="balance-main">{total.toLocaleString()}円</div>
        <div className="balance-delta">{deltaText(r, prevTotal, '額')}</div>
        <div className="balance-split">
          <div>
            <div className="k"><i style={{ background: color }} />イベント</div>
            <div className="v">{evs.length}回</div>
            {prevTotal !== null && <div className="d">{r.prevName}比 {signedCount(evs.length - prevEventCount, '回')}</div>}
          </div>
          <div>
            <div className="k"><i style={{ background: color }} />1イベントあたり</div>
            <div className="v">{evs.length > 0 ? yen(Math.round(eventSum / evs.length)) : '—'}</div>
            {prevTotal !== null && <div className="d">{r.prevName}比 {signedYen(total - prevTotal)}</div>}
          </div>
        </div>
      </div>

      <div className="section-header"><h3>{trendTitle}</h3></div>
      <div className="card">
        <Bars data={trend} color={color} highlight={r.unit === 'month' ? r.key : undefined} />
      </div>

      <div className="section-header"><h3>内訳</h3></div>
      {segments.length === 0
        ? <p className="empty-hint">この期間の記録はありません</p>
        : <GenreRows segments={segments} total={total} />}

      <div className="section-header"><h3>イベント</h3></div>
      {evs.length === 0 ? (
        <p className="empty-hint">この期間のイベントはありません</p>
      ) : (
        <ul className="item-list">
          {evs.map(ev => (
            <li key={ev.id}>
              <EventRow event={ev} entries={entries} genres={genres} tags={tags} onClick={() => onOpenEvent(ev.id)} />
            </li>
          ))}
        </ul>
      )}

      {(myWishes.saving.length > 0 || myWishes.fulfilled.length > 0) && (
        <>
          <div className="section-header">
            <h3>ウィッシュ</h3>
            {myWishes.saving.length > 0 && <span className="row-note">貯金中 {savingTotal.toLocaleString()}円</span>}
          </div>
          <WishRows wishes={[...myWishes.saving, ...myWishes.fulfilled]} />
        </>
      )}

      {list.length > 0 && (
        <>
          <div className="section-header"><h3>記録</h3><span className="row-note">{list.length}件</span></div>
          <EntryLines list={list} />
        </>
      )}

      <p className="summary" style={{ textAlign: 'center', padding: '0.5rem 0 1rem' }}>
        {tag.name} のタグが付いた支出と、{tag.name} のイベントに入れた支出を数えています。
        ウィッシュは貯金中のものすべてと、この期間に叶えたものを出しています（叶えたときの支出は使った額に入ります）
      </p>
    </>
  )
}

/** イベント1件の詳細（下位ページの中身） */
export function EventDetail({ event, entries, genres, tags, accent, onEdit }: {
  event: OshiEvent
  entries: LedgerEntry[]
  genres: Genre[]
  tags: Tag[]
  accent: string
  onEdit: () => void
}) {
  const list = eventEntries(event.id, entries)
  const total = sumSpend(list)
  const segments = genreSegments(list, genres)
  const status = eventStatus(event)

  return (
    <>
      <div className="card event-hero">
        <div className="event-hero-top">
          <span className="row-sub">
            <span className="event-date">{eventDateLabel(event)}</span>
            {status.state === 'live' && <span className="live-chip">開催中・あと{status.daysLeft}日</span>}
            {status.state === 'upcoming' && <span className="row-chip">これから</span>}
          </span>
          <button className="btn-sub event-edit" onClick={onEdit}><PiPencilSimple /> 編集</button>
        </div>
        <div className="event-hero-name">{event.name}</div>
        {(event.place || event.tagIds.length > 0) && (
          <div className="row-sub">
            {event.place && <span>{event.place}</span>}
            <TagList tags={tags} ids={event.tagIds} />
          </div>
        )}
        <hr className="divider" />
        <div className="balance-label">このイベントにかかった費用</div>
        <div className="balance-main" style={{ color: accent }}>{total.toLocaleString()}円</div>
        {event.memo && <p className="detail-memo" style={{ marginTop: '0.5rem' }}>{event.memo}</p>}
      </div>

      <div className="section-header"><h3>内訳</h3></div>
      {segments.length === 0 ? (
        <p className="empty-hint">
          まだ記録が入っていません<br />
          家計簿で記録するときに「イベント」でこのイベントを選ぶと入ります
        </p>
      ) : (
        <>
          <div className="card" style={{ padding: '0.75rem 0.9rem' }}><StackBar segments={segments} /></div>
          <GenreRows segments={segments} total={total} />
        </>
      )}

      {list.length > 0 && (
        <>
          <div className="section-header"><h3>このイベントの記録</h3><span className="row-note">{list.length}件</span></div>
          <EntryLines list={list} />
          <p className="summary" style={{ textAlign: 'center', padding: '0.25rem 0 1rem' }}>
            記録は、家計簿の入力画面の「イベント」から入れたり外したりできます
          </p>
        </>
      )}
    </>
  )
}
