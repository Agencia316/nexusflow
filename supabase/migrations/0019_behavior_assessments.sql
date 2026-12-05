-- Perfil comportamental (modelo DISC) dos colaboradores do treinamento em vídeo.
--
-- Mesmo regime das tabelas nf_video_*: acesso só pelas rotas /api/video/*
-- (service role); RLS ligado e sem policies.

create table if not exists public.nf_behavior_assessments (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.nf_firms(id) on delete cascade,
  learner_id uuid not null references public.nf_video_learners(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  -- Ordem sorteada dos grupos e das palavras: [{g, order:['D','I','S','C']}].
  item_order jsonb not null,
  answers jsonb,
  -- {D, I, S, C} de 0 a 100 (50 = neutro).
  scores jsonb,
  primary_factor text check (primary_factor in ('D', 'I', 'S', 'C')),
  secondary_factor text check (secondary_factor in ('D', 'I', 'S', 'C')),
  -- O gestor libera uma nova avaliação; a anterior continua no histórico.
  retake_allowed boolean not null default false,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists nf_behavior_assessments_learner_idx on public.nf_behavior_assessments (learner_id);
create index if not exists nf_behavior_assessments_firm_idx on public.nf_behavior_assessments (firm_id);

alter table public.nf_behavior_assessments enable row level security;

-- A avaliação só aparece para os colaboradores quando o gestor liga.
alter table public.nf_firm_settings add column if not exists behavior_enabled boolean not null default false;
