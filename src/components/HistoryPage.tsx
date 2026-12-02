import type { ReactNode } from 'react'
import SubPage from './SubPage'
import { monthLabel, monthOf } from '../utils'

export interface HistoryItem {
  id: string
  date: string          // YYYY-MM-DD
  icon: ReactNode
  iconBg: string
  title: string
  sub?: string
  /** 右端に出す金額（符号つき）。0 なら出さない */
  amount: number
  onClick?: () => void
}

interface Props {
  title: string
  accent: string
  soft: string
  items: HistoryItem[]
  /** 月の見出しの右に出す合計。例: 「12件・+3,600円」 */
  monthSummary: (items: HistoryItem[]) => string
  emptyText: string
  /** 詳細シートの上に重ねて開く（ウィッシュ詳細の履歴など）。戻るとシートに戻る */
  overSheet?: boolean
  onClose: () => void
}

/**
 * 達成済みのタスク・ウィッシュの全履歴。新しい順に、月ごとの見出し（その月の合計つき）で区切って並べる。
 * タスクとウィッシュで同じ部品を使い、見た目と操作をそろえる
 */
export default function HistoryPage({ title, accent, soft, items, monthSummary, emptyText, overSheet, onClose }: Props) {
  const sorted = items.slice().sort((a, b) => b.date.localeCompare(a.date))
  const groups: { month: string; items: HistoryItem[] }[] = []
  for (const item of sorted) {
    const month = monthOf(item.date)
    const last = groups[groups.length - 1]
    if (last && last.month === month) last.items.push(item)
    else groups.push({ month, items: [item] })
  }

  return (
    <SubPage title={title} accent={accent} soft={soft} onClose={onClose} className={overSheet ? 'subpage-over-sheet' : undefined}>
      {groups.length === 0 ? (
        <p className="empty-hint">{emptyText}</p>
      ) : (
        groups.map(g => (
          <section key={g.month} className="history-group">
            <div className="history-month">
              <span className="history-month-label">{monthLabel(g.month)}</span>
              <span className="history-month-sum">{monthSummary(g.items)}</span>
            </div>
            <ul className="item-list">
              {g.items.map(item => (
                <li key={item.id}>
                  <button className="row-card" onClick={item.onClick} disabled={!item.onClick}>
                    <span className="genre-dot" style={{ background: item.iconBg, width: 34, height: 34, fontSize: 17 }}>
                      {item.icon}
                    </span>
                    <span className="row-main">
                      <span className="row-title">{item.title}</span>
                      <span className="row-sub">
                        {Number(item.date.slice(5, 7))}/{Number(item.date.slice(8, 10))}
                        {item.sub ? `・${item.sub}` : ''}
                      </span>
                    </span>
                    {item.amount !== 0 && (
                      <span className="row-amount">
                        {item.amount > 0 ? '+' : '−'}{Math.abs(item.amount).toLocaleString()}円
                      </span>
                    )}
                    {item.onClick && <span className="row-chevron">›</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <div style={{ height: '1.5rem' }} />
    </SubPage>
  )
}

