import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import ConfirmModal from './ConfirmModal'

interface Props {
  session: Session | null
  onSignIn: (email: string) => Promise<string | null>
  onPasswordSignIn: (email: string, password: string) => Promise<string | null>
  onChangeEmail: (email: string) => Promise<string | null>
  onSetPassword: (password: string) => Promise<string | null>
  onSignOut: () => void
  onDeleteAccount: () => Promise<string | null>
  onReset: () => void
  /** この端末とクラウドのどちらを残すか未選択で、同期を止めている */
  syncPending: boolean
  onOpenSyncConflict: () => void
}

type Confirm = 'signOut' | 'delete' | 'reset' | null

/** 「その他」→「アカウント」。ログイン、メアド・パスワードの変更、ログアウト、アカウント削除、データのリセット */
export default function AccountPage({
  session, onSignIn, onPasswordSignIn, onChangeEmail, onSetPassword, onSignOut, onDeleteAccount, onReset,
  syncPending, onOpenSyncConflict,
}: Props) {
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>(null)

  // ログイン前
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authMsg, setAuthMsg] = useState('')

  // ログイン中
  const [newEmail, setNewEmail] = useState('')
  const [emailMsg, setEmailMsg] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPassword2, setNewPassword2] = useState('')
  const [passwordMsg, setPasswordMsg] = useState('')
  const [deleteMsg, setDeleteMsg] = useState('')

  async function handleSignIn() {
    const target = email.trim()
    if (!target) return
    setBusy(true)
    const error = await onSignIn(target)
    setBusy(false)
    setAuthMsg(error ? `送信に失敗しました（${error}）` : `${target} にログイン用のリンクを送りました。メールを確認してください。`)
  }

  async function handlePasswordSignIn() {
    const target = email.trim()
    if (!target || !password) return
    setBusy(true)
    const error = await onPasswordSignIn(target, password)
    setBusy(false)
    if (error) setAuthMsg(`ログインできませんでした（${error}）`)
    else { setPassword(''); setAuthMsg('') }
  }

  async function handleChangeEmail() {
    const target = newEmail.trim()
    if (!target || target === session?.user.email) return
    setBusy(true)
    const error = await onChangeEmail(target)
    setBusy(false)
    if (error) {
      setEmailMsg(`変更できませんでした（${error}）`)
      return
    }
    setNewEmail('')
    setEmailMsg(`確認のメールを送りました。メール内のリンクを開くと ${target} に変わります（今のアドレスにも確認のメールが届いたら、両方のリンクを開いてください）。`)
  }

  const passwordMismatch = newPassword2.length > 0 && newPassword !== newPassword2

  async function handleSetPassword() {
    if (newPassword.length < 6 || newPassword !== newPassword2) return
    setBusy(true)
    const error = await onSetPassword(newPassword)
    setBusy(false)
    if (error) {
      setPasswordMsg(`変更できませんでした（${error}）`)
      return
    }
    setNewPassword('')
    setNewPassword2('')
    setPasswordMsg('パスワードを変更しました。ホーム画面のアプリでは、このパスワードでログインできます。')
  }

  async function handleDelete() {
    setConfirm(null)
    setBusy(true)
    const error = await onDeleteAccount()
    setBusy(false)
    setDeleteMsg(error ? `削除できませんでした（${error}）` : '')
  }

  return (
    <>
      {session ? (
        <>
          <div className="card account-card">
            <div className="account-label">ログイン中のアカウント</div>
            <div className="account-email">{session.user.email}</div>
            {syncPending && (
              <>
                <p className="summary remaining-negative">この端末とクラウドの内容が違うため、同期を保留しています</p>
                <button className="btn-sub" onClick={onOpenSyncConflict}>どちらを残すか選ぶ</button>
              </>
            )}
          </div>

          <div className="card account-card">
            <div className="account-section-title">メールアドレスの変更</div>
            <div className="form-row">
              <input
                type="email"
                autoComplete="email"
                placeholder="新しいメールアドレス"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
              />
            </div>
            <button
              className="btn-sub"
              onClick={handleChangeEmail}
              disabled={busy || !newEmail.trim() || newEmail.trim() === session.user.email}
            >
              確認メールを送る
            </button>
            {emailMsg && <p className="summary account-msg">{emailMsg}</p>}
          </div>

          <div className="card account-card">
            <div className="account-section-title">パスワードの変更</div>
            <p className="summary">リンクでログインしたままパスワードが未設定なら、ここで設定できます</p>
            <div className="form-row">
              <input
                type="password"
                autoComplete="new-password"
                placeholder="新しいパスワード（6文字以上）"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
              />
            </div>
            <div className="form-row">
              <input
                type="password"
                autoComplete="new-password"
                placeholder="もう一度入力"
                value={newPassword2}
                onChange={e => setNewPassword2(e.target.value)}
              />
            </div>
            {passwordMismatch && <p className="summary text-error">パスワードが一致しません</p>}
            <button
              className="btn-sub"
              onClick={handleSetPassword}
              disabled={busy || newPassword.length < 6 || newPassword !== newPassword2}
            >
              パスワードを変更
            </button>
            {passwordMsg && <p className="summary account-msg">{passwordMsg}</p>}
          </div>

          <div className="card menu-card">
            <button className="menu-row" onClick={() => setConfirm('signOut')}>
              <span className="menu-label">ログアウト</span>
              <span className="menu-chevron">›</span>
            </button>
          </div>
        </>
      ) : (
        <div className="card account-card">
          <div className="account-section-title">ログイン</div>
          <p className="summary">ログインすると他の端末とデータを同期できます</p>
          <div className="form-row">
            <input
              type="email"
              autoComplete="email"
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
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button className="btn-sub" onClick={handlePasswordSignIn} disabled={busy || !email.trim() || !password}>
              パスワードでログイン
            </button>
            <button className="btn-sub" onClick={handleSignIn} disabled={busy || !email.trim()}>
              ログインリンクを送る
            </button>
          </div>
          <p className="summary account-msg">パスワードが未設定なら、リンクでログインしてからここで設定できます</p>
          {authMsg && <p className="summary account-msg">{authMsg}</p>}
        </div>
      )}

      <div className="account-section-title account-danger-title">データの削除</div>
      <div className="card menu-card">
        <button className="menu-row account-danger-row" onClick={() => setConfirm('reset')}>
          <span className="menu-label">データをリセット</span>
          <span className="menu-chevron">›</span>
        </button>
        {session && (
          <button className="menu-row account-danger-row" onClick={() => setConfirm('delete')} disabled={busy}>
            <span className="menu-label">アカウントを削除</span>
            <span className="menu-chevron">›</span>
          </button>
        )}
      </div>
      {deleteMsg && <p className="summary text-error" style={{ padding: '0 0.25rem' }}>{deleteMsg}</p>}

      {confirm === 'signOut' && (
        <ConfirmModal
          message="ログアウトします。この端末のデータは残りますが、他の端末とは同期されなくなります。"
          confirmText="ログアウト"
          onCancel={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); onSignOut() }}
        />
      )}
      {confirm === 'reset' && (
        <ConfirmModal
          message={session
            ? 'すべてのデータを削除します。ログイン中なので、クラウドと他の端末のデータも空になります。この操作は取り消せません。よろしいですか？'
            : 'この端末のすべてのデータを削除します。この操作は取り消せません。よろしいですか？'}
          confirmText="リセットする"
          onCancel={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); onReset() }}
        />
      )}
      {confirm === 'delete' && (
        <ConfirmModal
          message="アカウントとクラウドに保存したデータを削除して、ログアウトします。この端末のデータは残ります。この操作は取り消せません。よろしいですか？"
          confirmText="削除する"
          onCancel={() => setConfirm(null)}
          onConfirm={handleDelete}
        />
      )}
    </>
  )
}
