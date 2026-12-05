-- d02 · Frases para arrancar (diciembre 2026)
-- Chips que insertan el comienzo de una frase al escribir (textos, foros, debates).
-- La app trae frases por defecto; el docente de un curso (o el admin) puede reemplazarlas por las suyas,
-- por contexto. Si un curso no tiene frases propias para un contexto, se usan las de siempre.
-- Idempotente. Rollback: supabase/rollback/rollback_frases_arranque.sql

create table if not exists public.frases_curso (
  id         uuid primary key default gen_random_uuid(),
  curso_id   uuid not null references public.cursos(id) on delete cascade,
  contexto   text not null,
  texto      text not null,
  orden      integer not null default 0,
  creado_por uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint frases_contexto check (contexto in ('textos', 'foros', 'debates')),
  constraint frases_largos check (char_length(btrim(texto)) between 1 and 120 and orden between 0 and 1000)
);
create index if not exists frases_curso_ctx on public.frases_curso (curso_id, contexto, orden);
create index if not exists frases_creado_por_idx on public.frases_curso (creado_por);

alter table public.frases_curso enable row level security;
revoke all on public.frases_curso from public, anon, authenticated;
grant select, delete on public.frases_curso to authenticated;
grant insert (curso_id, contexto, texto, orden) on public.frases_curso to authenticated;
grant update (texto, orden) on public.frases_curso to authenticated;
grant all on public.frases_curso to service_role;

drop policy if exists frases_ver on public.frases_curso;
create policy frases_ver on public.frases_curso for select to authenticated
  using (private.es_miembro_curso(curso_id) or private.es_admin());
drop policy if exists frases_crear on public.frases_curso;
create policy frases_crear on public.frases_curso for insert to authenticated
  with check (private.es_docente_curso(curso_id) or private.es_admin());
drop policy if exists frases_editar on public.frases_curso;
create policy frases_editar on public.frases_curso for update to authenticated
  using (private.es_docente_curso(curso_id) or private.es_admin())
  with check (private.es_docente_curso(curso_id) or private.es_admin());
drop policy if exists frases_borrar on public.frases_curso;
create policy frases_borrar on public.frases_curso for delete to authenticated
  using (private.es_docente_curso(curso_id) or private.es_admin());

-- Autoría del servidor y tope de 20 frases por curso y contexto
create or replace function private.frases_proteger() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.texto := btrim(new.texto);
  if tg_op = 'INSERT' then
    new.creado_por := auth.uid();
    new.created_at := now();
    if (select count(*) from public.frases_curso f where f.curso_id = new.curso_id and f.contexto = new.contexto) >= 20 then
      raise exception 'Máximo 20 frases por curso y sección';
    end if;
  else
    new.curso_id := old.curso_id; new.contexto := old.contexto; new.creado_por := old.creado_por; new.created_at := old.created_at;
  end if;
  return new;
end $$;
revoke all on function private.frases_proteger() from public;
drop trigger if exists trg_frases_proteger on public.frases_curso;
create trigger trg_frases_proteger before insert or update on public.frases_curso
  for each row execute function private.frases_proteger();
