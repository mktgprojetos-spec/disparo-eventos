-- =====================================================================
-- Disparo Eventos — schema completo (Supabase / Postgres)
-- Cole este arquivo inteiro no Supabase: SQL Editor → New query → Run.
-- Pode ser executado de novo sem perder dados (usa "if not exists").
-- =====================================================================

create extension if not exists pgcrypto;
set client_min_messages = warning;

-- ---------------------------------------------------------------------
-- Configuração (linha única)
-- ---------------------------------------------------------------------
create table if not exists config (
  id int primary key default 1 check (id = 1),
  limite_diario int not null default 50,
  rodape text not null default 'Para não receber mais, responda SAIR',
  whatsapp_api_ativa boolean not null default false,
  atualizado_em timestamptz not null default now()
);
insert into config (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------
-- Base geral de contatos (reaproveitável entre eventos)
-- ---------------------------------------------------------------------
create table if not exists contatos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  empresa text,
  cargo text,
  email text,
  telefone text,              -- normalizado: 55 + DDD + número
  telefone_original text,     -- como veio no arquivo
  linkedin text,
  linkedin_empresa text,
  funcionarios text,
  faturamento text,
  equipe_vendas text,
  como_soube text,
  origem text,                -- eventos anteriores ("Evolution 1 / Evolution 2")
  observacoes text,
  extras jsonb not null default '{}'::jsonb,  -- colunas não reconhecidas
  opt_out boolean not null default false,
  opt_out_em timestamptz,
  revisao text,               -- motivo de revisão (sem telefone, inválido, possível duplicado)
  revisao_ref uuid,           -- contato relacionado (duplicado)
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists contatos_email_idx on contatos (lower(email));
create index if not exists contatos_tel_idx on contatos (telefone);
create index if not exists contatos_revisao_idx on contatos (revisao) where revisao is not null;

-- ---------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------
create table if not exists eventos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  data_hora timestamptz,
  local text,
  link_inscricao text,
  link_pesquisa text,
  status text not null default 'rascunho'
    check (status in ('rascunho','convidando','realizado','encerrado')),
  filtro_lista jsonb,         -- último filtro usado para montar a lista
  criado_em timestamptz not null default now()
);

-- Etapas da cadência: 1 Convite, 2 Lembrete 1, 3 Lembrete 2, 4 Pós-evento (pesquisa)
create table if not exists etapas (
  evento_id uuid not null references eventos(id) on delete cascade,
  etapa smallint not null check (etapa between 1 and 4),
  data_planejada date,
  variacoes text[] not null default '{}',
  primary key (evento_id, etapa)
);

-- ---------------------------------------------------------------------
-- Participação do contato no evento (lista de disparo + status)
-- ---------------------------------------------------------------------
create table if not exists participacoes (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos(id) on delete cascade,
  contato_id uuid not null references contatos(id) on delete cascade,
  status text not null default 'Pendente' check (status in (
    'Pendente','Enviada','Não recebida','Clicou','Respondeu','Inscrito',
    'Aprovado','Lista de espera','Cancelou','Opt-out','Compareceu','Faltou')),
  codigo text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,8),
  enviada1_em timestamptz,
  enviada2_em timestamptz,
  enviada3_em timestamptz,
  pos_enviada_em timestamptz,
  clicou_em timestamptz,
  cliques int not null default 0,
  respondeu_em timestamptz,
  inscrito_em timestamptz,
  aprovado_em timestamptz,
  cancelou_em timestamptz,
  presenca_em timestamptz,
  nao_listado boolean not null default false,
  observacao text,
  -- preenchidos pelo app antes de um UPDATE, lidos pelo gatilho de histórico
  origem_alteracao text,
  obs_alteracao text,
  criado_em timestamptz not null default now(),
  unique (evento_id, contato_id)
);
create index if not exists part_evento_idx on participacoes (evento_id);

-- Histórico de alterações de status
create table if not exists historico (
  id bigint generated always as identity primary key,
  participacao_id uuid not null references participacoes(id) on delete cascade,
  de text,
  para text not null,
  origem text,         -- manual | lote | importação | clique | envio | webhook | desfazer
  observacao text,
  em timestamptz not null default now()
);
create index if not exists hist_part_idx on historico (participacao_id);

-- Envios (wa.me hoje, API oficial amanhã)
create table if not exists envios (
  id bigint generated always as identity primary key,
  participacao_id uuid not null references participacoes(id) on delete cascade,
  etapa smallint not null,
  canal text not null default 'wa.me',  -- 'wa.me' | 'api'
  variacao smallint,
  texto text,
  enviado_em timestamptz not null default now(),
  status_entrega text,                  -- preenchido pela API oficial: entregue | lido | falhou
  externo_id text                       -- id da mensagem na API oficial
);
create index if not exists envios_dia_idx on envios (enviado_em);

-- Cliques no link curto
create table if not exists cliques (
  id bigint generated always as identity primary key,
  participacao_id uuid not null references participacoes(id) on delete cascade,
  em timestamptz not null default now(),
  user_agent text
);

-- Fila de webhooks da API oficial do WhatsApp (para o futuro)
create table if not exists webhook_eventos (
  id bigint generated always as identity primary key,
  recebido_em timestamptz not null default now(),
  tipo text,               -- delivered | read | message
  externo_id text,
  telefone text,
  payload jsonb,
  processado boolean not null default false
);

-- ---------------------------------------------------------------------
-- Importação
-- ---------------------------------------------------------------------
create table if not exists importacoes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  arquivo text,
  aba text,
  tipo text,               -- contatos | aprovados | presenca | pesquisa
  evento_id uuid references eventos(id) on delete set null,
  resumo jsonb,            -- contagens + não encontrados
  desfeita boolean not null default false
);

create table if not exists importacao_itens (
  id bigint generated always as identity primary key,
  importacao_id uuid not null references importacoes(id) on delete cascade,
  tabela text not null,    -- contatos | participacoes | respostas
  registro_id uuid not null,
  acao text not null,      -- criado | atualizado
  antes jsonb
);

-- Mapeamento salvo por origem de arquivo (assinatura do cabeçalho)
create table if not exists mapeamentos (
  chave text primary key,
  nome text,
  tipo text,
  mapa jsonb not null,
  atualizado_em timestamptz not null default now()
);

-- Filtros salvos para montar listas de disparo
create table if not exists filtros (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  regras jsonb not null,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Pesquisa pós-evento (Google Forms)
-- ---------------------------------------------------------------------
create table if not exists respostas (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos(id) on delete cascade,
  contato_id uuid references contatos(id) on delete set null,
  participacao_id uuid references participacoes(id) on delete set null,
  nome text, empresa text, cargo text, telefone text, email text,
  nota int check (nota between 0 and 10),
  aprendizado text,
  prioridades text,
  interesse text,
  interessado boolean not null default false,
  status_contato text not null default 'a contatar'
    check (status_contato in ('a contatar','conversa agendada','descartado')),
  respondido_em timestamptz,
  extras jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists resp_evento_idx on respostas (evento_id);

-- ---------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------

-- Ao mudar o status: grava datas-marco e histórico
create or replace function trg_participacao_status() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    return new;  -- histórico da criação é gravado no AFTER INSERT
  end if;

  if new.status is distinct from old.status then
    case new.status
      when 'Clicou'          then new.clicou_em    := coalesce(new.clicou_em, now());
      when 'Respondeu'       then new.respondeu_em := coalesce(new.respondeu_em, now());
      when 'Inscrito'        then new.inscrito_em  := coalesce(new.inscrito_em, now());
      when 'Lista de espera' then new.inscrito_em  := coalesce(new.inscrito_em, now());
      when 'Aprovado'        then new.aprovado_em  := coalesce(new.aprovado_em, now());
                                  new.inscrito_em  := coalesce(new.inscrito_em, new.aprovado_em);
      when 'Cancelou'        then new.cancelou_em  := coalesce(new.cancelou_em, now());
      when 'Compareceu'      then new.presenca_em  := now();
      when 'Faltou'          then new.presenca_em  := now();
      else null;
    end case;
    insert into historico (participacao_id, de, para, origem, observacao)
    values (new.id, old.status, new.status, coalesce(new.origem_alteracao,'manual'), new.obs_alteracao);
  end if;
  new.origem_alteracao := null; new.obs_alteracao := null;
  return new;
end $$;

drop trigger if exists participacao_status on participacoes;
create trigger participacao_status
before insert or update on participacoes
for each row execute function trg_participacao_status();

create or replace function trg_participacao_insert_hist() returns trigger
language plpgsql as $$
begin
  insert into historico (participacao_id, de, para, origem, observacao)
  values (new.id, null, new.status, coalesce(new.origem_alteracao,'manual'), new.obs_alteracao);
  return new;
end $$;

drop trigger if exists participacao_insert_hist on participacoes;
create trigger participacao_insert_hist
after insert on participacoes
for each row execute function trg_participacao_insert_hist();

-- atualizado_em de contatos
create or replace function trg_touch() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists contatos_touch on contatos;
create trigger contatos_touch before update on contatos
for each row execute function trg_touch();

-- Opt-out no contato bloqueia todas as participações abertas
create or replace function trg_contato_optout_data() returns trigger
language plpgsql as $$
begin
  if new.opt_out and not coalesce(old.opt_out,false) then
    new.opt_out_em := coalesce(new.opt_out_em, now());
  end if;
  return new;
end $$;
drop trigger if exists contato_optout_data on contatos;
create trigger contato_optout_data before update of opt_out on contatos
for each row execute function trg_contato_optout_data();

create or replace function trg_contato_optout() returns trigger
language plpgsql as $$
begin
  if new.opt_out and not coalesce(old.opt_out,false) then
    update participacoes set status = 'Opt-out', origem_alteracao = 'opt-out'
     where contato_id = new.id and status not in ('Compareceu','Faltou','Opt-out');
  end if;
  return new;
end $$;
drop trigger if exists contato_optout on contatos;
create trigger contato_optout after update of opt_out on contatos
for each row execute function trg_contato_optout();

-- ---------------------------------------------------------------------
-- Função pública do link curto /r/:codigo
-- (único ponto acessível sem login; não expõe dados pessoais)
-- ---------------------------------------------------------------------
create or replace function registrar_clique(p_codigo text, p_ua text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_part participacoes%rowtype;
  v_link text;
begin
  select * into v_part from participacoes where codigo = p_codigo;
  if not found then return null; end if;

  select link_inscricao into v_link from eventos where id = v_part.evento_id;

  insert into cliques (participacao_id, user_agent) values (v_part.id, left(p_ua, 300));

  update participacoes
     set cliques = cliques + 1,
         clicou_em = coalesce(clicou_em, now()),
         status = case when status in ('Pendente','Enviada','Não recebida') then 'Clicou' else status end,
         origem_alteracao = 'clique'
   where id = v_part.id;

  return v_link;
end $$;

revoke all on function registrar_clique(text, text) from public;
grant execute on function registrar_clique(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Segurança (RLS): somente usuário logado acessa os dados.
-- Crie o único usuário em Authentication → Users → Add user
-- e desative novos cadastros em Authentication → Sign In / Providers.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['config','contatos','eventos','etapas','participacoes','historico',
    'envios','cliques','webhook_eventos','importacoes','importacao_itens','mapeamentos',
    'filtros','respostas']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
