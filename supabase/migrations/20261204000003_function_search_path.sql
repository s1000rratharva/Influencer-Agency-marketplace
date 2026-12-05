-- =============================================================
-- LOW hardening: pin `search_path = ''` on `security definer`
-- functions so a malicious schema/object cannot shadow unqualified
-- names. Names inside are already `public.`-qualified; `auth.uid()`
-- is schema-qualified. (No `revoke` here for trigger functions.)
-- =============================================================

alter function public.latest_messages_for_conversations(uuid[]) set search_path = '';
alter function public.unread_counts_for_conversations(uuid[], uuid) set search_path = '';
alter function public.count_unread_messages_for_creator(uuid) set search_path = '';
alter function public.count_unread_messages_for_business(uuid) set search_path = '';
alter function public.is_admin() set search_path = '';
alter function public.has_creator_applied_to_campaign(uuid) set search_path = '';
