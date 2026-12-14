-- =====================================================================
-- Disparo Eventos — migração 002: origens dos contatos, recorrência e calendário
-- Rode no Supabase: SQL Editor → New query → Run. Pode rodar mais de uma vez.
-- =====================================================================
set client_min_messages = warning;

-- Normaliza texto para comparação (minúsculas, sem acento, sem pontuação)
create or replace function norm_chave(t text) returns text
language sql immutable as $$
  select trim(regexp_replace(
    translate(lower(coalesce(t, '')),
      'áàâãäåéèêëíìîïóòôõöúùûüçñ', 'aaaaaaeeeeiiiiooooouuuucn'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

-- Origens (eventos ou listas de onde os leads vieram)
create table if not exists origens (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  chave text generated always as (norm_chave(nome)) stored,
  data date,                                   -- data do evento/origem (ordena a "primeira origem")
  evento_id uuid references eventos(id) on delete set null,
  criado_em timestamptz not null default now()
);
create unique index if not exists origens_chave_uk on origens (chave);

-- Vínculo contato × origem (um contato pode ter várias origens; nunca duplica)
create table if not exists contato_origens (
  id uuid primary key default gen_random_uuid(),
  contato_id uuid not null references contatos(id) on delete cascade,
  origem_id uuid not null references origens(id) on delete cascade,
  importacao_id uuid references importacoes(id) on delete set null,
  criado_em timestamptz not null default now(),
  unique (contato_id, origem_id)
);
create index if not exists co_origem_idx on contato_origens (origem_id);

-- Eventos externos de São Paulo (para evitar conflito de datas)
create table if not exists eventos_externos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  inicio date not null,
  fim date,
  local text,
  categoria text,                -- feira, festival, esporte, congresso, cultura...
  relevancia text not null default 'media' check (relevancia in ('alta','media','baixa')),
  url text,
  fonte text,
  criado_em timestamptz not null default now()
);
create index if not exists ext_inicio_idx on eventos_externos (inicio);

-- ---------------------------------------------------------------------
-- Carga inicial: transforma o texto antigo "Origem" (ex.: "Evolution 1 / Evolution 2")
-- e os eventos já cadastrados em origens estruturadas.
-- ---------------------------------------------------------------------
insert into origens (nome, data, evento_id)
select e.nome, e.data_hora::date, e.id from eventos e
on conflict (chave) do nothing;

insert into origens (nome)
select distinct trim(o) from contatos c, regexp_split_to_table(coalesce(c.origem, ''), '(?<![0-9])\s*/\s*|\s*/\s*(?![0-9])|\s*[;|]\s*') as o
where trim(o) <> ''
on conflict (chave) do nothing;

insert into contato_origens (contato_id, origem_id)
select distinct c.id, og.id
from contatos c, regexp_split_to_table(coalesce(c.origem, ''), '(?<![0-9])\s*/\s*|\s*/\s*(?![0-9])|\s*[;|]\s*') as o
join origens og on og.chave = norm_chave(o)
where trim(o) <> ''
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Segurança: mesmas regras das demais tabelas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['origens','contato_origens','eventos_externos']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert, update, delete on origens, contato_origens, eventos_externos to authenticated;

-- ---------------------------------------------------------------------
-- Grandes eventos de São Paulo em 2027 com datas já confirmadas (dez/2026).
-- Feriados são calculados pelo próprio app. Acrescente outros pela tela Calendário.
-- ---------------------------------------------------------------------
insert into eventos_externos (titulo, inicio, fim, local, categoria, relevancia, fonte)
select * from (values
  ('Expotel + Esfe 2027', date '2027-03-09', date '2027-03-10', 'Centro de Convenções São Luiz', 'feira de negócios', 'media', 'mercadoeeventos.com.br'),
  ('Lollapalooza Brasil 2027', date '2027-03-19', date '2027-03-21', 'Autódromo de Interlagos', 'festival', 'alta', 'rollingstone.com.br'),
  ('Feicon 2027', date '2027-04-06', date '2027-04-09', 'São Paulo', 'feira de negócios', 'media', 'tradefairdates.com'),
  ('Automec 2027', date '2027-04-20', date '2027-04-24', 'São Paulo Expo', 'feira de negócios', 'media', 'tradefest.io'),
  ('Expomafe 2027', date '2027-05-04', date '2027-05-08', 'São Paulo Expo', 'feira de negócios', 'media', 'tradefest.io'),
  ('The Town 2027 (1º fim de semana)', date '2027-09-04', date '2027-09-06', 'Autódromo de Interlagos', 'festival', 'alta', 'prefeitura.sp.gov.br'),
  ('The Town 2027 (2º fim de semana)', date '2027-09-11', date '2027-09-12', 'Autódromo de Interlagos', 'festival', 'alta', 'prefeitura.sp.gov.br'),
  ('GP de São Paulo de Fórmula 1', date '2027-11-05', date '2027-11-07', 'Autódromo de Interlagos', 'esporte', 'alta', 'formula1.com')
) as v(titulo, inicio, fim, local, categoria, relevancia, fonte)
where not exists (select 1 from eventos_externos x where x.titulo = v.titulo);
