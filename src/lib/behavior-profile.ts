/**
 * Perfil comportamental (modelo DISC) — textos e tipos. Sem dependência de
 * servidor: usado pelas rotas e pelas telas. O gabarito do questionário
 * (qual palavra pontua em qual fator) NÃO fica aqui — ver src/lib/behavior.ts.
 */

export type Factor = 'D' | 'I' | 'S' | 'C'
export const FACTORS: Factor[] = ['D', 'I', 'S', 'C']

export type BehaviorResult = {
  /** 0 a 100 por fator; 50 é o ponto neutro. */
  scores: Record<Factor, number>
  primary: Factor
  secondary: Factor | null
  completedAt: string
}

export const FACTOR_INFO: Record<Factor, {
  name: string
  /** Classe de cor (Tailwind) da barra do fator. */
  bar: string
  text: string
  summary: string
  strengths: string[]
  attention: string[]
  communicate: string[]
}> = {
  D: {
    name: 'Dominância',
    bar: 'bg-red-500',
    text: 'text-red-400',
    summary: 'Foco em resultado e em resolver. Decide rápido, gosta de desafio e de autonomia.',
    strengths: ['Toma decisões e assume a frente', 'Mantém o foco no resultado', 'Lida bem com pressão e metas'],
    attention: ['Pode parecer impaciente ou direto demais', 'Tende a ouvir pouco antes de decidir', 'Pode atropelar detalhes e etapas'],
    communicate: ['Vá direto ao ponto e ao resultado esperado', 'Dê autonomia sobre o "como"', 'Traga opções em vez de só problemas'],
  },
  I: {
    name: 'Influência',
    bar: 'bg-amber-500',
    text: 'text-amber-400',
    summary: 'Foco em pessoas e em convencer. Comunica com facilidade, anima o grupo e gosta de reconhecimento.',
    strengths: ['Cria conexão e engaja a equipe', 'Comunica ideias com entusiasmo', 'Traz otimismo e energia'],
    attention: ['Pode perder o foco em tarefas longas', 'Tende a prometer mais do que cabe no prazo', 'Pode evitar conversas difíceis'],
    communicate: ['Reserve tempo para conversar, não só instruir', 'Reconheça em público o que foi bem', 'Combine prazos e próximos passos por escrito'],
  },
  S: {
    name: 'Estabilidade',
    bar: 'bg-green-500',
    text: 'text-green-400',
    summary: 'Foco em constância e em colaborar. É paciente, confiável e prefere ambiente previsível.',
    strengths: ['Mantém o ritmo e termina o que começa', 'Escuta e apoia os colegas', 'Traz calma em momentos tensos'],
    attention: ['Pode resistir a mudanças repentinas', 'Tende a não dizer quando discorda', 'Pode demorar a pedir ajuda'],
    communicate: ['Avise mudanças com antecedência e explique o motivo', 'Pergunte a opinião diretamente', 'Dê tempo para se adaptar'],
  },
  C: {
    name: 'Conformidade',
    bar: 'bg-blue-500',
    text: 'text-blue-400',
    summary: 'Foco em qualidade e em fazer certo. É analítico, organizado e segue padrões e regras.',
    strengths: ['Entrega com precisão e atenção ao detalhe', 'Analisa antes de agir', 'Segue e melhora processos'],
    attention: ['Pode demorar a decidir sem todos os dados', 'Tende a ser muito crítico consigo e com os outros', 'Pode se fechar em situações de conflito'],
    communicate: ['Traga dados, critérios e exemplos', 'Explique o padrão de qualidade esperado', 'Dê tempo para analisar antes de cobrar resposta'],
  },
}

/** "D" ou "D/I" — fator principal e, se houver, o secundário. */
export function profileLabel(r: { primary: Factor; secondary: Factor | null }): string {
  return r.secondary ? `${r.primary}/${r.secondary}` : r.primary
}

export const BEHAVIOR_DISCLAIMER =
  'Autoavaliação de estilo comportamental no modelo DISC. Descreve preferências, não capacidade. Não é teste psicológico e não deve ser usada sozinha para contratar, promover ou desligar alguém.'
