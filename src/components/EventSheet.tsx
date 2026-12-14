import { useState } from 'react'
import { PiCalendarBlank, PiConfetti, PiHeart, PiMapPin, PiNotePencil } from 'react-icons/pi'
import type { Tag } from '../types'
import DetailModal, { DetailBlock, DetailRow, ReadValue } from './DetailModal'
import ConfirmModal from './ConfirmModal'
import { TagList, TagPicker } from './Pickers'
import { firstError, maxLength, required } from '../validation'

export interface EventDraft {
  id: string | null
  name: string
  startDate: string
  /** '' なら開始日と同じ（1日だけのイベント） */
  endDate: string
  place: string
  tagIds: string[]
  memo: string
}

const NAME_MAX = 40

/** YYYY-MM-DD → 2026/12/6 */
function slash(date: string) {
  const [y, m, d] = date.split('-')
  return `${y}/${Number(m)}/${Number(d)}`
}

/**
 * イベントを作る・直すシート。家計簿の入力中にその場で作るときと、分析のイベント一覧の両方から開く。
 * 新しく作るときは最初から入力状態で開く。
 */
export default function EventSheet({ initial, tags, accent, onSave, onDelete, onClose }: {
  initial: EventDraft
  tags: Tag[]
  accent: string
  /** 保存したイベントの id を返す */
  onSave: (draft: EventDraft) => string
  /** 渡すと削除ボタンが出る（作成済みのイベントだけ） */
  onDelete?: () => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<EventDraft>(initial)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  // 推しのタグだけを選べるようにする。推しの印が付いたタグが無ければ全部のタグから選ぶ
  const oshiTags = tags.filter(t => t.oshi)
  const choices = oshiTags.length > 0 ? oshiTags : tags

  /** true を返すと閲覧に戻る。新規はそのまま閉じる */
  function save() {
    const name = draft.name.trim()
    const end = draft.endDate || draft.startDate
    const err = firstError(
      required(name, 'イベント名'),
      maxLength(name, NAME_MAX, 'イベント名'),
      required(draft.startDate, '開始日'),
      () => (end < draft.startDate ? '終了日は開始日と同じか、それより後にしてください' : null),
    )
    if (err) { setError(err); return false }
    const saved = { ...draft, name, endDate: end }
    onSave(saved)
    setError('')
    if (draft.id === null) { onClose(); return false }
    setDraft(saved)
    return true
  }

  const end = draft.endDate || draft.startDate
  const periodText = !draft.startDate
    ? '未設定'
    : end === draft.startDate ? slash(draft.startDate) : `${slash(draft.startDate)}〜${slash(end)}`

  return (
    <>
      <DetailModal
        icon={<PiConfetti />}
        color={`${accent}22`}
        name={draft.name}
        onNameChange={v => setDraft({ ...draft, name: v })}
        namePlaceholder="例: 冬ツアー 名古屋公演"
        nameMaxLength={NAME_MAX}
        onClose={onClose}
        onSave={save}
        startInEdit={draft.id === null}
        error={error}
        onDelete={onDelete ? () => setConfirmDelete(true) : undefined}
      >
        <DetailBlock icon={<PiCalendarBlank />} label="期間" value={<ReadValue>{periodText}</ReadValue>}>
          <div className="date-range">
            <input
              type="date"
              aria-label="開始日"
              value={draft.startDate}
              onChange={e => {
                const start = e.target.value
                // 終了日が開始日より前になったら、開始日にそろえる
                setDraft({ ...draft, startDate: start, endDate: draft.endDate && draft.endDate < start ? start : draft.endDate })
              }}
            />
            <span className="date-range-sep">〜</span>
            <input
              type="date"
              aria-label="終了日"
              value={draft.endDate}
              min={draft.startDate || undefined}
              onChange={e => setDraft({ ...draft, endDate: e.target.value })}
            />
          </div>
          <p className="summary" style={{ marginTop: '0.4rem' }}>1日だけのイベントなら、終わりも同じ日にします</p>
        </DetailBlock>

        <DetailRow
          icon={<PiMapPin />}
          label="場所"
          value={<ReadValue muted={!draft.place}>{draft.place || 'なし'}</ReadValue>}
        >
          <input
            type="text"
            value={draft.place}
            onChange={e => setDraft({ ...draft, place: e.target.value })}
            placeholder="例: 日本ガイシホール（ゲーム内なら空で）"
          />
        </DetailRow>

        <DetailBlock
          icon={<PiHeart />}
          label="推し"
          value={draft.tagIds.length > 0 ? <TagList tags={tags} ids={draft.tagIds} /> : <span className="summary">なし</span>}
        >
          {choices.length === 0 ? (
            <p className="summary">「その他 &gt; タグ管理」で推しの名前のタグを作ると、ここで選べます</p>
          ) : (
            <>
              <TagPicker tags={choices} value={draft.tagIds} onChange={ids => setDraft({ ...draft, tagIds: ids })} accent={accent} />
              {oshiTags.length === 0 && (
                <p className="summary" style={{ marginTop: '0.4rem' }}>
                  タグ管理で推しの名前のタグに「推し」の印を付けると、推しのタグだけが並びます
                </p>
              )}
            </>
          )}
        </DetailBlock>

        <DetailBlock
          icon={<PiNotePencil />}
          label="メモ"
          value={<p className={draft.memo ? 'detail-memo' : 'summary'}>{draft.memo || 'なし'}</p>}
        >
          <textarea
            value={draft.memo}
            onChange={e => setDraft({ ...draft, memo: e.target.value })}
            placeholder="メモを追加..."
            rows={3}
          />
        </DetailBlock>
      </DetailModal>

      {confirmDelete && onDelete && (
        <ConfirmModal
          message={`イベント「${draft.name}」を削除します。入れていた記録は消えず、イベントから外れるだけです。よろしいですか？`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { setConfirmDelete(false); onDelete() }}
        />
      )}
    </>
  )
}
