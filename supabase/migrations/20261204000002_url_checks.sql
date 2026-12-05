-- =============================================================
-- S4 (DB layer): enforce safe URL schemes at the database, not
-- only in the app. App-level validation (`httpUrlSchema`) +
-- React `sanitizeURL` + rendered `isSafeHttpUrl` remain; this
-- adds defense-in-depth for direct PostgREST writes.
--
-- Constraint names match the checks not already present.
-- =============================================================

-- business_profiles.website: http(s) only, NULL/empty ok.
-- (verified 0 live violations)
alter table public.business_profiles
  drop constraint if exists business_profiles_website_check;
alter table public.business_profiles
  add constraint business_profiles_website_check
  check (
    website is null
    or website = ''
    or website ~ '^https?://'
  );

-- portfolio_items.media_url: http(s) OR root-relative same-origin
-- (`^/[^/]`, blocks protocol-relative `//evil`); NOT data:/javascript:.
-- NOTE: ships with any rows containing other schemes blocked; existing
-- `/globe.svg`-style root-relative seeds remain allowed. App already
-- requires http(s) for new uploads.
alter table public.portfolio_items
  drop constraint if exists portfolio_items_media_url_check;
alter table public.portfolio_items
  add constraint portfolio_items_media_url_check
  check (
    media_url ~ '^https?://'
    or media_url ~ '^/[^/]'
  );
