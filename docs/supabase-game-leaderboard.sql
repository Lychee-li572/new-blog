-- 贪吃蛇排行榜修复 SQL
-- 在 Supabase SQL Editor 中逐段选中运行

-- Step 1: 建表（如果 2048/tetris 已建过可跳过）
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

-- Step 2: RLS（如果已设置可跳过）
alter table public.game_leaderboard enable row level security;

drop policy if exists "public read game leaderboard" on public.game_leaderboard;
create policy "public read game leaderboard"
on public.game_leaderboard
for select
using (true);

-- Step 3: 查询函数（如果已有可跳过）
create or replace function public.get_game_top_scores(p_game_slug text)
returns table (
  game_slug text,
  rank smallint,
  username text,
  score integer,
  created_at timestamptz,
  updated_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select gl.game_slug, gl.rank, gl.username, gl.score, gl.created_at, gl.updated_at
  from public.game_leaderboard gl
  where gl.game_slug = p_game_slug
  order by gl.rank asc;
$$;

-- Step 4: 提交成绩函数（核心修复：加入 snake 白名单 + 排名顺延）
-- #variable_conflict use_column 让函数体内裸列名优先指表列，消除歧义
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
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_username text := trim(p_username);
  allowed_slugs text[] := array['2048', 'tetris', 'snake'];
  v_count integer;
begin
  if v_username is null or length(v_username) = 0 then
    raise exception 'username is required';
  end if;
  if length(v_username) > 16 then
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

  select count(*) into v_count
  from public.game_leaderboard gl
  where gl.game_slug = p_game_slug;

  if v_count = 0 then
    insert into public.game_leaderboard (game_slug, rank, username, score)
    values
      (p_game_slug, 1, v_username, p_score),
      (p_game_slug, 2, '-', 0),
      (p_game_slug, 3, '-', 0);
    return query
    select gl.game_slug, gl.rank, gl.username, gl.score, gl.created_at, gl.updated_at
    from public.game_leaderboard gl
    where gl.game_slug = p_game_slug
    order by gl.rank asc;
    return;
  end if;

  with all_scores as (
    select gl.username, gl.score from public.game_leaderboard gl where gl.game_slug = p_game_slug
    union all
    select v_username, p_score
  ),
  ranked as (
    select als.username, als.score,
           row_number() over (order by als.score desc, als.username asc) as rn
    from all_scores als
  ),
  top3 as (
    select r.rn, r.username, r.score from ranked r where r.rn <= 3
  )
  update public.game_leaderboard gl
  set username = t.username, score = t.score
  from top3 t
  where gl.game_slug = p_game_slug and gl.rank = t.rn;

  return query
  select gl.game_slug, gl.rank, gl.username, gl.score, gl.created_at, gl.updated_at
  from public.game_leaderboard gl
  where gl.game_slug = p_game_slug
  order by gl.rank asc;
end;
$$;

-- ============================================================
-- Step 5: 测试排名逻辑（逐段运行验证）
-- ============================================================

-- 清理 snake 旧数据
delete from public.game_leaderboard where game_slug = 'snake';

-- 测试 1: 首次提交
select * from public.submit_game_score('snake', 100, 'Alice');

-- 测试 2: 低于第1名，排到第2
select * from public.submit_game_score('snake', 80, 'Bob');

-- 测试 3: 高于第1名，Alice降到第2，Bob降到第3
select * from public.submit_game_score('snake', 150, 'Charlie');
-- 预期: Charlie 150 | Alice 100 | Bob 80

-- 测试 4: 不如第3名，排行榜不变
select * from public.submit_game_score('snake', 50, 'David');
-- 预期: 不变

-- 测试 5: 同分（后提交者排前）
select * from public.submit_game_score('snake', 100, 'Eve');
-- 预期: Eve 100 排在 Alice 100 前面

-- 查看最终结果
select * from public.game_leaderboard where game_slug = 'snake' order by rank;
