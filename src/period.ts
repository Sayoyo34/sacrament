import { monthLabel, monthOf, shiftMonth, todayStr, yearOf } from './utils'

/**
 * 分析の集計期間。よく使う期間は1タップで選び、それ以外は「期間を指定」で開始日・終了日を入れる。
 * from / to は 'custom' のときだけ使う（ほかは今日の日付から決まる）
 */
export type PeriodPreset = 'thisMonth' | 'lastMonth' | 'thisYear' | 'lastYear' | 'all' | 'custom'

export interface Period {
  preset: PeriodPreset
  from: string
  to: string
}

/**
 * 期間の形。推移グラフの区切りと「前の期間」との比較はこれで決める。
 * 指定した期間でも、ちょうど1か月・1年ぶんならその単位として扱う（推移の棒をタップして選んだときなど）
 */
export type PeriodUnit = 'month' | 'year' | 'all' | 'custom'

export interface ResolvedPeriod {
  /** 両端を含む YYYY-MM-DD。全期間は果てしなく広い範囲にする */
  from: string
  to: string
  unit: PeriodUnit
  /** unit が month なら YYYY-MM、year なら YYYY。それ以外は '' */
  key: string
  /** ボタンに出す名前（今月・2025年・11/1〜11/14 など） */
  label: string
  /** 名前の横に添える実際の期間。名前だけで分かるときは '' */
  detail: string
  /** 比べる前の期間。月と年だけ */
  prev: { from: string; to: string } | null
  prevName: string
}

export const ALL_FROM = '0000-01-01'
export const ALL_TO = '9999-12-31'

export const DEFAULT_PERIOD: Period = { preset: 'thisMonth', from: '', to: '' }

/** シートに並べるよく使う期間 */
export const PRESETS: { id: Exclude<PeriodPreset, 'custom'>; label: string }[] = [
  { id: 'thisMonth', label: '今月' },
  { id: 'lastMonth', label: '先月' },
  { id: 'thisYear', label: '今年' },
  { id: 'lastYear', label: '去年' },
  { id: 'all', label: '全期間' },
]

/** その月の1日と末日 */
export function monthBounds(month: string) {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

function yearBounds(year: string) {
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

/** 2026-11-01 → 2026/11/1。同じ年が続くときは年を省く */
function slashDate(date: string, withYear = true) {
  const [y, m, d] = date.split('-')
  return withYear ? `${y}/${Number(m)}/${Number(d)}` : `${Number(m)}/${Number(d)}`
}

/** 期間の形を決める。ちょうど1か月・1年ぶんならその単位にする */
function shapeOf(from: string, to: string): { unit: PeriodUnit; key: string } {
  const month = monthOf(from)
  const mb = monthBounds(month)
  if (from === mb.from && to === mb.to) return { unit: 'month', key: month }
  const year = yearOf(from)
  if (from === `${year}-01-01` && to === `${year}-12-31`) return { unit: 'year', key: year }
  return { unit: 'custom', key: '' }
}

export function resolvePeriod(p: Period, today = todayStr()): ResolvedPeriod {
  const thisMonth = monthOf(today)
  const thisYear = yearOf(today)

  let from: string
  let to: string
  let label = ''
  switch (p.preset) {
    case 'thisMonth': ({ from, to } = monthBounds(thisMonth)); label = '今月'; break
    case 'lastMonth': ({ from, to } = monthBounds(shiftMonth(thisMonth, -1))); label = '先月'; break
    case 'thisYear': ({ from, to } = yearBounds(thisYear)); label = '今年'; break
    case 'lastYear': ({ from, to } = yearBounds(String(Number(thisYear) - 1))); label = '去年'; break
    case 'all':
      return {
        from: ALL_FROM, to: ALL_TO, unit: 'all', key: '', label: '全期間', detail: '', prev: null, prevName: '',
      }
    default: {
      // 開始日と終了日が逆に入っていても、その間の期間として扱う
      const a = p.from || today
      const b = p.to || a
      from = a <= b ? a : b
      to = a <= b ? b : a
    }
  }

  const { unit, key } = shapeOf(from, to)
  let detail = ''
  if (unit === 'month') {
    if (label) detail = monthLabel(key)
    else label = monthLabel(key)
  } else if (unit === 'year') {
    if (label) detail = `${key}年`
    else label = `${key}年`
  } else {
    label = `${slashDate(from)}〜${slashDate(to, yearOf(from) !== yearOf(to))}`
  }

  const prev = unit === 'month'
    ? monthBounds(shiftMonth(key, -1))
    : unit === 'year'
      ? yearBounds(String(Number(key) - 1))
      : null
  const prevName = unit === 'month' ? '前月' : unit === 'year' ? '前年' : ''

  return { from, to, unit, key, label, detail, prev, prevName }
}

/** その月を選ぶ期間。今月・先月ならその名前で出るようにする */
export function periodOfMonth(month: string, today = todayStr()): Period {
  const thisMonth = monthOf(today)
  if (month === thisMonth) return { preset: 'thisMonth', from: '', to: '' }
  if (month === shiftMonth(thisMonth, -1)) return { preset: 'lastMonth', from: '', to: '' }
  return { preset: 'custom', ...monthBounds(month) }
}

/** その年を選ぶ期間。今年・去年ならその名前で出るようにする */
export function periodOfYear(year: string, today = todayStr()): Period {
  const thisYear = yearOf(today)
  if (year === thisYear) return { preset: 'thisYear', from: '', to: '' }
  if (year === String(Number(thisYear) - 1)) return { preset: 'lastYear', from: '', to: '' }
  return { preset: 'custom', ...yearBounds(year) }
}

export function inPeriod(date: string, r: { from: string; to: string }) {
  return date >= r.from && date <= r.to
}

/** 2つの期間が1日でも重なるか（イベントの期間と集計期間など） */
export function overlaps(from: string, to: string, r: { from: string; to: string }) {
  return from <= r.to && to >= r.from
}

/** 推移の棒を何で区切るか。月ごとなら YYYY-MM、年ごとなら YYYY を key にする */
export interface TrendAxis {
  keys: string[]
  byYear: boolean
}

/**
 * 推移グラフの区切り。
 * - 月：選んだ月までの months か月
 * - 年：その年の1〜12月
 * - 全期間：記録のある年ごと
 * - 指定した期間：かかる月ごと（2年を超えるなら年ごと）
 */
export function trendAxis(r: ResolvedPeriod, years: string[], months = 12): TrendAxis {
  if (r.unit === 'month') {
    return { keys: Array.from({ length: months }, (_, i) => shiftMonth(r.key, i - (months - 1))), byYear: false }
  }
  if (r.unit === 'year') {
    return { keys: Array.from({ length: 12 }, (_, i) => `${r.key}-${String(i + 1).padStart(2, '0')}`), byYear: false }
  }
  if (r.unit === 'all') return { keys: [...years].sort(), byYear: true }

  const keys: string[] = []
  for (let m = monthOf(r.from); m <= monthOf(r.to); m = shiftMonth(m, 1)) keys.push(m)
  if (keys.length <= 24) return { keys, byYear: false }
  const ys: string[] = []
  for (let y = Number(yearOf(r.from)); y <= Number(yearOf(r.to)); y++) ys.push(String(y))
  return { keys: ys, byYear: true }
}
