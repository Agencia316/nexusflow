-- Treinamento em vídeo com acompanhamento.
--
-- O colaborador NÃO é um nf_users: entra por um link único da empresa com
-- matrícula + PIN gerados pela plataforma. Todo acesso a estas tabelas passa
-- pelas rotas /api/video/* (service role); por isso o RLS fica ligado e SEM
-- policies — anon e authenticated não leem nem gravam nada direto.

create table if not exists public.nf_video_trainings (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.nf_firms(id) on delete cascade,
  title text not null,
  description text not null default '',
  youtube_id text not null,
  duration_seconds integer not null check (duration_seconds > 0),
  pass_score integer not null default 70 check (pass_score between 1 and 100),
  min_watch_pct integer not null default 95 check (min_watch_pct between 1 and 100),
  questions_per_attempt integer not null default 10 check (questions_per_attempt between 1 and 50),
  transcript text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);
create index if not exists nf_video_trainings_firm_idx on public.nf_video_trainings (firm_id);

create table if not exists public.nf_video_questions (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.nf_video_trainings(id) on delete cascade,
  question text not null,
  options jsonb not null,
  correct_index integer not null check (correct_index >= 0),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists nf_video_questions_video_idx on public.nf_video_questions (video_id);

create table if not exists public.nf_video_learners (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.nf_firms(id) on delete cascade,
  matricula integer not null,
  name text not null,
  sector text not null default '',
  -- HMAC do PIN com o segredo do servidor; o PIN em si nunca é gravado.
  pin_hash text not null,
  joined_at date not null default current_date,
  left_at date,
  failed_logins integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  unique (firm_id, matricula)
);

create table if not exists public.nf_video_progress (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.nf_video_learners(id) on delete cascade,
  video_id uuid not null references public.nf_video_trainings(id) on delete cascade,
  -- Trechos realmente reproduzidos no ciclo atual: [[inicio, fim], ...] em segundos.
  ranges jsonb not null default '[]'::jsonb,
  watched_seconds integer not null default 0,
  max_position numeric not null default 0,
  wall_seconds integer not null default 0,
  suspicious_count integer not null default 0,
  rewatch_count integer not null default 0,
  last_heartbeat_at timestamptz,
  -- Sessão de reprodução atual: o vídeo aceito nela não passa do relógio do servidor.
  session_started_at timestamptz,
  session_content numeric not null default 0,
  attempts integer not null default 0,
  best_score integer,
  approved boolean not null default false,
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (learner_id, video_id)
);
create index if not exists nf_video_progress_video_idx on public.nf_video_progress (video_id);

create table if not exists public.nf_video_attempts (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.nf_video_learners(id) on delete cascade,
  video_id uuid not null references public.nf_video_trainings(id) on delete cascade,
  -- Perguntas sorteadas e a ordem embaralhada das alternativas: [{id, order:[...]}].
  questions jsonb not null,
  answers jsonb,
  score integer,
  passed boolean,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists nf_video_attempts_learner_video_idx on public.nf_video_attempts (learner_id, video_id);

alter table public.nf_video_trainings enable row level security;
alter table public.nf_video_questions enable row level security;
alter table public.nf_video_learners  enable row level security;
alter table public.nf_video_progress  enable row level security;
alter table public.nf_video_attempts  enable row level security;
