import { ICONS, PALETTE } from '../palette'
import { ACCENT_SOFT } from '../theme'

/**
 * 色の選択。value が '' のときはテーマの薄茶（未設定の項目の見た目）として扱う。
 * allowDefault を渡すと先頭に薄茶の見本が出て、押すと '' （未設定）に戻せる
 */
export function ColorSwatches({ value: rawValue, onChange, allowDefault }: {
  value: string | undefined
  onChange: (color: string) => void
  allowDefault?: boolean
}) {
  // 古いデータで色の欄が無くても落ちないよう、未設定として扱う
  const value = rawValue ?? ''
  return (
    <>
      <div className="swatch-grid">
        {allowDefault && (
          <button
            className={`color-swatch${value === '' ? ' on' : ''}`}
            style={{ background: ACCENT_SOFT }}
            onClick={() => onChange('')}
            aria-label="既定の色"
          />
        )}
        {PALETTE.map(c => (
          <button
            key={c}
            className={`color-swatch${value.toLowerCase() === c ? ' on' : ''}`}
            style={{ background: c }}
            onClick={() => onChange(c)}
            aria-label={c}
          />
        ))}
      </div>
      <input
        type="color"
        value={value || ACCENT_SOFT}
        onChange={e => onChange(e.target.value)}
        style={{ marginTop: '0.5rem', height: '40px', padding: '0.2rem' }}
      />
    </>
  )
}

export function IconSwatches({ value, onChange, accent }: {
  value: string
  onChange: (icon: string) => void
  accent: string
}) {
  return (
    <>
      <div className="swatch-grid">
        {ICONS.map(ic => (
          <button
            key={ic}
            className={`icon-swatch${value === ic ? ' on' : ''}`}
            style={value === ic ? { borderColor: accent } : undefined}
            onClick={() => onChange(ic)}
          >
            {ic}
          </button>
        ))}
      </div>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="好きな絵文字を直接入力"
        style={{ marginTop: '0.5rem' }}
      />
    </>
  )
}
