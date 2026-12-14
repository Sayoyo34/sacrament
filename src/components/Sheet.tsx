import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  /** アニメーションが終わってから呼ばれる */
  onClose: () => void
  /** .modal / .detail-sheet など、シート本体に付けるクラス */
  sheetClassName: string
  overlayClassName?: string
  showHandle?: boolean
  /** この中から始まったドラッグはスワイプで閉じない（独自スクロールを持つ領域など） */
  dragExcludeSelector?: string
  children: ReactNode | ((requestClose: () => void) => ReactNode)
}

const DRAG_CLOSE = 80 // px 引き下げたら閉じる
const FLICK_VELOCITY = 0.5 // px/ms。短い距離でも素早く引けば閉じる

function shouldSkipDrag(target: EventTarget | null, excludeSelector?: string) {
  if (!(target instanceof Element)) return false
  if (target.closest('input, select, textarea, button, a, label')) return true
  return !!excludeSelector && !!target.closest(excludeSelector)
}

/** 触れた場所からシートまでの間に、上へスクロールしてある領域があるか（詳細シートの本文など、シートの中の別のスクロール） */
function isScrolledFromTop(target: EventTarget | null, sheet: Element) {
  let el = target instanceof Element ? target : null
  while (el) {
    if (el.scrollTop > 0) return true
    if (el === sheet) return false
    el = el.parentElement
  }
  return false
}

/** 下から出てくるシート共通の土台。開閉アニメーションと下スワイプ／フリックでの閉じ操作を持つ */
export default function Sheet({
  onClose, sheetClassName, overlayClassName, showHandle = true, dragExcludeSelector, children,
}: Props) {
  const [shown, setShown] = useState(false)
  const [dragY, setDragY] = useState<number | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const pulling = useRef(false)   // 下へ引いてシートを動かしている途中か
  const startY = useRef(0)
  const startTime = useRef(0)
  const closed = useRef(false)
  const closing = useRef(false)   // 閉じる操作があったか。開く途中の shown=false と区別する
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [])

  function finish() {
    if (closed.current) return
    closed.current = true
    closeRef.current()
  }

  function requestClose() {
    if (closed.current) return
    closing.current = true
    // まだ開き切っていなければアニメーションを待たずに閉じる
    if (!shown) { finish(); return }
    setDragY(null)
    setShown(false)
  }

  // transitionend が来ないまま取り残されないよう、時間切れでも必ず閉じる。
  // 開く途中（描画が遅く shown がまだ false の間）に時間切れで閉じてしまわないよう、閉じる操作の後だけ数える
  useEffect(() => {
    if (shown || !closing.current) return
    const id = setTimeout(finish, 320)
    return () => clearTimeout(id)
  }, [shown])

  function onTouchStart(e: ReactTouchEvent) {
    if (shouldSkipDrag(e.target, dragExcludeSelector)) return
    // シートや中の本文をスクロールしている途中なら、下へ引く操作はスクロールに任せて閉じない。
    // 一番上まで戻した状態でさらに下へ引いたときだけ閉じる
    if (isScrolledFromTop(e.target, e.currentTarget)) return
    dragging.current = true
    pulling.current = false
    startY.current = e.touches[0].clientY
    startTime.current = e.timeStamp
  }

  function onTouchMove(e: ReactTouchEvent) {
    if (!dragging.current) return
    const dy = e.touches[0].clientY - startY.current
    // 先に上へ動かしたら中身のスクロールなので、同じ指のまま下へ戻しても閉じない
    if (!pulling.current && dy < -4) { dragging.current = false; setDragY(null); return }
    if (dy > 0) { pulling.current = true; setDragY(dy) }
  }

  // シートを引いている間は中身のスクロール（iPhoneの引っぱりの揺れ）を止める。
  // React のタッチ操作は preventDefault できないので、ここだけ直接つなぐ
  useEffect(() => {
    const el = sheetRef.current
    if (!el) return
    const onMove = (e: TouchEvent) => { if (dragging.current && pulling.current && e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', onMove, { passive: false })
    return () => el.removeEventListener('touchmove', onMove)
  }, [])

  function onTouchEnd(e: ReactTouchEvent) {
    if (!dragging.current) return
    dragging.current = false
    pulling.current = false
    const dy = dragY ?? 0
    const elapsed = e.timeStamp - startTime.current
    const velocity = elapsed > 0 ? dy / elapsed : 0
    if (dy > DRAG_CLOSE || (dy > 24 && velocity > FLICK_VELOCITY)) requestClose()
    else setDragY(null)
  }

  const style: CSSProperties | undefined = dragY != null
    ? { transform: `translateY(${dragY}px)`, transition: 'none' }
    : undefined

  // 画面の一番外側（body 直下）に出す。下位ページの中に置くと、iPhone ではシートと暗い背景が下位ページの枠や
  // スクロールに巻き込まれ、上端やナビが暗くならなかったり、シートの中をなぞると後ろの画面がスクロールしたりする
  return createPortal(
    <div
      className={`modal-overlay${overlayClassName ? ` ${overlayClassName}` : ''}${shown ? ' shown' : ''}`}
      onClick={requestClose}
      // ポータルでも React のイベントは元の親へ伝わるので、後ろの画面の横スワイプ（戻る・タブ切り替え）に渡さない
      onTouchStart={e => e.stopPropagation()}
      onTouchMove={e => e.stopPropagation()}
      onTouchEnd={e => e.stopPropagation()}
    >
      <div
        ref={sheetRef}
        className={`${sheetClassName}${shown ? ' shown' : ''}`}
        style={style}
        onClick={e => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTransitionEnd={e => { if (e.target === e.currentTarget && !shown && closing.current) finish() }}
      >
        {showHandle && <div className="modal-handle" />}
        {typeof children === 'function' ? children(requestClose) : children}
      </div>
    </div>,
    document.body,
  )
}
