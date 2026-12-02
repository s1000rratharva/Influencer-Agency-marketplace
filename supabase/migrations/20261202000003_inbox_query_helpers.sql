-- ---------------------------------------------------------------------------
-- Inbox query helpers
-- Replaces the unbounded "fetch all messages per conversation" pattern with
-- focused Postgres functions that the JS service layer calls instead.
-- ---------------------------------------------------------------------------

-- 1. Latest message per conversation (inbox preview line).
create or replace function public.latest_messages_for_conversations(
  p_conversation_ids uuid[]
)
returns table (
  id                uuid,
  conversation_id   uuid,
  sender_profile_id uuid,
  body              text,
  read_at           timestamptz,
  created_at        timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (m.conversation_id)
    m.id,
    m.conversation_id,
    m.sender_profile_id,
    m.body,
    m.read_at,
    m.created_at
  from public.messages m
  where m.conversation_id = any(p_conversation_ids)
    and (
      auth.uid() is null
      or exists (
        select 1
        from public.conversations c
        join public.collaborations col on col.id = c.collaboration_id
        where c.id = m.conversation_id
          and (col.creator_profile_id = auth.uid()
               or col.business_profile_id = auth.uid())
      )
    )
  order by m.conversation_id, m.created_at desc, m.id desc;
$$;

-- 2. Unread message counts per conversation. Own sent messages are excluded.
create or replace function public.unread_counts_for_conversations(
  p_conversation_ids uuid[],
  p_viewer_id        uuid
)
returns table (
  conversation_id uuid,
  unread_count    bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.conversation_id,
    count(*) as unread_count
  from public.messages m
  where
    m.conversation_id    = any(p_conversation_ids)
    and m.read_at        is null
    and m.sender_profile_id <> p_viewer_id
    and (auth.uid() = p_viewer_id or auth.uid() is null)
    and (
      auth.uid() is null
      or exists (
        select 1
        from public.conversations c
        join public.collaborations col on col.id = c.collaboration_id
        where c.id = m.conversation_id
          and (col.creator_profile_id = p_viewer_id
               or col.business_profile_id = p_viewer_id)
      )
    )
  group by m.conversation_id;
$$;

-- 3. Total unread count across all conversations belonging to a creator.
create or replace function public.count_unread_messages_for_creator(
  p_user_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*)
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.collaborations col on col.id = c.collaboration_id
  where
    col.creator_profile_id = p_user_id
    and m.read_at           is null
    and m.sender_profile_id <> p_user_id
    and (auth.uid() = p_user_id or auth.uid() is null);
$$;

-- 4. Total unread count across all conversations belonging to a business.
create or replace function public.count_unread_messages_for_business(
  p_user_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*)
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.collaborations col on col.id = c.collaboration_id
  where
    col.business_profile_id = p_user_id
    and m.read_at            is null
    and m.sender_profile_id  <> p_user_id
    and (auth.uid() = p_user_id or auth.uid() is null);
$$;

revoke all on function public.latest_messages_for_conversations(uuid[])
  from public, anon;
revoke all on function public.unread_counts_for_conversations(uuid[], uuid)
  from public, anon;
revoke all on function public.count_unread_messages_for_creator(uuid)
  from public, anon;
revoke all on function public.count_unread_messages_for_business(uuid)
  from public, anon;

grant execute on function public.latest_messages_for_conversations(uuid[])            to authenticated, service_role;
grant execute on function public.unread_counts_for_conversations(uuid[], uuid)        to authenticated, service_role;
grant execute on function public.count_unread_messages_for_creator(uuid)              to authenticated, service_role;
grant execute on function public.count_unread_messages_for_business(uuid)             to authenticated, service_role;
