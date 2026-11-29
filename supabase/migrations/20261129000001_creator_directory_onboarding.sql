-- =============================================================
-- Creator directory: expose onboarding completion.
--
-- The business "Discover creators" browser must not list half-finished
-- signups, but creator_profiles is owner/admin-only — the public projection
-- has to carry the flag. Existing columns keep their names, types and
-- order; onboarding_completed is appended at the end.
-- =============================================================

drop view if exists public.creator_directory;

create view public.creator_directory as
select
  p.id                    as profile_id,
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
  cp.onboarding_completed
from public.profiles p
join public.creator_profiles cp on cp.profile_id = p.id
where p.role = 'creator';

grant select on public.creator_directory to anon, authenticated;
