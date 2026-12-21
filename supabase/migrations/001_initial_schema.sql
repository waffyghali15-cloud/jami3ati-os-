-- ============================================================================
-- [تحذير - مخطط قديم/Legacy]
-- هذا الملف يخص النسخة السابقة (pkgolwkbfryxrhkpczye) ولا يطابق جداول
-- js/services/sync-engine.js الحالية (student_state, flashcards, concepts,
-- quiz_attempts, schedules). لا تشغّله على مشروع Supabase النشط (kbzdfiptjwdiqtskwxat).
-- ============================================================================
-- جامعتي OS — مخطط قاعدة البيانات العلائقية مع RLS وفهرسة البحث
-- ============================================================================

-- 1. الملف الشخصي وإعدادات الحياة الدراسية
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  university text default '',
  faculty text default '',
  major text default '',
  study_year text default '',
  target_gpa int default 85,
  life_config jsonb default '{}'::jsonb,
  activity jsonb default '{}'::jsonb,
  updated_at timestamptz default now()
);

-- 2. المواد الدراسية
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  priority smallint default 2 check (priority between 1 and 3),
  created_at timestamptz default now(),
  unique(user_id, name)
);

-- 3. المحاضرات
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  subject_name text not null,
  title text not null,
  total_pages int default 0,
  last_page int default 1,
  max_page int default 0,
  is_proofread boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 4. صفحات المحاضرات
create table if not exists public.lecture_pages (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number int not null,
  raw_text text default '',
  clean_text text default '',
  source_type text default 'pdf' check (source_type in ('pdf', 'ocr', 'manual')),
  is_proofread boolean default false,
  highlights jsonb default '{}'::jsonb,
  fts tsvector generated always as (
    to_tsvector('simple', coalesce(clean_text, '') || ' ' || coalesce(raw_text, ''))
  ) stored,
  unique(lecture_id, page_number)
);
create index if not exists idx_lecture_pages_fts on public.lecture_pages using gin(fts);
create index if not exists idx_lecture_pages_user on public.lecture_pages(user_id, lecture_id);

-- 5. بنك الأسئلة
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  subject_name text not null,
  page_number int,
  topic text default '',
  question_text text not null,
  options jsonb not null,
  correct_index smallint not null,
  explanation text default '',
  importance smallint default 2 check (importance between 1 and 3),
  created_at timestamptz default now()
);

-- 6. بطاقات المراجعة المتباعدة (FSRS)
create table if not exists public.fsrs_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete set null,
  subject_name text not null,
  front text not null,
  back text not null,
  stability real default 0.5,
  difficulty real default 5.0,
  reps int default 0,
  lapses int default 0,
  due_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 7. نتائج الاختبارات
create table if not exists public.quiz_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_name text not null,
  title text not null,
  correct_count int not null,
  total_count int not null,
  percentage int not null,
  created_at timestamptz default now()
);

-- 8. الامتحانات والجدول الأسبوعي وجلسات المذاكرة
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_name text not null,
  kind text default 'امتحان',
  exam_date date not null,
  exam_time time default '09:00',
  hall text default ''
);

create table if not exists public.weekly_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_name text not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  hall text default ''
);

create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_name text not null,
  session_date date not null,
  start_time time not null,
  end_time time not null,
  note text default '',
  is_done boolean default false
);

-- 9. المحادثات والرسائل
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  title text not null default 'محادثة جديدة',
  mode text default 'شرح',
  updated_at timestamptz default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

-- 10. الذاكرة طويلة المدى
create table if not exists public.ai_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text default 'general',
  fact text not null,
  updated_at timestamptz default now()
);

-- تفعيل Row Level Security
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'subjects','lectures','lecture_pages','questions','fsrs_cards',
    'quiz_results','exams','weekly_schedule','study_sessions',
    'chats','chat_messages','ai_memory'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('drop policy if exists "owner_all" on public.%I;', tbl);
    execute format(
      'create policy "owner_all" on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id);',
      tbl
    );
  end loop;
end $$;

alter table public.profiles enable row level security;
drop policy if exists "profile_owner" on public.profiles;
create policy "profile_owner" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);
