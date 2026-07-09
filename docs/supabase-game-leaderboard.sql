-- 贪吃蛇游戏排行榜 — Supabase SQL
-- 在 Supabase SQL Editor 中运行此脚本

-- 1. 创建排行榜表（如果尚未创建）
create table if not exists public.game_leaderboard (
  id uuid primary key default gen_random_uuid(),
  game_slug text not null,
  rank smallint not null check (rank in (1, 2, 3)),
  username text not null,
  score integer not null check (score >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_slug, rank)
);

comment on table public.game_leaderboard is '每个游戏只保存前三名成绩';

-- 2. updated_at 触发器
create or replace function public.update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_game_leaderboard_updated_at on public.game_leaderboard;
create trigger trg_game_leaderboard_updated_at
before update on public.game_leaderboard
for each row execute function public.update_updated_at_column();

-- 3. RLS
alter table public.game_leaderboard enable row level security;

drop policy if exists "public read game leaderboard" on public.game_leaderboard;
create policy "public read game leaderboard"
on public.game_leaderboard
for select
using (true);

-- 4. 查询前三名
create or replace function public.get_game_top_scores(p_game_slug text)
returns table (
  game_slug text,
  rank smallint,
  username text,
  score integer,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    gl.game_slug,
    gl.rank,
    gl.username,
    gl.score,
    gl.created_at,
    gl.updated_at
  from public.game_leaderboard gl
  where gl.game_slug = p_game_slug
  order by gl.rank asc;
$$;

-- 5. 提交成绩（含 snake 白名单，支持排名顺延）
create or replace function public.submit_game_score(
  p_game_slug text,
  p_score integer,
  p_username text
) returns table (
  game_slug text,
  rank smallint,
  username text,
  score integer,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  trimmed_username text := trim(p_username);
  allowed_slugs text[] := array['2048', 'tetris', 'snake'];
  existing_count integer;
begin
  if trimmed_username is null or length(trimmed_username) = 0 then
    raise exception 'username is required';
  end if;
  if length(trimmed_username) > 16 then
    raise exception 'username is too long';
  end if;
  if p_score is null or p_score < 0 then
    raise exception 'score must be a non-negative integer';
  end if;
  if not exists (
    select 1 from unnest(allowed_slugs) s(slug) where s.slug = p_game_slug
  ) then
    raise exception 'unknown game slug %', p_game_slug;
  end if;

  select count(*) into existing_count
  from public.game_leaderboard
  where game_slug = p_game_slug;

  -- 首次提交：以该成绩作为第1名，初始化第2、3名为空占位
  if existing_count = 0 then
    insert into public.game_leaderboard (game_slug, rank, username, score)
    values
      (p_game_slug, 1, trimmed_username, p_score),
      (p_game_slug, 2, '—', 0),
      (p_game_slug, 3, '—', 0);

    return query
    select gl.game_slug, gl.rank, gl.username, gl.score, gl.created_at, gl.updated_at
    from public.game_leaderboard gl
    where gl.game_slug = p_game_slug
    order by gl.rank asc;
    return;
  end if;

  -- 合并现有成绩 + 新成绩，降序排列取前3，逐rank更新
  with all_scores as (
    select username, score from public.game_leaderboard where game_slug = p_game_slug
    union all
    select trimmed_username, p_score
  ),
  ranked as (
    select username, score,
           row_number() over (order by score desc) as new_rank
    from all_scores
  ),
  top3 as (
    select new_rank, username, score from ranked where new_rank <= 3
  )
  update public.game_leaderboard gl
  set username = t.username, score = t.score
  from top3 t
  where gl.game_slug = p_game_slug and gl.rank = t.new_rank;

  return query
  select gl.game_slug, gl.rank, gl.username, gl.score, gl.created_at, gl.updated_at
  from public.game_leaderboard gl
  where gl.game_slug = p_game_slug
  order by gl.rank asc;
end;
$$;
