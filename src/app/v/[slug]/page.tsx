'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { loadYouTubeApi } from '@/lib/youtube'
import { FACTOR_INFO, profileLabel, BEHAVIOR_DISCLAIMER, type BehaviorResult } from '@/lib/behavior-profile'
import BehaviorBars from '@/components/BehaviorBars'
import {
  PlayCircle, Pause, Play, RotateCcw, Loader2, AlertCircle, CheckCircle2,
  Lock, ChevronLeft, LogOut, ClipboardCheck, XCircle, Hash, KeyRound, Sparkles, ChevronRight,
} from 'lucide-react'

/**
 * Link único da empresa para o treinamento em vídeo: /v/<slug-da-empresa>.
 * O colaborador entra com matrícula + PIN (não é usuário do app). Toda regra
 * que vale nota fica no servidor (/api/video/learner); esta tela só reproduz
 * o vídeo com as travas e reporta os trechos tocados.
 */

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

type VideoItem = {
  id: string; title: string; description: string; durationSeconds: number; passScore: number
  pct: number; attempts: number; bestScore: number | null
  status: 'nao_iniciou' | 'assistindo' | 'aguardando_prova' | 'reprovado' | 'aprovado'
}
type VideoDetail = {
  id: string; title: string; description: string; youtubeId: string
  durationSeconds: number; passScore: number; minWatchPct: number
}
type Progress = { pct: number; maxPosition: number; approved: boolean; attempts: number; bestScore: number | null; canQuiz: boolean }
type Question = { id: string; question: string; options: string[] }
type Result = { score: number; passed: boolean; correct: number; total: number; passScore: number; attempt: number }
type View = 'login' | 'list' | 'video' | 'quiz' | 'result' | 'behavior' | 'behaviorResult'
type BehaviorState = { enabled: boolean; canTake: boolean; result: BehaviorResult | null }
type BehaviorAnswer = { most?: number; least?: number }

const STATUS: Record<VideoItem['status'], { label: string; cls: string }> = {
  nao_iniciou:      { label: 'Não iniciado',     cls: 'bg-slate-800 text-slate-400' },
  assistindo:       { label: 'Assistindo',       cls: 'bg-blue-500/15 text-blue-300' },
  aguardando_prova: { label: 'Prova liberada',   cls: 'bg-amber-500/15 text-amber-300' },
  reprovado:        { label: 'Assistir de novo', cls: 'bg-red-500/15 text-red-300' },
  aprovado:         { label: 'Aprovado',         cls: 'bg-green-500/15 text-green-300' },
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function LearnerPage() {
  const { slug } = useParams<{ slug: string }>()
  const tokenKey = `nfv_token_${slug}`

  const [view, setView] = useState<View>('login')
  const [firmName, setFirmName] = useState('')
  const [firmMissing, setFirmMissing] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [booting, setBooting] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [matricula, setMatricula] = useState('')
  const [pin, setPin] = useState('')

  const [videos, setVideos] = useState<VideoItem[]>([])
  const [video, setVideo] = useState<VideoDetail | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [attemptId, setAttemptId] = useState('')
  const [questions, setQuestions] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [result, setResult] = useState<Result | null>(null)

  const [behavior, setBehavior] = useState<BehaviorState | null>(null)
  const [bAssessmentId, setBAssessmentId] = useState('')
  const [bGroups, setBGroups] = useState<{ words: string[] }[]>([])
  const [bAnswers, setBAnswers] = useState<BehaviorAnswer[]>([])
  const [bIndex, setBIndex] = useState(0)

  const logout = useCallback(() => {
    localStorage.removeItem(tokenKey)
    localStorage.removeItem(`${tokenKey}_name`)
    setFirstName(''); setVideo(null); setView('login')
  }, [tokenKey])

  /** Chamada autenticada do colaborador. Sessão vencida devolve para o login. */
  const api = useCallback(async (action: string, payload: Record<string, unknown> = {}) => {
    const token = localStorage.getItem(tokenKey)
    const res = await fetch('/api/video/learner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action, ...payload }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.status === 401 && action !== 'login') { logout(); throw new Error(data.error || 'Sessão expirada.') }
    if (!res.ok) throw new Error(data.error || 'Algo deu errado. Tente novamente.')
    return data
  }, [tokenKey, logout])

  const loadList = useCallback(async () => {
    const data = await api('list')
    setVideos(data.videos)
    setBehavior(data.behavior || null)
    setView('list')
  }, [api])

  // Nome da empresa (leitura pública) e retomada da sessão salva.
  useEffect(() => {
    if (!slug) return
    let cancelled = false
    async function boot() {
      const { data } = await supabase.from('nf_firms').select('name').eq('slug', slug).maybeSingle()
      if (cancelled) return
      if (!data) { setFirmMissing(true); setBooting(false); return }
      setFirmName(data.name)
      if (localStorage.getItem(tokenKey)) {
        setFirstName(localStorage.getItem(`${tokenKey}_name`) || '')
        try { await loadList() } catch { /* token vencido: fica no login */ }
      }
      if (!cancelled) setBooting(false)
    }
    boot()
    return () => { cancelled = true }
  }, [slug, tokenKey, loadList])

  async function handleLogin() {
    if (!matricula.trim() || pin.length !== 4) { setError('Informe a matrícula e o PIN de 4 dígitos.'); return }
    setBusy(true); setError('')
    try {
      const data = await api('login', { slug, matricula: matricula.trim(), pin })
      localStorage.setItem(tokenKey, data.token)
      localStorage.setItem(`${tokenKey}_name`, data.firstName)
      setFirstName(data.firstName); setFirmName(data.firmName); setPin('')
      await loadList()
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  async function openVideo(id: string) {
    setBusy(true); setError('')
    try {
      const data = await api('open', { videoId: id })
      setVideo(data.video); setProgress(data.progress); setView('video')
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  async function startQuiz() {
    if (!video) return
    setBusy(true); setError('')
    try {
      const data = await api('quizStart', { videoId: video.id })
      setAttemptId(data.attemptId); setQuestions(data.questions); setAnswers({}); setView('quiz')
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  async function submitQuiz() {
    if (!video) return
    setBusy(true); setError('')
    try {
      const data = await api('quizSubmit', { videoId: video.id, attemptId, answers })
      setResult(data); setView('result')
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  async function startBehavior() {
    setBusy(true); setError('')
    try {
      const data = await api('behaviorStart')
      setBAssessmentId(data.assessmentId); setBGroups(data.groups)
      setBAnswers(data.groups.map(() => ({}))); setBIndex(0); setView('behavior')
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  /** Marca "mais" ou "menos" numa palavra; a mesma palavra não pode ser as duas. */
  function pickBehavior(kind: 'most' | 'least', wordIndex: number) {
    setBAnswers(prev => prev.map((a, i) => {
      if (i !== bIndex) return a
      const other = kind === 'most' ? 'least' : 'most'
      return { ...a, [kind]: wordIndex, [other]: a[other] === wordIndex ? undefined : a[other] }
    }))
  }

  async function submitBehavior() {
    setBusy(true); setError('')
    try {
      const data = await api('behaviorSubmit', { assessmentId: bAssessmentId, answers: bAnswers })
      setBehavior({ enabled: true, canTake: false, result: data.result }); setView('behaviorResult')
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  async function backToList() {
    setError(''); setVideo(null)
    try { await loadList() } catch (e: any) { setError(e.message) }
  }

  if (booting) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-amber-400"/>
    </div>
  )

  if (firmMissing) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center px-6">
      <p className="text-sm text-slate-400 text-center">Link de treinamento não encontrado. Confira o endereço com seu gestor.</p>
    </div>
  )

  const errorBox = error && (
    <div className="flex items-start gap-2 text-red-400 text-sm bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2.5">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5"/> <span>{error}</span>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-900">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500 flex items-center justify-center shrink-0">
            <PlayCircle className="w-5 h-5 text-onaccent"/>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{firmName}</p>
            <p className="text-[11px] text-slate-500">Treinamentos em vídeo</p>
          </div>
          {view !== 'login' && (
            <button onClick={logout} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition">
              <LogOut className="w-3.5 h-3.5"/> Sair
            </button>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {/* ── Entrada ── */}
        {view === 'login' && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div>
              <h1 className="text-lg font-bold">Entrar no treinamento</h1>
              <p className="text-sm text-slate-400 mt-1">Use a matrícula e o PIN que você recebeu do seu gestor.</p>
            </div>
            <div className="relative">
              <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500"/>
              <input value={matricula} onChange={e => setMatricula(e.target.value.replace(/\D/g, '').slice(0, 9))}
                inputMode="numeric" autoComplete="username" placeholder="Matrícula" aria-label="Matrícula"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-10 pr-4 py-3 text-base text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-500 transition"/>
            </div>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500"/>
              <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                onKeyDown={e => { if (e.key === 'Enter') handleLogin() }}
                type="password" inputMode="numeric" autoComplete="current-password" placeholder="PIN de 4 dígitos" aria-label="PIN de 4 dígitos"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-10 pr-4 py-3 text-base text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-500 transition tracking-widest"/>
            </div>
            {errorBox}
            <button onClick={handleLogin} disabled={busy}
              className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-onaccent font-semibold py-3 rounded-xl transition">
              {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : 'Entrar'}
            </button>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Seu progresso nos vídeos e suas notas ficam registrados e são vistos pelo gestor da empresa.
            </p>
          </div>
        )}

        {/* ── Lista de treinamentos ── */}
        {view === 'list' && (
          <>
            <div>
              <h1 className="text-lg font-bold">Olá, {firstName}</h1>
              <p className="text-sm text-slate-400 mt-0.5">Assista a cada vídeo até o fim e faça a prova.</p>
            </div>
            {errorBox}
            {videos.length === 0 && (
              <p className="text-sm text-slate-500 bg-slate-900 border border-slate-800 rounded-xl p-5 text-center">
                Nenhum treinamento disponível no momento.
              </p>
            )}
            {videos.map(v => (
              <button key={v.id} onClick={() => openVideo(v.id)} disabled={busy}
                className="w-full text-left bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 transition disabled:opacity-60">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold text-sm">{v.title}</p>
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS[v.status].cls}`}>{STATUS[v.status].label}</span>
                </div>
                {v.description && <p className="text-xs text-slate-400 mt-1">{v.description}</p>}
                <div className="mt-3 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className={`h-full ${v.status === 'aprovado' ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${v.status === 'aprovado' ? 100 : v.pct}%` }}/>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  {clock(v.durationSeconds)} min · nota mínima {v.passScore}%
                  {v.status !== 'aprovado' && ` · ${v.pct}% assistido`}
                  {v.bestScore !== null && ` · melhor nota ${v.bestScore}%`}
                </p>
              </button>
            ))}

            {behavior?.enabled && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-amber-400 shrink-0 mt-0.5"/>
                  <div className="flex-1">
                    <p className="font-semibold text-sm">Perfil comportamental</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {behavior.result && !behavior.canTake
                        ? `Seu perfil: ${profileLabel(behavior.result)} — ${FACTOR_INFO[behavior.result.primary].name}`
                        : '24 grupos de palavras, cerca de 10 minutos. Não existe resposta certa ou errada. Seu gestor vê o resultado.'}
                    </p>
                  </div>
                </div>
                {behavior.canTake ? (
                  <button onClick={startBehavior} disabled={busy}
                    className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-onaccent font-semibold py-2.5 rounded-xl transition text-sm">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : behavior.result ? 'Refazer a avaliação' : 'Responder agora'}
                  </button>
                ) : behavior.result && (
                  <button onClick={() => setView('behaviorResult')}
                    className="w-full flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-700 text-sm py-2.5 rounded-xl transition">
                    Ver meu resultado <ChevronRight className="w-4 h-4"/>
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {/* ── Perfil comportamental: questionário ── */}
        {view === 'behavior' && bGroups[bIndex] && (() => {
          const group = bGroups[bIndex]
          const answer = bAnswers[bIndex] || {}
          const complete = answer.most !== undefined && answer.least !== undefined
          const last = bIndex === bGroups.length - 1
          return (
            <>
              <div>
                <div className="flex items-center justify-between">
                  <h1 className="text-lg font-bold">Perfil comportamental</h1>
                  <span className="text-xs text-slate-400 tabular-nums">Grupo {bIndex + 1} de {bGroups.length}</span>
                </div>
                <div className="mt-2 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-500 transition-all" style={{ width: `${(bIndex / bGroups.length) * 100}%` }}/>
                </div>
                <p className="text-sm text-slate-400 mt-3">
                  Pensando em como você é no trabalho, marque a palavra que <strong className="text-white">MAIS</strong> e a que <strong className="text-white">MENOS</strong> descreve você.
                </p>
              </div>
              <div className="space-y-2">
                {group.words.map((word, wi) => (
                  <div key={wi} className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center gap-2">
                    <span className="flex-1 text-sm font-medium">{word}</span>
                    <button type="button" aria-pressed={answer.most === wi} onClick={() => pickBehavior('most', wi)}
                      className={`text-xs font-semibold px-3 py-2 rounded-lg border transition ${
                        answer.most === wi ? 'border-green-500 bg-green-500/15 text-green-300' : 'border-slate-700 bg-slate-800 text-slate-400'
                      }`}>
                      Mais
                    </button>
                    <button type="button" aria-pressed={answer.least === wi} onClick={() => pickBehavior('least', wi)}
                      className={`text-xs font-semibold px-3 py-2 rounded-lg border transition ${
                        answer.least === wi ? 'border-red-500 bg-red-500/15 text-red-300' : 'border-slate-700 bg-slate-800 text-slate-400'
                      }`}>
                      Menos
                    </button>
                  </div>
                ))}
              </div>
              {errorBox}
              <div className="flex gap-2">
                <button onClick={() => (bIndex === 0 ? backToList() : setBIndex(bIndex - 1))} disabled={busy}
                  className="flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-700 text-sm px-4 py-3 rounded-xl transition">
                  <ChevronLeft className="w-4 h-4"/> {bIndex === 0 ? 'Sair' : 'Voltar'}
                </button>
                <button onClick={() => (last ? submitBehavior() : setBIndex(bIndex + 1))} disabled={!complete || busy}
                  className="flex-1 flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-onaccent font-semibold py-3 rounded-xl transition">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : last ? 'Concluir avaliação' : 'Próximo'}
                </button>
              </div>
            </>
          )
        })()}

        {/* ── Perfil comportamental: resultado ── */}
        {view === 'behaviorResult' && behavior?.result && (() => {
          const r = behavior.result
          const main = FACTOR_INFO[r.primary]
          return (
            <>
              <button onClick={backToList} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition">
                <ChevronLeft className="w-4 h-4"/> Treinamentos
              </button>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div>
                  <p className="text-xs text-slate-400">Seu perfil comportamental</p>
                  <h1 className="text-2xl font-bold mt-0.5">
                    <span className={main.text}>{profileLabel(r)}</span> — {main.name}
                    {r.secondary && <span className="text-slate-400 text-base font-medium"> com {FACTOR_INFO[r.secondary].name}</span>}
                  </h1>
                  <p className="text-sm text-slate-300 mt-2">{main.summary}</p>
                </div>
                <BehaviorBars scores={r.scores}/>
                <div>
                  <p className="text-sm font-semibold mb-1.5">Pontos fortes</p>
                  <ul className="space-y-1">{main.strengths.map(s => <li key={s} className="text-sm text-slate-300 flex gap-2"><CheckCircle2 className="w-4 h-4 text-green-400 shrink-0 mt-0.5"/>{s}</li>)}</ul>
                </div>
                <div>
                  <p className="text-sm font-semibold mb-1.5">Pontos de atenção</p>
                  <ul className="space-y-1">{main.attention.map(s => <li key={s} className="text-sm text-slate-300 flex gap-2"><AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"/>{s}</li>)}</ul>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">{BEHAVIOR_DISCLAIMER} Seu gestor também vê este resultado.</p>
              </div>
            </>
          )
        })()}

        {/* ── Vídeo ── */}
        {view === 'video' && video && progress && (
          <>
            <button onClick={backToList} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition">
              <ChevronLeft className="w-4 h-4"/> Treinamentos
            </button>
            <h1 className="text-lg font-bold">{video.title}</h1>
            <Player key={video.id} video={video} initial={progress} api={api} onProgress={setProgress}/>
            {errorBox}
            {progress.approved ? (
              <div className="flex items-center gap-2 text-green-300 text-sm bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-3">
                <CheckCircle2 className="w-4 h-4 shrink-0"/> Você já foi aprovado neste treinamento{progress.bestScore !== null ? ` com ${progress.bestScore}%` : ''}.
              </div>
            ) : (
              <button onClick={startQuiz} disabled={!progress.canQuiz || busy}
                className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-onaccent font-semibold py-3 rounded-xl transition">
                {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : progress.canQuiz
                  ? <><ClipboardCheck className="w-4 h-4"/> Fazer a prova</>
                  : <><Lock className="w-4 h-4"/> A prova libera com {video.minWatchPct}% assistido</>}
              </button>
            )}
          </>
        )}

        {/* ── Prova ── */}
        {view === 'quiz' && video && (
          <>
            <div>
              <h1 className="text-lg font-bold">Prova — {video.title}</h1>
              <p className="text-sm text-slate-400 mt-0.5">Nota mínima: {video.passScore}%. Se não atingir, o vídeo volta ao início.</p>
            </div>
            {questions.map((q, qi) => (
              <fieldset key={q.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <legend className="sr-only">Pergunta {qi + 1}</legend>
                <p className="text-sm font-medium mb-3"><span className="text-amber-400">{qi + 1}.</span> {q.question}</p>
                <div className="space-y-2">
                  {q.options.map((opt, oi) => {
                    const selected = answers[q.id] === oi
                    return (
                      <button key={oi} type="button" role="radio" aria-checked={selected}
                        onClick={() => setAnswers(a => ({ ...a, [q.id]: oi }))}
                        className={`w-full text-left text-sm px-3 py-2.5 rounded-lg border transition ${
                          selected ? 'border-amber-500 bg-amber-500/10 text-white' : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-600'
                        }`}>
                        {opt}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            ))}
            {errorBox}
            <button onClick={submitQuiz} disabled={busy || questions.some(q => answers[q.id] === undefined)}
              className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-onaccent font-semibold py-3 rounded-xl transition">
              {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : `Entregar prova (${Object.keys(answers).length}/${questions.length})`}
            </button>
          </>
        )}

        {/* ── Resultado ── */}
        {view === 'result' && result && video && (
          <div className={`rounded-2xl border p-6 text-center space-y-3 ${result.passed ? 'border-green-500/30 bg-green-500/5' : 'border-red-500/30 bg-red-500/5'}`}>
            {result.passed
              ? <CheckCircle2 className="w-10 h-10 text-green-400 mx-auto"/>
              : <XCircle className="w-10 h-10 text-red-400 mx-auto"/>}
            <p className="text-4xl font-bold">{result.score}%</p>
            <h1 className="text-lg font-bold">{result.passed ? 'Treinamento concluído' : 'Você precisa assistir ao vídeo de novo'}</h1>
            <p className="text-sm text-slate-400">
              Você acertou {result.correct} de {result.total}.{' '}
              {result.passed
                ? `O resultado ficou registrado, na tentativa ${result.attempt}.`
                : `A nota mínima é ${result.passScore}%. O progresso do vídeo voltou a zero e a prova libera de novo depois de assistir.`}
            </p>
            <button onClick={() => (result.passed ? backToList() : openVideo(video.id))} disabled={busy}
              className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-onaccent font-semibold py-3 rounded-xl transition">
              {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : result.passed ? 'Voltar aos treinamentos' : 'Assistir de novo'}
            </button>
          </div>
        )}
      </main>
    </div>
  )
}

/**
 * Player do YouTube com as travas do treinamento:
 *  - sem controles nativos nem teclado; uma camada por cima bloqueia a barra do YouTube;
 *  - não avança além do ponto já assistido (voltar é livre);
 *  - velocidade presa em 1x;
 *  - pausa sozinho quando a aba perde o foco;
 *  - a cada ~5 s reporta ao servidor o trecho realmente tocado.
 * O servidor confere cada trecho contra o relógio dele — burlar esta tela não aprova ninguém.
 */
function Player({ video, initial, api, onProgress }: {
  video: VideoDetail
  initial: Progress
  api: (action: string, payload?: Record<string, unknown>) => Promise<any>
  onProgress: (p: Progress) => void
}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<any>(null)
  const maxRef = useRef(initial.maxPosition)
  const approvedRef = useRef(initial.approved)
  const segStartRef = useRef<number | null>(null)
  const lastTRef = useRef(0)
  const rateFlagRef = useRef(false)
  const queueRef = useRef<Promise<void>>(Promise.resolve())

  const [ready, setReady] = useState(false)
  const [started, setStarted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [pct, setPct] = useState(initial.pct)
  const [notice, setNotice] = useState('')

  // Aviso curto (avanço bloqueado, trecho recusado) que some sozinho.
  const flash = useCallback((msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(n => (n === msg ? '' : n)), 4000)
  }, [])

  /** Envia um trecho tocado. As chamadas são enfileiradas para chegar em ordem. */
  const flush = useCallback((from: number, to: number) => {
    if (approvedRef.current || to - from < 0.3) return
    const rate = rateFlagRef.current ? 2 : undefined
    rateFlagRef.current = false
    queueRef.current = queueRef.current.then(async () => {
      try {
        const view = await api('heartbeat', { videoId: video.id, from, to, rate })
        setPct(view.pct)
        onProgress(view)
        if (view.rejected) {
          // O servidor não aceitou o trecho: volta para o último ponto válido.
          maxRef.current = view.maxPosition
          segStartRef.current = null
          playerRef.current?.seekTo?.(view.maxPosition, true)
          if (view.reason !== 'invalid') flash('Esse trecho não foi contabilizado. O vídeo voltou ao ponto válido.')
        } else {
          maxRef.current = Math.max(maxRef.current, view.maxPosition)
        }
      } catch { /* queda de rede: o trecho se perde e será reassistido */ }
    })
  }, [api, video.id, onProgress, flash])

  const closeSegment = useCallback(() => {
    if (segStartRef.current !== null) flush(segStartRef.current, lastTRef.current)
    segStartRef.current = null
  }, [flush])

  useEffect(() => {
    let destroyed = false
    let timer: number | undefined
    const resumeAt = !initial.approved && initial.maxPosition > 5 && initial.maxPosition < video.durationSeconds - 5
      ? Math.floor(initial.maxPosition - 2) : 0

    loadYouTubeApi().then(YT => {
      if (destroyed || !mountRef.current) return
      playerRef.current = new YT.Player(mountRef.current, {
        videoId: video.youtubeId,
        width: '100%',
        height: '100%',
        playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, start: resumeAt },
        events: {
          onReady: () => { if (!destroyed) setReady(true) },
          onStateChange: (e: any) => {
            const isPlaying = e.data === 1
            setPlaying(isPlaying)
            if (isPlaying) setStarted(true)
            // Pausa (2) ou fim (0): fecha o trecho em andamento.
            if (e.data === 2 || e.data === 0) {
              const t = playerRef.current?.getCurrentTime?.()
              if (typeof t === 'number' && segStartRef.current !== null && t >= lastTRef.current && t - lastTRef.current < 2) {
                lastTRef.current = t
              }
              closeSegment()
            }
          },
          onPlaybackRateChange: (e: any) => {
            if (e.data !== 1) {
              rateFlagRef.current = true
              playerRef.current?.setPlaybackRate?.(1)
              flash('A velocidade do vídeo é fixa em 1x.')
            }
          },
        },
      })

      timer = window.setInterval(() => {
        const p = playerRef.current
        if (!p?.getCurrentTime) return
        const t = p.getCurrentTime()
        if (typeof t !== 'number') return
        setPos(t)
        if (p.getPlayerState() !== 1) return

        // Tentou avançar além do que já assistiu: volta ao ponto válido.
        if (!approvedRef.current && t > maxRef.current + 2) {
          closeSegment()
          p.seekTo(maxRef.current, true)
          flash('Não é possível avançar o vídeo. Você pode voltar e rever.')
          return
        }
        if (segStartRef.current === null) { segStartRef.current = t; lastTRef.current = t; return }
        // Salto para trás (ou qualquer descontinuidade): fecha o trecho e abre outro.
        if (t < lastTRef.current - 0.75 || t > lastTRef.current + 2) {
          closeSegment()
          segStartRef.current = t; lastTRef.current = t
          return
        }
        lastTRef.current = t
        maxRef.current = Math.max(maxRef.current, t)
        if (t - segStartRef.current >= 5) { flush(segStartRef.current, t); segStartRef.current = t }
      }, 500)
    })

    // Trocou de aba ou minimizou: pausa.
    const onVisibility = () => { if (document.hidden) playerRef.current?.pauseVideo?.() }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      destroyed = true
      if (timer) window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      closeSegment()
      try { playerRef.current?.destroy?.() } catch { /* já destruído */ }
      playerRef.current = null
    }
    // O player é montado uma vez por vídeo (o pai usa key={video.id}).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id])

  const toggle = () => {
    const p = playerRef.current
    if (!p?.getPlayerState) return
    if (p.getPlayerState() === 1) p.pauseVideo()
    else p.playVideo()
  }

  const rewind = () => {
    const p = playerRef.current
    if (!p?.getCurrentTime) return
    closeSegment()
    p.seekTo(Math.max(0, p.getCurrentTime() - 10), true)
  }

  const shownPct = initial.approved ? 100 : pct

  return (
    <div className="space-y-3">
      <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-slate-800">
        <div ref={mountRef} className="absolute inset-0 w-full h-full"/>
        {/* Depois do primeiro play, esta camada recebe os toques no lugar do YouTube. */}
        {started && (
          <button type="button" onClick={toggle} aria-label={playing ? 'Pausar vídeo' : 'Reproduzir vídeo'}
            className="absolute inset-0 w-full h-full flex items-center justify-center bg-transparent">
            {!playing && (
              <span className="w-16 h-16 rounded-full bg-black/60 flex items-center justify-center">
                <Play className="w-7 h-7 text-white"/>
              </span>
            )}
          </button>
        )}
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400"/>
          </div>
        )}
      </div>

      {!started && ready && (
        <p className="text-xs text-slate-400 text-center">Toque no vídeo para começar.</p>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-3">
        <div className="flex items-center gap-2">
          <button onClick={toggle} disabled={!started}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm px-3 py-2 rounded-lg transition">
            {playing ? <><Pause className="w-4 h-4"/> Pausar</> : <><Play className="w-4 h-4"/> Reproduzir</>}
          </button>
          <button onClick={rewind} disabled={!started}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm px-3 py-2 rounded-lg transition">
            <RotateCcw className="w-4 h-4"/> Voltar 10 s
          </button>
          <span className="ml-auto text-xs text-slate-400 tabular-nums">{clock(pos)} / {clock(video.durationSeconds)}</span>
        </div>
        <div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shownPct} aria-label="Percentual assistido">
            <div className={`h-full transition-all ${shownPct >= video.minWatchPct ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${shownPct}%` }}/>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            {shownPct}% assistido · velocidade fixa em 1x · o vídeo pausa se você sair desta tela
          </p>
        </div>
        {notice && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2" role="status">{notice}</p>
        )}
      </div>
    </div>
  )
}
