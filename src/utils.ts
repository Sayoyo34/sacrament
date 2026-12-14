export function generateId() {
  return Math.random().toString(36).slice(2)
}

/** ローカル時刻での YYYY-MM-DD。toISOString はUTCになりJSTの朝に前日を返すため使わない */
export function todayStr() {
  return dateStr(new Date())
}

export function dateStr(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** YYYY-MM-DD → YYYY-MM */
export function monthOf(date: string) {
  return date.slice(0, 7)
}

export function thisMonth() {
  return monthOf(todayStr())
}

/** YYYY-MM を n か月ずらす */
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** YYYY-MM → 2026年7月（先頭の0は落とす） */
export function monthLabel(month: string) {
  const [y, m] = month.split('-')
  return `${y}年${Number(m)}月`
}

/** YYYY-MM-DD → 2026年11月19日（先頭の0は落とす） */
export function fullDateLabel(date: string) {
  const [y, m, d] = date.split('-')
  return `${y}年${Number(m)}月${Number(d)}日`
}

/** 予定日の短い表示。今年なら「M/D」、ほかの年なら「YYYY/M/D」 */
export function shortDueLabel(date: string) {
  const [y, m, d] = date.split('-')
  const md = `${Number(m)}/${Number(d)}`
  return y === todayStr().slice(0, 4) ? md : `${y}/${md}`
}

/** 予定日が近い順に並べる比較。同じ日は元の並び（sort は安定なので、先に並び順でそろえておく） */
export function byDueDate(a: { dueDate?: string }, b: { dueDate?: string }) {
  return (a.dueDate ?? '').localeCompare(b.dueDate ?? '')
}

/** YYYY-MM-DD または YYYY-MM → YYYY */
export function yearOf(date: string) {
  return date.slice(0, 4)
}

/** 直近nヶ月を古い順で返す（YYYY-MM） */
export function recentMonths(n: number) {
  const out: string[] = []
  const now = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return out
}

/** その月の日数。今月なら本日までの経過日数（達成率の分母に使う） */
export function daysCounted(month: string) {
  const [y, m] = month.split('-').map(Number)
  const full = new Date(y, m, 0).getDate()
  if (month !== thisMonth()) return full
  return Math.min(full, new Date().getDate())
}

/** 2つの YYYY-MM-DD の間の日数（to − from） */
export function daysBetween(from: string, to: string) {
  const [y1, m1, d1] = from.split('-').map(Number)
  const [y2, m2, d2] = to.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/** 直近n日分の日付を古い順で返す（ハビットトラッカーのドット列用） */
export function recentDays(n: number) {
  const out: string[] = []
  const base = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base)
    d.setDate(base.getDate() - i)
    out.push(dateStr(d))
  }
  return out
}

export function yen(n: number) {
  return `${n.toLocaleString()}円`
}

/** 配列の from 番目を取り出して to 番目に差し込む（to は取り出した後の位置） */
export function moveInArray<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length) return items
  const copy = [...items]
  const [moved] = copy.splice(from, 1)
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, moved)
  return copy
}

/**
 * 同じグループ内で to 番目へ動かし、そのグループの order を振り直す。
 * 未定と毎月、デイリーとタスクのように区分が分かれた一覧で使う。
 */
export function reorderWithinGroup<T extends { id: string; order: number }>(
  items: T[],
  id: string,
  to: number,
  groupOf: (item: T) => string,
): T[] {
  const target = items.find(i => i.id === id)
  if (!target) return items

  const group = items
    .filter(i => groupOf(i) === groupOf(target))
    .sort((a, b) => a.order - b.order)

  const from = group.findIndex(i => i.id === id)
  if (from === -1) return items

  const orderById = new Map(moveInArray(group, from, to).map((it, i) => [it.id, i]))
  return items.map(i => orderById.has(i.id) ? { ...i, order: orderById.get(i.id)! } : i)
}

/** 絞り込み用。選んだタグをすべて持っていれば一致（AND条件） */
export function matchesTags(itemTagIds: string[], selected: string[]) {
  return selected.every(id => itemTagIds.includes(id))
}

/**
 * 日付の新しい順に並べる。同じ日付のものは、あとから登録したぶんが上に来る
 * （配列の後ろにあるものほど新しいので、位置の降順を第2の並び順に使う）。
 */
export function byNewest<T>(items: T[], dateOf: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => dateOf(b.item).localeCompare(dateOf(a.item)) || b.index - a.index)
    .map(x => x.item)
}

/** 「達成済み」欄に出す範囲。今月の分、なければ先月の分。どちらもなければ空 */
export function recentAchieved<T>(items: T[], dateOf: (item: T) => string, thisMonth: string, lastMonth: string) {
  const now = items.filter(i => monthOf(dateOf(i)) === thisMonth)
  if (now.length > 0) return { label: '今月', items: now }
  const prev = items.filter(i => monthOf(dateOf(i)) === lastMonth)
  if (prev.length > 0) return { label: '先月', items: prev }
  return { label: '', items: [] as T[] }
}

/** 前日の YYYY-MM-DD */
function prevDay(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return dateStr(new Date(y, m - 1, d - 1))
}

/**
 * いま続いている連続日数。今日まだ達成していなくても、昨日まで続いていれば途切れていない扱いにする
 * （朝に見て 0 日と出ると、その日のやる気を削ぐため）。
 */
export function currentStreak(dates: string[], today = todayStr()) {
  const set = new Set(dates)
  let day = set.has(today) ? today : prevDay(today)
  let n = 0
  while (set.has(day)) {
    n++
    day = prevDay(day)
  }
  return n
}

/** これまでで最長の連続日数 */
export function bestStreak(dates: string[]) {
  const sorted = [...new Set(dates)].sort()
  let best = 0
  let run = 0
  let prev = ''
  for (const d of sorted) {
    run = prev && prevDay(d) === prev ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return best
}
