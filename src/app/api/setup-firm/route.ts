import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as supabase, hasServiceRole } from '@/lib/supabase-admin'

// Seed de categorias por segmento
const CATEGORIES: Record<string, any[]> = {
  advocacia: [
    { name: 'Processos Operacionais', icon: '⚙️', color: '#3b82f6', sort_order: 1 },
    { name: 'Scripts de Atendimento', icon: '💬', color: '#10b981', sort_order: 2 },
    { name: 'Jurídico', icon: '⚖️', color: '#8b5cf6', sort_order: 3 },
    { name: 'Políticas Internas', icon: '📋', color: '#f59e0b', sort_order: 4 },
    { name: 'Onboarding', icon: '🎓', color: '#ef4444', sort_order: 5 },
  ],
  solar: [
    { name: 'Processos de Venda', icon: '💰', color: '#f59e0b', sort_order: 1 },
    { name: 'Instalação Técnica', icon: '🔧', color: '#3b82f6', sort_order: 2 },
    { name: 'Documentação e Projetos', icon: '📐', color: '#8b5cf6', sort_order: 3 },
    { name: 'Políticas e RH', icon: '📋', color: '#10b981', sort_order: 4 },
    { name: 'Onboarding', icon: '🎓', color: '#ef4444', sort_order: 5 },
  ],
  rh: [
    { name: 'Recrutamento e Seleção', icon: '🔎', color: '#8b5cf6', sort_order: 1 },
    { name: 'Integração (Onboarding)', icon: '🎓', color: '#10b981', sort_order: 2 },
    { name: 'Avaliação e Desenvolvimento', icon: '📈', color: '#3b82f6', sort_order: 3 },
    { name: 'Políticas Internas', icon: '📋', color: '#f59e0b', sort_order: 4 },
    { name: 'Rotinas de RH', icon: '⚙️', color: '#ef4444', sort_order: 5 },
  ],
  // Genérico: qualquer empresa. É também o fallback de segmento desconhecido.
  outro: [
    { name: 'Processos Operacionais', icon: '⚙️', color: '#3b82f6', sort_order: 1 },
    { name: 'Atendimento ao Cliente', icon: '💬', color: '#10b981', sort_order: 2 },
    { name: 'Vendas', icon: '💰', color: '#f59e0b', sort_order: 3 },
    { name: 'Políticas Internas', icon: '📋', color: '#8b5cf6', sort_order: 4 },
    { name: 'Onboarding', icon: '🎓', color: '#ef4444', sort_order: 5 },
  ],
}

// Documentos por segmento
const DOCS: Record<string, any[]> = {
  advocacia: [
    {
      cat: 0, title: 'Fluxo Operacional — Captação ao Protocolo INSS',
      tags: ['fluxo','operacional','captação'],
      requires_reading: true,
      content: `# Fluxo Operacional — Auxílio-Acidente\n\n## Etapa 1 — Captação (SDR de Captação)\n- Lead chega via tráfego pago\n- Primeiro contato em até 5 minutos\n- Qualificação inicial: acidente? sequela? INSS?\n- Se qualificado: encaminha para SDR de Qualificação\n\n## Etapa 2 — Qualificação Jurídica (SDR de Qualificação)\n- Verificar critérios J1–J5\n- J1: Qualidade de segurado\n- J2: Acidente de qualquer natureza\n- J3: Sequela permanente\n- J4: Não aposentado por invalidez pelo mesmo acidente\n- J5: Dentro do prazo de 5 anos\n- Se aprovado: encaminha para Closer\n\n## Etapa 3 — Documentação (Closer)\n- Solicitar documentos via checklist\n- Montar dossiê completo\n- Enviar ao Advogado Responsável\n\n## Etapa 4 — Análise e Contrato (Advogado Responsável)\n- Confirmar viabilidade\n- Calcular valor estimado\n- Assinar contrato com cliente\n\n## Etapa 5 — Protocolo INSS / Ação Judicial\n- Advogado conduz o processo jurídico\n- Gestor acompanha via dashboard`,
    },
    {
      cat: 1, title: 'Script de Primeiro Contato — WhatsApp',
      tags: ['script','whatsapp','captação'],
      requires_reading: true,
      content: `# Script de Primeiro Contato — WhatsApp\n\n## Abertura (até 5 min após lead entrar)\n\n> "Olá, [Nome]! Aqui é da [Escritório]. Vi que você tem interesse em verificar seu direito ao Auxílio-Acidente INSS. Posso te fazer 3 perguntas rápidas?"\n\n## Perguntas de Qualificação\n1. Você sofreu algum acidente (trabalho, trânsito, queda)?\n2. Ficou com alguma sequela permanente?\n3. Contribui ou contribuía para o INSS?\n\n## Se qualificado\n> "Ótimo! Você pode ter direito a um benefício mensal vitalício do INSS. Vou conectar você com nossa especialista. Posso agendar?"\n\n## Objeções\n\n**"Já faz muito tempo"** → O prazo é de 5 anos. Dentro desse período ainda tem direito.\n\n**"Já recebi do INSS"** → Auxílio-acidente é diferente do auxílio-doença. São cumuláveis.\n\n**"Vou pensar"** → A avaliação é gratuita. Só paga se ganhar (honorários de êxito).`,
    },
    {
      cat: 2, title: 'Qualificação Jurídica — Critérios J1 a J5',
      tags: ['jurídico','qualificação','b36','b94'],
      requires_reading: true,
      content: `# Qualificação Jurídica — Critérios J1 a J5\n\n## Valores 2026\n- Benefício: 50% do salário de benefício\n- Piso: R$ 810,50 | Teto: R$ 4.237,78\n- Duração: Vitalício até aposentadoria | Carência: Zero\n\n## Critério J1 — Qualidade de Segurado\nCLT, autônomo contribuinte, MEI, rural, doméstico.\nPeríodo de graça: 12 a 36 meses após última contribuição.\n\n## Critério J2 — Tipo de Acidente\n- B-36: acidente de qualquer natureza (sem CAT)\n- B-94: acidente de trabalho ou doença ocupacional (com CAT)\n\n## Critério J3 — Sequela Permanente\nDeve reduzir a capacidade para o trabalho habitual. Redução parcial já qualifica.\n\n## Critério J4 — Não Aposentado por Invalidez\nSe já aposentado por invalidez pelo mesmo acidente, não qualifica.\n\n## Critério J5 — Prescrição\nPrazo: 5 anos da data do acidente (Súmula 85 STJ).`,
    },
    {
      cat: 2, title: 'Checklist de Documentação — B-36 e B-94',
      tags: ['documentação','checklist','inss'],
      requires_reading: false,
      content: `# Checklist de Documentação\n\n## Documentos Universais\n- [ ] RG ou CNH (frente e verso)\n- [ ] CPF\n- [ ] Comprovante de residência (últimos 3 meses)\n- [ ] Extrato CNIS (app Meu INSS ou tel. 135)\n\n## B-36 — Acidente Não-Laboral\n- [ ] Laudo médico com CID e sequela descrita 🔴 Bloqueante\n- [ ] Exames de imagem com laudo do radiologista\n- [ ] Prontuário hospitalar do atendimento\n- [ ] Boletim de Ocorrência (se trânsito)\n\n## B-94 — Acidente de Trabalho\n- [ ] CAT — Comunicação de Acidente de Trabalho 🔴 Bloqueante\n- [ ] PPP — Perfil Profissiográfico Previdenciário 🔴 Bloqueante\n- [ ] Laudo médico com CID 🔴 Bloqueante\n- [ ] CTPS — Carteira de Trabalho\n\n## Dicas\n- Laudo sem CID: pedir ao médico que refaça\n- CAT não emitida: substituir por BO + prontuário + testemunhas\n- PPP: empregador tem 15 dias para fornecer`,
    },
    {
      cat: 3, title: 'Política de Honorários — Êxito Previdenciário',
      tags: ['honorários','política'],
      requires_reading: true, requires_signature: true,
      content: `# Política de Honorários\n\n## Modelo: Exclusivamente Êxito\nO cliente não paga nada antecipado. Honorários são cobrados apenas com resultado positivo.\n\n## Percentual\n30% sobre o valor total recebido (retroativo + 12 parcelas futuras).\n\n## O que está incluído\n- Análise de viabilidade (gratuita)\n- Instrução documental\n- Protocolo ou ajuizamento\n- Acompanhamento até recebimento\n\n## Repasse\n- Data: todo dia 10 do mês\n- Base: receita líquida do mês anterior`,
    },
    {
      cat: 4, title: 'Onboarding — SDR de Captação',
      tags: ['onboarding','captação','treinamento'],
      requires_reading: true,
      content: `# Onboarding — SDR de Captação\n\n## Bem-vindo(a)!\nSeu papel é o primeiro contato com o lead. Velocidade e empatia são fundamentais.\n\n## Sua missão\n1. Atender em até 5 minutos após o lead entrar\n2. Fazer as 3 perguntas de qualificação\n3. Encaminhar qualificados para o SDR de Qualificação\n\n## Leia nesta ordem\n1. 📄 Fluxo Operacional — entenda o processo completo\n2. 📄 Script de Primeiro Contato — aprenda o roteiro\n3. 📄 Qualificação Jurídica — entenda o produto\n\n## Metas\n- 100% dos leads atendidos no mesmo dia\n- Tempo de primeira resposta: < 5 minutos\n- Taxa de qualificação: ≥ 25%`,
    },
  ],

  solar: [
    {
      cat: 0, title: 'Fluxo Completo de Vendas — Energia Solar',
      tags: ['fluxo','vendas','solar'],
      requires_reading: true,
      content: `# Fluxo Completo de Vendas — Energia Solar\n\n## Etapa 1 — Captação\n- Lead chega via tráfego pago, indicação ou prospecção ativa\n- Primeiro contato em até 15 minutos\n- Qualificação: tipo de imóvel, conta de luz, forma de pagamento\n- Se qualificado: agendar visita técnica\n\n## Etapa 2 — Visita Técnica\n- Consultor vai ao local\n- Avalia: telhado, orientação, sombreamento, estrutura\n- Coleta conta de luz dos últimos 12 meses\n- Faz proposta técnica personalizada\n\n## Etapa 3 — Proposta e Fechamento\n- Apresentar: sistema, produção, economia, payback\n- Tratar objeções\n- Assinar contrato e cobrar entrada (se houver)\n\n## Etapa 4 — Projeto e Aprovação\n- Engenheiro elabora projeto elétrico\n- ART emitida\n- Protocolo na concessionária (prazo: 15–45 dias)\n\n## Etapa 5 — Instalação\n- Equipe técnica instala o sistema\n- Duração: 1 a 3 dias\n- Vistoria da concessionária\n\n## Etapa 6 — Pós-Venda\n- Acompanhamento da energização\n- Treinamento do cliente no app de monitoramento\n- Retorno em 30 dias para verificação`,
    },
    {
      cat: 0, title: 'Script de Abordagem — Primeiro Contato Solar',
      tags: ['script','captação','solar'],
      requires_reading: true,
      content: `# Script de Primeiro Contato — Energia Solar\n\n## Abertura (até 15 min após lead entrar)\n\n> "Olá, [Nome]! Aqui é da [Empresa]. Vi que você tem interesse em energia solar. Posso fazer algumas perguntas rápidas para verificar se faz sentido para o seu caso?"\n\n## Perguntas de Qualificação\n1. Qual é o valor médio da sua conta de luz por mês?\n2. É residência ou empresa?\n3. O imóvel é próprio ou alugado?\n4. Tem preferência por pagamento à vista ou financiado?\n\n## Perfis de qualificação\n- Conta ≥ R$200/mês: forte candidato\n- Imóvel próprio: ideal para instalação\n- À vista ou financiamento: ambos funcionam\n\n## Se qualificado\n> "Perfeito! Com esse consumo você pode economizar entre [X]% e [Y]% na conta todo mês. Quero te mostrar os números exatos. Posso agendar uma visita técnica gratuita?"\n\n## Objeções comuns\n\n**"É muito caro"**\n> Com financiamento a parcela fica menor que a economia mensal. É custo zero ou até lucro desde o primeiro mês.\n\n**"Minha conta é pequena"**\n> Com conta acima de R$200 já compensa. Vamos calcular o retorno específico para o seu caso.\n\n**"Vou pensar"**\n> Claro! A visita é gratuita e sem compromisso. Posso ligar amanhã para agendarmos?`,
    },
    {
      cat: 1, title: 'Checklist de Visita Técnica',
      tags: ['técnico','visita','instalação'],
      requires_reading: true,
      content: `# Checklist de Visita Técnica\n\n## Documentos para levar\n- [ ] Tablet ou laptop para apresentação da proposta\n- [ ] Trena ou medidor a laser\n- [ ] Câmera (ou celular com boa câmera)\n- [ ] Bússola (ou app de bússola)\n- [ ] Material da empresa (folder, cartão)\n\n## Avaliação do telhado\n- [ ] Orientação: Norte é ideal no Brasil / Sul é ineficiente\n- [ ] Inclinação: 15° a 25° é o ideal\n- [ ] Sombreamento: checar árvores, construções vizinhas, caixa d'água\n- [ ] Tipo de telha: cerâmica, metálica, fibrocimento, laje\n- [ ] Estrutura: verificar integridade (sem rachaduras ou folgas)\n- [ ] Área disponível: medir espaço útil para os painéis\n- [ ] Acesso para manutenção: escada ou trapeira disponível?\n\n## Elétrica\n- [ ] Localização do quadro de distribuição\n- [ ] Padrão de entrada da concessionária (monofásico/bifásico/trifásico)\n- [ ] Espaço para o inversor (local seco, ventilado, sombra)\n- [ ] Distância quadro → local do inversor\n\n## Coleta de dados\n- [ ] Conta de luz dos últimos 12 meses (foto ou valor médio)\n- [ ] CPF e dados do titular da conta de energia\n- [ ] Contato do responsável pela instalação (se diferente)\n\n## Fotos obrigatórias\n- [ ] Vista geral do telhado\n- [ ] Local de instalação dos painéis\n- [ ] Quadro elétrico\n- [ ] Padrão de entrada (relógio/medidor)\n- [ ] Local do inversor`,
    },
    {
      cat: 1, title: 'Processo de Instalação — Passo a Passo',
      tags: ['instalação','técnico','processo'],
      requires_reading: true,
      content: `# Processo de Instalação — Energia Solar\n\n## Cronograma de Entregas\n\n| Etapa | Prazo |\n|---|---|\n| Projeto elétrico + ART | Até 5 dias após contrato |\n| Protocolo na concessionária | Até 7 dias após projeto |\n| Aprovação da concessionária | 15–45 dias |\n| Compra de equipamentos | 5–10 dias após aprovação |\n| Instalação | 1–3 dias |\n| Vistoria da concessionária | 15–30 dias após instalação |\n| Energização | No dia da vistoria |\n\n## Instalação — Ordem de execução\n\n### Dia 1\n1. Instalar estrutura de fixação (trilhos/suportes)\n2. Montar os painéis fotovoltaicos\n3. Conexão dos strings (série/paralelo conforme projeto)\n\n### Dia 2\n4. Instalar inversor no local definido\n5. Passar cabeamento CC (painéis → inversor)\n6. Passar cabeamento CA (inversor → quadro)\n7. Instalar dispositivos de proteção (DPS, disjuntores)\n\n### Finalização\n8. Ligar sistema e verificar operação\n9. Configurar monitoramento remoto\n10. Registrar fotos de toda a instalação\n11. Preencher laudo técnico\n\n## Documentação pós-instalação\n- [ ] Fotos de toda a instalação\n- [ ] Laudo técnico assinado\n- [ ] Manual do sistema entregue ao cliente\n- [ ] App de monitoramento configurado\n- [ ] Solicitação de vistoria protocolada`,
    },
    {
      cat: 2, title: 'Documentação do Projeto Elétrico',
      tags: ['projeto','documentação','concessionária'],
      requires_reading: false,
      content: `# Documentação do Projeto Elétrico\n\n## Documentos necessários para protocolo na concessionária\n\n### Do cliente\n- [ ] RG ou CNH do titular da unidade consumidora\n- [ ] CPF do titular\n- [ ] Conta de energia recente\n- [ ] Escritura ou contrato de aluguel do imóvel\n\n### Técnicos\n- [ ] ART do engenheiro responsável\n- [ ] Projeto elétrico (unifilar + memorial descritivo)\n- [ ] Especificações dos equipamentos (datasheet dos painéis e inversor)\n- [ ] Nota fiscal dos equipamentos\n- [ ] Formulário da concessionária preenchido\n\n## Normas aplicáveis\n- ABNT NBR 16149: instalação de sistemas fotovoltaicos\n- ABNT NBR 16274: desempenho de sistemas fotovoltaicos\n- Resolução ANEEL 482/2012 e 687/2015 (microgeração)\n- REN 1000/2021 (nova regulamentação ANEEL)\n\n## Prazos legais\n- Concessionária tem 30 dias para análise do projeto\n- Após aprovação: 30 dias para vistoria\n- Após vistoria aprovada: 7 dias para troca do medidor\n\n## Exigências comuns que geram reprovação\n- ART sem anotação no CREA\n- Especificação de equipamentos divergente do instalado\n- Potência total acima do permitido sem parecer técnico\n- Falta de DPS (dispositivo de proteção contra surtos)`,
    },
    {
      cat: 3, title: 'Política de Garantia e Pós-Venda',
      tags: ['garantia','pós-venda','política'],
      requires_reading: true, requires_signature: true,
      content: `# Política de Garantia e Pós-Venda\n\n## Garantias do Sistema\n\n| Item | Garantia de Produto | Garantia de Desempenho |\n|---|---|---|\n| Painéis fotovoltaicos | 10–12 anos | 25–30 anos (≥80% da potência nominal) |\n| Inversor string | 5–10 anos | — |\n| Microinversor | 10–25 anos | — |\n| Estrutura de fixação | 10 anos | — |\n| Mão de obra / instalação | 1 ano | — |\n\n## O que cobre a garantia\n- Defeitos de fabricação\n- Falha prematura sem causa externa\n- Queda de desempenho abaixo do especificado\n\n## O que NÃO cobre\n- Danos por raio, granizo, incêndio (seguro patrimonial)\n- Vandalismo ou roubo\n- Manutenção inadequada (sujeira, sombreamento não informado)\n- Modificações feitas sem nossa autorização\n\n## Protocolo de Acionamento\n1. Cliente abre chamado via WhatsApp ou e-mail\n2. Técnico analisa remotamente (monitoramento)\n3. Se necessário: visita técnica em até 72h úteis\n4. Peças com defeito: substituídas sem custo dentro da garantia\n\n## Manutenção Preventiva Recomendada\n- Limpeza dos painéis: a cada 6 meses (seco) ou 3 meses (muita poeira)\n- Inspeção visual: anual\n- Verificação elétrica: a cada 2 anos`,
    },
    {
      cat: 3, title: 'Política Interna — Código de Conduta',
      tags: ['conduta','política','rh'],
      requires_reading: true, requires_signature: true,
      content: `# Código de Conduta\n\n## Valores da Empresa\n1. **Honestidade** — Nunca prometer economia ou geração que o sistema não pode entregar\n2. **Qualidade técnica** — Instalações dentro das normas ABNT, sem atalhos\n3. **Respeito** — Ao cliente, ao imóvel e à equipe\n4. **Comprometimento** — Prazos são sagrados. Atrasos devem ser comunicados com antecedência\n\n## Regras para o Consultor de Vendas\n- Não forçar fechamento. Cliente que fecha por pressão cancela.\n- Não prometer economia superior ao calculado\n- Não assinar contrato sem visita técnica realizada\n- Não disparar proposta sem aprovação do engenheiro\n\n## Regras para a Equipe Técnica\n- Chegar no horário combinado com o cliente\n- Limpar o local após a instalação\n- Foto de cada etapa da instalação (obrigatório)\n- Nunca improvisar — seguir o projeto aprovado\n- Dúvida técnica: ligar para o engenheiro antes de agir\n\n## Uso de EPI\nUso obrigatório em toda instalação:\n- Capacete\n- Cinto de segurança (em altura)\n- Luvas isolantes\n- Calçado com solado isolante`,
    },
    {
      cat: 4, title: 'Onboarding — Consultor de Vendas Solar',
      tags: ['onboarding','vendas','solar','treinamento'],
      requires_reading: true,
      content: `# Onboarding — Consultor de Vendas Solar\n\n## Bem-vindo(a)!\nVocê vai representar a empresa na ponta com o cliente. Credibilidade e conhecimento técnico básico fazem toda a diferença.\n\n## Sua missão\n1. Qualificar leads e agendar visitas técnicas\n2. Realizar a visita técnica e apresentar proposta\n3. Fechar contratos e passar para o time de instalação\n\n## Leia nesta ordem\n1. 📄 Fluxo Completo de Vendas — entenda o processo\n2. 📄 Script de Abordagem — aprenda a abordar o lead\n3. 📄 Checklist de Visita Técnica — saiba o que avaliar\n4. 📄 Política Interna — Código de Conduta\n\n## O que você precisa saber\n- Como funciona energia solar (básico)\n- Como calcular payback para o cliente\n- O que influencia na geração (orientação, sombreamento)\n- Como usar o app de monitoramento\n\n## Metas\n- Taxa de agendamento: ≥ 60% dos leads qualificados\n- Taxa de fechamento: ≥ 30% das visitas técnicas\n- NPS do cliente: ≥ 8`,
    },
    {
      cat: 4, title: 'Onboarding — Técnico Instalador Solar',
      tags: ['onboarding','técnico','instalação','treinamento'],
      requires_reading: true,
      content: `# Onboarding — Técnico Instalador\n\n## Bem-vindo(a)!\nVocê é responsável pela qualidade da instalação. Uma instalação bem feita gera indicações. Uma mal feita gera problema por anos.\n\n## Sua missão\n1. Instalar o sistema dentro das normas ABNT\n2. Documentar toda a instalação com fotos\n3. Treinar o cliente no uso do sistema\n\n## Leia nesta ordem\n1. 📄 Processo de Instalação — Passo a Passo\n2. 📄 Checklist de Visita Técnica\n3. 📄 Documentação do Projeto Elétrico\n4. 📄 Política de Garantia e Pós-Venda\n5. 📄 Código de Conduta\n\n## Equipamentos e EPIs obrigatórios\n- Cinto de segurança + talabarte\n- Capacete com jugular\n- Luvas isolantes classe 00\n- Calçado de segurança com solado isolante\n- Kit de ferramentas (chaves, alicate, multímetro)\n\n## Regra de ouro\nNunca improvisar. Se o projeto não está claro, ligue para o engenheiro ANTES de agir.\n\n## Metas de qualidade\n- Zero instalações fora da norma ABNT\n- 100% das instalações com fotos documentadas\n- Prazo de instalação: máximo 3 dias úteis`,
    },
  ],
  rh: [
    {
      cat: 0, title: 'Processo de Recrutamento e Seleção',
      tags: ['recrutamento','seleção','processo'],
      requires_reading: true,
      content: `# Processo de Recrutamento e Seleção\n\n## Etapa 1 — Abertura da vaga\n- O gestor solicita a vaga com: cargo, motivo (aumento de quadro ou substituição), faixa salarial e prazo\n- O RH valida a descrição do cargo e os requisitos obrigatórios e desejáveis\n\n## Etapa 2 — Divulgação\n- Divulgar primeiro internamente\n- Depois nos canais externos definidos pela empresa\n- O anúncio informa atividades, requisitos, jornada e local de trabalho\n\n## Etapa 3 — Triagem\n- Comparar cada currículo com os requisitos obrigatórios\n- Registrar o motivo de cada reprovação\n\n## Etapa 4 — Entrevistas\n1. Entrevista com o RH (perfil e valores)\n2. Entrevista com o gestor (técnica e rotina)\n3. Teste prático, quando o cargo exigir\n\n## Etapa 5 — Decisão e proposta\n- Gestor e RH decidem juntos, com base nos mesmos critérios para todos\n- A proposta é feita por escrito: cargo, salário, benefícios e data de início\n\n## Etapa 6 — Retorno aos candidatos\nTodo candidato entrevistado recebe um retorno, aprovado ou não.\n\n## Regras\n- Critérios iguais para todos os candidatos da mesma vaga\n- Nenhuma pergunta sobre religião, estado civil, filhos, saúde ou orientação pessoal\n- Dados de candidatos são usados só para o processo seletivo`,
    },
    {
      cat: 0, title: 'Roteiro de Entrevista por Competências',
      tags: ['entrevista','roteiro','competências'],
      requires_reading: true,
      content: `# Roteiro de Entrevista por Competências\n\n## Antes da entrevista\n- Releia o currículo e a descrição do cargo\n- Escolha de 3 a 5 competências essenciais para a vaga\n- Prepare as mesmas perguntas para todos os candidatos\n\n## Abertura (5 min)\n- Apresente-se e explique como será a conversa\n- Fale brevemente da empresa e da vaga\n\n## Perguntas por competência\nPeça exemplos reais, não opiniões. Use a estrutura **Situação → Ação → Resultado**.\n\n**Trabalho em equipe**\n> "Conte uma situação em que você discordou de um colega. O que fez e como terminou?"\n\n**Organização**\n> "Fale de uma semana em que tinha mais tarefas do que tempo. Como decidiu o que fazer primeiro?"\n\n**Resolução de problemas**\n> "Descreva um problema que você resolveu sem ter todas as informações."\n\n**Aprendizado**\n> "Qual foi a última coisa que precisou aprender rápido? Como fez?"\n\n## Encerramento\n- Abra espaço para perguntas do candidato\n- Informe as próximas etapas e o prazo de retorno\n\n## Depois da entrevista\n- Registre as respostas logo em seguida\n- Dê uma nota por competência, com a evidência que a justifica\n\n## Não perguntar\nReligião, estado civil, planos de ter filhos, saúde, idade ou qualquer tema sem relação com o trabalho.`,
    },
    {
      cat: 1, title: 'Plano de Integração — 30, 60 e 90 Dias',
      tags: ['onboarding','integração','novos colaboradores'],
      requires_reading: true,
      content: `# Plano de Integração — 30, 60 e 90 Dias\n\n## Antes do primeiro dia\n- [ ] Posto de trabalho, equipamentos e acessos prontos\n- [ ] Gestor e equipe avisados da chegada\n- [ ] Um colega definido como padrinho ou madrinha\n\n## Primeiro dia\n- Boas-vindas do gestor e apresentação da equipe\n- Entrega de equipamentos e acessos\n- Explicação de horários, intervalos e a quem recorrer\n- Início das leituras obrigatórias desta plataforma\n\n## Até 30 dias — Conhecer\n- Concluir as trilhas de treinamento obrigatórias\n- Acompanhar um colega nas rotinas do cargo\n- Conversa de alinhamento com o gestor ao fim de cada semana\n\n## Até 60 dias — Praticar\n- Assumir as tarefas do cargo com acompanhamento\n- Receber o primeiro feedback formal\n- Combinar com o gestor o que precisa melhorar\n\n## Até 90 dias — Entregar\n- Trabalhar com autonomia nas rotinas principais\n- Conversa de fechamento da integração com gestor e RH\n\n## Responsáveis\n| Quem | O quê |\n|---|---|\n| RH | Prepara a chegada e acompanha os marcos |\n| Gestor | Define tarefas, dá feedback e avalia |\n| Padrinho/Madrinha | Apoia no dia a dia |\n| Colaborador | Conclui as trilhas e pede ajuda quando precisar |`,
    },
    {
      cat: 2, title: 'Avaliação de Desempenho — Como Funciona',
      tags: ['avaliação','desempenho','gestão'],
      requires_reading: true,
      content: `# Avaliação de Desempenho — Como Funciona\n\n## Objetivo\nDeixar claro o que se espera de cada pessoa, reconhecer o que vai bem e combinar o que precisa melhorar.\n\n## Ciclo\n1. **Combinar metas** — gestor e colaborador definem as entregas do período\n2. **Acompanhar** — conversas curtas e frequentes ao longo do ciclo\n3. **Autoavaliação** — o colaborador avalia o próprio período\n4. **Avaliação do gestor** — com exemplos concretos\n5. **Conversa de feedback** — os dois comparam as avaliações\n6. **Plano de desenvolvimento** — próximos passos combinados\n\n## Critérios\n| Critério | O que observar |\n|---|---|\n| Entregas | Cumpriu o combinado, no prazo e com qualidade |\n| Colaboração | Ajuda a equipe e compartilha informação |\n| Responsabilidade | Assume o que faz e avisa problemas cedo |\n| Aprendizado | Busca melhorar e aplica o que aprende |\n\n## Escala\n1. Abaixo do esperado\n2. Parcialmente dentro do esperado\n3. Dentro do esperado\n4. Acima do esperado\n\n## Regras\n- Toda nota precisa de um exemplo que a justifique\n- A avaliação considera o período inteiro, não só as últimas semanas\n- O resultado é conversado pessoalmente, nunca só enviado por escrito`,
    },
    {
      cat: 2, title: 'Feedback e Plano de Desenvolvimento Individual',
      tags: ['feedback','pdi','desenvolvimento'],
      requires_reading: true,
      content: `# Feedback e Plano de Desenvolvimento Individual (PDI)\n\n## Como dar feedback\nUse a estrutura **Situação → Comportamento → Impacto**:\n\n> "Na reunião de ontem (situação), você apresentou os números já conferidos (comportamento), e isso evitou retrabalho da equipe (impacto)."\n\n## Boas práticas\n- Fale logo depois do fato, não meses depois\n- Feedback de melhoria é dado em particular\n- Descreva o que a pessoa fez, não o que ela "é"\n- Termine combinando o próximo passo\n\n## Como receber feedback\n- Ouça até o fim, sem se justificar\n- Peça um exemplo se não ficou claro\n- Agradeça e diga o que pretende fazer\n\n## Plano de Desenvolvimento Individual\nPreencha junto com o gestor depois da avaliação:\n\n| O que desenvolver | Como | Até quando | Como saberemos |\n|---|---|---|---|\n| Ex: organização de prazos | Usar agenda semanal de tarefas | 60 dias | Entregas no prazo por 2 meses |\n\n## Acompanhamento\nO gestor revisa o PDI com o colaborador a cada conversa de acompanhamento.`,
    },
    {
      cat: 3, title: 'Código de Conduta',
      tags: ['conduta','política','rh'],
      requires_reading: true, requires_signature: true,
      content: `# Código de Conduta\n\n## Nossos compromissos\n1. **Respeito** — com colegas, clientes e fornecedores\n2. **Honestidade** — nas informações, nos registros e nos prazos\n3. **Responsabilidade** — cumprir o combinado e avisar cedo quando não for possível\n4. **Sigilo** — dados de pessoas e da empresa não saem da empresa\n\n## No dia a dia\n- Cumprir a jornada e registrar o ponto corretamente\n- Cuidar dos equipamentos e do ambiente de trabalho\n- Usar os canais oficiais da empresa para assuntos de trabalho\n- Pedir ajuda quando tiver dúvida, antes de agir\n\n## Não é aceito\n- Assédio moral ou sexual\n- Discriminação de qualquer tipo\n- Compartilhar senhas, acessos ou dados pessoais de colegas\n- Usar informações da empresa em benefício próprio\n\n## Como relatar um problema\nProcure seu gestor ou o RH. O relato é tratado com sigilo e ninguém pode ser punido por relatar de boa-fé.`,
    },
    {
      cat: 4, title: 'Rotinas de RH — Férias, Ausências e Desligamento',
      tags: ['rotinas','férias','ausências','desligamento'],
      requires_reading: false,
      content: `# Rotinas de RH — Férias, Ausências e Desligamento\n\nEste documento descreve o fluxo interno. Prazos e direitos seguem a legislação e a convenção coletiva aplicáveis — confirme sempre com o RH ou a contabilidade.\n\n## Férias\n1. O colaborador combina o período com o gestor\n2. O gestor confirma que a equipe fica coberta e envia ao RH\n3. O RH registra, confere o período aquisitivo e formaliza o aviso\n4. O gestor organiza a passagem das tarefas antes da saída\n\n## Ausências e atrasos\n- Avise o gestor antes do início da jornada, sempre que possível\n- Entregue o atestado ou comprovante ao RH no prazo definido pela empresa\n- Ausência sem aviso é registrada e conversada com o gestor\n\n## Mudança de dados\nEndereço, telefone, conta bancária e dependentes: informe o RH assim que mudar.\n\n## Desligamento\n1. Gestor e RH alinham a decisão e a data\n2. A conversa é feita pessoalmente, pelo gestor, com o RH presente\n3. O RH conduz a documentação e os prazos legais\n4. Checklist de saída: devolução de equipamentos, crachá e encerramento de acessos\n5. Entrevista de desligamento, quando a pessoa aceitar\n\n## Entrevista de desligamento\n- O que funcionava bem?\n- O que fez você decidir sair (ou o que poderia ter sido diferente)?\n- O que recomendaria melhorar na área?`,
    },
  ],

  // Genérico: modelos neutros, escritos para o dono adaptar ao próprio negócio.
  outro: [
    {
      cat: 0, title: 'Como Documentar um Processo — Modelo Padrão',
      tags: ['processo','modelo','padrão'],
      requires_reading: true,
      content: `# Como Documentar um Processo — Modelo Padrão\n\nUse este modelo para registrar qualquer rotina da empresa. Um processo bem escrito permite que outra pessoa execute a tarefa sem precisar perguntar.\n\n## 1. Objetivo\nO que este processo entrega e por que ele existe.\n\n## 2. Responsável\nQuem executa e quem responde pelo resultado.\n\n## 3. Quando acontece\nGatilho (ex: novo pedido, início do mês) e frequência.\n\n## 4. Passo a passo\n1. Primeiro passo, com o verbo no início\n2. Segundo passo\n3. Terceiro passo\n\n## 5. Ferramentas e acessos\nSistemas, planilhas e senhas necessárias (nunca escreva a senha aqui — indique onde ela fica).\n\n## 6. Erros comuns\nO que costuma dar errado e como resolver.\n\n## 7. Indicador\nComo saber se o processo foi bem feito (prazo, qualidade, quantidade).\n\n## Boas práticas\n- Um processo por documento\n- Frases curtas e diretas\n- Revise sempre que a rotina mudar`,
    },
    {
      cat: 1, title: 'Padrão de Atendimento ao Cliente',
      tags: ['atendimento','cliente','padrão'],
      requires_reading: true,
      content: `# Padrão de Atendimento ao Cliente\n\n## Princípios\n1. **Rapidez** — responder todo contato no mesmo dia útil\n2. **Clareza** — explicar sem jargão e confirmar se o cliente entendeu\n3. **Responsabilidade** — quem atende acompanha até resolver ou passar adiante\n\n## Roteiro de atendimento\n1. Cumprimente e se apresente pelo nome\n2. Ouça o pedido até o fim, sem interromper\n3. Repita com suas palavras para confirmar o que foi pedido\n4. Diga o que será feito e em quanto tempo\n5. Registre o atendimento no sistema da empresa\n6. Retorne no prazo combinado, mesmo que ainda não tenha a solução\n\n## Quando o cliente reclama\n- Agradeça por avisar e não discuta\n- Peça desculpas pelo transtorno\n- Proponha uma solução ou um prazo para dar retorno\n- Avise o responsável se não puder resolver sozinho\n\n## O que nunca fazer\n- Prometer prazo que não depende de você\n- Deixar o cliente sem resposta\n- Falar mal de colegas ou de outros clientes`,
    },
    {
      cat: 2, title: 'Roteiro de Vendas — Do Primeiro Contato ao Fechamento',
      tags: ['vendas','roteiro','comercial'],
      requires_reading: true,
      content: `# Roteiro de Vendas — Do Primeiro Contato ao Fechamento\n\n## Etapa 1 — Primeiro contato\n- Responda o interessado o mais rápido possível\n- Apresente-se e pergunte como pode ajudar\n\n## Etapa 2 — Entender a necessidade\nPerguntas que ajudam:\n1. O que você está buscando resolver?\n2. Para quando precisa?\n3. Já usou algo parecido antes?\n\n## Etapa 3 — Apresentar a solução\n- Mostre apenas o que resolve o problema que o cliente contou\n- Explique o benefício antes do preço\n\n## Etapa 4 — Proposta\n- Envie por escrito: o que está incluído, valor, forma de pagamento e prazo\n- Combine uma data para retorno\n\n## Etapa 5 — Fechamento\n- Confirme os dados e registre a venda\n- Explique os próximos passos\n\n## Objeções comuns\n\n**"Está caro"** → Volte ao problema que será resolvido e compare com o custo de não resolver.\n\n**"Vou pensar"** → Pergunte o que falta para decidir e combine uma data de retorno.\n\n**"Vou ver com outra pessoa"** → Ofereça enviar um resumo por escrito para facilitar a conversa.`,
    },
    {
      cat: 3, title: 'Código de Conduta',
      tags: ['conduta','política','rh'],
      requires_reading: true, requires_signature: true,
      content: `# Código de Conduta\n\n## Nossos compromissos\n1. **Respeito** — com clientes, colegas e fornecedores\n2. **Honestidade** — não prometer o que não podemos cumprir\n3. **Responsabilidade** — cumprir prazos e avisar com antecedência quando não for possível\n4. **Sigilo** — informações de clientes e da empresa não saem da empresa\n\n## No dia a dia\n- Cumprir os horários combinados\n- Cuidar dos equipamentos e do ambiente de trabalho\n- Registrar o trabalho nos sistemas da empresa\n- Pedir ajuda quando tiver dúvida, antes de agir\n\n## Não é aceito\n- Discriminação ou assédio de qualquer tipo\n- Uso de dados de clientes para fins pessoais\n- Compartilhar senhas ou acessos\n\n## Dúvidas e denúncias\nProcure seu gestor ou a administração da empresa.`,
    },
    {
      cat: 4, title: 'Boas-vindas — Primeiros Passos na Empresa',
      tags: ['onboarding','boas-vindas','treinamento'],
      requires_reading: true,
      content: `# Boas-vindas — Primeiros Passos na Empresa\n\n## Bem-vindo(a)!\nEsta base reúne os processos, padrões e políticas da empresa. Sempre que tiver uma dúvida, procure aqui primeiro.\n\n## Sua primeira semana\n1. Conheça a equipe e quem é seu gestor direto\n2. Receba seus acessos aos sistemas\n3. Leia os documentos obrigatórios\n4. Acompanhe um colega na rotina antes de assumir sozinho\n\n## Leia nesta ordem\n1. 📄 Código de Conduta\n2. 📄 Padrão de Atendimento ao Cliente\n3. 📄 Como Documentar um Processo\n\n## Como usar esta plataforma\n- **Base de Conhecimento** — todos os documentos da empresa\n- **Treinamentos** — trilhas com leitura e quiz\n- **DocuChat** — tire dúvidas sobre os documentos com a IA\n\n## Dica\nAnote o que não estiver claro e avise seu gestor. Isso ajuda a melhorar os documentos para quem chegar depois.`,
    },
  ],
}

// Trilhas de treinamento por segmento
const TRAINING_PATHS: Record<string, any[]> = {
  advocacia: [
    {
      title: 'Onboarding — SDR de Captação',
      description: 'Trilha completa para novos SDRs de captação. Cobre scripts, fluxo e qualificação básica.',
      target_role: 'member',
      steps: [0, 1, 2], // índices dos docs
    },
    {
      title: 'Onboarding — SDR de Qualificação',
      description: 'Trilha para qualificadores. Foco nos critérios J1–J5 e documentação.',
      target_role: 'member',
      steps: [0, 2, 3],
    },
    {
      title: 'Processos e Políticas Internas',
      description: 'Trilha obrigatória para toda a equipe.',
      target_role: 'member',
      steps: [0, 4],
    },
  ],
  solar: [
    {
      title: 'Onboarding — Consultor de Vendas',
      description: 'Trilha completa para consultores de vendas. Scripts, visita técnica e processo de venda.',
      target_role: 'member',
      steps: [0, 1, 2],
    },
    {
      title: 'Onboarding — Técnico Instalador',
      description: 'Trilha para técnicos. Processo de instalação, normas e documentação.',
      target_role: 'member',
      steps: [3, 4, 5],
    },
    {
      title: 'Processos e Políticas da Empresa',
      description: 'Trilha obrigatória para toda a equipe.',
      target_role: 'member',
      steps: [0, 6],
    },
  ],
  rh: [
    {
      title: 'Integração de Novos Colaboradores',
      description: 'Trilha obrigatória para quem está chegando: plano de integração, conduta e rotinas de RH.',
      target_role: 'member',
      steps: [2, 5, 6],
    },
    {
      title: 'Formação de Gestores',
      description: 'Trilha para líderes: avaliação de desempenho, feedback e entrevista por competências.',
      target_role: 'member',
      steps: [3, 4, 1],
    },
    {
      title: 'Equipe de RH — Recrutamento',
      description: 'Trilha para o time de RH: processo seletivo, entrevista e integração.',
      target_role: 'member',
      steps: [0, 1, 2],
    },
  ],
  outro: [
    {
      title: 'Boas-vindas à Empresa',
      description: 'Trilha inicial para toda a equipe: primeiros passos, conduta e padrão de atendimento.',
      target_role: 'member',
      steps: [4, 3, 1],
    },
    {
      title: 'Atendimento e Vendas',
      description: 'Trilha para quem fala com clientes: atendimento, roteiro de vendas e registro de processos.',
      target_role: 'member',
      steps: [1, 2, 0],
    },
  ],
}

// Quizzes por segmento e step
const QUIZZES: Record<string, any[]> = {
  advocacia: [
    { q: 'Qual é o prazo máximo para primeiro contato com o lead?', opts: ['5 minutos','15 minutos','1 hora','24 horas'], a: 0 },
    { q: 'O critério J3 verifica o quê?', opts: ['Qualidade de segurado','Tipo de acidente','Sequela permanente','Prazo de prescrição'], a: 2 },
    { q: 'Qual é o prazo de prescrição do Auxílio-Acidente?', opts: ['1 ano','3 anos','5 anos','10 anos'], a: 2 },
    { q: 'O Auxílio-Acidente impede o segurado de trabalhar?', opts: ['Sim, sempre','Não, é pago além do salário','Depende da sequela','Apenas por 12 meses'], a: 1 },
    { q: 'Qual documento é bloqueante absoluto em ambas modalidades B-36 e B-94?', opts: ['CAT','CNIS','Laudo médico com CID','Boletim de Ocorrência'], a: 2 },
  ],
  solar: [
    { q: 'Qual orientação do telhado é ideal para energia solar no Brasil?', opts: ['Sul','Norte','Leste','Oeste'], a: 1 },
    { q: 'Qual é a inclinação ideal para painéis solares?', opts: ['0° a 5°','5° a 15°','15° a 25°','30° a 45°'], a: 2 },
    { q: 'Qual documento técnico é obrigatório para protocolo na concessionária?', opts: ['RG do cliente','ART do engenheiro','Nota fiscal do inversor','Foto do telhado'], a: 1 },
    { q: 'Em quantos dias a concessionária deve analisar o projeto após protocolo?', opts: ['7 dias','15 dias','30 dias','60 dias'], a: 2 },
    { q: 'O que o técnico deve fazer se o projeto não estiver claro antes de instalar?', opts: ['Improvisar com bom senso','Aguardar o cliente resolver','Ligar para o engenheiro antes de agir','Instalar e ajustar depois'], a: 2 },
  ],
  rh: [
    { q: 'Ao perceber que não vai cumprir um prazo combinado, o que fazer?', opts: ['Esperar o prazo vencer','Avisar o gestor com antecedência','Entregar incompleto sem avisar','Passar a tarefa a um colega sem falar'], a: 1 },
    { q: 'Qual estrutura é recomendada para dar feedback?', opts: ['Elogio → crítica → elogio','Situação → Comportamento → Impacto','Opinião → conselho → cobrança','Erro → culpado → punição'], a: 1 },
    { q: 'A quem recorrer para relatar assédio ou discriminação?', opts: ['A ninguém, para evitar problemas','Às redes sociais','Ao gestor ou ao RH, com sigilo','Apenas a colegas próximos'], a: 2 },
    { q: 'Em uma avaliação de desempenho, o que toda nota precisa ter?', opts: ['A aprovação dos colegas','Um exemplo concreto que a justifique','A mesma nota do ciclo anterior','Uma média com a equipe'], a: 1 },
    { q: 'Qual tipo de pergunta NÃO deve ser feita em uma entrevista de emprego?', opts: ['Sobre experiências anteriores','Sobre como resolveu um problema','Sobre planos de ter filhos','Sobre disponibilidade de horário'], a: 2 },
    { q: 'No plano de integração, o que se espera até os 90 dias?', opts: ['Conhecer só a própria mesa','Trabalhar com autonomia nas rotinas principais','Ser promovido','Avaliar o gestor'], a: 1 },
    { q: 'Na entrevista por competências, o que se pede ao candidato?', opts: ['Opiniões gerais sobre o mercado','Exemplos reais de situações vividas','Uma redação','Referências pessoais'], a: 1 },
  ],
  outro: [
    { q: 'Ao receber um contato de cliente, qual é o prazo padrão de resposta?', opts: ['No mesmo dia útil','Em até uma semana','Quando sobrar tempo','Só se o cliente insistir'], a: 0 },
    { q: 'O que fazer quando você não consegue resolver o pedido do cliente sozinho?', opts: ['Ignorar o pedido','Prometer um prazo qualquer','Avisar o responsável e dar retorno ao cliente','Pedir para o cliente ligar depois'], a: 2 },
    { q: 'Onde ficam os processos e políticas da empresa?', opts: ['Na memória de cada um','Na Base de Conhecimento','Em conversas de WhatsApp','Não ficam registrados'], a: 1 },
    { q: 'Qual atitude NÃO é aceita pelo Código de Conduta?', opts: ['Pedir ajuda quando tem dúvida','Compartilhar senhas ou acessos','Registrar o trabalho no sistema','Avisar atrasos com antecedência'], a: 1 },
    { q: 'Diante da objeção "vou pensar", o que o roteiro de vendas orienta?', opts: ['Dar desconto imediatamente','Encerrar o contato','Perguntar o que falta para decidir e combinar um retorno','Insistir até o cliente fechar'], a: 2 },
  ],
}

export async function POST(req: NextRequest) {
  const { firmId, segment } = await req.json()

  if (!firmId || !segment) {
    return NextResponse.json({ error: 'firmId e segment são obrigatórios' }, { status: 400 })
  }

  // Sem a service role o cliente cai na anon key e o RLS barra todos os inserts
  // SEM erro visível — foi assim que um preview criou uma empresa vazia dizendo
  // "configurada". Falhar aqui deixa o problema explícito.
  if (!hasServiceRole) {
    console.error('[setup-firm] SUPABASE_SERVICE_ROLE_KEY ausente no ambiente')
    return NextResponse.json({ error: 'Configuração do servidor incompleta.' }, { status: 500 })
  }

  // Idempotente: firma que já tem conteúdo não é populada de novo (a rota é
  // pública; sem isto, chamá-la duas vezes duplicaria tudo).
  const { count: existing } = await supabase
    .from('nf_categories').select('id', { count: 'exact', head: true }).eq('firm_id', firmId)
  if (existing) {
    return NextResponse.json({ ok: true, skipped: true, created: { categories: 0, documents: 0, training_paths: 0 } })
  }

  // Segmento sem pacote próprio recebe o conteúdo genérico (nunca o de advocacia).
  const cats = CATEGORIES[segment] || CATEGORIES.outro
  const docs = DOCS[segment] || DOCS.outro
  const paths = TRAINING_PATHS[segment] || TRAINING_PATHS.outro
  const quizzes = QUIZZES[segment] || QUIZZES.outro

  try {
  
  // 0.5. Criar cargos por segmento
  const ROLES: Record<string, any[]> = {
    advocacia: [
      { name: 'Advogado Responsável', access_level: 'admin',  is_default: false, sort_order: 1 },
      { name: 'Gestor Operacional',   access_level: 'admin',  is_default: false, sort_order: 2 },
      { name: 'SDR de Captação',      access_level: 'member', is_default: true,  sort_order: 3 },
      { name: 'SDR de Qualificação',  access_level: 'member', is_default: false, sort_order: 4 },
      { name: 'Closer e Documentação',access_level: 'editor', is_default: false, sort_order: 5 },
    ],
    solar: [
      { name: 'Gestor Comercial',     access_level: 'admin',  is_default: false, sort_order: 1 },
      { name: 'Consultor de Vendas',  access_level: 'member', is_default: true,  sort_order: 2 },
      { name: 'Técnico de Instalação',access_level: 'member', is_default: false, sort_order: 3 },
      { name: 'Coordenador Técnico',  access_level: 'editor', is_default: false, sort_order: 4 },
      { name: 'Analista de Projetos', access_level: 'editor', is_default: false, sort_order: 5 },
    ],
    rh: [
      { name: 'Gestor de RH',          access_level: 'admin',  is_default: false, sort_order: 1 },
      { name: 'Analista de RH',        access_level: 'editor', is_default: false, sort_order: 2 },
      { name: 'Recrutador',            access_level: 'editor', is_default: false, sort_order: 3 },
      { name: 'Líder de Equipe',       access_level: 'member', is_default: false, sort_order: 4 },
      { name: 'Colaborador',           access_level: 'member', is_default: true,  sort_order: 5 },
    ],
    outro: [
      { name: 'Diretor / Sócio',       access_level: 'admin',  is_default: false, sort_order: 1 },
      { name: 'Gestor',                access_level: 'admin',  is_default: false, sort_order: 2 },
      { name: 'Colaborador',           access_level: 'member', is_default: true,  sort_order: 3 },
      { name: 'Atendimento',           access_level: 'member', is_default: false, sort_order: 4 },
      { name: 'Vendas',                access_level: 'member', is_default: false, sort_order: 5 },
      { name: 'Administrativo',        access_level: 'editor', is_default: false, sort_order: 6 },
    ],
  }
  const segmentRoles = ROLES[segment] || ROLES.outro
  await supabase.from('nf_roles').insert(
    segmentRoles.map(r => ({ ...r, firm_id: firmId, segment }))
  )

  // 1. Criar categorias
    const { data: createdCats, error: catError } = await supabase
      .from('nf_categories')
      .insert(cats.map(c => ({ ...c, firm_id: firmId })))
      .select()
    if (catError || !createdCats?.length) throw new Error(catError?.message || 'Categorias não foram criadas.')

    const catIds = (createdCats || []).map(c => c.id)

    // 2. Criar documentos
    const docsToInsert = docs.map((d, i) => ({
      firm_id: firmId,
      category_id: catIds[d.cat] || null,
      title: d.title,
      content: d.content,
      status: 'published',
      tags: d.tags || [],
      requires_reading: d.requires_reading || false,
      requires_signature: d.requires_signature || false,
      allowed_roles: ['admin', 'editor', 'member'],
      view_count: 0,
    }))

    const { data: createdDocs, error: docError } = await supabase
      .from('nf_documents')
      .insert(docsToInsert)
      .select()
    if (docError || !createdDocs?.length) throw new Error(docError?.message || 'Documentos não foram criados.')

    const docIds = (createdDocs || []).map(d => d.id)

    // 3. Criar trilhas de treinamento
    for (const path of paths) {
      const { data: createdPath } = await supabase
        .from('nf_training_paths')
        .insert({
          firm_id: firmId,
          title: path.title,
          description: path.description,
          target_role: path.target_role,
          is_active: true,
        })
        .select()
        .single()

      if (!createdPath) continue

      // Criar steps com quizzes
      const steps = path.steps
        .map((docIdx: number, stepOrder: number) => ({
          path_id: createdPath.id,
          document_id: docIds[docIdx] || null,
          title: docs[docIdx]?.title || `Etapa ${stepOrder + 1}`,
          description: `Leia o documento e responda o quiz para avançar.`,
          step_order: stepOrder + 1,
          quiz_json: {
            questions: quizzes
              .slice(stepOrder * 2, stepOrder * 2 + 3)
              .map(q => ({ q: q.q, options: q.opts, answer: q.a }))
          },
        }))

      await supabase.from('nf_training_steps').insert(steps)
    }

    // 4. Criar settings da firma
    await supabase.from('nf_firm_settings').upsert({
      firm_id: firmId,
      brand_color: segment === 'solar' ? '#f59e0b' : '#d4a017',
    }, { onConflict: 'firm_id' })

    return NextResponse.json({
      ok: true,
      created: {
        categories: catIds.length,
        documents: docIds.length,
        training_paths: paths.length,
      }
    })

  } catch (error: any) {
    console.error('Setup error:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
