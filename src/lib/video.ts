import crypto from 'crypto'
import type { NextRequest } from 'next/server'
import { verifyJwt } from '@/lib/api-auth'

/**
 * Treinamento em vídeo — helpers SOMENTE SERVIDOR.
 *
 * O colaborador não é um nf_users: ele entra com matrícula + PIN e recebe um
 * token próprio (`kind: 'video_learner'`). Esse token não tem `sub`/`role`, então
 * não vale como sessão do app (getSession o rejeita) nem como JWT do Supabase.
 */

export type LearnerSession = { learnerId: string; firmId: string }

const LEARNER_TTL_SECONDS = 12 * 60 * 60

function secret(): string | null {
  return process.env.SUPABASE_JWT_SECRET || null
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

export function signLearnerToken(learnerId: string, firmId: string): string | null {
  const key = secret()
  if (!key) return null
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify({
    kind: 'video_learner', lid: learnerId, fid: firmId, iat: now, exp: now + LEARNER_TTL_SECONDS,
  }))
  const data = `${header}.${body}`
  return `${data}.${b64url(crypto.createHmac('sha256', key).update(data).digest())}`
}

export function getLearnerSession(req: NextRequest): LearnerSession | null {
  const key = secret()
  if (!key) return null
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const payload = verifyJwt(token, key)
  if (!payload || payload.kind !== 'video_learner' || !payload.lid || !payload.fid) return null
  return { learnerId: String(payload.lid), firmId: String(payload.fid) }
}

/** PIN de 4 dígitos, com zeros à esquerda. */
export function generatePin(): string {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0')
}

/**
 * HMAC do PIN amarrado à firma e à matrícula. Um PIN de 4 dígitos não resiste a
 * força bruta por si só; a proteção real é o segredo do servidor + o bloqueio
 * por tentativas no login.
 */
export function hashPin(firmId: string, matricula: number, pin: string): string | null {
  const key = secret()
  if (!key) return null
  return crypto.createHmac('sha256', key).update(`video-pin:${firmId}:${matricula}:${pin}`).digest('hex')
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

export { parseYouTubeId } from '@/lib/youtube'

export type Range = [number, number]

/** Junta um trecho novo aos já assistidos e devolve os trechos fundidos. */
export function mergeRange(ranges: Range[], from: number, to: number): Range[] {
  const all = [...ranges.filter(r => Array.isArray(r) && r.length === 2), [from, to] as Range]
    .map(([a, b]) => [Math.max(0, a), Math.max(0, b)] as Range)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
  const out: Range[] = []
  for (const [a, b] of all) {
    const last = out[out.length - 1]
    // 0,5 s de tolerância: batidas consecutivas não deixam frestas.
    if (last && a <= last[1] + 0.5) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

export function watchedSeconds(ranges: Range[], duration: number): number {
  const total = ranges.reduce((s, [a, b]) => s + (Math.min(b, duration) - Math.min(a, duration)), 0)
  return Math.min(duration, Math.max(0, total))
}

export function watchedPct(watched: number, duration: number): number {
  if (duration <= 0) return 0
  return Math.min(100, Math.floor((watched / duration) * 100))
}

export const HEARTBEAT = {
  /** Maior trecho aceito numa única batida (o cliente manda a cada ~5 s). */
  maxChunk: 12,
  /** Quanto o trecho pode começar à frente do ponto mais avançado já visto. */
  skipTolerance: 2.5,
  /**
   * Folga do relógio numa sessão: cobre a primeira batida (que chega ~5 s depois
   * do play) e a variação de rede. É acumulada, não por batida — atraso de uma
   * requisição no celular não vira falso alerta.
   */
  clockSlack: 11,
  /** Acima disso entre batidas, começa uma sessão nova (o relógio zera). */
  sessionGap: 60,
}

export type HeartbeatVerdict =
  | {
      ok: true; ranges: Range[]; watched: number; maxPosition: number; wallAdd: number
      /** Sessão de reprodução: `started` = esta batida abriu uma nova; `content` = segundos aceitos nela. */
      session: { started: boolean; content: number }
    }
  | { ok: false; reason: 'invalid' | 'skip' | 'fast' }

/**
 * Regra central da medição: decide se um trecho reportado pelo navegador conta.
 * Todos os tempos de relógio são DO SERVIDOR:
 *  - `secondsSinceLast`: desde a batida anterior (null = nunca houve);
 *  - `sessionElapsed`: desde o início da sessão de reprodução atual (null = sem sessão);
 *  - `sessionContent`: segundos de vídeo já aceitos nessa sessão.
 * Numa sessão, o vídeo aceito nunca passa do tempo de relógio + folga: é isso que
 * impede "assistir" mais rápido que 1x, mesmo forjando as chamadas.
 */
export function judgeHeartbeat(input: {
  ranges: Range[]; maxPosition: number; duration: number
  from: number; to: number
  secondsSinceLast: number | null; sessionElapsed: number | null; sessionContent: number
}): HeartbeatVerdict {
  const { ranges, maxPosition, duration, from, to, secondsSinceLast, sessionElapsed, sessionContent } = input
  if (![from, to].every(Number.isFinite)) return { ok: false, reason: 'invalid' }
  const chunk = to - from
  if (from < 0 || chunk <= 0 || chunk > HEARTBEAT.maxChunk || to > duration + 1.5) {
    return { ok: false, reason: 'invalid' }
  }
  // Pulou para um ponto que ainda não tinha assistido.
  if (from > maxPosition + HEARTBEAT.skipTolerance) return { ok: false, reason: 'skip' }

  const sameSession = secondsSinceLast !== null && secondsSinceLast <= HEARTBEAT.sessionGap && sessionElapsed !== null
  const elapsed = sameSession ? sessionElapsed! : 0
  const content = (sameSession ? sessionContent : 0) + chunk
  // O vídeo andou mais rápido que o relógio (velocidade alterada ou batida forjada).
  if (content > elapsed + HEARTBEAT.clockSlack) return { ok: false, reason: 'fast' }

  const merged = mergeRange(ranges, from, Math.min(to, duration))
  return {
    ok: true,
    ranges: merged,
    watched: Math.round(watchedSeconds(merged, duration)),
    maxPosition: Math.max(maxPosition, Math.min(to, duration)),
    wallAdd: Math.round(sameSession ? Math.min(secondsSinceLast!, 15) : chunk),
    session: { started: !sameSession, content },
  }
}

/** Embaralhamento de Fisher–Yates com fonte criptográfica. */
export function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export type LearnerStatus = 'nao_iniciou' | 'assistindo' | 'aguardando_prova' | 'reprovado' | 'aprovado'

export function learnerStatus(p: {
  approved: boolean; attempts: number; watched_seconds: number
} | null | undefined, duration: number, minWatchPct: number): LearnerStatus {
  if (!p) return 'nao_iniciou'
  if (p.approved) return 'aprovado'
  const pct = watchedPct(p.watched_seconds, duration)
  if (pct >= minWatchPct) return 'aguardando_prova'
  if (p.attempts > 0) return 'reprovado'
  return pct > 0 ? 'assistindo' : 'nao_iniciou'
}
