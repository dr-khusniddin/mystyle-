-- Цвета вещей и рейл. Нужен, если база создана до появления рейла (setup.sql уже содержит это).
alter table public.items add column if not exists colors jsonb not null default '[]' check (jsonb_typeof(colors) = 'array');
alter table public.items add column if not exists on_rail boolean not null default true;
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'photos';
