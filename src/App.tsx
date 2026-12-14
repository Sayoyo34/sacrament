import { useState, useEffect, useRef } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { FulfilledWish, Genre, Goal, GoalDraft, GoalRow, LedgerEntry, OshiEvent, PlanItem, SavingsEvent, Tag, Task, Wallet } from './types'
import LedgerPage, { type EntryDraft, type WalletDraft } from './pages/LedgerPage'
import PlansPage from './pages/PlansPage'
import type { PlanDraft } from './plans'
import SavingsPage, { type SavingsDraft, type TaskDraft } from './pages/SavingsPage'
import AnalysisPage from './pages/AnalysisPage'
import MorePage from './pages/MorePage'
import BottomNav from './components/BottomNav'
import type { LabelDraft } from './components/LabelListPage'
import type { EventDraft } from './components/EventSheet'
import { DEFAULT_GENRES, load, normalizeWallet, resetAll, save } from './storage'
import type { Page } from './theme'
import { byDueDate, generateId, todayStr } from './utils'
import { hasSupabase, supabase } from './supabaseClient'
import {
  decideInitialSync, fingerprint, pullCloudState, pushCloudState, saveSyncBackup, saveSyncBase, subscribeCloudState,
  type AppData,
} from './cloudSync'
import SyncConflictModal from './components/SyncConflictModal'
import type { FulfillDraft } from './components/FulfillWishSheet'
import './App.css'

export default function App() {
  const [page, setPage] = useState<Page>('ledger')
  /** 達成済みウィッシュの詳細から「家計簿の記録を見る」で開く記録 */
  const [ledgerFocusId, setLedgerFocusId] = useState<string | null>(null)
  const [taskFocusId, setTaskFocusId] = useState<string | null>(null)
  /** 分析からタスクの詳細を開いている間 true。ページは移らず、詳細シートだけを重ねる */
  const [taskPeek, setTaskPeek] = useState(false)

  // 古い版のデータで欄が欠けていても動くよう、読み込み時にも既定値を入れる
  const [wallets, setWallets] = useState<Wallet[]>(() => load<Parameters<typeof normalizeWallet>[0][]>('wallets', []).map(normalizeWallet))
  const [entries, setEntries] = useState<LedgerEntry[]>(() => load('entries', []))
  const [planItems, setPlanItems] = useState<PlanItem[]>(() => load('planItems', []))
  const [tasks, setTasks] = useState<Task[]>(() => load('tasks', []))
  const [savingsEvents, setSavingsEvents] = useState<SavingsEvent[]>(() => load('savingsEvents', []))
  const [goals, setGoals] = useState<Goal[]>(() => load('goals', []))
  const [genres, setGenres] = useState<Genre[]>(() => load('genres', DEFAULT_GENRES))
  const [tags, setTags] = useState<Tag[]>(() => load('tags', []))
  const [oshiEvents, setOshiEvents] = useState<OshiEvent[]>(() => load('oshiEvents', []))

  useEffect(() => { save('wallets', wallets) }, [wallets])
  useEffect(() => { save('entries', entries) }, [entries])
  useEffect(() => { save('planItems', planItems) }, [planItems])
  useEffect(() => { save('tasks', tasks) }, [tasks])
  useEffect(() => { save('savingsEvents', savingsEvents) }, [savingsEvents])
  useEffect(() => { save('goals', goals) }, [goals])
  useEffect(() => { save('genres', genres) }, [genres])
  useEffect(() => { save('tags', tags) }, [tags])
  useEffect(() => { save('oshiEvents', oshiEvents) }, [oshiEvents])

  // ── クラウド同期（任意ログイン） ─────────
  const [session, setSession] = useState<Session | null>(null)
  // トークン更新のたびに session オブジェクトは作り直されるので、同期の起点はユーザーIDにする
  const userId = session?.user.id
  // 直近でクラウドと一致が取れているデータの指紋。pull/push成功の度に更新し、
  // 変化していないのに書き戻す（＝他端末との無限ping-pong）のを防ぐ
  const lastSyncedRef = useRef<string>('')
  // ログイン直後の突き合わせが済むまでは送受信しない（済む前に送るとクラウドを上書きしてしまう）
  const [syncReady, setSyncReady] = useState(false)
  const [conflict, setConflict] = useState<{ local: AppData; cloud: AppData } | null>(null)
  const [conflictOpen, setConflictOpen] = useState(false)
  // オフラインから復帰したら取り直し／送り直すためのきっかけ
  const [retryTick, setRetryTick] = useState(0)

  const appData: AppData = { wallets, entries, planItems, tasks, savingsEvents, goals, genres, tags, oshiEvents }
  const appDataRef = useRef(appData)
  appDataRef.current = appData

  function markSynced(uid: string, fp: string) {
    lastSyncedRef.current = fp
    saveSyncBase(uid, fp)
  }

  function hydrateFromCloud(cloud: AppData) {
    setWallets(cloud.wallets.map(normalizeWallet))
    setEntries(cloud.entries)
    setPlanItems(cloud.planItems)
    setTasks(cloud.tasks)
    setSavingsEvents(cloud.savingsEvents)
    setGoals(cloud.goals)
    setGenres(cloud.genres)
    setTags(cloud.tags)
    setOshiEvents(cloud.oshiEvents)
  }

  useEffect(() => {
    if (!hasSupabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // ログイン時: この端末とクラウドを突き合わせる。
  // 以前は無条件にクラウドで上書きしていたため、同期できない間にこの端末で入れた分が消えていた
  useEffect(() => {
    setSyncReady(false)
    lastSyncedRef.current = ''
    if (!hasSupabase || !userId) {
      setConflict(null)
      setConflictOpen(false)
      return
    }
    let cancelled = false
    ;(async () => {
      const cloud = await pullCloudState(userId)
      if (cancelled) return
      const local = appDataRef.current
      switch (decideInitialSync(userId, local, cloud)) {
        case 'same':
          markSynced(userId, fingerprint(local))
          break
        case 'pull':
          markSynced(userId, fingerprint(cloud!))
          hydrateFromCloud(cloud!)
          break
        case 'push':
          // lastSyncedRef が空なので、下の送信処理がこの端末のデータを送る
          break
        case 'conflict':
          setConflict({ local, cloud: cloud! })
          setConflictOpen(true)
          return
      }
      setSyncReady(true)
    })().catch(() => { /* オフライン等。復帰時に retryTick で取り直す */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, retryTick])

  // オフラインから戻ったら、突き合わせ前なら取り直し、済んでいれば未送信分を送り直す
  useEffect(() => {
    if (!hasSupabase || !userId) return
    const onOnline = () => { if (!conflict) setRetryTick(t => t + 1) }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [userId, conflict])

  function resolveConflict(keep: 'local' | 'cloud') {
    if (!conflict || !userId) return
    if (keep === 'cloud') {
      saveSyncBackup('local', appDataRef.current)
      markSynced(userId, fingerprint(conflict.cloud))
      hydrateFromCloud(conflict.cloud)
    } else {
      saveSyncBackup('cloud', conflict.cloud)
      // lastSyncedRef は空のままなので、下の送信処理がこの端末のデータを送る
    }
    setConflict(null)
    setConflictOpen(false)
    setSyncReady(true)
  }

  // 他端末での変更をリアルタイムに反映
  useEffect(() => {
    if (!hasSupabase || !userId || !syncReady) return
    return subscribeCloudState(userId, cloud => {
      markSynced(userId, fingerprint(cloud))
      hydrateFromCloud(cloud)
    })
  }, [userId, syncReady])

  // ローカルの変更をクラウドへ反映（デバウンス。前回同期分と同じなら送らない）
  useEffect(() => {
    if (!hasSupabase || !userId || !syncReady) return
    const data = appData
    const fp = fingerprint(data)
    if (fp === lastSyncedRef.current) return
    const timer = setTimeout(() => {
      // 成功したときだけ同期済みにする。失敗分は次の変更・オンライン復帰・次回ログイン時に送り直す
      pushCloudState(userId, data).then(() => markSynced(userId, fp)).catch(() => {})
    }, 800)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, syncReady, retryTick, wallets, entries, planItems, tasks, savingsEvents, goals, genres, tags, oshiEvents])

  async function signInWithEmail(email: string): Promise<string | null> {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    return error ? error.message : null
  }

  // iPhoneのホーム画面アプリはSafariと保存領域が別なので、メールのリンクを開くとSafari側がログインしてしまう。
  // アプリ内でログインできるよう、リンクでログインした端末で設定したパスワードでも受け付ける
  // （無料プランの標準メールではテンプレートを編集できず、コードをメールに載せられないため）
  async function signInWithPassword(email: string, password: string): Promise<string | null> {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? authErrorText(error.message) : null
  }

  async function updatePassword(password: string): Promise<string | null> {
    const { error } = await supabase.auth.updateUser({ password })
    return error ? authErrorText(error.message) : null
  }

  function authErrorText(message: string): string {
    if (message === 'Invalid login credentials') return 'メールアドレスかパスワードが違います'
    if (/should be at least/i.test(message)) return 'パスワードが短すぎます'
    if (/should be different/i.test(message)) return '今と同じパスワードです'
    if (/already been registered/i.test(message)) return 'このメールアドレスはすでに使われています'
    if (/invalid format|unable to validate email/i.test(message)) return 'メールアドレスの形が正しくありません'
    return message
  }

  // 確認メールのリンクを開くと切り替わる（Supabase の「Secure email change」がオンなら、今のアドレスにも確認が届く）
  async function updateEmail(email: string): Promise<string | null> {
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: window.location.origin })
    return error ? authErrorText(error.message) : null
  }

  function signOut() {
    supabase.auth.signOut()
  }

  // 本人のアカウントを消す関数をデータベース側に置いている（supabase/migrations/0003_delete_own_account.sql）。
  // app_state は auth.users から cascade で消える。この端末のデータには触らない
  async function deleteAccount(): Promise<string | null> {
    const { error } = await supabase.rpc('delete_own_account')
    if (error) return error.message
    // ユーザーはもう無いので、サーバーへは問い合わせずこの端末のログイン状態だけ消す
    await supabase.auth.signOut({ scope: 'local' })
    return null
  }

  // ── 家計簿 ─────────────────────────────
  function saveEntry(d: EntryDraft) {
    const signed = d.type === 'expense' ? -Math.abs(d.amount) : Math.abs(d.amount)
    // イベントに入れるのは支出だけ。収入に切り替えたら外す
    const eventId = d.type === 'expense' ? d.eventId : ''
    if (d.id === null) {
      setEntries(prev => [...prev, {
        id: generateId(), walletId: d.walletId, label: d.label, amount: signed,
        date: d.date, genreId: d.genreId, tagIds: d.tagIds, memo: d.memo, transfer: false,
        ...(d.planId ? { planId: d.planId } : {}),
        ...(eventId ? { eventId } : {}),
      }])
      setWallets(prev => prev.map(w => w.id === d.walletId ? { ...w, balance: w.balance + signed } : w))
      return
    }
    const old = entries.find(e => e.id === d.id)
    if (!old) return
    setEntries(prev => prev.map(e => {
      if (e.id !== d.id) return e
      const { eventId: _old, ...rest } = e
      return {
        ...rest, walletId: d.walletId, label: d.label, amount: signed, date: d.date, genreId: d.genreId, tagIds: d.tagIds, memo: d.memo,
        ...(eventId ? { eventId } : {}),
      }
    }))
    setWallets(prev => prev.map(w => {
      let balance = w.balance
      if (w.id === old.walletId) balance -= old.amount
      if (w.id === d.walletId) balance += signed
      return balance === w.balance ? w : { ...w, balance }
    }))
  }

  function removeEntry(id: string) {
    const e = entries.find(x => x.id === id)
    if (!e) return
    setEntries(prev => prev.filter(x => x.id !== id))
    setWallets(prev => prev.map(w => w.id === e.walletId ? { ...w, balance: w.balance - e.amount } : w))
  }

  function saveWallet(d: WalletDraft) {
    if (d.id === null) {
      setWallets(prev => [...prev, {
        id: generateId(), name: d.name, balance: d.balance,
        isCredit: d.isCredit, billingDay: d.billingDay, payFromWalletId: d.payFromWalletId,
        closingDay: d.closingDay, payMonthOffset: d.payMonthOffset, icon: d.icon, color: d.color,
      }])
      return
    }
    setWallets(prev => prev.map(w => w.id === d.id ? {
      ...w, name: d.name, balance: d.balance,
      isCredit: d.isCredit, billingDay: d.billingDay, payFromWalletId: d.payFromWalletId,
      closingDay: d.closingDay, payMonthOffset: d.payMonthOffset, icon: d.icon, color: d.color,
    } : w))
  }

  function removeWallet(id: string) {
    setWallets(prev => prev
      .filter(w => w.id !== id)
      .map(w => w.payFromWalletId === id ? { ...w, payFromWalletId: '' } : w))
    setEntries(prev => prev.filter(e => e.walletId !== id))
    setPlanItems(prev => prev.map(p => p.walletId === id ? { ...p, walletId: '' } : p))
  }

  /** 口座は配列の並びがそのまま表示順（ジャンル・タグと同じ扱い） */
  function applyWalletEdit(orderedIds: string[], removedIds: string[]) {
    setWallets(prev => {
      const kept = prev
        .filter(w => !removedIds.includes(w.id))
        .map(w => removedIds.includes(w.payFromWalletId) ? { ...w, payFromWalletId: '' } : w)
      const byId = new Map(kept.map(w => [w.id, w]))
      const ordered = orderedIds.map(id => byId.get(id)).filter((w): w is Wallet => !!w)
      // 並び順に載っていないものが万一あれば末尾に残す
      const rest = kept.filter(w => !orderedIds.includes(w.id))
      return [...ordered, ...rest]
    })
    if (removedIds.length) {
      setEntries(prev => prev.filter(e => !removedIds.includes(e.walletId)))
      setPlanItems(prev => prev.map(p => removedIds.includes(p.walletId) ? { ...p, walletId: '' } : p))
    }
  }

  /**
   * クレカの清算：請求額（face）ぶんを口座残高に足し戻し、実際に引き落とされた額を引き落とし元の口座から引く。
   * face を省くと未精算の全額。締め日のあるカードは、締め後の利用分を残すため今月の請求額だけを渡す
   */
  function settleCredit(walletId: string, actualAmount: number, face?: number) {
    const w = wallets.find(x => x.id === walletId)
    if (!w || !w.payFromWalletId) return
    const owed = Math.max(0, -w.balance)
    const faceAmount = face === undefined ? owed : Math.min(owed, Math.max(0, face))
    if (faceAmount <= 0) return
    const bankId = w.payFromWalletId
    const today = todayStr()
    const label = `${w.name} 引き落とし`
    setEntries(prev => [...prev,
      { id: generateId(), walletId: bankId, label, amount: -Math.abs(actualAmount), date: today, genreId: '', tagIds: [], memo: '', transfer: true },
      { id: generateId(), walletId: w.id, label, amount: faceAmount, date: today, genreId: '', tagIds: [], memo: '', transfer: true },
    ])
    setWallets(prev => prev.map(x => {
      if (x.id === bankId) return { ...x, balance: x.balance - Math.abs(actualAmount) }
      if (x.id === w.id) return { ...x, balance: x.balance + faceAmount }
      return x
    }))
  }

  // ── 予定（定期支出） ──
  function savePlan(d: PlanDraft) {
    if (d.id === null) {
      const order = planItems.reduce((m, p) => Math.max(m, p.order), -1) + 1
      setPlanItems(prev => [...prev, {
        id: generateId(), name: d.name, category: d.category, estimatedCost: d.estimatedCost,
        frequency: d.frequency, month: d.month, dayOfMonth: d.dayOfMonth, walletId: d.walletId,
        genreId: d.genreId, tagIds: d.tagIds, memo: d.memo, order,
      }])
      return
    }
    setPlanItems(prev => prev.map(p => p.id === d.id ? {
      ...p, name: d.name, category: d.category, estimatedCost: d.estimatedCost,
      frequency: d.frequency, month: d.month, dayOfMonth: d.dayOfMonth, walletId: d.walletId,
      genreId: d.genreId, tagIds: d.tagIds, memo: d.memo,
    } : p))
  }

  function removePlan(id: string) {
    setPlanItems(prev => prev.filter(p => p.id !== id))
  }

  /** 並び替えの「保存」で、並び順の確定と削除をまとめて反映する */
  function applyPlanEdit(orderedIds: string[], removedIds: string[]) {
    setPlanItems(prev => {
      const kept = removedIds.length ? prev.filter(p => !removedIds.includes(p.id)) : prev
      const orderById = new Map(orderedIds.map((id, i) => [id, i]))
      return kept.map(p => orderById.has(p.id) ? { ...p, order: orderById.get(p.id)! } : p)
    })
  }

  // ── 貯金（タスク） ─────────────────────
  function saveTask(d: TaskDraft) {
    const minutes = d.useTimer ? Math.max(1, d.timerMinutes) : 0
    if (d.id === null) {
      const order = tasks.reduce((m, t) => Math.max(m, t.order), -1) + 1
      setTasks(prev => [...prev, {
        id: generateId(), name: d.name, bonusAmount: d.bonusAmount, repeat: d.repeat,
        timerMinutes: minutes, completedDates: [], icon: d.icon, color: d.color, goalId: d.goalId, order,
        createdAt: todayStr(), ...(d.repeat === 'once' && d.dueDate ? { dueDate: d.dueDate } : {}),
      }])
      return
    }
    setTasks(prev => prev.map(t => {
      if (t.id !== d.id) return t
      // 予定日は決めたときだけ持たせる（一度きりのタスクだけ）
      const { dueDate: _old, ...rest } = t
      const duePart = t.repeat === 'once' && d.dueDate ? { dueDate: d.dueDate } : {}
      // 繰り返しかどうかは作るときだけ決める（一度きりに変えると過去の達成で「達成済み」に固まるため）
      return { ...rest, name: d.name, bonusAmount: d.bonusAmount, timerMinutes: minutes, icon: d.icon, color: d.color, goalId: d.goalId, ...duePart }
    }))
  }

  /** タスクと貯めた記録の紐付けを外す。記録は消さない（取り崩し済みの分を消すと貯金額がマイナスになるため） */
  function detachTaskEvents(ids: string[]) {
    setSavingsEvents(prev => prev.map(e => ids.includes(e.taskId) ? { ...e, taskId: '' } : e))
  }

  function removeTask(id: string) {
    setTasks(prev => prev.filter(t => t.id !== id))
    detachTaskEvents([id])
  }

  function applyTaskEdit(orderedIds: string[], removedIds: string[]) {
    setTasks(prev => {
      const kept = removedIds.length ? prev.filter(t => !removedIds.includes(t.id)) : prev
      const orderById = new Map(orderedIds.map((id, i) => [id, i]))
      return kept.map(t => orderById.has(t.id) ? { ...t, order: orderById.get(t.id)! } : t)
    })
    if (removedIds.length) detachTaskEvents(removedIds)
  }

  /** 達成にする。date はデイリーの過去の日をあとから記録するときに渡す（未来の日は受け付けない） */
  function completeTask(id: string, date = todayStr()) {
    const t = tasks.find(x => x.id === id)
    if (!t || date > todayStr()) return
    const already = t.repeat === 'daily' ? t.completedDates.includes(date) : t.completedDates.length > 0
    if (already) return

    setTasks(prev => prev.map(x => x.id === id ? { ...x, completedDates: [...x.completedDates, date] } : x))
    if (t.bonusAmount > 0) {
      setSavingsEvents(prev => [...prev, {
        id: generateId(), date, amount: t.bonusAmount, taskId: t.id, goalId: t.goalId, label: t.name,
      }])
    }
  }

  /**
   * 達成を取り消す。取り消せなかったときは理由を返す。
   * 貯めた分がすでに取り崩されていて、消すと貯金額がマイナスになる場合は取り消さない
   */
  function uncompleteTask(id: string, date = todayStr()): string | null {
    const t = tasks.find(x => x.id === id)
    if (!t) return null
    // 一度きりは達成日がいつであれ取り消す。デイリーは指定した日（既定は今日）の分だけ戻す
    const removedDate = t.repeat === 'daily' ? date : t.completedDates[t.completedDates.length - 1]
    if (removedDate === undefined || !t.completedDates.includes(removedDate)) return null

    const event = savingsEvents.find(e => e.taskId === id && e.date === removedDate)
    if (event) {
      const stat = savingsByGoal.get(event.goalId) ?? { earned: 0, withdrawn: 0 }
      const kept = stat.earned - stat.withdrawn
      if (kept - event.amount < 0) {
        const goal = goals.find(g => g.id === event.goalId)
        const why = goal?.fulfilledAt
          ? `「${goal.name}」の達成で使われている`
          : goal
            ? `「${goal.name}」からすでに取り崩されている`
            : 'すでに取り崩しに使われている'
        return `この完了で貯めた ${event.amount.toLocaleString()}円は、${why}ため取り消せません。`
      }
    }

    setTasks(prev => prev.map(x => x.id === id
      ? { ...x, completedDates: x.completedDates.filter(d => d !== removedDate) }
      : x))

    setSavingsEvents(prev => {
      const idx = prev.findIndex(e => e.taskId === id && e.date === removedDate)
      return idx === -1 ? prev : prev.filter((_, i) => i !== idx)
    })
    return null
  }

  // ── 手動の貯金（給料天引きなど、タスク以外で貯めた分） ──
  /** タスク由来と同じ器に積む。taskId が空なのが手動で入れた印 */
  function addSavings(d: SavingsDraft) {
    setSavingsEvents(prev => [...prev, {
      id: generateId(), date: d.date, amount: d.amount, taskId: '',
      goalId: d.goalId, label: d.label.trim() || '手動で追加',
    }])
  }

  /** 行き先を決めずに貯めた分を、あとから目標へ振り分ける */
  function assignSavings(eventIds: string[], goalId: string) {
    setSavingsEvents(prev => prev.map(e => eventIds.includes(e.id) ? { ...e, goalId } : e))
  }

  // ── 貯金目標 ───────────────────────────
  function saveGoal(d: GoalDraft) {
    // タグは付いているときだけ持たせる（付けたことのないウィッシュのデータは今までと同じ形のまま）
    const tagPart = d.tagIds.length > 0 ? { tagIds: d.tagIds } : {}
    const duePart = d.dueDate ? { dueDate: d.dueDate } : {}
    if (d.id === null) {
      const order = goals.reduce((m, g) => Math.max(m, g.order), -1) + 1
      setGoals(prev => [...prev, {
        id: generateId(), name: d.name, icon: d.icon || '🐷', color: d.color,
        targetAmount: d.targetAmount, order, ...tagPart, ...duePart,
      }])
      return
    }
    const old = goals.find(g => g.id === d.id)
    setGoals(prev => prev.map(g => {
      if (g.id !== d.id) return g
      const { tagIds: _old, dueDate: _oldDue, ...rest } = g
      return { ...rest, name: d.name, icon: d.icon || '🐷', color: d.color, targetAmount: d.targetAmount, ...tagPart, ...duePart }
    }))
    // 叶えたウィッシュなら、家計簿の記録のタグも付け直す（外したタグは外し、足したタグは足す。記録に直接付けたタグは残す）
    if (old?.entryId) {
      const before = old.tagIds ?? []
      setEntries(prev => prev.map(e => {
        if (e.id !== old.entryId) return e
        const kept = e.tagIds.filter(t => !before.includes(t) || d.tagIds.includes(t))
        return { ...e, tagIds: [...kept, ...d.tagIds.filter(t => !kept.includes(t))] }
      }))
    }
  }

  /** 消した目標を参照していた貯金の記録とタスクを、行き先なしに戻す */
  function unassignGoals(ids: string[]) {
    setSavingsEvents(prev => prev.map(e => ids.includes(e.goalId) ? { ...e, goalId: '' } : e))
    setTasks(prev => prev.map(t => ids.includes(t.goalId) ? { ...t, goalId: '' } : t))
  }

  /** 目標を消しても貯めた記録は消さず、行き先なしに戻すだけにする */
  function removeGoals(ids: string[]) {
    setGoals(prev => prev.filter(g => !ids.includes(g.id)))
    unassignGoals(ids)
  }

  function applyGoalEdit(orderedIds: string[], removedIds: string[]) {
    setGoals(prev => {
      const kept = removedIds.length ? prev.filter(g => !removedIds.includes(g.id)) : prev
      const orderById = new Map(orderedIds.map((id, i) => [id, i]))
      return kept.map(g => orderById.has(g.id) ? { ...g, order: orderById.get(g.id)! } : g)
    })
    if (removedIds.length) unassignGoals(removedIds)
  }

  // ── つもり貯金の取り崩し ────────────────
  /** 取り崩しはマイナス額のイベントとして積む（履歴として残す） */
  function withdrawSavings(goalId: string, amount: number, label?: string) {
    const stat = savingsByGoal.get(goalId) ?? { earned: 0, withdrawn: 0 }
    const capped = Math.min(amount, stat.earned - stat.withdrawn)
    if (capped <= 0) return
    setSavingsEvents(prev => [...prev, {
      id: generateId(), date: todayStr(), amount: -capped, taskId: '', goalId, label: label?.trim() || '取り崩し',
    }])
  }

  /**
   * ウィッシュを叶えたとき：選んだ額だけつもり貯金を取り崩して、ウィッシュを「達成済み」にする。
   * 家計簿はレシートやカードの履歴から別に入れるので、ここでは記録しない。
   * ウィッシュは消さずに履歴として残す（取り消しはできない）。
   * 取り崩さなかった残りは、選んだ行き先（既定は行き先なし）へ付け替える
   */
  function fulfillWish(d: FulfillDraft) {
    const goal = goals.find(g => g.id === d.goalId)
    if (!goal || goal.fulfilledAt) return
    const stat = savingsByGoal.get(goal.id) ?? { earned: 0, withdrawn: 0 }
    const kept = stat.earned - stat.withdrawn
    const used = Math.max(0, Math.min(kept, d.withdraw))
    const leftover = kept - used

    const events: SavingsEvent[] = []
    if (used > 0) {
      events.push({ id: generateId(), date: d.date, amount: -used, taskId: '', goalId: goal.id, label: `${goal.name} を達成` })
    }
    if (leftover > 0) {
      const label = `${goal.name} の余り`
      events.push(
        { id: generateId(), date: d.date, amount: -leftover, taskId: '', goalId: goal.id, label, transfer: true },
        { id: generateId(), date: d.date, amount: leftover, taskId: '', goalId: d.leftoverGoalId, label, transfer: true },
      )
    }
    if (events.length) setSavingsEvents(prev => [...prev, ...events])

    // このウィッシュに貯めていたタスクは、選んだ次の貯金先へ付け替える
    setTasks(prev => prev.map(t => t.goalId === goal.id ? { ...t, goalId: d.nextGoalId } : t))
    setGoals(prev => prev.map(g => g.id === goal.id
      ? { ...g, fulfilledAt: d.date, usedSavings: used }
      : g))
  }

  /** 達成済みウィッシュの詳細から、家計簿のその記録を開く */
  function openLedgerEntry(id: string) {
    setLedgerFocusId(id)
    setPage('ledger')
  }

  /** 分析から、貯金タブのそのタスクの詳細を開く */
  function openTaskDetail(id: string) {
    setTaskFocusId(id)
    setTaskPeek(true)
  }

  /** 分析から開いたタスクの詳細を閉じたら、重ねていた貯金画面を外す */
  function handleFocusedTaskClosed() {
    setTaskPeek(false)
  }

  // ── ジャンル / タグ ────────────────────
  /** 保存した項目の id を返す。項目追加の途中でその場作成した時に、作った先を選ぶのに使う */
  function saveGenre(d: LabelDraft): string {
    if (d.id === null) {
      const id = generateId()
      setGenres(prev => [...prev, { id, name: d.name, color: d.color, icon: d.icon || '📦', kind: d.genreKind ?? 'expense' }])
      return id
    }
    setGenres(prev => prev.map(g => g.id === d.id ? { ...g, name: d.name, color: d.color, icon: d.icon || '📦' } : g))
    return d.id
  }

  /** 削除したジャンルを参照している項目は未設定に戻す */
  /** 消したジャンルを参照していた項目を未設定に戻す */
  function unassignGenres(ids: string[]) {
    setEntries(prev => prev.map(e => ids.includes(e.genreId) ? { ...e, genreId: '' } : e))
    setPlanItems(prev => prev.map(p => ids.includes(p.genreId) ? { ...p, genreId: '' } : p))
  }

  function removeGenres(ids: string[]) {
    setGenres(prev => prev.filter(g => !ids.includes(g.id)))
    unassignGenres(ids)
  }

  /** ジャンルとタグは配列の並びがそのまま表示順 */
  function applyGenreEdit(orderedIds: string[], removedIds: string[]) {
    setGenres(prev => {
      const kept = prev.filter(g => !removedIds.includes(g.id))
      const byId = new Map(kept.map(g => [g.id, g]))
      const ordered = orderedIds.map(id => byId.get(id)).filter((g): g is Genre => !!g)
      // 並び順に載っていないものが万一あれば末尾に残す
      const rest = kept.filter(g => !orderedIds.includes(g.id))
      return [...ordered, ...rest]
    })
    if (removedIds.length) unassignGenres(removedIds)
  }

  function saveTag(d: LabelDraft): string {
    // 推しの印は付いているときだけ持たせる（付けたことのないタグのデータは今までと同じ形のまま）
    const oshi = d.oshi ? { oshi: true } : {}
    // アイコンも付けたときだけ持たせる
    const icon = d.icon.trim() ? { icon: d.icon.trim() } : {}
    if (d.id === null) {
      const id = generateId()
      setTags(prev => [...prev, { id, name: d.name, color: d.color, ...oshi, ...icon }])
      return id
    }
    setTags(prev => prev.map(t => {
      if (t.id !== d.id) return t
      const { oshi: _old, icon: _oldIcon, ...rest } = t
      return { ...rest, name: d.name, color: d.color, ...(d.oshi === undefined ? (t.oshi ? { oshi: true } : {}) : oshi), ...icon }
    }))
    return d.id
  }

  /** 削除したタグは各項目のタグ一覧からも外す */
  /** 消したタグを各項目のタグ一覧から外す */
  function unassignTags(ids: string[]) {
    setEntries(prev => prev.map(e => e.tagIds.some(x => ids.includes(x))
      ? { ...e, tagIds: e.tagIds.filter(x => !ids.includes(x)) } : e))
    setPlanItems(prev => prev.map(p => p.tagIds.some(x => ids.includes(x))
      ? { ...p, tagIds: p.tagIds.filter(x => !ids.includes(x)) } : p))
    setOshiEvents(prev => prev.map(ev => ev.tagIds.some(x => ids.includes(x))
      ? { ...ev, tagIds: ev.tagIds.filter(x => !ids.includes(x)) } : ev))
    setGoals(prev => prev.map(g => {
      if (!g.tagIds?.some(x => ids.includes(x))) return g
      const { tagIds, ...rest } = g
      const left = tagIds.filter(x => !ids.includes(x))
      return left.length > 0 ? { ...rest, tagIds: left } : rest
    }))
  }

  // ── イベント（ライブ・ゲーム内イベントなど） ──
  /** 保存したイベントの id を返す。家計簿の入力中にその場で作ったとき、作ったイベントを選ぶのに使う */
  function saveEvent(d: EventDraft): string {
    const body = {
      name: d.name, startDate: d.startDate, endDate: d.endDate || d.startDate,
      place: d.place, tagIds: d.tagIds, memo: d.memo,
    }
    if (d.id === null) {
      const id = generateId()
      setOshiEvents(prev => [...prev, { id, ...body }])
      return id
    }
    setOshiEvents(prev => prev.map(ev => ev.id === d.id ? { ...ev, ...body } : ev))
    return d.id
  }

  /** イベントを消しても記録は消さず、イベントから外すだけにする */
  function removeEvent(id: string) {
    setOshiEvents(prev => prev.filter(ev => ev.id !== id))
    setEntries(prev => prev.map(e => {
      if (e.eventId !== id) return e
      const { eventId: _old, ...rest } = e
      return rest
    }))
  }

  function removeTags(ids: string[]) {
    setTags(prev => prev.filter(t => !ids.includes(t.id)))
    unassignTags(ids)
  }

  function applyTagEdit(orderedIds: string[], removedIds: string[]) {
    setTags(prev => {
      const kept = prev.filter(t => !removedIds.includes(t.id))
      const byId = new Map(kept.map(t => [t.id, t]))
      const ordered = orderedIds.map(id => byId.get(id)).filter((t): t is Tag => !!t)
      const rest = kept.filter(t => !orderedIds.includes(t.id))
      return [...ordered, ...rest]
    })
    if (removedIds.length) unassignTags(removedIds)
  }

  // ── リセット ───────────────────────────
  function handleReset() {
    resetAll()
    setWallets([])
    setEntries([])
    setPlanItems([])
    setTasks([])
    setSavingsEvents([])
    setGoals([])
    setGenres(DEFAULT_GENRES)
    setTags([])
    setOshiEvents([])
    setPage('ledger')
  }

  const totalBalance = wallets.reduce((s, w) => s + w.balance, 0)
  // 貯めた額（プラス）と取り崩した額（マイナス）を分けて持ち、差し引きが取っておく額になる
  // 貯金先どうしの付け替え（transfer）は、貯めた・取り崩したの集計に入れない（差し引きは0なので残高は変わらない）
  const realSavingsEvents = savingsEvents.filter(e => !e.transfer)
  const savingsEarned = realSavingsEvents.reduce((s, e) => s + Math.max(0, e.amount), 0)
  const savingsWithdrawn = realSavingsEvents.reduce((s, e) => s + Math.max(0, -e.amount), 0)

  const savingsByGoal = new Map<string, { earned: number; withdrawn: number }>()
  savingsEvents.forEach(e => {
    const cur = savingsByGoal.get(e.goalId) ?? { earned: 0, withdrawn: 0 }
    if (e.amount > 0) cur.earned += e.amount
    else cur.withdrawn += -e.amount
    savingsByGoal.set(e.goalId, cur)
  })

  function rowOf(id: string, name: string, icon: string, color: string, targetAmount: number, tagIds: string[] = [], dueDate = ''): GoalRow {
    const s = savingsByGoal.get(id) ?? { earned: 0, withdrawn: 0 }
    return { id, name, icon, color, targetAmount, tagIds, dueDate, earned: s.earned, withdrawn: s.withdrawn, kept: s.earned - s.withdrawn }
  }

  const unassigned = savingsByGoal.get('')
  // 予定日が未定のウィッシュを並び順で先に、予定日のあるものをその下に日付が近い順で（ウィッシュ一覧・計算画面で同じ順にする）
  const goalRows: GoalRow[] = [
    ...goals.filter(g => !g.fulfilledAt)
      .sort((a, b) => (a.dueDate ? 1 : 0) - (b.dueDate ? 1 : 0) || byDueDate(a, b) || a.order - b.order)
      .map(g => rowOf(g.id, g.name, g.icon, g.color, g.targetAmount, g.tagIds, g.dueDate)),
    // 行き先を決めていない貯金は、残っている時だけ末尾に出す。
    // 記録があっても0円なら出さない（ウィッシュを達成・削除すると、その記録は行き先なしに移るため）
    ...(unassigned && unassigned.earned - unassigned.withdrawn > 0
      ? [rowOf('', '行き先なし', '🐷', '#94a3b8', 0)]
      : []),
  ]

  // 達成済みウィッシュ（新しい順）。使った額は家計簿の記録を直していればその額を出す。
  // 家計簿に記録せずに叶えたもの（今の達成のしかた）は、取り崩した額を使った額とする
  const fulfilledWishes: FulfilledWish[] = goals
    .filter((g): g is Goal & { fulfilledAt: string } => !!g.fulfilledAt)
    .map(g => {
      const entry = g.entryId ? entries.find(e => e.id === g.entryId) : undefined
      return {
        id: g.id, name: g.name, icon: g.icon, color: g.color, targetAmount: g.targetAmount,
        tagIds: g.tagIds ?? [],
        dueDate: g.dueDate ?? '',
        fulfilledAt: g.fulfilledAt,
        spentAmount: entry ? Math.abs(entry.amount) : (g.spentAmount ?? g.usedSavings ?? 0),
        usedSavings: g.usedSavings ?? 0,
        entryId: g.entryId ?? '',
        entryExists: !!entry,
      }
    })
    .sort((a, b) => b.fulfilledAt.localeCompare(a.fulfilledAt))

  const savingsPage = (
      <SavingsPage
        tasks={tasks}
        savingsEvents={savingsEvents}
        goalRows={goalRows}
        savingsEarned={savingsEarned}
        savingsWithdrawn={savingsWithdrawn}
        totalBalance={totalBalance}
        onSaveTask={saveTask}
        onRemoveTask={removeTask}
        onApplyTaskEdit={applyTaskEdit}
        onCompleteTask={completeTask}
        onUncompleteTask={uncompleteTask}
        onSaveGoal={saveGoal}
        tags={tags}
        onSaveTag={saveTag}
        onRemoveGoals={removeGoals}
        onApplyGoalEdit={applyGoalEdit}
        onAddSavings={addSavings}
        onAssignSavings={assignSavings}
        onWithdrawSavings={withdrawSavings}
        onFulfillWish={fulfillWish}
        fulfilledWishes={fulfilledWishes}
        onOpenLedgerEntry={openLedgerEntry}
        focusTaskId={taskFocusId}
        onFocusHandled={() => setTaskFocusId(null)}
        onFocusedTaskClosed={handleFocusedTaskClosed}
      />
  )

  return (
    <div className="app-shell">
      <div className="page-content">
        {page === 'ledger' && (
          <LedgerPage
            wallets={wallets}
            entries={entries}
            planItems={planItems}
            genres={genres}
            tags={tags}
            oshiEvents={oshiEvents}
            totalBalance={totalBalance}
            onSaveEntry={saveEntry}
            onSaveEvent={saveEvent}
            onRemoveEntry={removeEntry}
            onSaveWallet={saveWallet}
            onRemoveWallet={removeWallet}
            onSettleCredit={settleCredit}
            onSaveGenre={saveGenre}
            onSaveTag={saveTag}
            onApplyWalletEdit={applyWalletEdit}
            focusEntryId={ledgerFocusId}
            onFocusHandled={() => setLedgerFocusId(null)}
          />
        )}
        {page === 'savings' && savingsPage}
        {page === 'plans' && (
          <PlansPage
            planItems={planItems}
            wallets={wallets}
            genres={genres}
            totalBalance={totalBalance}
            goalRows={goalRows}
            onWithdrawSavings={withdrawSavings}
          />
        )}
        {page === 'analysis' && (
          <AnalysisPage
            entries={entries}
            genres={genres}
            tags={tags}
            tasks={tasks}
            goals={goals}
            savingsEvents={realSavingsEvents}
            oshiEvents={oshiEvents}
            onOpenTask={openTaskDetail}
            onSaveEvent={saveEvent}
            onRemoveEvent={removeEvent}
            onSaveTag={saveTag}
          />
        )}
        {/*
          分析からタスクの詳細を開いたときは、ページは分析のまま、貯金画面を見えない状態で重ねて詳細シートだけを出す
          （ページごと切り替えると、詳細の後ろで画面が入れ替わって見えるため）
        */}
        {taskPeek && page !== 'savings' && <div className="page-peek">{savingsPage}</div>}
        {page === 'more' && (
          <MorePage
            genres={genres}
            tags={tags}
            planItems={planItems}
            wallets={wallets}
            onSavePlan={savePlan}
            onRemovePlan={removePlan}
            onApplyPlanEdit={applyPlanEdit}
            onSaveGenre={saveGenre}
            onRemoveGenres={removeGenres}
            onApplyGenreEdit={applyGenreEdit}
            onSaveTag={saveTag}
            onRemoveTags={removeTags}
            onApplyTagEdit={applyTagEdit}
            oshiEvents={oshiEvents}
            entries={entries}
            onSaveEvent={saveEvent}
            onRemoveEvent={removeEvent}
            onReset={handleReset}
            hasSupabase={hasSupabase}
            session={session}
            onSignIn={signInWithEmail}
            onPasswordSignIn={signInWithPassword}
            onChangeEmail={updateEmail}
            onSetPassword={updatePassword}
            onSignOut={signOut}
            onDeleteAccount={deleteAccount}
            syncPending={!!conflict}
            onOpenSyncConflict={() => setConflictOpen(true)}
          />
        )}
      </div>
      <BottomNav page={page} onChange={setPage} />
      {conflict && conflictOpen && (
        <SyncConflictModal
          local={appData}
          cloud={conflict.cloud}
          onKeepLocal={() => resolveConflict('local')}
          onKeepCloud={() => resolveConflict('cloud')}
          onLater={() => setConflictOpen(false)}
        />
      )}
    </div>
  )
}
