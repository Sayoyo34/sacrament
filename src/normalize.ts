import type { Genre, GenreKind, LedgerEntry, OshiEvent, PlanItem, Task, Wallet } from './types'

/** 締め日やアイコンなどが無い古い口座（古い版やクラウドの古いデータ）に既定値を入れる */
export function normalizeWallet(w: Omit<Wallet, 'closingDay' | 'payMonthOffset' | 'icon' | 'color'> & Partial<Wallet>): Wallet {
  return { ...w, closingDay: w.closingDay ?? 0, payMonthOffset: w.payMonthOffset ?? 1, icon: w.icon ?? '', color: w.color ?? '' }
}

/** 収入ジャンルの初期値。ジャンルを支出用と収入用に分けたとき（v9）に足す */
export const DEFAULT_INCOME_GENRES: Genre[] = [
  { id: 'gi-salary', name: '給料',       color: '#34d399', icon: '💴', kind: 'income' },
  { id: 'gi-bonus',  name: 'ボーナス',   color: '#fbbf24', icon: '🎉', kind: 'income' },
  { id: 'gi-side',   name: '副業',       color: '#60a5fa', icon: '💻', kind: 'income' },
  { id: 'gi-resale', name: 'フリマ売上', color: '#f472b6', icon: '🛍️', kind: 'income' },
  { id: 'gi-extra',  name: '臨時収入',   color: '#a78bfa', icon: '🎁', kind: 'income' },
  { id: 'gi-other',  name: 'その他',     color: '#94a3b8', icon: '📦', kind: 'income' },
]

/** v8 以前のタスク。ジャンルでアイコンと色を決めていた */
type LegacyTask = Omit<Task, 'icon' | 'color'> & { genreId?: string; icon?: string; color?: string }
type LegacyGenre = Omit<Genre, 'kind'> & { kind?: GenreKind }

interface Normalizable {
  wallets: Parameters<typeof normalizeWallet>[0][]
  genres: (Genre | LegacyGenre)[]
  entries: LedgerEntry[]
  planItems: PlanItem[]
  tasks: (Task | LegacyTask)[]
  /** イベントを入れる前の版のデータには無い */
  oshiEvents?: OshiEvent[]
}

/**
 * 古い形のデータを今の形にそろえる。何度かけても結果は変わらない。
 * 端末内の移行（storage.ts の v9）と、クラウドから受け取ったデータの両方にかける。
 * 古い版のアプリが入った別の端末から、変換前の形のデータが届くことがあるため。
 *
 * - 種類のないジャンルは支出ジャンルとみなす。ジャンルがどれも種類を持っていなければ（＝分ける前のデータ）、収入ジャンルの初期値を足す
 * - 収入の記録に付いた支出ジャンル（とその逆）は外して未分類に戻す
 * - 定期支出に付いた収入ジャンルも外す
 * - タスクのジャンルは、そのアイコンと色をタスク自身に写してから外す
 * - 口座に足りない欄（締め日・アイコン・色など）に既定値を入れる
 * - イベントの一覧が無ければ空にする
 */
export function normalizeAppData<T extends Normalizable>(data: T): Omit<T, 'wallets' | 'genres' | 'tasks' | 'oshiEvents'> & { wallets: Wallet[]; genres: Genre[]; tasks: Task[]; oshiEvents: OshiEvent[] } {
  const beforeSplit = data.genres.every(g => !g.kind)
  const genres: Genre[] = data.genres.map(g => (g.kind ? g as Genre : { ...g, kind: 'expense' as const }))
  if (beforeSplit) {
    const ids = new Set(genres.map(g => g.id))
    genres.push(...DEFAULT_INCOME_GENRES.filter(g => !ids.has(g.id)))
  }
  const kindOf = new Map(genres.map(g => [g.id, g.kind]))

  const entries = data.entries.map(e => {
    if (!e.genreId) return e
    const kind = kindOf.get(e.genreId)
    const want: GenreKind = e.amount > 0 ? 'income' : 'expense'
    return kind && kind !== want ? { ...e, genreId: '' } : e
  })

  const planItems = data.planItems.map(p => (p.genreId && kindOf.get(p.genreId) === 'income' ? { ...p, genreId: '' } : p))

  const tasks: Task[] = data.tasks.map(t => {
    if ('icon' in t && typeof t.icon === 'string' && 'color' in t && typeof t.color === 'string' && !('genreId' in t)) return t as Task
    const { genreId, ...rest } = t as LegacyTask
    const g = genreId ? data.genres.find(x => x.id === genreId) : undefined
    return { ...rest, icon: rest.icon ?? g?.icon ?? '', color: rest.color ?? g?.color ?? '' }
  })

  const wallets = data.wallets.map(normalizeWallet)

  return { ...data, wallets, genres, entries, planItems, tasks, oshiEvents: data.oshiEvents ?? [] }
}
