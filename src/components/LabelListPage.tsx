import { useState } from 'react'
import { PiEye, PiHeart, PiTag } from 'react-icons/pi'
import ConfirmModal from './ConfirmModal'
import DetailModal, { DetailRow, ReadValue } from './DetailModal'
import EditableList, { EditToolbar, ReorderButton, type EditRow } from './EditableList'
import { useEditSession } from '../useEditSession'
import { ColorSwatches, IconSwatches } from './Swatches'
import Sheet from './Sheet'
import { GENRE_NAME_MAX, ICONS, PALETTE, readableColor, TAG_NAME_MAX } from '../palette'
import type { GenreKind } from '../types'
import { firstError, maxLength, notDuplicated, required } from '../validation'

export interface LabelItem {
  id: string
  name: string
  color: string
  icon?: string
  /** 推しのタグか（タグだけ） */
  oshi?: boolean
}

export interface LabelDraft {
  id: string | null
  name: string
  color: string
  icon: string
  /** ジャンルを新しく作るときの種類（支出／収入）。編集では今の種類を保つ */
  genreKind?: GenreKind
  /** 推しのタグか。タグ管理からだけ渡す（省くと今の設定のまま） */
  oshi?: boolean
}

interface Props {
  /** 'ジャンル' / 'タグ' など、エラー文や確認文に使う呼び名 */
  kind: string
  hint: string
  items: LabelItem[]
  withIcon: boolean
  prefix?: string          // タグ表示用の '#'
  /** 名前欄の例。省略するとジャンル／タグ向けの既定の例 */
  namePlaceholder?: string
  /** タグ管理で「推し」の印を付けられるようにする */
  withOshi?: boolean
  accent: string
  onSave: (draft: LabelDraft) => void
  onRemove: (ids: string[]) => void
  onApplyEdit: (orderedIds: string[], removedIds: string[]) => void
}

/** ジャンル / タグの一覧。SubPage の中身として使う */
export default function LabelListPage({
  kind, hint, items, withIcon, prefix = '', namePlaceholder, withOshi = false, accent, onSave, onRemove, onApplyEdit,
}: Props) {
  const [draft, setDraft] = useState<LabelDraft | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [confirmSave, setConfirmSave] = useState(false)
  const session = useEditSession<LabelItem>()

  function openNew() {
    setDraft({ id: null, name: '', color: PALETTE[0], icon: withIcon ? ICONS[0] : '', ...(withOshi ? { oshi: false } : {}) })
  }

  function commit() {
    onApplyEdit(session.draft.map(i => i.id), session.removed)
    session.cancel()
    setConfirmSave(false)
  }

  const label = (it: LabelItem) => (
    <>
      <span className="genre-dot" style={{ background: `${it.color}33`, width: 34, height: 34, fontSize: 17 }}>
        {it.icon ?? ''}
      </span>
      <span className="row-main">
        <span className="row-title" style={{ color: readableColor(it.color) }}>{prefix}{it.name}</span>
      </span>
      {withOshi && it.oshi && <span className="row-chip">推し</span>}
    </>
  )

  const rows: EditRow[] = session.draft.map(it => ({ id: it.id, content: label(it) }))

  return (
    <>
      {session.editing ? (
        <EditToolbar
          selectedCount={session.selected.size}
          removedCount={session.removed.length}
          accent={accent}
          onCancel={session.cancel}
          onDelete={session.removeSelected}
          onDone={() => session.removed.length > 0 ? setConfirmSave(true) : commit()}
        />
      ) : (
        items.length > 1 && (
          <div className="subpage-action">
            <ReorderButton onClick={() => session.start(items)} />
          </div>
        )
      )}

      {!session.editing && <p className="summary" style={{ padding: '0 0.25rem 0.75rem' }}>{hint}</p>}

      {session.editing ? (
        <EditableList
          rows={rows}
          selected={session.selected}
          accent={accent}
          onToggle={session.toggle}
          onReorder={session.reorder}
        />
      ) : items.length === 0 ? (
        <p className="empty-hint">まだありません<br />+ボタンで追加できます</p>
      ) : (
        <ul className="item-list">
          {items.map(it => (
            <li key={it.id}>
              <button
                className="row-card"
                onClick={() => {
                  setDraft({ id: it.id, name: it.name, color: it.color, icon: it.icon ?? '', ...(withOshi ? { oshi: !!it.oshi } : {}) })
                }}
              >
                {label(it)}
                <span className="row-chevron">›</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!session.editing && (
        <div className="fab-row">
          <button
            className="fab"
            style={{ background: accent, boxShadow: `0 4px 14px ${accent}66` }}
            onClick={openNew}
          >
            +
          </button>
        </div>
      )}

      {draft && (
        <LabelSheet
          initial={draft}
          kind={kind}
          items={items}
          withIcon={withIcon}
          withOshi={withOshi}
          prefix={prefix}
          namePlaceholder={namePlaceholder}
          onSave={d => { onSave(d) }}
          onDelete={draft.id ? () => setDeleteTarget(draft.id) : undefined}
          onClose={() => setDraft(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          message={
            `${kind}「${items.find(i => i.id === deleteTarget)?.name ?? ''}」を削除します。`
            + (withIcon
              ? 'このジャンルが付いた項目は未設定に戻ります。よろしいですか？'
              : 'このタグが付いた項目から外れます。よろしいですか？')
          }
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => { onRemove([deleteTarget]); setDeleteTarget(null); setDraft(null) }}
        />
      )}

      {confirmSave && (
        <ConfirmModal
          message={
            `${session.removed.length}件の${kind}を削除して並び順を保存します。削除は取り消せません。よろしいですか？`
            + (withIcon ? '\nこのジャンルが付いた項目は未設定に戻ります。' : '\nこのタグが付いた項目から外れます。')
          }
          confirmText="保存する"
          onCancel={() => setConfirmSave(false)}
          onConfirm={commit}
        />
      )}
    </>
  )
}

/**
 * ジャンル / タグの詳細シート。タグ管理・ジャンル管理と、推し・イベント分析の「推しを追加・編集」で使う。
 * 見た目はウィッシュや口座と同じく、アイコンをタップ（ジャンルだけ）と右上のバケツで変える。
 * 編集・保存ボタンは選んだ色を濃くした色にする
 */
export function LabelSheet({
  initial, kind, items, withIcon, withOshi = false, prefix = '', namePlaceholder, onSave, onDelete, onClose,
}: {
  initial: LabelDraft
  kind: string
  /** 名前の重複を調べる相手 */
  items: LabelItem[]
  withIcon: boolean
  withOshi?: boolean
  prefix?: string
  namePlaceholder?: string
  onSave: (draft: LabelDraft) => void
  onDelete?: () => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<LabelDraft>(initial)
  const [error, setError] = useState('')
  const [pick, setPick] = useState<'icon' | 'color' | null>(null)
  const nameMax = withIcon ? GENRE_NAME_MAX : TAG_NAME_MAX

  /** true を返すと詳細表示に戻る。新規はそのまま閉じる */
  function save() {
    const name = draft.name.trim().replace(/^#/, '')
    const others = items.filter(i => i.id !== draft.id).map(i => i.name)
    const err = firstError(required(name, '名前'), maxLength(name, nameMax, '名前'), notDuplicated(name, others, kind))
    if (err) { setError(err); return false }
    onSave({ ...draft, name })
    setError('')
    if (draft.id === null) { onClose(); return false }
    setDraft({ ...draft, name })
    return true
  }

  return (
    <>
      <DetailModal
        icon={withIcon ? (draft.icon || '📦') : (draft.icon || <PiTag style={{ color: readableColor(draft.color) }} />)}
        color={`${draft.color}55`}
        accent={readableColor(draft.color)}
        name={draft.name}
        onNameChange={v => setDraft({ ...draft, name: v })}
        namePlaceholder={namePlaceholder ?? (withIcon ? '例: 遠征費' : '例: 推しの名前')}
        nameMaxLength={nameMax}
        onClose={onClose}
        onSave={save}
        startInEdit={draft.id === null}
        error={error}
        onDelete={onDelete}
        onEditIcon={() => setPick('icon')}
        onEditColor={() => setPick('color')}
      >
        {withOshi && (
          <DetailRow
            icon={<PiHeart />}
            label="推し"
            value={<ReadValue muted={!draft.oshi}>{draft.oshi ? '推しのタグ' : 'ふつうのタグ'}</ReadValue>}
          >
            <div className="type-toggle">
              <button
                className={draft.oshi ? 'btn-sub' : ''}
                style={!draft.oshi ? { background: readableColor(draft.color) } : undefined}
                onClick={() => setDraft({ ...draft, oshi: false })}
              >ふつうのタグ</button>
              <button
                className={!draft.oshi ? 'btn-sub' : ''}
                style={draft.oshi ? { background: readableColor(draft.color) } : undefined}
                onClick={() => setDraft({ ...draft, oshi: true })}
              >推しのタグ</button>
            </div>
            <p className="summary" style={{ marginTop: '0.4rem' }}>推しのタグにすると、分析の「推し・イベント分析」で推しごとに集計されます</p>
          </DetailRow>
        )}

        <DetailRow icon={<PiEye />} label="表示例" value={null}>
          <span className="detail-value" style={{ color: readableColor(draft.color), fontFamily: 'inherit' }}>
            {prefix}{draft.name || '（名前未入力）'}
          </span>
        </DetailRow>
      </DetailModal>

      {pick && (
        <Sheet onClose={() => setPick(null)} sheetClassName="modal">
          {requestClose => (
            <>
              <div className="modal-title">{pick === 'icon' ? 'アイコンを選ぶ' : '色を選ぶ'}</div>
              {pick === 'icon' ? (
                <>
                  <IconSwatches value={draft.icon} onChange={icon => setDraft({ ...draft, icon })} accent={readableColor(draft.color)} />
                  {/* タグのアイコンは無くてもよい（ジャンルは必ず持つ） */}
                  {!withIcon && draft.icon && (
                    <button className="link-btn" style={{ marginTop: '0.5rem' }} onClick={() => setDraft({ ...draft, icon: '' })}>
                      アイコンを外す
                    </button>
                  )}
                </>
              ) : (
                <ColorSwatches value={draft.color} onChange={color => setDraft({ ...draft, color })} />
              )}
              <div className="form-actions">
                <button className="btn-sub" onClick={requestClose}>閉じる</button>
              </div>
            </>
          )}
        </Sheet>
      )}
    </>
  )
}
