import { dateStr, todayStr } from '../utils'

export interface HabitTrack {
  id: string
  color: string
  completedDates: string[]
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']
/** 「すべて」表示で1マスに並べるドットの上限。超えた分は +n で示す */
const DOT_LIMIT = 4

/**
 * 繰り返しタスクの達成をひと月分のカレンダーで見せる。
 * タスクが1つなら達成日をその色で塗り、複数ならマスの中に達成したタスクの色のドットを並べる。
 */
export default function HabitCalendar({ month, tracks }: { month: string; tracks: HabitTrack[] }) {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const daysInMonth = new Date(y, m, 0).getDate()
  const today = todayStr()
  const single = tracks.length === 1

  const doneSets = tracks.map(t => ({ color: t.color, dates: new Set(t.completedDates) }))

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
        const done = doneSets.filter(s => s.dates.has(date))
        const future = date > today
        const filled = single && done.length > 0
        return (
          <span
            key={date}
            className={`habit-cal-day${date === today ? ' today' : ''}${future ? ' future' : ''}`}
            style={filled ? { background: `${done[0].color}40`, borderColor: done[0].color } : undefined}
          >
            <span className="n">{Number(date.slice(8))}</span>
            {!single && (
              <span className="dots">
                {done.slice(0, DOT_LIMIT).map((s, k) => <i key={k} style={{ background: s.color }} />)}
                {done.length > DOT_LIMIT && <em>+{done.length - DOT_LIMIT}</em>}
              </span>
            )}
          </span>
        )
      })}
    </div>
  )
}
