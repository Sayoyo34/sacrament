import { shortDueLabel, todayStr } from '../utils'

/** 予定日の小さな札（「12/20」など）。過ぎていてまだ済んでいなければ赤くする */
export default function DueChip({ date, done = false }: { date: string; done?: boolean }) {
  const overdue = !done && date < todayStr()
  return (
    <span className={`row-chip${overdue ? ' overdue' : ''}`} title={overdue ? '予定日を過ぎています' : undefined}>
      {shortDueLabel(date)}
    </span>
  )
}
