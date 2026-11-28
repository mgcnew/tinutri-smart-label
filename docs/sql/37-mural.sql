-- Aplicação manual. Mural de recados.
-- A nutricionista escreve para empresas da carteira dela; o Master escreve para qualquer empresa,
-- para todos os clientes, para as nutricionistas ou para todos. Quem recebe confirma a leitura.
-- Escrita só pelas funções abaixo (validam autor e destino); leitura pelas regras de linha.
-- Não altera dados existentes. Pode ser reaplicado.
begin;

create table if not exists public.board_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default '',
  author_role text not null check (author_role in ('master', 'nutricionista')),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  important boolean not null default false,
  -- clientes: só as empresas escolhidas; todos_clientes, nutricionistas e todos: só o Master.
  audience text not null check (audience in ('clientes', 'todos_clientes', 'nutricionistas', 'todos')),
  -- gestores: só admin da empresa e gerente; todos: também operadores.
  client_roles text not null default 'todos' check (client_roles in ('todos', 'gestores')),
  expires_at timestamptz,
  closed_at timestamptz,
  pushed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.board_post_clients (
  post_id uuid not null references public.board_posts(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  primary key (post_id, client_id)
);
create table if not exists public.board_reads (
  post_id uuid not null references public.board_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists board_posts_created_idx on public.board_posts (created_at desc, id);
create index if not exists board_posts_author_idx on public.board_posts (author_id);
create index if not exists board_posts_push_idx on public.board_posts (created_at) where pushed_at is null;
create index if not exists board_post_clients_client_idx on public.board_post_clients (client_id);
create index if not exists board_reads_user_idx on public.board_reads (user_id);

-- Papel de quem escreve: o Master tem prioridade sobre nutricionista.
create or replace function private.board_author_role(u uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.tinutri_master(u) then 'master'
    when exists (select 1 from public.user_roles where user_id = u and role::text = 'nutricionista') then 'nutricionista'
  end;
$$;

-- Destinatário: o recado está no ar (sem encerrar e sem vencer) e alcança a pessoa.
create or replace function private.board_reaches(p public.board_posts, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.closed_at is null and (p.expires_at is null or p.expires_at > now()) and coalesce(
    (p.audience in ('nutricionistas', 'todos')
      and exists (select 1 from public.user_roles where user_id = u and role::text = 'nutricionista'))
    or exists (
      select 1
      from public.profiles pr
      join public.user_roles r on r.user_id = pr.user_id
      where pr.user_id = u and pr.active and pr.client_id is not null
        and r.role::text in ('admin_cliente', 'gerente', 'operator')
        and (p.client_roles = 'todos' or r.role::text in ('admin_cliente', 'gerente'))
        and (p.audience in ('todos_clientes', 'todos')
          or (p.audience = 'clientes' and exists (
            select 1 from public.board_post_clients c where c.post_id = p.id and c.client_id = pr.client_id))))
  , false);
$$;

-- Quem vê o recado: o Master, o autor e os destinatários.
create or replace function private.board_can_see(post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.board_posts p
    where p.id = post_id
      and (private.tinutri_master(auth.uid()) or p.author_id = auth.uid() or private.board_reaches(p, auth.uid())));
$$;

-- Destinatários de um recado (para contagem de leitura e notificação).
create or replace function private.board_recipients(post_id uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u, public.board_posts p
  where p.id = post_id and u.id is distinct from p.author_id and private.board_reaches(p, u.id);
$$;

revoke all on function private.board_author_role(uuid), private.board_reaches(public.board_posts, uuid),
  private.board_can_see(uuid), private.board_recipients(uuid) from public, anon;
grant execute on function private.board_can_see(uuid) to authenticated;

alter table public.board_posts enable row level security;
alter table public.board_post_clients enable row level security;
alter table public.board_reads enable row level security;
revoke all on public.board_posts, public.board_post_clients, public.board_reads from anon, authenticated;
grant select on public.board_posts, public.board_post_clients, public.board_reads to authenticated;
grant all on public.board_posts, public.board_post_clients, public.board_reads to service_role;

drop policy if exists board_posts_read on public.board_posts;
create policy board_posts_read on public.board_posts for select to authenticated
  using (private.board_can_see(id));
drop policy if exists board_post_clients_read on public.board_post_clients;
create policy board_post_clients_read on public.board_post_clients for select to authenticated
  using (private.board_can_see(post_id));
-- Cada pessoa vê as próprias leituras; quem escreveu vê as contagens pela função de resumo.
drop policy if exists board_reads_own on public.board_reads;
create policy board_reads_own on public.board_reads for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.board_publish(
  p_title text, p_body text, p_important boolean, p_audience text, p_client_roles text,
  p_clients uuid[], p_expires_at timestamptz
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  kind text := private.board_author_role(me);
  ids uuid[] := array(select distinct x from unnest(coalesce(p_clients, '{}')) x);
  new_id uuid;
begin
  if kind is null then raise exception 'Só o Master e as nutricionistas publicam no mural.'; end if;
  if p_audience not in ('clientes', 'todos_clientes', 'nutricionistas', 'todos') then raise exception 'Destino inválido.'; end if;
  if kind = 'nutricionista' and p_audience <> 'clientes' then
    raise exception 'A nutricionista publica só para empresas da carteira.';
  end if;
  if p_audience = 'clientes' then
    if cardinality(ids) = 0 then raise exception 'Escolha ao menos uma empresa.'; end if;
    if exists (select 1 from unnest(ids) x where not exists (select 1 from public.clients c where c.id = x)) then
      raise exception 'Empresa inválida.';
    end if;
    if kind = 'nutricionista' and exists (
      select 1 from unnest(ids) x
      where not exists (select 1 from public.nutritionist_clients n where n.nutritionist_user_id = me and n.client_id = x)
    ) then raise exception 'Uma das empresas não está na sua carteira.'; end if;
  elsif cardinality(ids) > 0 then
    raise exception 'Empresas só são escolhidas quando o destino é "empresas escolhidas".';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'A validade precisa ser futura.'; end if;
  insert into public.board_posts (author_id, author_name, author_role, title, body, important, audience, client_roles, expires_at)
  values (
    me,
    coalesce((select nullif(btrim(name), '') from public.profiles where user_id = me), (select email from auth.users where id = me), ''),
    kind, btrim(p_title), btrim(p_body), coalesce(p_important, false), p_audience,
    -- Para nutricionistas o recado não passa por perfis de empresa.
    case when p_audience = 'nutricionistas' then 'todos' else coalesce(p_client_roles, 'todos') end,
    p_expires_at)
  returning id into new_id;
  insert into public.board_post_clients (post_id, client_id) select new_id, x from unnest(ids) x;
  return new_id;
end; $$;

-- Editar texto, destaque e validade (o destino não muda: para outro público, publique outro recado).
create or replace function public.board_update(
  p_id uuid, p_title text, p_body text, p_important boolean, p_expires_at timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.board_posts where id = p_id
    and (author_id = auth.uid() or private.tinutri_master(auth.uid()))) then
    raise exception 'Recado não encontrado.';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'A validade precisa ser futura.'; end if;
  update public.board_posts
    set title = btrim(p_title), body = btrim(p_body), important = coalesce(p_important, false),
        expires_at = p_expires_at, updated_at = now()
    where id = p_id;
end; $$;

-- Encerrar tira o recado do ar e mantém o histórico; apagar remove de vez, com as leituras.
create or replace function public.board_close(p_id uuid, p_delete boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.board_posts where id = p_id
    and (author_id = auth.uid() or private.tinutri_master(auth.uid()))) then
    raise exception 'Recado não encontrado.';
  end if;
  if p_delete then delete from public.board_posts where id = p_id;
  else update public.board_posts set closed_at = coalesce(closed_at, now()), updated_at = now() where id = p_id;
  end if;
end; $$;

create or replace function public.board_mark_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.board_posts p where p.id = p_id and private.board_reaches(p, auth.uid())) then
    insert into public.board_reads (post_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  end if;
end; $$;

-- Resumo para quem escreveu: destinatários e leituras de cada recado visível ao autor ou ao Master.
create or replace function public.board_stats(p_ids uuid[])
returns table (post_id uuid, recipients integer, reads integer)
language sql stable security definer set search_path = '' as $$
  select p.id,
    (select count(*)::int from private.board_recipients(p.id)),
    (select count(*)::int from public.board_reads r where r.post_id = p.id)
  from public.board_posts p
  where p.id = any (p_ids) and (p.author_id = auth.uid() or private.tinutri_master(auth.uid()));
$$;

-- Notificação: recados novos ainda não avisados, com os destinatários. Só para a função de envio (service_role).
create or replace function public.claim_board_pushes()
returns table (post_id uuid, title text, body text, important boolean, recipients uuid[])
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with claimed as (
    update public.board_posts p set pushed_at = now()
    where p.pushed_at is null and p.closed_at is null
      and p.created_at > now() - interval '1 day'
      and (p.expires_at is null or p.expires_at > now())
    returning p.id, p.title, p.body, p.important
  )
  select c.id, c.title, c.body, c.important, array(select private.board_recipients(c.id))
  from claimed c;
end; $$;

revoke all on function public.board_publish(text, text, boolean, text, text, uuid[], timestamptz),
  public.board_update(uuid, text, text, boolean, timestamptz), public.board_close(uuid, boolean),
  public.board_mark_read(uuid), public.board_stats(uuid[]), public.claim_board_pushes() from public, anon;
grant execute on function public.board_publish(text, text, boolean, text, text, uuid[], timestamptz),
  public.board_update(uuid, text, text, boolean, timestamptz), public.board_close(uuid, boolean),
  public.board_mark_read(uuid), public.board_stats(uuid[]) to authenticated;
grant execute on function public.claim_board_pushes() to service_role;

commit;
