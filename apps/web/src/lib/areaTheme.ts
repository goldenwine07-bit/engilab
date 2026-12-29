import type { AreaId } from '@engilab/shared'

export interface AreaTheme {
  badge: string
  dot: string
  iconWrap: string
  soft: string
  border: string
  text: string
  gradient: string
  button: string
  bar: string
}

export const AREA_THEME: Record<AreaId, AreaTheme> = {
  electronica: {
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    dot: 'bg-emerald-500',
    iconWrap: 'bg-emerald-100 text-emerald-700',
    soft: 'bg-emerald-50',
    border: 'border-emerald-200',
    text: 'text-emerald-700',
    gradient: 'from-emerald-500 to-teal-600',
    button: 'bg-emerald-600 hover:bg-emerald-700',
    bar: 'bg-emerald-500',
  },
  informatica: {
    badge: 'bg-blue-50 text-blue-700 ring-blue-600/20',
    dot: 'bg-blue-500',
    iconWrap: 'bg-blue-100 text-blue-700',
    soft: 'bg-blue-50',
    border: 'border-blue-200',
    text: 'text-blue-700',
    gradient: 'from-blue-500 to-indigo-600',
    button: 'bg-blue-600 hover:bg-blue-700',
    bar: 'bg-blue-500',
  },
  mecanica: {
    badge: 'bg-orange-50 text-orange-700 ring-orange-600/20',
    dot: 'bg-orange-500',
    iconWrap: 'bg-orange-100 text-orange-700',
    soft: 'bg-orange-50',
    border: 'border-orange-200',
    text: 'text-orange-700',
    gradient: 'from-orange-500 to-amber-600',
    button: 'bg-orange-600 hover:bg-orange-700',
    bar: 'bg-orange-500',
  },
}

export const AREA_TONE: Record<AreaId, 'emerald' | 'blue' | 'orange'> = {
  electronica: 'emerald',
  informatica: 'blue',
  mecanica: 'orange',
}

export function areaTheme(area: string | null | undefined): AreaTheme {
  if (area === 'electronica' || area === 'informatica' || area === 'mecanica') return AREA_THEME[area]
  return {
    badge: 'bg-slate-100 text-slate-600 ring-slate-500/20',
    dot: 'bg-slate-400',
    iconWrap: 'bg-slate-100 text-slate-600',
    soft: 'bg-slate-50',
    border: 'border-slate-200',
    text: 'text-slate-600',
    gradient: 'from-slate-500 to-slate-700',
    button: 'bg-slate-700 hover:bg-slate-800',
    bar: 'bg-slate-400',
  }
}
