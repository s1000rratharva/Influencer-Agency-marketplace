-- =============================================================
-- 20261202000001_creator_custom_niche.sql
-- Stores the free-text label a creator writes when they pick the
-- "Other" niche during onboarding or profile editing.
--
-- The relational creator_niches row still points at the canonical
-- "other" slug (so recommendations keep working); this column keeps
-- the creator's own wording for display.
-- =============================================================

alter table public.creator_profiles
  add column if not exists custom_niche text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'creator_profiles_custom_niche_length'
      and conrelid = 'public.creator_profiles'::regclass
  ) then
    alter table public.creator_profiles
      add constraint creator_profiles_custom_niche_length
      check (
        custom_niche is null
        or char_length(btrim(custom_niche)) between 2 and 80
      );
  end if;
end $$;

-- Column-level grant: the table-wide UPDATE grant was revoked in
-- 20261125000003_rls_policies.sql, so add the new column explicitly.
grant update (custom_niche) on public.creator_profiles to authenticated;

-- Expose the custom label in the public creator directory so
-- businesses see the creator's own wording instead of "Other".
create or replace view public.creator_directory as
select
  p.id            as profile_id,
  p.username,
  p.full_name,
  p.avatar_url,
  p.city,
  p.state,
  cp.bio,
  cp.niches,
  cp.languages,
  cp.content_types,
  cp.collaboration_preferences,
  p.created_at,
  cp.custom_niche
from public.profiles p
join public.creator_profiles cp
  on cp.profile_id = p.id
where p.role = 'creator';
