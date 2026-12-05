import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as db, hasServiceRole } from '@/lib/supabase-admin'
import {
  getLearnerSession, signLearnerToken, hashPin, safeEqual, judgeHeartbeat, shuffle,
  watchedPct, learnerStatus, type Range, type LearnerSession,
} from '@/lib/video'
import { drawQuestionnaire, questionnaireView, resolvePicks, scoreBehavior, type DrawnGroup } from '@/lib/behavior'
import type { BehaviorResult } from '@/lib/behavior-profile'

export const runtime = 'nodejs'

/**
 * API do colaborador (link único da empresa, matrícula + PIN).
 *
 * Tudo que decide aprovação acontece aqui, no servidor: quanto do vídeo conta
 * como assistido, quais perguntas caem na prova e a correção. O navegador nunca
 * recebe o gabarito.
 */

const MAX_FAILED_LOGINS = 5
const LOCK_MINUTES = 15

const err = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  // Estas tabelas não têm policy de RLS: sem a service role nada funciona, e
  // falharia de forma confusa (login "incorreto", listas vazias).
  if (!hasServiceRole) {
    console.error('[video] SUPABASE_SERVICE_ROLE_KEY ausente no ambiente')
    return err('Configuração do servidor incompleta. Contate o suporte.', 500)
  }

  let body: any
  try { body = await req.json() } catch { return err('Requisição inválida.') }

  if (body?.action === 'login') return login(body)

  const session = getLearnerSession(req)
  if (!session) return err('Sessão expirada. Entre de novo com sua matrícula e PIN.', 401)

  // A matrícula precisa continuar ativa a cada chamada: quem é desligado perde
  // o acesso na hora, mesmo com token ainda válido.
  const { data: learner } = await db
    .from('nf_video_learners')
    .select('id, firm_id, left_at')
    .eq('id', session.learnerId)
    .eq('firm_id', session.firmId)
    .maybeSingle()
  if (!learner || learner.left_at) return err('Seu acesso foi encerrado. Procure seu gestor.', 401)

  switch (body?.action) {
    case 'list': return list(session)
    case 'open': return open(session, body)
    case 'heartbeat': return heartbeat(session, body)
    case 'quizStart': return quizStart(session, body)
    case 'quizSubmit': return quizSubmit(session, body)
    case 'behaviorStart': return behaviorStart(session)
    case 'behaviorSubmit': return behaviorSubmit(session, body)
    default: return err('Ação desconhecida.')
  }
}

// ── Login ────────────────────────────────────────────────────────────────────

async function login(body: any) {
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : ''
  const matricula = Number.parseInt(String(body.matricula ?? '').trim(), 10)
  const pin = String(body.pin ?? '').trim()
  const wrong = () => err('Matrícula ou PIN incorretos.', 401)

  if (!slug || !Number.isInteger(matricula) || !/^\d{4}$/.test(pin)) return wrong()

  const { data: firm } = await db.from('nf_firms').select('id, name').eq('slug', slug).maybeSingle()
  if (!firm) return wrong()

  const { data: learner } = await db
    .from('nf_video_learners')
    .select('id, name, pin_hash, left_at, failed_logins, locked_until')
    .eq('firm_id', firm.id)
    .eq('matricula', matricula)
    .maybeSingle()
  if (!learner) return wrong()

  if (learner.locked_until && Date.parse(learner.locked_until) > Date.now()) {
    const minutes = Math.ceil((Date.parse(learner.locked_until) - Date.now()) / 60000)
    return err(`Muitas tentativas. Tente de novo em ${minutes} min ou peça um novo PIN ao gestor.`, 429)
  }

  const expected = hashPin(firm.id, matricula, pin)
  if (!expected) return err('Configuração do servidor incompleta. Contate o suporte.', 500)

  if (!safeEqual(expected, learner.pin_hash)) {
    const failed = (learner.failed_logins || 0) + 1
    const lock = failed >= MAX_FAILED_LOGINS
    await db.from('nf_video_learners').update({
      failed_logins: lock ? 0 : failed,
      locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null,
    }).eq('id', learner.id)
    return wrong()
  }

  if (learner.left_at) return err('Seu acesso foi encerrado. Procure seu gestor.', 403)

  await db.from('nf_video_learners').update({ failed_logins: 0, locked_until: null }).eq('id', learner.id)

  const token = signLearnerToken(learner.id, firm.id)
  if (!token) return err('Configuração do servidor incompleta. Contate o suporte.', 500)

  return NextResponse.json({
    token,
    firstName: String(learner.name).trim().split(/\s+/)[0],
    firmName: firm.name,
  })
}

// ── Lista e abertura ─────────────────────────────────────────────────────────

async function list(s: LearnerSession) {
  const { data: videos } = await db
    .from('nf_video_trainings')
    .select('id, title, description, duration_seconds, pass_score, min_watch_pct')
    .eq('firm_id', s.firmId)
    .eq('status', 'published')
    .order('created_at')

  const ids = (videos || []).map(v => v.id)
  const { data: progress } = ids.length
    ? await db.from('nf_video_progress')
        .select('video_id, watched_seconds, attempts, best_score, approved')
        .eq('learner_id', s.learnerId).in('video_id', ids)
    : { data: [] as any[] }
  const byVideo = new Map((progress || []).map(p => [p.video_id, p]))

  return NextResponse.json({
    behavior: await behaviorState(s),
    videos: (videos || []).map(v => {
      const p = byVideo.get(v.id)
      return {
        id: v.id,
        title: v.title,
        description: v.description,
        durationSeconds: v.duration_seconds,
        passScore: v.pass_score,
        pct: p ? watchedPct(p.watched_seconds, v.duration_seconds) : 0,
        attempts: p?.attempts || 0,
        bestScore: p?.best_score ?? null,
        status: learnerStatus(p, v.duration_seconds, v.min_watch_pct),
      }
    }),
  })
}

/** Vídeo publicado da firma do colaborador, ou null. */
async function loadVideo(s: LearnerSession, videoId: unknown) {
  if (typeof videoId !== 'string' || !videoId) return null
  const { data } = await db
    .from('nf_video_trainings')
    .select('id, title, description, youtube_id, duration_seconds, pass_score, min_watch_pct, questions_per_attempt')
    .eq('id', videoId)
    .eq('firm_id', s.firmId)
    .eq('status', 'published')
    .maybeSingle()
  return data
}

async function loadProgress(s: LearnerSession, videoId: string) {
  const { data } = await db
    .from('nf_video_progress')
    .select('*')
    .eq('learner_id', s.learnerId)
    .eq('video_id', videoId)
    .maybeSingle()
  return data
}

function progressView(p: any, video: { duration_seconds: number; min_watch_pct: number }) {
  const pct = p ? watchedPct(p.watched_seconds, video.duration_seconds) : 0
  return {
    pct,
    maxPosition: p ? Number(p.max_position) : 0,
    approved: !!p?.approved,
    attempts: p?.attempts || 0,
    bestScore: p?.best_score ?? null,
    canQuiz: !p?.approved && pct >= video.min_watch_pct,
  }
}

async function open(s: LearnerSession, body: any) {
  const video = await loadVideo(s, body.videoId)
  if (!video) return err('Vídeo não encontrado.', 404)
  const p = await loadProgress(s, video.id)
  return NextResponse.json({
    video: {
      id: video.id,
      title: video.title,
      description: video.description,
      youtubeId: video.youtube_id,
      durationSeconds: video.duration_seconds,
      passScore: video.pass_score,
      minWatchPct: video.min_watch_pct,
    },
    progress: progressView(p, video),
  })
}

// ── Medição do vídeo ─────────────────────────────────────────────────────────

async function heartbeat(s: LearnerSession, body: any) {
  const video = await loadVideo(s, body.videoId)
  if (!video) return err('Vídeo não encontrado.', 404)

  let p = await loadProgress(s, video.id)
  if (!p) {
    const { data } = await db.from('nf_video_progress')
      .upsert({ learner_id: s.learnerId, video_id: video.id }, { onConflict: 'learner_id,video_id' })
      .select('*').single()
    p = data
  }
  if (!p) return err('Não foi possível registrar o progresso.', 500)
  // Aprovado não precisa mais medir: rever o vídeo é livre.
  if (p.approved) return NextResponse.json({ ...progressView(p, video), rejected: false })

  const now = Date.now()
  const secondsSinceLast = p.last_heartbeat_at ? (now - Date.parse(p.last_heartbeat_at)) / 1000 : null
  // Velocidade diferente de 1x detectada pelo player conta como alerta.
  const rateFlag = body.rate !== undefined && Number(body.rate) !== 1

  const verdict = judgeHeartbeat({
    ranges: (p.ranges || []) as Range[],
    maxPosition: Number(p.max_position),
    duration: video.duration_seconds,
    from: Number(body.from),
    to: Number(body.to),
    secondsSinceLast,
    sessionElapsed: p.session_started_at ? (now - Date.parse(p.session_started_at)) / 1000 : null,
    sessionContent: Number(p.session_content) || 0,
  })

  const stamp = new Date(now).toISOString()
  if (verdict.ok === false) {
    // Trecho inválido não conta. Avanço e pressa viram alerta para o gestor.
    const flagged = verdict.reason !== 'invalid' || rateFlag
    const { data } = await db.from('nf_video_progress').update({
      suspicious_count: p.suspicious_count + (flagged ? 1 : 0),
      last_heartbeat_at: stamp,
      updated_at: stamp,
    }).eq('id', p.id).select('*').single()
    return NextResponse.json({ ...progressView(data || p, video), rejected: true, reason: verdict.reason })
  }

  const { data } = await db.from('nf_video_progress').update({
    ranges: verdict.ranges,
    watched_seconds: verdict.watched,
    max_position: verdict.maxPosition,
    wall_seconds: p.wall_seconds + verdict.wallAdd,
    session_started_at: verdict.session.started ? stamp : p.session_started_at,
    session_content: verdict.session.content,
    suspicious_count: p.suspicious_count + (rateFlag ? 1 : 0),
    last_heartbeat_at: stamp,
    updated_at: stamp,
  }).eq('id', p.id).select('*').single()

  return NextResponse.json({ ...progressView(data || p, video), rejected: false })
}

// ── Prova ────────────────────────────────────────────────────────────────────

type Drawn = { id: string; order: number[] }

async function quizStart(s: LearnerSession, body: any) {
  const video = await loadVideo(s, body.videoId)
  if (!video) return err('Vídeo não encontrado.', 404)
  const p = await loadProgress(s, video.id)
  const view = progressView(p, video)
  if (view.approved) return err('Você já foi aprovado neste treinamento.')
  if (!view.canQuiz) return err(`A prova libera com ${video.min_watch_pct}% do vídeo assistido.`, 403)

  const { data: bank } = await db
    .from('nf_video_questions')
    .select('id, question, options')
    .eq('video_id', video.id)
    .eq('approved', true)
  if (!bank || bank.length === 0) return err('Este treinamento ainda não tem prova. Avise seu gestor.', 409)
  const byId = new Map(bank.map(q => [q.id, q]))

  // Prova aberta e não entregue é reaproveitada: recarregar a página não sorteia
  // outras perguntas (senão daria para "pescar" uma prova mais fácil).
  const { data: pending } = await db
    .from('nf_video_attempts')
    .select('id, questions')
    .eq('learner_id', s.learnerId).eq('video_id', video.id)
    .is('submitted_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let attemptId: string
  let drawn: Drawn[]
  const stillValid = pending && (pending.questions as Drawn[]).every(d => byId.has(d.id))
  if (pending && stillValid) {
    attemptId = pending.id
    drawn = pending.questions as Drawn[]
  } else {
    drawn = shuffle(bank).slice(0, Math.min(video.questions_per_attempt, bank.length)).map(q => ({
      id: q.id,
      order: shuffle((q.options as string[]).map((_, i) => i)),
    }))
    const { data: created, error } = await db
      .from('nf_video_attempts')
      .insert({ learner_id: s.learnerId, video_id: video.id, questions: drawn })
      .select('id').single()
    if (error || !created) return err('Não foi possível abrir a prova.', 500)
    attemptId = created.id
  }

  return NextResponse.json({
    attemptId,
    passScore: video.pass_score,
    questions: drawn.map(d => {
      const q = byId.get(d.id)!
      return { id: d.id, question: q.question, options: d.order.map(i => (q.options as string[])[i]) }
    }),
  })
}

async function quizSubmit(s: LearnerSession, body: any) {
  const video = await loadVideo(s, body.videoId)
  if (!video) return err('Vídeo não encontrado.', 404)
  if (typeof body.attemptId !== 'string') return err('Prova inválida.')

  const { data: attempt } = await db
    .from('nf_video_attempts')
    .select('id, questions, submitted_at')
    .eq('id', body.attemptId)
    .eq('learner_id', s.learnerId).eq('video_id', video.id)
    .maybeSingle()
  if (!attempt) return err('Prova não encontrada.', 404)
  if (attempt.submitted_at) return err('Esta prova já foi entregue.', 409)

  const p = await loadProgress(s, video.id)
  if (!p || p.approved) return err('Você já foi aprovado neste treinamento.')
  // Revalida na entrega: a prova só vale com o vídeo assistido NESTE ciclo.
  if (!progressView(p, video).canQuiz) return err(`A prova libera com ${video.min_watch_pct}% do vídeo assistido.`, 403)

  const drawn = attempt.questions as Drawn[]
  const answers = (body.answers && typeof body.answers === 'object') ? body.answers as Record<string, unknown> : {}
  const chosen: Record<string, number> = {}
  for (const d of drawn) {
    const a = Number(answers[d.id])
    if (!Number.isInteger(a) || a < 0 || a >= d.order.length) return err('Responda todas as perguntas.')
    chosen[d.id] = a
  }

  const { data: bank } = await db
    .from('nf_video_questions')
    .select('id, correct_index')
    .in('id', drawn.map(d => d.id))
  const correctById = new Map((bank || []).map(q => [q.id, q.correct_index]))

  // A alternativa marcada é a posição NA TELA; `order` devolve o índice original.
  const correct = drawn.filter(d => d.order[chosen[d.id]] === correctById.get(d.id)).length
  const score = Math.round((correct / drawn.length) * 100)
  const passed = score >= video.pass_score
  const stamp = new Date().toISOString()

  await db.from('nf_video_attempts')
    .update({ answers: chosen, score, passed, submitted_at: stamp })
    .eq('id', attempt.id)

  const base = {
    attempts: p.attempts + 1,
    best_score: Math.max(p.best_score ?? 0, score),
    updated_at: stamp,
  }
  await db.from('nf_video_progress').update(passed
    ? { ...base, approved: true, approved_at: stamp }
    // Reprovou: o vídeo volta a zero e a prova só reabre depois de assistir de novo.
    : { ...base, ranges: [], watched_seconds: 0, max_position: 0, last_heartbeat_at: null, session_started_at: null, session_content: 0, rewatch_count: p.rewatch_count + 1 },
  ).eq('id', p.id)

  // Sem gabarito na resposta: quem reprova vê a nota, não as respostas certas.
  return NextResponse.json({
    score, passed, correct, total: drawn.length, passScore: video.pass_score, attempt: p.attempts + 1,
  })
}

// ── Perfil comportamental (modelo DISC) ──────────────────────────────────────

function toResult(row: any): BehaviorResult {
  return {
    scores: row.scores,
    primary: row.primary_factor,
    secondary: row.secondary_factor || null,
    completedAt: row.completed_at,
  }
}

/** Situação da avaliação para o colaborador: se está ligada, se pode responder e o último resultado. */
async function behaviorState(s: LearnerSession) {
  const { data: settings } = await db
    .from('nf_firm_settings').select('behavior_enabled').eq('firm_id', s.firmId).maybeSingle()
  const enabled = !!settings?.behavior_enabled

  const { data: last } = await db
    .from('nf_behavior_assessments')
    .select('scores, primary_factor, secondary_factor, completed_at, retake_allowed')
    .eq('learner_id', s.learnerId).eq('status', 'completed')
    .order('completed_at', { ascending: false }).limit(1).maybeSingle()

  return {
    enabled,
    // Responde uma vez; para refazer, o gestor precisa liberar.
    canTake: enabled && (!last || !!last.retake_allowed),
    result: last ? toResult(last) : null,
  }
}

async function behaviorStart(s: LearnerSession) {
  const state = await behaviorState(s)
  if (!state.enabled) return err('A avaliação de perfil não está disponível.', 403)
  if (!state.canTake) return err('Você já respondeu esta avaliação. Para refazer, fale com seu gestor.', 409)

  // Avaliação em andamento é retomada com a mesma ordem sorteada.
  const { data: pending } = await db
    .from('nf_behavior_assessments')
    .select('id, item_order')
    .eq('learner_id', s.learnerId).eq('status', 'in_progress')
    .order('started_at', { ascending: false }).limit(1).maybeSingle()

  if (pending) {
    return NextResponse.json({ assessmentId: pending.id, groups: questionnaireView(pending.item_order as DrawnGroup[]) })
  }

  const drawn = drawQuestionnaire()
  const { data: created, error } = await db
    .from('nf_behavior_assessments')
    .insert({ firm_id: s.firmId, learner_id: s.learnerId, item_order: drawn })
    .select('id').single()
  if (error || !created) return err('Não foi possível abrir a avaliação.', 500)
  return NextResponse.json({ assessmentId: created.id, groups: questionnaireView(drawn) })
}

async function behaviorSubmit(s: LearnerSession, body: any) {
  const state = await behaviorState(s)
  if (!state.enabled) return err('A avaliação de perfil não está disponível.', 403)
  if (!state.canTake) return err('Você já respondeu esta avaliação. Para refazer, fale com seu gestor.', 409)
  if (typeof body.assessmentId !== 'string') return err('Avaliação inválida.')

  const { data: assessment } = await db
    .from('nf_behavior_assessments')
    .select('id, item_order, status')
    .eq('id', body.assessmentId).eq('learner_id', s.learnerId)
    .maybeSingle()
  if (!assessment) return err('Avaliação não encontrada.', 404)
  if (assessment.status !== 'in_progress') return err('Esta avaliação já foi entregue.', 409)

  const picks = resolvePicks(assessment.item_order as DrawnGroup[], body.answers)
  if (!picks) return err('Em cada grupo, marque a palavra que MAIS e a que MENOS descreve você.')

  const { scores, primary, secondary } = scoreBehavior(picks)
  const stamp = new Date().toISOString()

  // A liberação de refazer foi usada: as anteriores ficam só como histórico.
  await db.from('nf_behavior_assessments').update({ retake_allowed: false })
    .eq('learner_id', s.learnerId).eq('status', 'completed')

  await db.from('nf_behavior_assessments').update({
    status: 'completed', answers: picks, scores,
    primary_factor: primary, secondary_factor: secondary, completed_at: stamp,
  }).eq('id', assessment.id)

  const result: BehaviorResult = { scores, primary, secondary, completedAt: stamp }
  return NextResponse.json({ result })
}
