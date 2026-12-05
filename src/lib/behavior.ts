import { shuffle } from '@/lib/video'
import { FACTORS, type Factor } from '@/lib/behavior-profile'

/**
 * Perfil comportamental (modelo DISC) — questionário e correção. SOMENTE SERVIDOR:
 * este arquivo contém o gabarito (qual palavra pontua em qual fator).
 *
 * Formato de escolha forçada: 24 grupos de 4 palavras, uma por fator. Em cada
 * grupo a pessoa marca a que MAIS e a que MENOS a descreve. As palavras são
 * próprias desta plataforma (o modelo DISC é de domínio público; questionários
 * comerciais não foram copiados).
 */
export const GROUPS: Record<Factor, string>[] = [
  { D: 'Decidido', I: 'Comunicativo', S: 'Paciente', C: 'Cuidadoso' },
  { D: 'Direto', I: 'Entusiasmado', S: 'Calmo', C: 'Preciso' },
  { D: 'Competitivo', I: 'Sociável', S: 'Leal', C: 'Organizado' },
  { D: 'Determinado', I: 'Otimista', S: 'Constante', C: 'Analítico' },
  { D: 'Ousado', I: 'Persuasivo', S: 'Bom ouvinte', C: 'Detalhista' },
  { D: 'Firme', I: 'Animado', S: 'Cooperativo', C: 'Criterioso' },
  { D: 'Independente', I: 'Espontâneo', S: 'Tranquilo', C: 'Disciplinado' },
  { D: 'Objetivo', I: 'Expressivo', S: 'Confiável', C: 'Cauteloso' },
  { D: 'Exigente', I: 'Convincente', S: 'Estável', C: 'Lógico' },
  { D: 'Corajoso', I: 'Extrovertido', S: 'Compreensivo', C: 'Metódico' },
  { D: 'Assertivo', I: 'Inspirador', S: 'Prestativo', C: 'Sistemático' },
  { D: 'Focado em resultado', I: 'Bem-humorado', S: 'Moderado', C: 'Rigoroso' },
  { D: 'Rápido para agir', I: 'Caloroso', S: 'Previsível', C: 'Reservado' },
  { D: 'Desafiador', I: 'Falante', S: 'Conciliador', C: 'Perfeccionista' },
  { D: 'Persistente', I: 'Carismático', S: 'Acolhedor', C: 'Observador' },
  { D: 'Enérgico', I: 'Criativo', S: 'Ponderado', C: 'Formal' },
  { D: 'Resolutivo', I: 'Envolvente', S: 'Sereno', C: 'Exato' },
  { D: 'Líder', I: 'Amigável', S: 'Dedicado', C: 'Planejador' },
  { D: 'Franco', I: 'Alegre', S: 'Gentil', C: 'Prudente' },
  { D: 'Ambicioso', I: 'Motivador', S: 'Equilibrado', C: 'Questionador' },
  { D: 'Pioneiro', I: 'Aberto', S: 'Solidário', C: 'Minucioso' },
  { D: 'Autoconfiante', I: 'Divertido', S: 'Discreto', C: 'Racional' },
  { D: 'Prático', I: 'Articulado', S: 'Atencioso', C: 'Técnico' },
  { D: 'Incisivo', I: 'Empolgado', S: 'Cordial', C: 'Correto' },
]

/** Um grupo sorteado: qual grupo e em que ordem os fatores aparecem na tela. */
export type DrawnGroup = { g: number; order: Factor[] }

/** Sorteia a ordem dos grupos e das palavras dentro de cada grupo. */
export function drawQuestionnaire(): DrawnGroup[] {
  return shuffle(GROUPS.map((_, g) => g)).map(g => ({ g, order: shuffle(FACTORS) }))
}

/** O que vai para o navegador: só as palavras, na ordem sorteada. */
export function questionnaireView(drawn: DrawnGroup[]): { words: string[] }[] {
  return drawn.map(d => ({ words: d.order.map(f => GROUPS[d.g][f]) }))
}

export type Pick = { most: Factor; least: Factor }

/**
 * Converte as marcações da tela (posições) em fatores, validando tudo.
 * Devolve null se faltar resposta ou se "mais" e "menos" forem a mesma palavra.
 */
export function resolvePicks(drawn: DrawnGroup[], answers: unknown): Pick[] | null {
  if (!Array.isArray(answers) || answers.length !== drawn.length) return null
  const picks: Pick[] = []
  for (let i = 0; i < drawn.length; i++) {
    const most = Number(answers[i]?.most), least = Number(answers[i]?.least)
    const valid = (n: number) => Number.isInteger(n) && n >= 0 && n < drawn[i].order.length
    if (!valid(most) || !valid(least) || most === least) return null
    picks.push({ most: drawn[i].order[most], least: drawn[i].order[least] })
  }
  return picks
}

/**
 * Correção: por fator, (vezes escolhido como MAIS) − (vezes como MENOS), levado
 * a uma escala de 0 a 100 em que 50 é neutro. A soma dos quatro fatores é sempre
 * 200 — o resultado é relativo (o que predomina na pessoa), não uma nota.
 */
export function scoreBehavior(picks: Pick[]): { scores: Record<Factor, number>; primary: Factor; secondary: Factor | null } {
  const most: Record<Factor, number> = { D: 0, I: 0, S: 0, C: 0 }
  const least: Record<Factor, number> = { D: 0, I: 0, S: 0, C: 0 }
  for (const p of picks) { most[p.most]++; least[p.least]++ }
  const n = picks.length || 1
  const scores = { D: 0, I: 0, S: 0, C: 0 } as Record<Factor, number>
  for (const f of FACTORS) scores[f] = Math.round(((most[f] - least[f] + n) / (2 * n)) * 100)

  // Desempate: mais marcações como "MAIS"; persistindo, a ordem D, I, S, C.
  const ranked = [...FACTORS].sort((a, b) => scores[b] - scores[a] || most[b] - most[a] || FACTORS.indexOf(a) - FACTORS.indexOf(b))
  // Só há fator secundário quando ele também fica acima do ponto neutro.
  return { scores, primary: ranked[0], secondary: scores[ranked[1]] > 50 ? ranked[1] : null }
}
