'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFirm } from '@/lib/firm-context'
import { getToken } from '@/lib/session'
import { parseYouTubeId, loadYouTubeApi } from '@/lib/youtube'
import { FACTORS, FACTOR_INFO, profileLabel, BEHAVIOR_DISCLAIMER, type Factor } from '@/lib/behavior-profile'
import BehaviorBars from '@/components/BehaviorBars'
import {
  PlayCircle, Users, BarChart3, Plus, Loader2, AlertCircle, Copy, Check, Download,
  Pencil, Trash2, Sparkles, KeyRound, UserX, UserCheck, X, Save, ListChecks,
  AlertTriangle, Link2, CheckCircle2, Circle,
} from 'lucide-react'

/**
 * Painel do gestor do treinamento em vídeo: relatório por vídeo, cadastro de
 * colaboradores (a plataforma gera matrícula + PIN) e cadastro de vídeos com o
 * banco de perguntas. Tudo passa por /api/video/admin.
 */

type Video = {
  id: string; title: string; description: string; youtube_id: string; duration_seconds: number
  pass_score: number; min_watch_pct: number; questions_per_attempt: number; transcript: string
  status: 'draft' | 'published'; questions: { total: number; approved: number }
}
type Learner = { id: string; matricula: number; name: string; sector: string; joined_at: string; left_at: string | null }
type Progress = {
  learner_id: string; video_id: string; watched_seconds: number; wall_seconds: number
  suspicious_count: number; rewatch_count: number; attempts: number; best_score: number | null; approved: boolean
}
type Question = { id: string; question: string; options: string[]; correct_index: number; approved: boolean }
type Credential = { matricula: number; pin: string; name: string }
type Behavior = {
  learnerId: string; scores: Record<Factor, number>; primary: Factor; secondary: Factor | null
  completedAt: string; retakeAllowed: boolean
}
type Tab = 'relatorio' | 'colaboradores' | 'videos' | 'comportamento'

const EMPTY_VIDEO = {
  id: '', title: '', description: '', youtubeUrl: '', duration: '', passScore: '70',
  minWatchPct: '95', questionsPerAttempt: '10', transcript: '',
}
const EMPTY_QUESTION = { id: '', question: '', options: ['', '', '', ''], correctIndex: 0 }

const inputCls = 'w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-500 transition'
const btnPrimary = 'flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-onaccent text-sm font-semibold px-4 py-2 rounded-lg transition'
const btnGhost = 'flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-medium px-3 py-1.5 rounded-lg transition'

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "mm:ss" ou só minutos → segundos. */
function parseDuration(value: string): number {
  const v = value.trim()
  if (!v) return 0
  if (v.includes(':')) {
    const [m, s] = v.split(':').map(n => Number.parseInt(n, 10))
    return Number.isFinite(m) && Number.isFinite(s) ? m * 60 + s : 0
  }
  const m = Number(v.replace(',', '.'))
  return Number.isFinite(m) ? Math.round(m * 60) : 0
}

function pctOf(p: Progress | undefined, v: Video): number {
  if (!p) return 0
  return Math.min(100, Math.floor((p.watched_seconds / v.duration_seconds) * 100))
}

function statusOf(p: Progress | undefined, v: Video): { label: string; cls: string } {
  if (p?.approved) return { label: 'Aprovado', cls: 'badge-success' }
  const pct = pctOf(p, v)
  if (pct >= v.min_watch_pct) return { label: 'Aguardando prova', cls: 'badge-warning' }
  if (p && p.attempts > 0) return { label: 'Reprovado', cls: 'badge-danger' }
  if (pct > 0) return { label: 'Assistindo', cls: 'badge-info' }
  return { label: 'Não iniciou', cls: 'border-slate-700 text-slate-400' }
}

function alertOf(p: Progress | undefined): string {
  if (!p) return ''
  const parts: string[] = []
  if (p.suspicious_count > 0) parts.push(`Sessão suspeita (${p.suspicious_count})`)
  if (p.rewatch_count >= 3) parts.push(`${p.rewatch_count} reprovações`)
  return parts.join(' · ')
}

export default function VideosPage() {
  const { firmId } = useFirm()
  const [tab, setTab] = useState<Tab>('relatorio')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')

  const [slug, setSlug] = useState('')
  const [videos, setVideos] = useState<Video[]>([])
  const [learners, setLearners] = useState<Learner[]>([])
  const [progress, setProgress] = useState<Progress[]>([])
  const [behaviorEnabled, setBehaviorEnabled] = useState(false)
  const [behavior, setBehavior] = useState<Behavior[]>([])
  const [behaviorOpen, setBehaviorOpen] = useState('')

  const [reportVideoId, setReportVideoId] = useState('')
  const [learnerForm, setLearnerForm] = useState({ name: '', sector: '' })
  const [credential, setCredential] = useState<Credential | null>(null)
  const [videoForm, setVideoForm] = useState<typeof EMPTY_VIDEO | null>(null)
  const [questionsFor, setQuestionsFor] = useState<Video | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [questionForm, setQuestionForm] = useState<typeof EMPTY_QUESTION | null>(null)
  const detectRef = useRef<HTMLDivElement>(null)

  const api = useCallback(async (action: string, payload: Record<string, unknown> = {}) => {
    const token = getToken()
    const res = await fetch('/api/video/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action, firmId, ...payload }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Algo deu errado. Tente novamente.')
    return data
  }, [firmId])

  const reload = useCallback(async () => {
    const data = await api('overview')
    setSlug(data.firm?.slug || '')
    setVideos(data.videos); setLearners(data.learners); setProgress(data.progress)
    setBehaviorEnabled(!!data.behaviorEnabled); setBehavior(data.behavior || [])
    setReportVideoId(prev => (data.videos.some((v: Video) => v.id === prev) ? prev : data.videos[0]?.id || ''))
  }, [api])

  useEffect(() => {
    if (!firmId) return
    let cancelled = false
    reload()
      .catch(e => { if (!cancelled) setError(e.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [firmId, reload])

  /** Executa uma ação do painel com indicador de espera e erro padronizado. */
  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setError('')
    try { await fn() } catch (e: any) { setError(e.message) }
    setBusy('')
  }

  const link = slug && typeof window !== 'undefined' ? `${window.location.origin}/v/${slug}` : ''

  async function copy(key: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(key); window.setTimeout(() => setCopied(''), 2000) }
    catch { setError('Não foi possível copiar. Selecione o texto e copie manualmente.') }
  }

  const progressKey = useMemo(() => {
    const m = new Map<string, Progress>()
    for (const p of progress) m.set(`${p.learner_id}:${p.video_id}`, p)
    return m
  }, [progress])

  const published = videos.filter(v => v.status === 'published')
  const active = learners.filter(l => !l.left_at)
  const done = active.filter(l => published.length > 0 && published.every(v => progressKey.get(`${l.id}:${v.id}`)?.approved)).length
  const flagged = active.filter(l => videos.some(v => alertOf(progressKey.get(`${l.id}:${v.id}`)))).length
  const reportVideo = videos.find(v => v.id === reportVideoId)

  function exportCsv() {
    if (!reportVideo) return
    const head = ['Matrícula', 'Colaborador', 'Setor', 'Situação cadastral', 'Assistido (%)', 'Tempo gasto (min)', 'Tentativas', 'Melhor nota (%)', 'Situação', 'Alerta']
    const rows = learners.map(l => {
      const p = progressKey.get(`${l.id}:${reportVideo.id}`)
      return [
        l.matricula, l.name, l.sector, l.left_at ? `Desligado em ${l.left_at}` : 'Ativo',
        pctOf(p, reportVideo), p ? Math.round(p.wall_seconds / 60) : 0, p?.attempts || 0,
        p?.best_score ?? '', statusOf(p, reportVideo).label, alertOf(p),
      ]
    })
    const csv = [head, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url; a.download = `treinamento-${reportVideo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`
    a.click(); URL.revokeObjectURL(url)
  }

  // ── Colaboradores ──
  const createLearner = () => run('learner', async () => {
    const data = await api('learnerCreate', learnerForm)
    setCredential(data); setLearnerForm({ name: '', sector: '' })
    await reload()
  })

  const learnerOp = (l: Learner, op: 'deactivate' | 'reactivate' | 'newPin') => run(`${op}:${l.id}`, async () => {
    const data = await api('learnerUpdate', { id: l.id, op })
    if (op === 'newPin') setCredential(data)
    await reload()
  })

  const credentialMessage = credential
    ? `Olá, ${credential.name.split(' ')[0]}! Seu acesso aos treinamentos:\n${link}\nMatrícula: ${credential.matricula}\nPIN: ${credential.pin}`
    : ''

  // ── Perfil comportamental ──
  const behaviorByLearner = useMemo(() => new Map(behavior.map(b => [b.learnerId, b])), [behavior])

  const toggleBehavior = () => run('behaviorToggle', async () => {
    await api('behaviorToggle', { enabled: !behaviorEnabled })
    await reload()
  })

  const allowRetake = (l: Learner) => run(`retake:${l.id}`, async () => {
    await api('behaviorAllowRetake', { learnerId: l.id })
    await reload()
  })

  // ── Vídeos ──
  function editVideo(v: Video) {
    setVideoForm({
      id: v.id, title: v.title, description: v.description,
      youtubeUrl: `https://youtu.be/${v.youtube_id}`, duration: clock(v.duration_seconds),
      passScore: String(v.pass_score), minWatchPct: String(v.min_watch_pct),
      questionsPerAttempt: String(v.questions_per_attempt), transcript: v.transcript,
    })
  }

  const saveVideo = () => run('video', async () => {
    if (!videoForm) return
    await api('videoSave', {
      id: videoForm.id || undefined, title: videoForm.title, description: videoForm.description,
      youtubeUrl: videoForm.youtubeUrl, durationSeconds: parseDuration(videoForm.duration),
      passScore: videoForm.passScore, minWatchPct: videoForm.minWatchPct,
      questionsPerAttempt: videoForm.questionsPerAttempt, transcript: videoForm.transcript,
    })
    setVideoForm(null)
    await reload()
  })

  /** Lê a duração direto do player do YouTube, para o gestor não digitar errado. */
  const detectDuration = () => run('detect', async () => {
    const id = parseYouTubeId(videoForm?.youtubeUrl)
    if (!id || !detectRef.current) throw new Error('Cole primeiro um link válido do YouTube.')
    const YT = await loadYouTubeApi()
    const holder = document.createElement('div')
    detectRef.current.appendChild(holder)
    const seconds = await new Promise<number>(resolve => {
      let tries = 0
      const player = new YT.Player(holder, {
        videoId: id, width: 200, height: 113,
        events: {
          onReady: () => {
            const timer = window.setInterval(() => {
              const d = player.getDuration?.() || 0
              if (d > 0 || ++tries > 16) { window.clearInterval(timer); resolve(d); try { player.destroy() } catch { /* ok */ } }
            }, 500)
          },
          onError: () => { resolve(0); try { player.destroy() } catch { /* ok */ } },
        },
      })
    })
    if (!seconds) throw new Error('Não consegui ler a duração. Confira o link ou digite a duração (min:seg).')
    setVideoForm(f => (f ? { ...f, duration: clock(seconds) } : f))
  })

  const togglePublish = (v: Video) => run(`publish:${v.id}`, async () => {
    await api('videoPublish', { id: v.id, publish: v.status !== 'published' })
    await reload()
  })

  const deleteVideo = (v: Video) => run(`delete:${v.id}`, async () => {
    if (!window.confirm(`Excluir "${v.title}"? O progresso e as notas deste vídeo também serão apagados.`)) return
    await api('videoDelete', { id: v.id })
    await reload()
  })

  // ── Perguntas ──
  const loadQuestions = useCallback(async (v: Video) => {
    const data = await api('questions', { videoId: v.id })
    setQuestions(data.questions)
  }, [api])

  const openQuestions = (v: Video) => run(`questions:${v.id}`, async () => {
    await loadQuestions(v)
    setQuestionsFor(v); setQuestionForm(null)
  })

  const questionAction = (key: string, action: string, payload: Record<string, unknown>) => run(key, async () => {
    if (!questionsFor) return
    await api(action, { videoId: questionsFor.id, ...payload })
    await Promise.all([loadQuestions(questionsFor), reload()])
  })

  const saveQuestion = () => run('question', async () => {
    if (!questionsFor || !questionForm) return
    const options = questionForm.options.map(o => o.trim())
    // A alternativa correta é marcada pela posição; alternativas vazias saem sem deslocá-la.
    const kept = options.map((o, i) => ({ o, i })).filter(x => x.o)
    const correctIndex = kept.findIndex(x => x.i === questionForm.correctIndex)
    if (correctIndex < 0) throw new Error('A alternativa marcada como correta está vazia.')
    await api('questionSave', {
      videoId: questionsFor.id, id: questionForm.id || undefined, question: questionForm.question,
      options: kept.map(x => x.o), correctIndex, approved: true,
    })
    setQuestionForm(null)
    await Promise.all([loadQuestions(questionsFor), reload()])
  })

  if (loading) return (
    <div className="h-full flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-amber-400"/></div>
  )

  const tabs: { id: Tab; label: string; icon: any }[] = [
    { id: 'relatorio', label: 'Relatório', icon: BarChart3 },
    { id: 'colaboradores', label: 'Colaboradores', icon: Users },
    { id: 'videos', label: 'Vídeos', icon: PlayCircle },
    { id: 'comportamento', label: 'Perfil', icon: Sparkles },
  ]

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2"><PlayCircle className="w-5 h-5 text-amber-400"/> Treinamento e colaboradores</h1>
        <p className="text-sm text-slate-400 mt-1">Vídeos com acompanhamento e prova, cadastro dos colaboradores e perfil comportamental de cada um.</p>
      </div>

      {link && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <Link2 className="w-4 h-4 text-amber-400 shrink-0 hidden sm:block"/>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-400">Link único dos colaboradores</p>
            <p className="text-sm text-white truncate">{link}</p>
          </div>
          <button onClick={() => copy('link', link)} className={btnGhost}>
            {copied === 'link' ? <><Check className="w-3.5 h-3.5"/> Copiado</> : <><Copy className="w-3.5 h-3.5"/> Copiar link</>}
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 text-red-400 text-sm bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5"/> <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} aria-label="Fechar aviso"><X className="w-4 h-4"/></button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          [active.length, 'colaboradores ativos'],
          [done, `concluíram ${published.length === 1 ? 'o vídeo' : `os ${published.length} vídeos`}`],
          [active.length - done, 'com treinamento pendente'],
          [flagged, 'com alerta'],
        ].map(([n, label]) => (
          <div key={String(label)} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <p className="text-2xl font-bold text-white tabular-nums">{n}</p>
            <p className="text-xs text-slate-400 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2 border-b border-slate-800 overflow-x-auto" role="tablist">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition whitespace-nowrap ${
              tab === t.id ? 'border-amber-500 text-amber-400' : 'border-transparent text-slate-400 hover:text-white'
            }`}>
            <t.icon className="w-4 h-4"/> {t.label}
          </button>
        ))}
      </div>

      {/* ── Relatório ── */}
      {tab === 'relatorio' && (
        videos.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-12">Cadastre o primeiro vídeo na aba Vídeos para ver o relatório.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
              <select value={reportVideoId} onChange={e => setReportVideoId(e.target.value)} aria-label="Vídeo do relatório" className={`${inputCls} sm:max-w-sm`}>
                {videos.map(v => <option key={v.id} value={v.id}>{v.title}{v.status === 'draft' ? ' (rascunho)' : ''}</option>)}
              </select>
              <button onClick={exportCsv} className={`${btnGhost} sm:ml-auto`}><Download className="w-3.5 h-3.5"/> Exportar planilha</button>
            </div>
            {reportVideo && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead>
                    <tr className="text-left text-xs text-slate-400 border-b border-slate-800">
                      <th className="px-4 py-3 font-medium">Matrícula</th>
                      <th className="px-4 py-3 font-medium">Colaborador</th>
                      <th className="px-4 py-3 font-medium text-right">Assistido</th>
                      <th className="px-4 py-3 font-medium text-right">Tempo</th>
                      <th className="px-4 py-3 font-medium text-right">Tentativas</th>
                      <th className="px-4 py-3 font-medium text-right">Melhor nota</th>
                      <th className="px-4 py-3 font-medium">Situação</th>
                      <th className="px-4 py-3 font-medium">Alerta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {learners.length === 0 && (
                      <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">Nenhum colaborador cadastrado.</td></tr>
                    )}
                    {learners.map(l => {
                      const p = progressKey.get(`${l.id}:${reportVideo.id}`)
                      const st = statusOf(p, reportVideo)
                      const al = alertOf(p)
                      return (
                        <tr key={l.id} className={`border-b border-slate-800/60 last:border-0 ${l.left_at ? 'opacity-50' : ''}`}>
                          <td className="px-4 py-3 tabular-nums text-slate-300">{l.matricula}</td>
                          <td className="px-4 py-3 text-white">
                            {l.name}{l.left_at && <span className="text-xs text-slate-500"> (desligado)</span>}
                            {l.sector && <span className="block text-xs text-slate-500">{l.sector}</span>}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-300">{pctOf(p, reportVideo)}%</td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-300">{p ? clock(p.wall_seconds) : '—'}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-300">{p?.attempts || 0}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-300">{p?.best_score != null ? `${p.best_score}%` : '—'}</td>
                          <td className="px-4 py-3"><span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium whitespace-nowrap ${st.cls}`}>{st.label}</span></td>
                          <td className="px-4 py-3 text-xs text-amber-300">
                            {al && <span className="flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0"/> {al}</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              O percentual assistido conta só os trechos realmente reproduzidos no ciclo atual. O alerta de sessão suspeita indica tentativa de avançar ou acelerar o vídeo.
            </p>
          </div>
        )
      )}

      {/* ── Colaboradores ── */}
      {tab === 'colaboradores' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <p className="text-sm font-semibold text-white">Cadastrar colaborador</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input value={learnerForm.name} onChange={e => setLearnerForm(f => ({ ...f, name: e.target.value }))} placeholder="Nome completo" aria-label="Nome completo" className={inputCls}/>
              <input value={learnerForm.sector} onChange={e => setLearnerForm(f => ({ ...f, sector: e.target.value }))} placeholder="Setor (opcional)" aria-label="Setor" className={`${inputCls} sm:max-w-xs`}/>
              <button onClick={createLearner} disabled={busy === 'learner' || learnerForm.name.trim().length < 2} className={`${btnPrimary} shrink-0`}>
                {busy === 'learner' ? <Loader2 className="w-4 h-4 animate-spin"/> : <><Plus className="w-4 h-4"/> Cadastrar</>}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">A plataforma gera a matrícula e um PIN de 4 dígitos. O PIN aparece uma única vez.</p>
          </div>

          {credential && (
            <div className="bg-amber-500/5 border border-amber-500/30 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2">
                <KeyRound className="w-4 h-4 text-amber-400 mt-0.5 shrink-0"/>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-white">Acesso de {credential.name}</p>
                  <p className="text-sm text-slate-300 mt-1">Matrícula <strong className="tabular-nums">{credential.matricula}</strong> · PIN <strong className="tabular-nums">{credential.pin}</strong></p>
                  <p className="text-[11px] text-amber-300/80 mt-1">Anote ou envie agora: o PIN não fica visível depois. Se perder, gere um novo.</p>
                </div>
                <button onClick={() => setCredential(null)} aria-label="Fechar"><X className="w-4 h-4 text-slate-400"/></button>
              </div>
              <button onClick={() => copy('cred', credentialMessage)} className={btnGhost}>
                {copied === 'cred' ? <><Check className="w-3.5 h-3.5"/> Copiado</> : <><Copy className="w-3.5 h-3.5"/> Copiar mensagem com link, matrícula e PIN</>}
              </button>
            </div>
          )}

          <div className="space-y-2">
            {learners.length === 0 && <p className="text-sm text-slate-500 text-center py-8">Nenhum colaborador cadastrado.</p>}
            {learners.map(l => (
              <div key={l.id} className={`bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${l.left_at ? 'opacity-60' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">
                    <span className="tabular-nums text-amber-400">{l.matricula}</span> · {l.name}
                    {l.left_at && <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full border badge-danger">Desligado</span>}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {l.sector ? `${l.sector} · ` : ''}entrou em {l.joined_at.split('-').reverse().join('/')}
                    {l.left_at ? ` · saiu em ${l.left_at.split('-').reverse().join('/')}` : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  {!l.left_at && (
                    <button onClick={() => learnerOp(l, 'newPin')} disabled={!!busy} className={btnGhost}><KeyRound className="w-3.5 h-3.5"/> Novo PIN</button>
                  )}
                  {l.left_at
                    ? <button onClick={() => learnerOp(l, 'reactivate')} disabled={!!busy} className={btnGhost}><UserCheck className="w-3.5 h-3.5"/> Reativar</button>
                    : <button onClick={() => learnerOp(l, 'deactivate')} disabled={!!busy} className={btnGhost}><UserX className="w-3.5 h-3.5"/> Desligar</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Perfil comportamental ── */}
      {tab === 'comportamento' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <p className="text-sm font-semibold text-white">Avaliação de perfil comportamental (modelo DISC)</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {behaviorEnabled
                  ? 'Ligada: aparece para os colaboradores no mesmo link dos vídeos. Cada um responde uma vez.'
                  : 'Desligada: os colaboradores não veem a avaliação.'}
              </p>
            </div>
            <button onClick={toggleBehavior} disabled={busy === 'behaviorToggle'} role="switch" aria-checked={behaviorEnabled}
              className={behaviorEnabled ? btnGhost : btnPrimary}>
              {busy === 'behaviorToggle' ? <Loader2 className="w-4 h-4 animate-spin"/> : behaviorEnabled ? 'Desligar' : 'Ligar avaliação'}
            </button>
          </div>

          {behavior.length > 0 && (
            <div className="grid grid-cols-4 gap-3">
              {FACTORS.map(f => (
                <div key={f} className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <p className={`text-xl font-bold tabular-nums ${FACTOR_INFO[f].text}`}>{behavior.filter(b => b.primary === f && learners.some(l => l.id === b.learnerId && !l.left_at)).length}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{f} · {FACTOR_INFO[f].name}</p>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {active.length === 0 && <p className="text-sm text-slate-500 text-center py-8">Nenhum colaborador ativo.</p>}
            {active.map(l => {
              const b = behaviorByLearner.get(l.id)
              const open = behaviorOpen === l.id
              return (
                <div key={l.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white"><span className="tabular-nums text-amber-400">{l.matricula}</span> · {l.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {b
                          ? <>Perfil <strong className={FACTOR_INFO[b.primary].text}>{profileLabel(b)}</strong> — {FACTOR_INFO[b.primary].name} · respondido em {b.completedAt.slice(0, 10).split('-').reverse().join('/')}</>
                          : 'Ainda não respondeu'}
                      </p>
                    </div>
                    {b && (
                      <div className="flex gap-2">
                        <button onClick={() => setBehaviorOpen(open ? '' : l.id)} aria-expanded={open} className={btnGhost}>{open ? 'Fechar' : 'Ver perfil'}</button>
                        {b.retakeAllowed
                          ? <span className="text-[11px] px-2 py-1.5 rounded-lg border badge-info">Nova avaliação liberada</span>
                          : <button onClick={() => allowRetake(l)} disabled={!!busy} className={btnGhost}>Liberar nova avaliação</button>}
                      </div>
                    )}
                  </div>
                  {b && <BehaviorBars scores={b.scores} compact={!open}/>}
                  {b && open && (
                    <div className="grid sm:grid-cols-3 gap-4 pt-1">
                      {([['Pontos fortes', FACTOR_INFO[b.primary].strengths], ['Pontos de atenção', FACTOR_INFO[b.primary].attention], ['Como se comunicar', FACTOR_INFO[b.primary].communicate]] as [string, string[]][]).map(([title, items]) => (
                        <div key={title}>
                          <p className="text-xs font-semibold text-white mb-1">{title}</p>
                          <ul className="space-y-1">{items.map(i => <li key={i} className="text-xs text-slate-400">• {i}</li>)}</ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">{BEHAVIOR_DISCLAIMER} O colaborador também vê o próprio resultado.</p>
        </div>
      )}

      {/* ── Vídeos ── */}
      {tab === 'videos' && !questionsFor && (
        <div className="space-y-3">
          {!videoForm && (
            <button onClick={() => setVideoForm({ ...EMPTY_VIDEO })} className={btnPrimary}><Plus className="w-4 h-4"/> Novo vídeo</button>
          )}

          {videoForm && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-white">{videoForm.id ? 'Editar vídeo' : 'Novo vídeo'}</p>
              <input value={videoForm.title} onChange={e => setVideoForm({ ...videoForm, title: e.target.value })} placeholder="Título do treinamento" aria-label="Título" className={inputCls}/>
              <input value={videoForm.description} onChange={e => setVideoForm({ ...videoForm, description: e.target.value })} placeholder="Descrição curta (opcional)" aria-label="Descrição" className={inputCls}/>
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={videoForm.youtubeUrl} onChange={e => setVideoForm({ ...videoForm, youtubeUrl: e.target.value })} placeholder="Link do YouTube (vídeo não listado)" aria-label="Link do YouTube" className={inputCls}/>
                <input value={videoForm.duration} onChange={e => setVideoForm({ ...videoForm, duration: e.target.value })} placeholder="Duração (min:seg)" aria-label="Duração em minutos e segundos" className={`${inputCls} sm:max-w-[160px]`}/>
                <button onClick={detectDuration} disabled={busy === 'detect'} className={`${btnGhost} shrink-0`}>
                  {busy === 'detect' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : 'Detectar duração'}
                </button>
              </div>
              <div ref={detectRef} className="absolute w-0 h-0 overflow-hidden" aria-hidden="true"/>
              <div className="grid grid-cols-3 gap-2">
                <label className="text-xs text-slate-400">Nota de corte (%)
                  <input value={videoForm.passScore} onChange={e => setVideoForm({ ...videoForm, passScore: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={`${inputCls} mt-1`}/>
                </label>
                <label className="text-xs text-slate-400">Mínimo assistido (%)
                  <input value={videoForm.minWatchPct} onChange={e => setVideoForm({ ...videoForm, minWatchPct: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={`${inputCls} mt-1`}/>
                </label>
                <label className="text-xs text-slate-400">Perguntas por prova
                  <input value={videoForm.questionsPerAttempt} onChange={e => setVideoForm({ ...videoForm, questionsPerAttempt: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={`${inputCls} mt-1`}/>
                </label>
              </div>
              <label className="text-xs text-slate-400 block">Transcrição do vídeo (usada pela IA para gerar as perguntas)
                <textarea value={videoForm.transcript} onChange={e => setVideoForm({ ...videoForm, transcript: e.target.value })} rows={6}
                  placeholder="No YouTube, abra o vídeo → &quot;...mais&quot; → &quot;Mostrar transcrição&quot;, copie o texto e cole aqui." className={`${inputCls} mt-1 resize-y`}/>
              </label>
              <div className="flex gap-2">
                <button onClick={saveVideo} disabled={busy === 'video'} className={btnPrimary}>
                  {busy === 'video' ? <Loader2 className="w-4 h-4 animate-spin"/> : <><Save className="w-4 h-4"/> Salvar</>}
                </button>
                <button onClick={() => setVideoForm(null)} className={btnGhost}>Cancelar</button>
              </div>
            </div>
          )}

          {videos.length === 0 && !videoForm && <p className="text-sm text-slate-500 text-center py-8">Nenhum vídeo cadastrado.</p>}
          {videos.map(v => (
            <div key={v.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{v.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {clock(v.duration_seconds)} min · nota de corte {v.pass_score}% · mínimo {v.min_watch_pct}% assistido · {v.questions_per_attempt} perguntas por prova
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Banco: {v.questions.approved} aprovadas de {v.questions.total}{v.transcript ? '' : ' · sem transcrição'}
                  </p>
                </div>
                <span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${v.status === 'published' ? 'badge-success' : 'border-slate-700 text-slate-400'}`}>
                  {v.status === 'published' ? 'Publicado' : 'Rascunho'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => openQuestions(v)} disabled={!!busy} className={btnGhost}><ListChecks className="w-3.5 h-3.5"/> Perguntas</button>
                <button onClick={() => editVideo(v)} disabled={!!busy} className={btnGhost}><Pencil className="w-3.5 h-3.5"/> Editar</button>
                <button onClick={() => togglePublish(v)} disabled={!!busy} className={btnGhost}>
                  {busy === `publish:${v.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : v.status === 'published' ? 'Despublicar' : 'Publicar'}
                </button>
                <button onClick={() => deleteVideo(v)} disabled={!!busy} className={`${btnGhost} hover:text-red-300`}><Trash2 className="w-3.5 h-3.5"/> Excluir</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Banco de perguntas de um vídeo ── */}
      {tab === 'videos' && questionsFor && (
        <div className="space-y-3">
          <button onClick={() => { setQuestionsFor(null); setQuestionForm(null) }} className="text-xs text-slate-400 hover:text-white transition">← Voltar aos vídeos</button>
          <div>
            <p className="text-sm font-semibold text-white">Perguntas — {questionsFor.title}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Cada prova sorteia {questionsFor.questions_per_attempt} perguntas entre as aprovadas e embaralha as alternativas. Só perguntas aprovadas caem em prova.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => questionAction('generate', 'questionsGenerate', { count: 15 })} disabled={!!busy} className={btnPrimary}>
              {busy === 'generate' ? <><Loader2 className="w-4 h-4 animate-spin"/> Gerando…</> : <><Sparkles className="w-4 h-4"/> Gerar 15 com IA</>}
            </button>
            <button onClick={() => setQuestionForm({ ...EMPTY_QUESTION, options: ['', '', '', ''] })} disabled={!!busy} className={btnGhost}><Plus className="w-3.5 h-3.5"/> Escrever pergunta</button>
            {questions.some(q => !q.approved) && (
              <button onClick={() => questionAction('approveAll', 'questionsApproveAll', {})} disabled={!!busy} className={btnGhost}><CheckCircle2 className="w-3.5 h-3.5"/> Aprovar todas</button>
            )}
          </div>

          {questionForm && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <textarea value={questionForm.question} onChange={e => setQuestionForm({ ...questionForm, question: e.target.value })} rows={2} placeholder="Texto da pergunta" aria-label="Texto da pergunta" className={`${inputCls} resize-y`}/>
              <p className="text-xs text-slate-400">Alternativas — marque a correta:</p>
              {questionForm.options.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <button type="button" role="radio" aria-checked={questionForm.correctIndex === i} aria-label={`Marcar alternativa ${i + 1} como correta`}
                    onClick={() => setQuestionForm({ ...questionForm, correctIndex: i })}>
                    {questionForm.correctIndex === i ? <CheckCircle2 className="w-5 h-5 text-green-400"/> : <Circle className="w-5 h-5 text-slate-600"/>}
                  </button>
                  <input value={opt} onChange={e => setQuestionForm({ ...questionForm, options: questionForm.options.map((o, j) => (j === i ? e.target.value : o)) })}
                    placeholder={`Alternativa ${i + 1}`} aria-label={`Alternativa ${i + 1}`} className={inputCls}/>
                </div>
              ))}
              <div className="flex gap-2">
                <button onClick={saveQuestion} disabled={busy === 'question'} className={btnPrimary}>
                  {busy === 'question' ? <Loader2 className="w-4 h-4 animate-spin"/> : <><Save className="w-4 h-4"/> Salvar e aprovar</>}
                </button>
                <button onClick={() => setQuestionForm(null)} className={btnGhost}>Cancelar</button>
              </div>
            </div>
          )}

          {questions.length === 0 && !questionForm && (
            <p className="text-sm text-slate-500 text-center py-8">Nenhuma pergunta ainda. Gere com IA a partir da transcrição ou escreva à mão.</p>
          )}
          {questions.map((q, qi) => (
            <div key={q.id} className={`bg-slate-900 border rounded-xl p-4 ${q.approved ? 'border-slate-800' : 'border-amber-500/30'}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-white"><span className="text-slate-500">{qi + 1}.</span> {q.question}</p>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${q.approved ? 'badge-success' : 'badge-warning'}`}>{q.approved ? 'Aprovada' : 'Revisar'}</span>
              </div>
              <ul className="mt-2 space-y-1">
                {q.options.map((o, i) => (
                  <li key={i} className={`text-xs flex items-start gap-1.5 ${i === q.correct_index ? 'text-green-400' : 'text-slate-400'}`}>
                    {i === q.correct_index ? <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0"/> : <Circle className="w-3.5 h-3.5 mt-0.5 shrink-0"/>} {o}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 mt-3">
                <button disabled={!!busy} className={btnGhost}
                  onClick={() => questionAction(`approve:${q.id}`, 'questionSave', { id: q.id, question: q.question, options: q.options, correctIndex: q.correct_index, approved: !q.approved })}>
                  {q.approved ? 'Tirar da prova' : 'Aprovar'}
                </button>
                <button disabled={!!busy} className={btnGhost}
                  onClick={() => setQuestionForm({ id: q.id, question: q.question, options: [...q.options, '', '', '', ''].slice(0, Math.max(4, q.options.length)), correctIndex: q.correct_index })}>
                  <Pencil className="w-3.5 h-3.5"/> Editar
                </button>
                <button disabled={!!busy} className={`${btnGhost} hover:text-red-300`}
                  onClick={() => questionAction(`qdel:${q.id}`, 'questionDelete', { id: q.id })}>
                  <Trash2 className="w-3.5 h-3.5"/> Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
