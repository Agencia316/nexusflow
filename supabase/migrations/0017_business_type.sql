-- Cadastro de qualquer empresa (segmento "outro"): ramo de atuação em texto
-- livre, informado no cadastro. Coluna opcional — segmentos com pacote próprio
-- (advocacia, solar) continuam sem preencher.
alter table public.nf_firms add column if not exists business_type text;

comment on column public.nf_firms.business_type is
  'Ramo de atuação informado no cadastro quando segment = ''outro''. Usado no contexto da IA.';
