-- d01 · Alta cerrada (diciembre 2026)
-- Hasta ahora la app unía a TODOS al curso General al iniciar sesión (código 'GENERAL', adivinable).
-- Desde esta migración:
--   * Se entra a un curso solo con el código que da el docente (unirse_a_curso) o con la aprobación
--     del admin (solicitar_ingreso → resolver_solicitud).
--   * El código 'GENERAL' se reemplaza por uno aleatorio de 8 caracteres. Los miembros actuales NO
--     pierden nada (miembros_curso no se toca).
--   * El código solo lo ven el docente del curso y el admin (codigo_curso / regenerar_codigo).
--   * unirse_a_curso tiene tope de intentos fallidos (10 por hora por cuenta) para frenar la fuerza bruta.
--   * Quien no comparte curso no comenta ni da "me gusta" en textos ajenos (antes podía en los destacados).
-- Idempotente. Rollback: supabase/rollback/rollback_alta_cerrada.sql

-- ── Códigos ────────────────────────────────────────────────────
create or replace function private.nuevo_codigo() returns text
language sql volatile set search_path = '' as
$$ select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) $$;
revoke all on function private.nuevo_codigo() from public;
grant execute on function private.nuevo_codigo() to authenticated, service_role;

alter table public.cursos alter column codigo_invitacion set default private.nuevo_codigo();
update public.cursos set codigo_invitacion = private.nuevo_codigo() where codigo_invitacion = 'GENERAL';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cursos_codigo_formato' and conrelid = 'public.cursos'::regclass) then
    alter table public.cursos add constraint cursos_codigo_formato check (codigo_invitacion ~ '^[A-Z0-9]{6,12}$');
  end if;
end $$;

-- El código deja de ser legible con SELECT para los alumnos: grants por columna.
revoke select, insert, update on public.cursos from authenticated;
grant select (id, institucion_id, nombre, descripcion, invitacion_activa, archivado, creado_por, creado_en) on public.cursos to authenticated;
grant insert (id, institucion_id, nombre, descripcion, invitacion_activa, creado_por) on public.cursos to authenticated;
grant update (nombre, descripcion, invitacion_activa, archivado) on public.cursos to authenticated;

create or replace function public.codigo_curso(p_curso uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null or not (private.es_admin() or private.es_docente_curso(p_curso)) then
    raise exception 'Solo el docente del curso o el admin ven el código' using errcode = '42501';
  end if;
  select c.codigo_invitacion into v from public.cursos c where c.id = p_curso;
  return v;
end $$;

create or replace function public.regenerar_codigo(p_curso uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null or not (private.es_admin() or private.es_docente_curso(p_curso)) then
    raise exception 'Solo el docente del curso o el admin cambian el código' using errcode = '42501';
  end if;
  update public.cursos set codigo_invitacion = private.nuevo_codigo() where id = p_curso returning codigo_invitacion into v;
  return v;
end $$;

-- ── Unirse con código (con tope de intentos fallidos) ──────────
create table if not exists private.intentos_union (
  user_id uuid not null, ok boolean not null, creado_en timestamptz not null default now());
create index if not exists intentos_union_user_fecha on private.intentos_union (user_id, creado_en);
revoke all on private.intentos_union from public, anon, authenticated;

-- Devuelve el id del curso, o NULL si el código no es válido (no se lanza error para que quede
-- registrado el intento fallido).
create or replace function public.unirse_a_curso(codigo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.cursos;
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if not exists (select 1 from public.perfiles p where p.id = auth.uid()) then
    raise exception 'Tu perfil no existe todavía' using errcode = '42501';
  end if;
  if (select count(*) from private.intentos_union i
       where i.user_id = auth.uid() and not i.ok and i.creado_en > now() - interval '1 hour') >= 10 then
    raise exception 'Demasiados intentos con códigos inválidos. Probá de nuevo en una hora.' using errcode = 'P0001';
  end if;
  select * into c from public.cursos
   where codigo_invitacion = upper(btrim(coalesce(codigo, ''))) and invitacion_activa and not archivado;
  if not found then
    insert into private.intentos_union (user_id, ok) values (auth.uid(), false);
    return null;
  end if;
  insert into public.miembros_curso (curso_id, user_id, rol) values (c.id, auth.uid(), 'alumno') on conflict do nothing;
  insert into private.intentos_union (user_id, ok) values (auth.uid(), true);
  return c.id;
end $$;

-- ── Solicitudes de ingreso (aprueba el admin) ──────────────────
create table if not exists public.solicitudes_ingreso (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mensaje      text not null default '',
  estado       text not null default 'pendiente',
  curso_id     uuid references public.cursos(id) on delete set null,
  creado_en    timestamptz not null default now(),
  resuelta_en  timestamptz,
  resuelta_por uuid references auth.users(id) on delete set null,
  constraint solicitudes_estado check (estado in ('pendiente', 'aprobada', 'rechazada')),
  constraint solicitudes_largos check (char_length(mensaje) <= 300)
);
create unique index if not exists solicitudes_una_pendiente on public.solicitudes_ingreso (user_id) where estado = 'pendiente';
create index if not exists solicitudes_user_fecha on public.solicitudes_ingreso (user_id, creado_en);
create index if not exists solicitudes_curso_id_idx on public.solicitudes_ingreso (curso_id);
create index if not exists solicitudes_resuelta_por_idx on public.solicitudes_ingreso (resuelta_por);
alter table public.solicitudes_ingreso enable row level security;
revoke all on public.solicitudes_ingreso from public, anon, authenticated;
grant select on public.solicitudes_ingreso to authenticated;
grant all on public.solicitudes_ingreso to service_role;
drop policy if exists solicitudes_ver on public.solicitudes_ingreso;
create policy solicitudes_ver on public.solicitudes_ingreso for select to authenticated
  using (user_id = (select auth.uid()) or private.es_admin());
-- Sin políticas de escritura: todo pasa por las dos funciones de abajo.

create or replace function public.solicitar_ingreso(p_mensaje text default '') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if not exists (select 1 from public.perfiles p where p.id = auth.uid()) then
    raise exception 'Tu perfil no existe todavía' using errcode = '42501';
  end if;
  select s.id into v from public.solicitudes_ingreso s where s.user_id = auth.uid() and s.estado = 'pendiente';
  if found then return v; end if;
  if (select count(*) from public.solicitudes_ingreso s
       where s.user_id = auth.uid() and s.creado_en > now() - interval '1 day') >= 3 then
    raise exception 'Ya pediste acceso varias veces hoy. Esperá la respuesta del admin.' using errcode = 'P0001';
  end if;
  insert into public.solicitudes_ingreso (user_id, mensaje)
  values (auth.uid(), left(btrim(coalesce(p_mensaje, '')), 300)) returning id into v;
  return v;
end $$;

create or replace function public.resolver_solicitud(p_id uuid, p_aprobar boolean, p_curso uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.solicitudes_ingreso;
begin
  if auth.uid() is null or not private.es_admin() then
    raise exception 'Solo el admin resuelve solicitudes' using errcode = '42501';
  end if;
  select * into s from public.solicitudes_ingreso where id = p_id for update;
  if not found or s.estado <> 'pendiente' then raise exception 'La solicitud no existe o ya se resolvió'; end if;
  if p_aprobar then
    if p_curso is null or not exists (select 1 from public.cursos c where c.id = p_curso and not c.archivado) then
      raise exception 'Elegí un curso válido para aprobar';
    end if;
    insert into public.miembros_curso (curso_id, user_id, rol) values (p_curso, s.user_id, 'alumno') on conflict do nothing;
  end if;
  update public.solicitudes_ingreso
     set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
         curso_id = case when p_aprobar then p_curso else null end,
         resuelta_en = now(), resuelta_por = auth.uid()
   where id = p_id;
end $$;

revoke all on function public.codigo_curso(uuid), public.regenerar_codigo(uuid), public.unirse_a_curso(text),
  public.solicitar_ingreso(text), public.resolver_solicitud(uuid, boolean, uuid) from public, anon;
grant execute on function public.codigo_curso(uuid), public.regenerar_codigo(uuid), public.unirse_a_curso(text),
  public.solicitar_ingreso(text), public.resolver_solicitud(uuid, boolean, uuid) to authenticated, service_role;

-- ── Comentarios y "me gusta": solo quien participa del texto ───
create or replace function private.participa_texto(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.es_admin() or exists (
    select 1 from public.textos x
     where x.id = t and (x.author_id = auth.uid() or (x.curso_id is not null and private.es_miembro_curso(x.curso_id))));
$$;
revoke all on function private.participa_texto(uuid) from public;
grant execute on function private.participa_texto(uuid) to authenticated, service_role;

drop policy if exists comentarios_select on public.comentarios;
create policy comentarios_select on public.comentarios for select to authenticated
  using (private.participa_texto(texto_id));
drop policy if exists comentarios_insert on public.comentarios;
create policy comentarios_insert on public.comentarios for insert to authenticated
  with check (author_id = (select auth.uid()) and private.participa_texto(texto_id));
drop policy if exists likes_insert on public.likes;
create policy likes_insert on public.likes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.participa_texto(texto_id)
              and not exists (select 1 from public.textos t where t.id = likes.texto_id and t.author_id = (select auth.uid())));
