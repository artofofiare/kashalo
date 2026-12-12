import iconUrl from '../assets/brand/icon.svg'
import logoUrl from '../assets/brand/logo.svg'
import logoWhiteUrl from '../assets/brand/logo-white.svg'

/** The Kashalo mark on its own. */
export function BrandIcon({ size = 24, className = '' }: { size?: number; className?: string }) {
  return <img src={iconUrl} alt="" width={size} height={Math.round(size * (486.11 / 503.61))} className={`brand-icon ${className}`} draggable={false} />
}

/** The full Kashalo logo: dark wordmark on light themes, white on dark. */
export function BrandLogo({ height = 24, className = '' }: { height?: number; className?: string }) {
  const width = Math.round(height * (652.13 / 146.76))
  return (
    <span className={`brand-logo ${className}`} style={{ height, width }} role="img" aria-label="Kashalo">
      <img src={logoUrl} alt="" width={width} height={height} className="brand-logo-light" draggable={false} />
      <img src={logoWhiteUrl} alt="" width={width} height={height} className="brand-logo-dark" draggable={false} />
    </span>
  )
}
