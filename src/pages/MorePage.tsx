import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Genre, GenreKind, LedgerEntry, OshiEvent, PlanItem, Tag, Wallet } from '../types'
import EventSheet, { type EventDraft } from '../components/EventSheet'
import { EventRow } from '../components/OshiAnalysis'
import { byEventLatestEnd } from '../oshi'
import { todayStr } from '../utils'
import ConfirmModal from '../components/ConfirmModal'
import LabelListPage, { type LabelDraft } from '../components/LabelListPage'
import SubPage from '../components/SubPage'
import PlanListPage from '../components/PlanListPage'
import AccountPage from '../components/AccountPage'
import type { PlanDraft } from '../plans'
import { themeOf } from '../theme'
import { CONTACT_FORM_URL } from '../config'

type View = 'menu' | 'plans' | 'genres' | 'tags' | 'events' | 'account'

interface Props {
  genres: Genre[]
  tags: Tag[]
  planItems: PlanItem[]
  wallets: Wallet[]
  onSavePlan: (draft: PlanDraft) => void
  onRemovePlan: (id: string) => void
  onApplyPlanEdit: (orderedIds: string[], removedIds: string[]) => void
  onSaveGenre: (draft: LabelDraft) => string
  onRemoveGenres: (ids: string[]) => void
  onApplyGenreEdit: (orderedIds: string[], removedIds: string[]) => void
  onSaveTag: (draft: LabelDraft) => string
  onRemoveTags: (ids: string[]) => void
  onApplyTagEdit: (orderedIds: string[], removedIds: string[]) => void
  oshiEvents: OshiEvent[]
  entries: LedgerEntry[]
  onSaveEvent: (draft: EventDraft) => string
  onRemoveEvent: (id: string) => void
  onReset: () => void
  hasSupabase: boolean
  session: Session | null
  onSignIn: (email: string) => Promise<string | null>
  onPasswordSignIn: (email: string, password: string) => Promise<string | null>
  onChangeEmail: (email: string) => Promise<string | null>
  onSetPassword: (password: string) => Promise<string | null>
  onSignOut: () => void
  onDeleteAccount: () => Promise<string | null>
  /** この端末とクラウドのどちらを残すか未選択で、同期を止めている */
  syncPending: boolean
  onOpenSyncConflict: () => void
}

export default function MorePage({
  genres, tags, planItems, wallets, onSavePlan, onRemovePlan, onApplyPlanEdit, onSaveGenre, onRemoveGenres, onApplyGenreEdit,
  onSaveTag, onRemoveTags, onApplyTagEdit, oshiEvents, entries, onSaveEvent, onRemoveEvent, onReset,
  hasSupabase, session, onSignIn, onPasswordSignIn, onChangeEmail, onSetPassword, onSignOut, onDeleteAccount,
  syncPending, onOpenSyncConflict,
}: Props) {
  const theme = themeOf('more')
  const [view, setView] = useState<View>('menu')
  const [genreKind, setGenreKind] = useState<GenreKind>('expense')
  const [confirmReset, setConfirmReset] = useState(false)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [notice, setNotice] = useState('')

  /** Googleフォームを別タブで開く。URL未設定のうちは案内だけ出す */
  function openContact() {
    if (!CONTACT_FORM_URL) {
      setNotice('お問い合わせ先は準備中です')
      return
    }
    setNotice('')
    window.open(CONTACT_FORM_URL, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="page">
      <div className="top-tabs" style={{ background: theme.soft }}>
        <button className="top-tab" style={{ color: theme.accent, cursor: 'default' }}>その他</button>
      </div>

      <div className="page-scroll">
        <div className="card menu-card">
          <button className="menu-row" onClick={() => setView('plans')}>
            <span className="menu-dot" style={{ background: '#fbd0e0' }} />
            <span className="menu-label">定期支出</span>
            <span className="menu-meta">{planItems.length}件</span>
            <span className="menu-chevron">›</span>
          </button>
          <button className="menu-row" onClick={() => setView('genres')}>
            <span className="menu-dot" style={{ background: '#fbd0e0' }} />
            <span className="menu-label">ジャンル管理</span>
            <span className="menu-meta">{genres.length}件</span>
            <span className="menu-chevron">›</span>
          </button>
          <button className="menu-row" onClick={() => setView('tags')}>
            <span className="menu-dot" style={{ background: '#fbd0e0' }} />
            <span className="menu-label">タグ管理</span>
            <span className="menu-meta">{tags.length}件</span>
            <span className="menu-chevron">›</span>
          </button>
          <button className="menu-row" onClick={() => setView('events')}>
            <span className="menu-dot" style={{ background: '#fbd0e0' }} />
            <span className="menu-label">イベント管理</span>
            <span className="menu-meta">{oshiEvents.length}件</span>
            <span className="menu-chevron">›</span>
          </button>
        </div>

        {hasSupabase && (
          <div className="card menu-card">
            <button className="menu-row" onClick={() => setView('account')}>
              <span className="menu-dot" style={{ background: '#d8d2f7' }} />
              <span className="menu-label">アカウント</span>
              <span className="menu-meta menu-meta-ellipsis">
                {syncPending ? <span className="remaining-negative">同期を保留中</span> : session ? session.user.email : 'ログインしていません'}
              </span>
              <span className="menu-chevron">›</span>
            </button>
          </div>
        )}

        <div className="card menu-card">
          <button className="menu-row" onClick={openContact}>
            <span className="menu-dot" style={{ background: '#d8d2f7' }} />
            <span className="menu-label">お問い合わせ</span>
            <span className="menu-chevron">›</span>
          </button>
          {/* ログインのある版ではリセットは「アカウント」の中。ログインを切った版（iOS v1）ではここに残す */}
          {!hasSupabase && (
            <button className="menu-row" onClick={() => setConfirmReset(true)}>
              <span className="menu-dot" style={{ background: '#d8d2f7' }} />
              <span className="menu-label">リセット</span>
              <span className="menu-chevron">›</span>
            </button>
          )}
        </div>

        {notice && (
          <p className="summary" style={{ textAlign: 'center', padding: '0.5rem 0' }}>{notice}</p>
        )}
      </div>

      {view === 'plans' && (
        <SubPage title="定期支出" accent={theme.accent} soft={theme.soft} onClose={() => setView('menu')}>
          <PlanListPage
            planItems={planItems}
            wallets={wallets}
            genres={genres}
            tags={tags}
            accent={theme.accent}
            soft={theme.soft}
            onSavePlan={onSavePlan}
            onRemovePlan={onRemovePlan}
            onApplyPlanEdit={onApplyPlanEdit}
            onSaveGenre={onSaveGenre}
            onSaveTag={onSaveTag}
          />
        </SubPage>
      )}

      {view === 'genres' && (
        <SubPage title="ジャンル管理" accent={theme.accent} soft={theme.soft} onClose={() => setView('menu')}>
          <div className="type-toggle pill-toggle" style={{ marginBottom: '0.75rem' }}>
            <button
              className={genreKind !== 'expense' ? 'btn-sub' : ''}
              style={genreKind === 'expense' ? { background: theme.accent } : undefined}
              onClick={() => setGenreKind('expense')}
            >支出のジャンル</button>
            <button
              className={genreKind !== 'income' ? 'btn-sub' : ''}
              style={genreKind === 'income' ? { background: theme.accent } : undefined}
              onClick={() => setGenreKind('income')}
            >収入のジャンル</button>
          </div>
          <LabelListPage
            key={genreKind}
            kind="ジャンル"
            hint={genreKind === 'expense'
              ? '支出の項目に1つだけ付きます。ここで決めた色が一覧のアイコンと分析の円グラフに使われます。'
              : '収入の項目に1つだけ付きます。分析の「収入の内訳」はこの分類で集計します。'}
            items={genres.filter(g => g.kind === genreKind)}
            namePlaceholder={genreKind === 'income' ? '例: お小遣い' : undefined}
            withIcon
            accent={theme.accent}
            onSave={d => onSaveGenre({ ...d, genreKind })}
            onRemove={onRemoveGenres}
            onApplyEdit={onApplyGenreEdit}
          />
        </SubPage>
      )}

      {view === 'tags' && (
        <SubPage title="タグ管理" accent={theme.accent} soft={theme.soft} onClose={() => setView('menu')}>
          <LabelListPage
            kind="タグ"
            hint="1つの項目に何個でも付けられます。推しの名前のタグは「推し」をオンにすると、分析の「推し・イベント分析」で推しごとに集計されます。"
            items={tags}
            withIcon={false}
            withOshi
            prefix="#"
            accent={theme.accent}
            onSave={onSaveTag}
            onRemove={onRemoveTags}
            onApplyEdit={onApplyTagEdit}
          />
        </SubPage>
      )}

      {view === 'events' && (
        <SubPage title="イベント管理" accent={theme.accent} soft={theme.soft} onClose={() => setView('menu')}>
          <p className="summary" style={{ padding: '0 0.25rem 0.75rem' }}>
            ライブやゲーム内イベントなど、推し活の1回分のまとまりです。家計簿で支出を入れると、分析の「推し・イベント分析」でイベントごとに集計されます。期間の終わりが新しい順に並びます。
          </p>
          {oshiEvents.length === 0 ? (
            <p className="empty-hint">まだありません<br />+ボタンで追加できます</p>
          ) : (
            <ul className="item-list">
              {[...oshiEvents].sort(byEventLatestEnd).map(ev => (
                <li key={ev.id}>
                  <EventRow
                    event={ev}
                    entries={entries}
                    genres={genres}
                    tags={tags}
                    onClick={() => setEventDraft({
                      id: ev.id, name: ev.name, startDate: ev.startDate, endDate: ev.endDate,
                      place: ev.place, tagIds: ev.tagIds, memo: ev.memo,
                    })}
                  />
                </li>
              ))}
            </ul>
          )}
          <div className="fab-row">
            <button
              className="fab"
              style={{ background: theme.accent, boxShadow: `0 4px 14px ${theme.accent}66` }}
              aria-label="イベントを追加"
              onClick={() => {
                const today = todayStr()
                setEventDraft({ id: null, name: '', startDate: today, endDate: today, place: '', tagIds: [], memo: '' })
              }}
            >
              +
            </button>
          </div>
        </SubPage>
      )}

      {view === 'account' && (
        <SubPage title="アカウント" accent={theme.accent} soft={theme.soft} onClose={() => setView('menu')}>
          <AccountPage
            session={session}
            onSignIn={onSignIn}
            onPasswordSignIn={onPasswordSignIn}
            onChangeEmail={onChangeEmail}
            onSetPassword={onSetPassword}
            onSignOut={onSignOut}
            onDeleteAccount={onDeleteAccount}
            onReset={onReset}
            syncPending={syncPending}
            onOpenSyncConflict={onOpenSyncConflict}
          />
        </SubPage>
      )}

      {eventDraft && (
        <EventSheet
          initial={eventDraft}
          tags={tags}
          accent={theme.accent}
          onSave={onSaveEvent}
          onDelete={eventDraft.id ? () => { onRemoveEvent(eventDraft.id!); setEventDraft(null) } : undefined}
          onClose={() => setEventDraft(null)}
        />
      )}

      {confirmReset && (
        <ConfirmModal
          message="すべてのデータを削除します。この操作は取り消せません。よろしいですか？"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => { setConfirmReset(false); onReset() }}
        />
      )}
    </div>
  )
}
