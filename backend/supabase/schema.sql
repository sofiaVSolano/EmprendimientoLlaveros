-- ============================================================================
-- Diseños con IA por cuenta + cuentas del negocio (Pizpireta)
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

-- ============================================================================
-- Cuentas del negocio (panel /admin)
--
-- compras: lo que se compra para hacer los llaveros (limpiapipas, ojitos,
--          argollas…). producto_id = id del catálogo, o null si sirve para
--          varios llaveros («materiales generales»).
-- ventas:  lo que se recibe por cada venta. producto_id null = personalizado.
-- Valores en pesos (COP), sin decimales. Solo el servidor puede tocarlas.
-- ============================================================================

create table if not exists public.compras (
  id          bigint generated always as identity primary key,
  fecha       date not null default current_date,
  producto_id text,
  elemento    text not null check (char_length(elemento) between 1 and 80),
  cantidad    numeric(12, 2) not null check (cantidad > 0),
  unidad      text not null default 'unidades',
  total       bigint not null check (total >= 0),
  proveedor   text not null default '',
  nota        text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists compras_fecha on public.compras (fecha desc, id desc);
-- Color del material comprado (vacío = sirve para cualquier color).
alter table public.compras add column if not exists color text not null default '';

create table if not exists public.ventas (
  id          bigint generated always as identity primary key,
  fecha       date not null default current_date,
  producto_id text,
  descripcion text not null default '',
  cantidad    integer not null check (cantidad > 0),
  total       bigint not null check (total >= 0),
  cliente     text not null default '',
  nota        text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists ventas_fecha on public.ventas (fecha desc, id desc);
-- Propina: aparte del total de la venta (no cambia el precio de cada llavero).
alter table public.ventas add column if not exists propina bigint not null default 0 check (propina >= 0);

-- recetas: la ficha de cada llavero (del catálogo o uno nuevo) con los
--          materiales que lleva UNO: [{material, color, cantidad, unidad, costo}].
create table if not exists public.recetas (
  id          bigint generated always as identity primary key,
  nombre      text not null check (char_length(nombre) between 1 and 60),
  producto_id text,
  materiales  jsonb not null default '[]'::jsonb,
  nota        text not null default '',
  created_at  timestamptz not null default now()
);

-- Foto del llavero (Supabase Storage, balde «fichas») y precio de venta
-- de los llaveros nuevos. Sus compras y ventas usan producto_id = 'ficha-<id>'.
alter table public.recetas add column if not exists foto   text not null default '';
alter table public.recetas add column if not exists precio bigint check (precio >= 0);

alter table public.recetas enable row level security;
revoke all on public.recetas from anon, authenticated;
grant select, insert, update, delete on public.recetas to service_role;

alter table public.compras enable row level security;
alter table public.ventas  enable row level security;
revoke all on public.compras from anon, authenticated;
revoke all on public.ventas  from anon, authenticated;
grant select, insert, update, delete on public.compras to service_role;
grant select, insert, update, delete on public.ventas  to service_role;

-- Que la API vea la tabla y las funciones nuevas de una vez.
notify pgrst, 'reload schema';
