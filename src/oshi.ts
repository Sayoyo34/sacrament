import type { Genre, LedgerEntry, OshiEvent, Tag } from './types'
import { daysBetween, todayStr } from './utils'
import { inPeriod, overlaps } from './period'

/**
 * 推し・イベント分析の集計。
 * 推し活費＝推しのタグが付いた支出と、イベントに入れた支出の合計（重複は1回だけ数える）。
 * イベントに入れた記録は、そのイベントの推しのタグも付いているものとして推しごとに数える
 * （記録ごとに推しのタグを付け直さなくて済むように）。
 */

export const UNSET_GENRE_COLOR = '#a8a29e'

export interface OshiContext {
  oshiIds: Set<string>
  eventById: Map<string, OshiEvent>
}

export function oshiContext(tags: Tag[], events: OshiEvent[]): OshiContext {
  return {
    oshiIds: new Set(tags.filter(t => t.oshi).map(t => t.id)),
    eventById: new Map(events.map(e => [e.id, e])),
  }
}

/** 集計に使う支出か。口座間の振替は除く */
export function isSpend(e: LedgerEntry) {
  return e.amount < 0 && !e.transfer
}

/** その記録の推し。記録に付いた推しのタグと、入れたイベントの推しのタグを合わせる */
export function oshiOf(e: LedgerEntry, ctx: OshiContext): string[] {
  const ids = new Set(e.tagIds.filter(id => ctx.oshiIds.has(id)))
  const ev = e.eventId ? ctx.eventById.get(e.eventId) : undefined
  ev?.tagIds.forEach(id => { if (ctx.oshiIds.has(id)) ids.add(id) })
  return [...ids]
}

/** 推し活の支出か */
export function isOshiSpend(e: LedgerEntry, ctx: OshiContext) {
  if (!isSpend(e)) return false
  if (e.eventId && ctx.eventById.has(e.eventId)) return true
  return oshiOf(e, ctx).length > 0
}

export function sumSpend(list: LedgerEntry[]) {
  return list.reduce((s, e) => s + Math.abs(e.amount), 0)
}

/** 期間に推し活で使った額と、支出全体の額 */
export function oshiTotals(entries: LedgerEntry[], ctx: OshiContext, r: { from: string; to: string }) {
  let oshi = 0
  let expense = 0
  for (const e of entries) {
    if (!isSpend(e) || !inPeriod(e.date, r)) continue
    expense += -e.amount
    if (isOshiSpend(e, ctx)) oshi += -e.amount
  }
  return { oshi, expense }
}

/** 期間に1日でもかかるイベント */
export function eventsIn(events: OshiEvent[], r: { from: string; to: string }) {
  return events.filter(ev => overlaps(ev.startDate, ev.endDate || ev.startDate, r))
}

/** イベントに入れた支出。支払った日がいつでも、そのイベントの分として数える */
export function eventEntries(eventId: string, entries: LedgerEntry[]) {
  return entries.filter(e => e.eventId === eventId && isSpend(e))
}

/** 開催中か、あと何日か（終わりの日を含めて数える） */
export function eventStatus(ev: OshiEvent, today = todayStr()) {
  const end = ev.endDate || ev.startDate
  if (today < ev.startDate) return { state: 'upcoming' as const, daysLeft: 0 }
  if (today > end) return { state: 'ended' as const, daysLeft: 0 }
  return { state: 'live' as const, daysLeft: daysBetween(today, end) + 1 }
}

/** 12/6 または 12/1〜12/15。年をまたぐときは終わりにも年を付ける */
export function eventDateLabel(ev: OshiEvent) {
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
  const end = ev.endDate || ev.startDate
  if (end === ev.startDate) return md(ev.startDate)
  return ev.startDate.slice(0, 4) === end.slice(0, 4)
    ? `${md(ev.startDate)}〜${md(end)}`
    : `${md(ev.startDate)}〜${end.slice(0, 4)}/${md(end)}`
}

/** 開始日の新しい順。同じ日なら終わりの遅いほうを上に */
/** 期間の終わりが遅いものから並べる（終わりが同じなら始まりが遅いもの） */
export function byEventLatestEnd(a: OshiEvent, b: OshiEvent) {
  return (b.endDate || b.startDate).localeCompare(a.endDate || a.startDate) || b.startDate.localeCompare(a.startDate)
}

export function byEventNewest(a: OshiEvent, b: OshiEvent) {
  return b.startDate.localeCompare(a.startDate) || (b.endDate || b.startDate).localeCompare(a.endDate || a.startDate)
}

export interface GenreSegment {
  id: string
  name: string
  icon: string
  color: string
  value: number
}

/** ジャンルごとの合計（多い順）。帯グラフと内訳の行に使う */
export function genreSegments(list: LedgerEntry[], genres: Genre[]): GenreSegment[] {
  const byGenre = new Map<string, number>()
  list.forEach(e => byGenre.set(e.genreId, (byGenre.get(e.genreId) ?? 0) + Math.abs(e.amount)))
  return [...byGenre.entries()]
    .map(([id, value]) => {
      const g = genres.find(x => x.id === id)
      return { id: id || 'unset', name: g?.name ?? '未分類', icon: g?.icon ?? '', color: g?.color ?? UNSET_GENRE_COLOR, value }
    })
    .sort((a, b) => b.value - a.value)
}
