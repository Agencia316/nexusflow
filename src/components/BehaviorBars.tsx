import { FACTORS, FACTOR_INFO, type Factor } from '@/lib/behavior-profile'

/** Barras dos quatro fatores do perfil comportamental (0 a 100, 50 = neutro). */
export default function BehaviorBars({ scores, compact = false }: { scores: Record<Factor, number>; compact?: boolean }) {
  return (
    <div className={compact ? 'space-y-1' : 'space-y-2.5'}>
      {FACTORS.map(f => (
        <div key={f} className="flex items-center gap-2">
          <span className={`w-4 text-xs font-bold ${FACTOR_INFO[f].text}`}>{f}</span>
          {!compact && <span className="w-24 text-xs text-slate-400 truncate">{FACTOR_INFO[f].name}</span>}
          <div className="relative flex-1 h-2 bg-slate-800 rounded-full overflow-hidden" role="img" aria-label={`${FACTOR_INFO[f].name}: ${scores[f]} de 100`}>
            <div className={`h-full ${FACTOR_INFO[f].bar}`} style={{ width: `${scores[f]}%` }}/>
            {/* Marca do ponto neutro. */}
            <span className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-600"/>
          </div>
          <span className="w-7 text-right text-xs text-slate-300 tabular-nums">{scores[f]}</span>
        </div>
      ))}
    </div>
  )
}
