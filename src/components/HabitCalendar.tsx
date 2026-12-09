import { dateStr, todayStr } from '../utils'

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

/**
 * 繰り返しタスクのひと月分の達成カレンダー。達成した日をタスクの色で塗る。
 * onToggle を渡すと、今日までの日をタップして達成の記録・取り消しができる。
 */
export default function HabitCalendar({ month, color, completedDates, onToggle }: {
  month: string
  color: string
  completedDates: string[]
  onToggle?: (date: string) => void
}) {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const daysInMonth = new Date(y, m, 0).getDate()
  const today = todayStr()
  const done = new Set(completedDates)

  // 先頭は曜日に合わせて空マスで埋める
  const cells: (string | null)[] = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => dateStr(new Date(y, m - 1, i + 1))),
  ]

  return (
    <div className="habit-cal">
      {WEEKDAYS.map((w, i) => (
        <span key={w} className={`habit-cal-head${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`}>{w}</span>
      ))}
      {cells.map((date, i) => {
        if (!date) return <span key={`blank-${i}`} />
        const on = done.has(date)
        const future = date > today
        const className = `habit-cal-day${date === today ? ' today' : ''}${future ? ' future' : ''}`
        const style = on ? { background: `${color}40`, borderColor: color } : undefined
        const n = <span className="n">{Number(date.slice(8))}</span>
        if (!onToggle || future) return <span key={date} className={className} style={style}>{n}</span>
        return (
          <button
            key={date}
            type="button"
            className={className}
            style={style}
            aria-pressed={on}
            aria-label={`${Number(date.slice(5, 7))}月${Number(date.slice(8))}日 ${on ? '達成済み' : '未達成'}`}
            onClick={() => onToggle(date)}
          >
            {n}
          </button>
        )
      })}
    </div>
  )
}
