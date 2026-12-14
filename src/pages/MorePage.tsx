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
import type { PlanDraft } from '../plans'
import { themeOf } from '../theme'
import { CONTACT_FORM_URL } from '../config'

type View = 'menu' | 'plans' | 'genres' | 'tags' | 'events'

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
  onSetPassword: (password: string) => Promise<string | null>
  onSignOut: () => void
  /** この端末とクラウドのどちらを残すか未選択で、同期を止めている */
  syncPending: boolean
  onOpenSyncConflict: () => void
}

export default function MorePage({
  genres, tags, planItems, wallets, onSavePlan, onRemovePlan, onApplyPlanEdit, onSaveGenre, onRemoveGenres, onApplyGenreEdit,
  onSaveTag, onRemoveTags, onApplyTagEdit, oshiEvents, entries, onSaveEvent, onRemoveEvent, onReset,
  hasSupabase, session, onSignIn, onPasswordSignIn, onSetPassword, onSignOut, syncPending, onOpenSyncConflict,
}: Props) {
  const theme = themeOf('more')
  const [view, setView] = useState<View>('menu')
  const [genreKind, setGenreKind] = useState<GenreKind>('expense')
  const [confirmReset, setConfirmReset] = useState(false)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authMsg, setAuthMsg] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordMsg, setPasswordMsg] = useState('')

  async function handleSignIn() {
    const target = email.trim()
    if (!target) return
    setAuthBusy(true)
    const error = await onSignIn(target)
    setAuthBusy(false)
    setAuthMsg(error ? `送信に失敗しました（${error}）` : `${target} にログイン用のリンクを送りました。メールを確認してください。`)
  }

  async function handlePasswordSignIn() {
    const target = email.trim()
    if (!target || !password) return
    setAuthBusy(true)
    const error = await onPasswordSignIn(target, password)
    setAuthBusy(false)
    if (error) setAuthMsg(`ログインできませんでした（${error}）`)
    else setPassword('')
  }

  async function handleSetPassword() {
    if (newPassword.length < 6) return
    setAuthBusy(true)
    const error = await onSetPassword(newPassword)
    setAuthBusy(false)
    if (error) {
      setPasswordMsg(`設定できませんでした（${error}）`)
      return
    }
    setNewPassword('')
    setPasswordMsg('パスワードを設定しました。ホーム画面のアプリでは、このパスワードでログインできます。')
  }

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
            <div className="menu-section-title">アカウント</div>
            {session ? (
              <div className="menu-account-body">
                <p className="summary">{session.user.email} でログイン中</p>
                {syncPending && (
                  <>
                    <p className="summary remaining-negative">この端末とクラウドの内容が違うため、同期を保留しています</p>
                    <button className="btn-sub" onClick={onOpenSyncConflict}>どちらを残すか選ぶ</button>
                  </>
                )}
                <div className="form-row">
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="パスワード（6文字以上）"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                  />
                </div>
                <div style={{ marginBottom: '0.6rem' }}>
                  <button className="btn-sub" onClick={handleSetPassword} disabled={authBusy || newPassword.length < 6}>
                    パスワードを設定
                  </button>
                </div>
                {passwordMsg && <p className="summary">{passwordMsg}</p>}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.25rem' }}>
                  <button className="btn-sub" onClick={onSignOut}>ログアウト</button>
                </div>
              </div>
            ) : (
              <div className="menu-account-body">
                <p className="summary">ログインすると他の端末とデータを同期できます</p>
                <div className="form-row">
                  <input
                    type="email"
                    placeholder="メールアドレス"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </div>
                <div className="form-row">
                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="パスワード"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
                  <button className="btn-sub" onClick={handlePasswordSignIn} disabled={authBusy || !email.trim() || !password}>
                    パスワードでログイン
                  </button>
                  <button className="btn-sub" onClick={handleSignIn} disabled={authBusy || !email.trim()}>
                    ログインリンクを送る
                  </button>
                </div>
                <p className="summary">パスワードが未設定なら、リンクでログインしてからここで設定できます</p>
                {authMsg && <p className="summary">{authMsg}</p>}
              </div>
            )}
          </div>
        )}

        <div className="card menu-card">
          <button className="menu-row" onClick={openContact}>
            <span className="menu-dot" style={{ background: '#d8d2f7' }} />
            <span className="menu-label">お問い合わせ</span>
            <span className="menu-chevron">›</span>
          </button>
          <button className="menu-row" onClick={() => setConfirmReset(true)}>
            <span className="menu-dot" style={{ background: '#d8d2f7' }} />
            <span className="menu-label">リセット</span>
            <span className="menu-chevron">›</span>
          </button>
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
            hint="1つの項目に何個でも付けられます。推しの名前のタグは「推しのタグ」にすると、分析の「推し・イベント分析」で推しごとに集計されます。"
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
