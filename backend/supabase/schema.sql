-- ============================================================================
-- Diseños con IA por cuenta (Llaveros de limpiapipas)
--
-- Cómo usarlo: Supabase → SQL Editor → New query → pega todo → Run.
-- Se puede correr varias veces sin romper nada.
--
-- Las cuentas (correo, contraseña, Google) las maneja Supabase Auth.
-- Aquí solo se guarda la fecha de cada diseño con IA, para la cuota
-- de «2 diseños; cada uno se recarga 7 días después de usarlo».
-- Solo el servidor (clave secreta) puede leer o escribir esta tabla.
-- ============================================================================

create table if not exists public.ai_uses (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_uses_user_created on public.ai_uses (user_id, created_at);

-- RLS activo y sin políticas: nadie con la clave pública puede tocarla.
alter table public.ai_uses enable row level security;
revoke all on public.ai_uses from anon, authenticated;

-- Diseños usados dentro de la ventana y el más antiguo (el próximo en volver).
create or replace function public.ai_quota(p_user uuid, p_days int)
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object('used', count(*), 'oldest', min(created_at))
  from ai_uses
  where user_id = p_user and created_at > now() - make_interval(days => p_days);
$$;

-- Aparta un diseño si quedan. El candado por usuario evita que dos pestañas
-- a la vez se pasen del límite.
create or replace function public.ai_reserve(p_user uuid, p_limit int, p_days int)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_used   int;
  v_oldest timestamptz;
  v_id     bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  -- De paso, limpia los usos que ya no cuentan.
  delete from ai_uses where user_id = p_user and created_at <= now() - make_interval(days => p_days);
  select count(*), min(created_at) into v_used, v_oldest
  from ai_uses where user_id = p_user;
  if v_used >= p_limit then
    return json_build_object('ok', false, 'used', v_used, 'oldest', v_oldest);
  end if;
  insert into ai_uses (user_id) values (p_user) returning id into v_id;
  return json_build_object('ok', true, 'id', v_id, 'used', v_used + 1, 'oldest', coalesce(v_oldest, now()));
end;
$$;

-- Devuelve un diseño cuando la IA falló.
create or replace function public.ai_release(p_id bigint)
returns void
language sql security definer set search_path = public
as $$
  delete from ai_uses where id = p_id;
$$;

revoke execute on function public.ai_quota(uuid, int)         from public, anon, authenticated;
revoke execute on function public.ai_reserve(uuid, int, int)  from public, anon, authenticated;
revoke execute on function public.ai_release(bigint)          from public, anon, authenticated;
grant  execute on function public.ai_quota(uuid, int)         to service_role;
grant  execute on function public.ai_reserve(uuid, int, int)  to service_role;
grant  execute on function public.ai_release(bigint)          to service_role;

-- Que la API vea la tabla y las funciones nuevas de una vez.
notify pgrst, 'reload schema';
