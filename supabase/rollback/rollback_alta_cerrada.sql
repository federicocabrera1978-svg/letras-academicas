-- ROLLBACK de 20261205100100_d01_alta_cerrada.sql
-- Deja el catálogo como después de foros/debates. BORRA las solicitudes de ingreso y el registro de
-- intentos. Las membresías creadas (por código o aprobación) se conservan.
-- El curso General vuelve a tener el código 'GENERAL' (el frontend viejo lo usa para la unión automática).
-- Correr en UNA transacción:  psql -1 -f rollback_alta_cerrada.sql   Idempotente.

drop function if exists public.codigo_curso(uuid), public.regenerar_codigo(uuid),
  public.solicitar_ingreso(text), public.resolver_solicitud(uuid, boolean, uuid);
drop table if exists public.solicitudes_ingreso;
drop table if exists private.intentos_union;

create or replace function public.unirse_a_curso(codigo text)
 returns uuid language plpgsql security definer set search_path to '' as $function$
declare c public.cursos;
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  select * into c from public.cursos where codigo_invitacion = upper(trim(codigo)) and invitacion_activa and not archivado;
  if not found then raise exception 'Código inválido'; end if;
  insert into public.miembros_curso (curso_id, user_id, rol) values (c.id, auth.uid(), 'alumno') on conflict do nothing;
  return c.id;
end $function$;

alter table public.cursos drop constraint if exists cursos_codigo_formato;
alter table public.cursos alter column codigo_invitacion set default upper(substr(md5((random())::text), 1, 6));
update public.cursos set codigo_invitacion = 'GENERAL'
 where id = (select id from public.cursos where nombre = 'General' order by creado_en nulls first, id limit 1)
   and not exists (select 1 from public.cursos where codigo_invitacion = 'GENERAL');

revoke select, insert, update on public.cursos from authenticated;
grant select, insert, update on public.cursos to authenticated;

drop policy if exists comentarios_select on public.comentarios;
create policy comentarios_select on public.comentarios for select to authenticated
  using (exists (select 1 from public.textos t where t.id = comentarios.texto_id));
drop policy if exists comentarios_insert on public.comentarios;
create policy comentarios_insert on public.comentarios for insert to authenticated
  with check ((author_id = (select auth.uid())) and exists (select 1 from public.textos t where t.id = comentarios.texto_id));
drop policy if exists likes_insert on public.likes;
create policy likes_insert on public.likes for insert to authenticated
  with check ((user_id = (select auth.uid())) and exists (select 1 from public.textos t where t.id = likes.texto_id)
              and not exists (select 1 from public.textos t where t.id = likes.texto_id and t.author_id = (select auth.uid())));

drop function if exists private.participa_texto(uuid), private.nuevo_codigo();
