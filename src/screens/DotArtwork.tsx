import { useState } from 'react'
import type { DotId } from '../services/types'

type Props = { dot: DotId; label: string; fallback: string; className?: string }
const ART: Record<DotId, string> = {
  jarvis: '/dots/jarvis.svg', code: '/dots/code.svg', research: '/dots/research.svg', business: '/dots/business.svg',
  security: '/dots/security.svg', computer: '/dots/computer.svg', personal: '/dots/personal.svg',
}

export function DotArtwork({ dot, label, fallback, className = '' }: Props) {
  const [missing, setMissing] = useState(false)
  return <span className={`dot-artwork ${className}`} role="img" aria-label={`${label} holographic artwork`}>
    {!missing && <img src={ART[dot]} alt="" loading="eager" onError={() => setMissing(true)} />}
    {missing && <span className="dot-artwork-fallback" aria-hidden="true"><span/><b>{fallback}</b></span>}
  </span>
}
