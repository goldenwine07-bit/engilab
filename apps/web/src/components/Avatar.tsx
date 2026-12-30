import { useState } from 'react'
import { initials } from '@engilab/shared'

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl'
type AvatarTone = 'emerald' | 'slate'
type AvatarRounded = 'full' | 'xl' | '2xl'

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-24 w-24 text-2xl',
}

const TONE_CLASSES: Record<AvatarTone, string> = {
  emerald: 'bg-emerald-100 text-emerald-700',
  slate: 'bg-slate-100 text-slate-600',
}

const ROUNDED_CLASSES: Record<AvatarRounded, string> = {
  full: 'rounded-full',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
}

/** Foto de perfil circular/arredondada com fallback para as iniciais do nome. */
export function Avatar({
  name,
  src,
  size = 'sm',
  tone = 'emerald',
  rounded = 'full',
  className = '',
}: {
  name: string
  src?: string | null
  size?: AvatarSize
  tone?: AvatarTone
  rounded?: AvatarRounded
  className?: string
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={`Foto de perfil de ${name}`}
        onError={() => setFailedSrc(src)}
        className={`${SIZE_CLASSES[size]} ${ROUNDED_CLASSES[rounded]} shrink-0 object-cover ring-1 ring-slate-200 ${className}`}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} ${ROUNDED_CLASSES[rounded]} flex shrink-0 items-center justify-center font-bold ${TONE_CLASSES[tone]} ${className}`}
    >
      {initials(name || 'Utilizador')}
    </span>
  )
}

export default Avatar
