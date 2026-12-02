-- =============================================================
-- Hiring goal per campaign: how many creators the business wants
-- for the campaign. The business can finalize up to that many
-- creators (multi-creator selection already exists); this column
-- records the target so both sides can track progress.
--
-- Existing campaigns default to a single creator, matching the
-- old "one creator at a time" behaviour.
-- =============================================================

alter table public.campaigns
  add column if not exists creator_slots integer not null default 1
    check (creator_slots between 1 and 50);

-- Column-level UPDATE grant: creator_slots must be writable by the
-- campaign owner through the create/edit campaign forms.
revoke update on public.campaigns from authenticated;
grant update (title, description, category, platforms, collaboration_type,
              budget_min, budget_max, currency, deliverables,
              application_deadline, location, status,
              image_url, image_public_id, image_alt, creator_slots)
  on public.campaigns to authenticated;
