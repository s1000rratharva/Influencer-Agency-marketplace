-- =============================================================
-- Security hardening (audit follow-up): tighten a freshly-created-
-- account role flip and pin `search_path`/privileges on trigger
-- helpers. No behavior change for legitimate flows.
-- =============================================================

-- --- S5a: `apply_google_signup_role` -----------------------------
-- The caller previously supplied `p_started_at`, which could be spoofed
-- (`created_at >= p_started_at - interval '1 minute'`). Keep the
-- signature but ALSO require the profile to have been created in the
-- last 5 minutes, which the caller cannot forge. `p_started_at` remains
-- optional data. The function still cannot set `role='admin'`
-- (`p_role in (creator,business)`, `role='creator'` precondition), and
-- `auth.uid()` + `security definer set search_path=''` are unchanged.
create or replace function public.apply_google_signup_role(
  p_role text,
  p_started_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_role not in ('creator', 'business') or p_started_at is null then
    return false;
  end if;

  -- 'creator' is the trigger default, so no write is needed.
  if p_role = 'creator' then
    return true;
  end if;

  update public.profiles
     set role = p_role,
         updated_at = now()
   where id = auth.uid()
     and role = 'creator'
     and created_at >= p_started_at - interval '1 minute'
     and created_at <= now() + interval '1 minute'
     -- Server-side bound the caller cannot spoof: only a just-created
     -- account may flip role once.
     and created_at >= now() - interval '5 minutes';

  if not found then
    return false;
  end if;

  -- handle_new_user() creates the creator onboarding row by default.
  delete from public.creator_profiles where profile_id = auth.uid();

  return true;
end;
$$;

revoke all on function public.apply_google_signup_role(text, timestamptz) from public, anon;
grant execute on function public.apply_google_signup_role(text, timestamptz) to authenticated;

-- --- `set_updated_at` -------------------------------------------
-- Pin search_path on this trigger helper (LOW hardening).
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- --- `is_admin` -------------------------------------------------
-- Don't grant execution implicitly to `public`; scope to `authenticated`.
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
