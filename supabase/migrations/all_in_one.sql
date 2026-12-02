-- =====================================================================
-- Creator-Business Marketplace: CONSOLIDATED FINAL SCHEMA
-- Final state after applying every migration, in this order:
--   20261125000001-08  initial schema, triggers, RLS, storage, realtime,
--                      phase 7 (collaborations), phase 8 (notifications),
--                      phase 9 (security)
--   20261126000009     business notifications
--   20261127000001-11  INR, verification link, remove invitations,
--                      remove TikTok, notification links, finalization,
--                      close-on-selection, remove invitation notifications,
--                      shortlist removal, Instagram OAuth
--   20261128000001-08  niches, recommend RPC, campaign images,
--                      bidding selection, recursive RLS fix,
--                      campaign slugs + short URLs, Google sign-in
--   20261202000001     creator custom niche
--   20261202000002     campaigns.creator_slots hiring goal
--   20261202000003     inbox query helpers
--
-- MARKERS USED BELOW
--   [REMOVED]  table/function that no longer exists
--   [EDITED]   exists in the original schema but changed
--   [NEW]      added after the initial schema
--   (no marker) unchanged since the initial schema
--
-- SCOPE: this is the final STRUCTURE for a fresh project. One-off data fixes
-- already applied by the old migrations (INR relabel, deleting TikTok rows,
-- relabeling old notifications, slug refresh, accepted-application backfill,
-- creator_niches/campaign_niches backfill) are intentionally left out.
-- Do NOT run this on a database that already has the migrations applied.
-- =====================================================================


-- =====================================================================
-- SUMMARY OF TABLE CHANGES
-- ---------------------------------------------------------------------
-- REMOVED  collaboration_requests   (direct invitations, 20261127000003)
--
-- EDITED   creator_profiles         + custom_niche (+ length check)
--          social_accounts          platform check no longer allows 'tiktok'
--          campaigns                + slug, image_url, image_public_id,
--                                     image_alt, creator_slots (1-50,
--                                     default 1); currency default INR;
--                                     platforms check without 'tiktok'
--          campaign_applications    status check: 'shortlisted' gone,
--                                     'finalized' added; currency default INR
--          collaborations           currency default INR
--          creator_services         currency default INR
--          notifications            type check: 'collaboration_invitation' gone
--          creator_directory (view) + custom_niche
--
-- NEW      niches, creator_niches, campaign_niches, related_niches,
--          instagram_connections
--
-- UNCHANGED profiles, business_profiles, portfolio_items, conversations,
--           messages, verifications, reviews
-- =====================================================================


-- =====================================================================
-- 1. TABLES
-- =====================================================================

-- profiles (unchanged)
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text not null default 'creator'
                check (role in ('creator', 'business', 'admin')),
  email       text,
  phone       text,
  full_name   text,
  username    text
                check (username is null or username ~ '^[A-Za-z0-9_]{3,30}$'),
  avatar_url  text,
  city        text,
  state       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username)) where username is not null;
create index if not exists profiles_location_idx on public.profiles (city, state);
create index if not exists profiles_role_idx on public.profiles (role);

-- creator_profiles [EDITED: + custom_niche]
create table if not exists public.creator_profiles (
  profile_id                uuid primary key
                              references public.profiles (id) on delete cascade,
  bio                       text,
  niches                    text[] not null default '{}',
  languages                 text[] not null default '{}',
  content_types             text[] not null default '{}',
  collaboration_preferences text[] not null default '{}',
  onboarding_completed      boolean not null default false,
  onboarding_step           integer not null default 0
                              check (onboarding_step between 0 and 12),
  custom_niche              text,                                  -- [NEW COLUMN]
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint creator_profiles_custom_niche_length                  -- [NEW CONSTRAINT]
    check (custom_niche is null
           or char_length(btrim(custom_niche)) between 2 and 80)
);

create index if not exists creator_profiles_niches_idx
  on public.creator_profiles using gin (niches);
create index if not exists creator_profiles_languages_idx
  on public.creator_profiles using gin (languages);

-- business_profiles (unchanged)
create table if not exists public.business_profiles (
  profile_id           uuid primary key
                         references public.profiles (id) on delete cascade,
  company_name         text not null,
  website              text,
  description          text,
  industry             text,
  onboarding_completed boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists business_profiles_company_idx
  on public.business_profiles (company_name);

-- social_accounts [EDITED: 'tiktok' removed from platform check]
create table if not exists public.social_accounts (
  id                  uuid primary key default gen_random_uuid(),
  profile_id          uuid not null
                        references public.profiles (id) on delete cascade,
  platform            text not null
                        constraint social_accounts_platform_check
                        check (platform in ('instagram', 'youtube', 'facebook',
                                            'x', 'linkedin', 'other')),
  username            text not null
                        check (char_length(username) between 1 and 100),
  platform_user_id    text,
  follower_count      bigint not null default 0
                        check (follower_count >= 0),
  verification_status text not null default 'unverified'
                        check (verification_status in ('unverified', 'pending',
                                                       'verified', 'rejected',
                                                       'expired', 'revoked')),
  verification_method text
                        check (verification_method is null or verification_method in
                               ('manual_review', 'oauth', 'ownership_link',
                                'email_challenge', 'platform_api')),
  verified_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint social_accounts_owner_unique unique (profile_id, platform, username)
);

create index if not exists social_accounts_profile_idx on public.social_accounts (profile_id);
create index if not exists social_accounts_platform_idx on public.social_accounts (platform);
create index if not exists social_accounts_followers_idx on public.social_accounts (follower_count desc);

-- instagram_connections [NEW: Instagram Business Login]
-- No RLS policies and no table grants. Only the SECURITY DEFINER RPCs below
-- may read or write this table. Tokens are AES-256-GCM ciphertext produced
-- by the app server; plaintext tokens never reach Postgres or the browser.
create table if not exists public.instagram_connections (
  id                uuid primary key default gen_random_uuid(),
  profile_id        uuid not null unique
                      references public.profiles (id) on delete cascade,
  social_account_id uuid
                      references public.social_accounts (id) on delete set null,
  ig_user_id        text not null
                      check (char_length(ig_user_id) between 1 and 255),
  token_ciphertext  text not null,
  token_iv          text not null,
  token_tag         text not null,
  token_expires_at  timestamptz,
  scopes            text[] not null default '{}',
  status            text not null default 'connected'
                      check (status in ('connected', 'expired', 'revoked',
                                        'disconnected')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

revoke all on public.instagram_connections from anon, authenticated;

-- portfolio_items (unchanged)
create table if not exists public.portfolio_items (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  description text,
  media_type  text not null
                check (media_type in ('image', 'video_link', 'content_sample')),
  media_url   text not null,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists portfolio_items_profile_idx
  on public.portfolio_items (profile_id, position);

-- creator_services [EDITED: currency default USD -> INR]
create table if not exists public.creator_services (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  description text,
  price       numeric(12, 2) not null check (price >= 0),
  currency    text not null default 'INR'
                check (char_length(currency) = 3),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists creator_services_profile_idx
  on public.creator_services (profile_id);

-- campaigns [EDITED: INR default, platforms check w/o tiktok,
--            + slug, image_url, image_public_id, image_alt]
create table if not exists public.campaigns (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null,                              -- [NEW COLUMN]
  business_profile_id  uuid not null
                         references public.business_profiles (profile_id)
                         on delete cascade,
  title                text not null check (char_length(title) between 1 and 200),
  description          text not null check (char_length(description) > 0),
  category             text not null,
  platforms            text[] not null default '{}',
  collaboration_type   text not null
                         check (collaboration_type in ('paid', 'ugc', 'affiliate',
                                                       'product_seeding',
                                                       'sponsorship', 'contest')),
  budget_min           numeric(12, 2) check (budget_min >= 0),
  budget_max           numeric(12, 2) check (budget_max >= 0),
  currency             text not null default 'INR'
                         check (char_length(currency) = 3),
  deliverables         text[] not null default '{}',
  application_deadline timestamptz,
  location             text,
  status               text not null default 'draft'
                         check (status in ('draft', 'published', 'active',
                                           'paused', 'closed', 'completed')),
  image_url            text,                                       -- [NEW COLUMN]
  image_public_id      text,                                       -- [NEW COLUMN]
  image_alt            text,                                       -- [NEW COLUMN]
  creator_slots        integer not null default 1                  -- [NEW COLUMN]
                         constraint campaigns_creator_slots_check
                         check (creator_slots between 1 and 50),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint campaigns_budget_range check
    (budget_max is null or budget_min is null or budget_max >= budget_min),
  constraint campaigns_platforms_check
    check (cardinality(platforms) > 0
           and platforms <@ array['instagram', 'youtube', 'facebook',
                                  'x', 'linkedin', 'other']::text[]),
  constraint campaigns_image_url_check
    check (image_url is null
           or image_url ~ '^https://res\.cloudinary\.com/[^/]+/image/upload/[^?]+$'),
  constraint campaigns_image_public_id_check
    check (image_public_id is null
           or (char_length(image_public_id) between 1 and 255
               and image_public_id ~ '^[A-Za-z0-9_./-]+$')),
  constraint campaigns_image_alt_check
    check (image_alt is null or char_length(image_alt) <= 150)
);

-- `CREATE TABLE IF NOT EXISTS` does not add columns to an existing table.
-- Keep `all_in_one.sql` runnable against a partially-created `campaigns`
-- table, and make the final column-level grant valid.
alter table public.campaigns
  add column if not exists creator_slots integer not null default 1;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'campaigns_creator_slots_check'
      and conrelid = 'public.campaigns'::regclass
  ) then
    alter table public.campaigns
      add constraint campaigns_creator_slots_check
      check (creator_slots between 1 and 50);
  end if;
end $$;

create unique index if not exists campaigns_slug_key on public.campaigns (slug);
create index if not exists campaigns_status_idx on public.campaigns (status);
create index if not exists campaigns_category_idx on public.campaigns (category);
create index if not exists campaigns_platforms_idx on public.campaigns using gin (platforms);
create index if not exists campaigns_business_idx on public.campaigns (business_profile_id);
create index if not exists campaigns_deadline_idx
  on public.campaigns (application_deadline)
  where status in ('published', 'active');

comment on column public.campaigns.slug is
  'Stable URL-safe public reference for campaign pages; the UUID id remains internal.';
comment on column public.campaigns.image_url is
  'Cloudinary secure_url for the campaign photo (no query string).';
comment on column public.campaigns.image_public_id is
  'Full Cloudinary public_id, used to replace or remove the asset.';
comment on column public.campaigns.image_alt is
  'Optional accessible description of the campaign photo.';
comment on column public.campaigns.creator_slots is
  'Hiring goal: how many creators the business wants (1-50). Existing campaigns default to 1.';

-- campaign_applications [EDITED: 'shortlisted' removed, 'finalized' added,
--                        currency default INR]
create table if not exists public.campaign_applications (
  id                 uuid primary key default gen_random_uuid(),
  campaign_id        uuid not null
                       references public.campaigns (id) on delete cascade,
  creator_profile_id uuid not null
                       references public.creator_profiles (profile_id)
                       on delete cascade,
  proposal           text not null check (char_length(proposal) > 0),
  why_suitable       text,
  expected_price     numeric(12, 2) not null check (expected_price >= 0),
  currency           text not null default 'INR'
                       check (char_length(currency) = 3),
  status             text not null default 'pending',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint campaign_applications_unique unique (campaign_id, creator_profile_id),
  constraint campaign_applications_status_check
    check (status in ('pending', 'accepted', 'finalized', 'rejected', 'withdrawn'))
);

create index if not exists campaign_applications_creator_idx
  on public.campaign_applications (creator_profile_id, status);
create index if not exists campaign_applications_campaign_idx
  on public.campaign_applications (campaign_id, status);
create index if not exists campaign_applications_status_idx
  on public.campaign_applications (status);

-- collaboration_requests [REMOVED]
--   Dropped in 20261127000003 together with its indexes, RLS policies,
--   triggers and the functions create_collaboration_from_request(),
--   notify_collaboration_request(), notify_business_invitation_response().
--   Collaborations now start from an accepted campaign_application.

-- collaborations [EDITED: currency default INR]
create table if not exists public.collaborations (
  id                   uuid primary key default gen_random_uuid(),
  campaign_id          uuid references public.campaigns (id) on delete set null,
  application_id       uuid
                         references public.campaign_applications (id)
                         on delete set null,
  creator_profile_id   uuid not null
                         references public.creator_profiles (profile_id)
                         on delete cascade,
  business_profile_id  uuid not null
                         references public.business_profiles (profile_id)
                         on delete cascade,
  status               text not null default 'negotiating'
                         check (status in ('negotiating', 'agreement_pending',
                                           'active', 'submitted',
                                           'revision_requested', 'approved',
                                           'completed', 'cancelled', 'disputed')),
  agreed_price         numeric(12, 2) check (agreed_price >= 0),
  currency             text not null default 'INR'
                         check (char_length(currency) = 3),
  terms                text,
  deliverables         jsonb not null default '[]',
  revision_notes       text,
  deadline             timestamptz,
  submitted_at         timestamptz,
  completed_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists collaborations_creator_idx
  on public.collaborations (creator_profile_id, status);
create index if not exists collaborations_business_idx
  on public.collaborations (business_profile_id, status);
create index if not exists collaborations_status_idx
  on public.collaborations (status);

-- conversations (unchanged)
create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  collaboration_id uuid not null unique
                     references public.collaborations (id) on delete cascade,
  created_by       uuid not null references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists conversations_collaboration_idx
  on public.conversations (collaboration_id);

-- messages (unchanged)
create table if not exists public.messages (
  id                uuid primary key default gen_random_uuid(),
  conversation_id   uuid not null
                      references public.conversations (id) on delete cascade,
  sender_profile_id uuid not null
                      references public.profiles (id) on delete cascade,
  body              text not null
                      check (char_length(body) between 1 and 10000),
  read_at           timestamptz,
  created_at        timestamptz not null default now()
);

create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at);
create index if not exists messages_unread_idx
  on public.messages (conversation_id) where read_at is null;

-- verifications (unchanged)
create table if not exists public.verifications (
  id                uuid primary key default gen_random_uuid(),
  profile_id        uuid not null references public.profiles (id) on delete cascade,
  type              text not null
                      check (type in ('email', 'phone', 'identity',
                                      'instagram_ownership', 'youtube_ownership',
                                      'audience_quality')),
  status            text not null default 'pending'
                      check (status in ('pending', 'verified', 'rejected',
                                        'expired', 'revoked', 'manual_review')),
  social_account_id uuid
                      references public.social_accounts (id) on delete set null,
  method            text
                      check (method is null or method in
                             ('manual_review', 'email_link', 'sms_code',
                              'document_check', 'oauth', 'platform_api')),
  reviewed_by       uuid references auth.users (id) on delete set null,
  review_notes      text,
  evidence_path     text,
  expires_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint verifications_social_required check (
    (type in ('instagram_ownership', 'youtube_ownership')
     and social_account_id is not null)
    or type not in ('instagram_ownership', 'youtube_ownership')
  )
);

create index if not exists verifications_profile_idx on public.verifications (profile_id, type);
create index if not exists verifications_status_idx on public.verifications (status);
create unique index if not exists verifications_open_profile_type
  on public.verifications (profile_id, type)
  where status in ('pending', 'manual_review');
create unique index if not exists verifications_open_social_account
  on public.verifications (social_account_id)
  where social_account_id is not null
    and status in ('pending', 'manual_review', 'verified');

-- notifications [EDITED: 'collaboration_invitation' removed from type check]
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  type       text not null
               constraint notifications_type_check
               check (type in ('application_status', 'message', 'deadline',
                               'revision_request', 'approval', 'completion',
                               'system')),
  title      text not null check (char_length(title) between 1 and 200),
  body       text,
  link_path  text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_profile_idx
  on public.notifications (profile_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications (profile_id) where read_at is null;

-- reviews (unchanged)
create table if not exists public.reviews (
  id                  uuid primary key default gen_random_uuid(),
  collaboration_id    uuid not null
                        references public.collaborations (id) on delete cascade,
  reviewer_profile_id uuid not null
                        references public.profiles (id) on delete cascade,
  reviewee_profile_id uuid not null
                        references public.profiles (id) on delete cascade,
  rating              integer not null check (rating between 1 and 5),
  comment             text
                        check (comment is null or char_length(comment) <= 2000),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint reviews_unique unique (collaboration_id, reviewer_profile_id),
  constraint reviews_no_self check (reviewer_profile_id <> reviewee_profile_id)
);

create index if not exists reviews_reviewee_idx on public.reviews (reviewee_profile_id);
create index if not exists reviews_collaboration_idx on public.reviews (collaboration_id);

-- ---------------------------------------------------------------------
-- [NEW] Niche tables (20261128000001)
-- Note: creator_profiles.niches (text[]) and campaigns.category are kept
-- for existing UI; the relational tables power recommendations.
-- ---------------------------------------------------------------------
create table if not exists public.niches (
  slug        text primary key check (slug ~ '^[a-z][a-z0-9_]*$'),
  name        text not null check (char_length(name) between 1 and 80),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists niches_sort_idx on public.niches (sort_order, slug);

create table if not exists public.creator_niches (
  creator_profile_id  uuid not null
                      references public.creator_profiles (profile_id) on delete cascade,
  niche_slug          text not null
                      references public.niches (slug) on delete cascade,
  is_primary          boolean not null default false,
  created_at          timestamptz not null default now(),
  primary key (creator_profile_id, niche_slug)
);
create unique index if not exists creator_niches_one_primary_idx
  on public.creator_niches (creator_profile_id) where is_primary;
create index if not exists creator_niches_niche_idx on public.creator_niches (niche_slug);

create table if not exists public.campaign_niches (
  campaign_id   uuid not null references public.campaigns (id) on delete cascade,
  niche_slug    text not null references public.niches (slug) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (campaign_id, niche_slug)
);
create index if not exists campaign_niches_niche_idx on public.campaign_niches (niche_slug);

create table if not exists public.related_niches (
  niche_a text not null references public.niches (slug) on delete cascade,
  niche_b text not null references public.niches (slug) on delete cascade,
  primary key (niche_a, niche_b),
  check (niche_a < niche_b)
);
create index if not exists related_niches_b_idx on public.related_niches (niche_b);

-- Seed data (keep in sync with NICHE_OPTIONS in src/types/creator.types.ts)
insert into public.niches (slug, name, sort_order) values
  ('fashion','Fashion',10), ('beauty','Beauty',20), ('lifestyle','Lifestyle',30),
  ('fitness','Fitness',40), ('wellness','Wellness',50), ('food','Food',60),
  ('travel','Travel',70), ('tech','Tech',80), ('gaming','Gaming',90),
  ('music','Music',100), ('dance','Dance',110), ('education','Education',120),
  ('business','Business',130), ('finance','Finance',140), ('parenting','Parenting',150),
  ('home_decor','Home Decor',160), ('comedy','Comedy',170), ('photography','Photography',180),
  ('sports','Sports',190), ('automotive','Automotive',200), ('art','Art',210),
  ('sustainability','Sustainability',220), ('other','Other',230)
on conflict (slug) do nothing;

insert into public.related_niches (niche_a, niche_b) values
  ('fitness','wellness'), ('fitness','sports'), ('sports','wellness'),
  ('food','wellness'), ('beauty','fashion'), ('fashion','lifestyle'),
  ('beauty','lifestyle'), ('lifestyle','travel'), ('lifestyle','parenting'),
  ('gaming','tech'), ('business','tech'), ('business','finance'),
  ('comedy','music'), ('dance','music'), ('art','photography'),
  ('art','home_decor'), ('education','tech')
on conflict do nothing;


-- =====================================================================
-- 2. FUNCTIONS AND TRIGGERS
-- =====================================================================

-- updated_at maintenance
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists creator_profiles_updated_at on public.creator_profiles;
create trigger creator_profiles_updated_at before update on public.creator_profiles
  for each row execute function public.set_updated_at();
drop trigger if exists business_profiles_updated_at on public.business_profiles;
create trigger business_profiles_updated_at before update on public.business_profiles
  for each row execute function public.set_updated_at();
drop trigger if exists social_accounts_updated_at on public.social_accounts;
create trigger social_accounts_updated_at before update on public.social_accounts
  for each row execute function public.set_updated_at();
drop trigger if exists instagram_connections_updated_at
  on public.instagram_connections;
create trigger instagram_connections_updated_at
  before update on public.instagram_connections
  for each row execute function public.set_updated_at();
drop trigger if exists portfolio_items_updated_at on public.portfolio_items;
create trigger portfolio_items_updated_at before update on public.portfolio_items
  for each row execute function public.set_updated_at();
drop trigger if exists creator_services_updated_at on public.creator_services;
create trigger creator_services_updated_at before update on public.creator_services
  for each row execute function public.set_updated_at();
drop trigger if exists campaigns_updated_at on public.campaigns;
create trigger campaigns_updated_at before update on public.campaigns
  for each row execute function public.set_updated_at();
drop trigger if exists campaign_applications_updated_at on public.campaign_applications;
create trigger campaign_applications_updated_at before update on public.campaign_applications
  for each row execute function public.set_updated_at();
-- collaboration_requests_updated_at [REMOVED with the table]
drop trigger if exists collaborations_updated_at on public.collaborations;
create trigger collaborations_updated_at before update on public.collaborations
  for each row execute function public.set_updated_at();
drop trigger if exists conversations_updated_at on public.conversations;
create trigger conversations_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();
drop trigger if exists verifications_updated_at on public.verifications;
create trigger verifications_updated_at before update on public.verifications
  for each row execute function public.set_updated_at();
drop trigger if exists reviews_updated_at on public.reviews;
create trigger reviews_updated_at before update on public.reviews
  for each row execute function public.set_updated_at();

-- -------------------------------------------------------------
-- Instagram Business Login
-- -------------------------------------------------------------

-- Upsert the verified Instagram account + encrypted connection.
create or replace function public.connect_instagram_account(
  p_profile_id       uuid,
  p_username         text,
  p_platform_user_id text,
  p_follower_count   bigint,
  p_token_ciphertext text,
  p_token_iv         text,
  p_token_tag        text,
  p_token_expires_at timestamptz,
  p_scopes           text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account_id uuid;
begin
  if auth.uid() is null or auth.uid() <> p_profile_id then
    raise exception 'Not authorized to connect this Instagram account'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p
     where p.id = p_profile_id and p.role = 'creator'
  ) then
    raise exception 'Only creators can connect Instagram'
      using errcode = '42501';
  end if;

  if p_username is null
     or char_length(p_username) not between 1 and 100
     or p_username !~ '^[A-Za-z0-9._-]+$'
     or p_platform_user_id is null
     or char_length(p_platform_user_id) not between 1 and 255
     or coalesce(p_follower_count, -1) < 0
     or p_token_ciphertext is null
     or p_token_iv is null
     or p_token_tag is null then
    raise exception 'Invalid Instagram connection payload'
      using errcode = '22023';
  end if;

  -- Prefer an existing row for this handle, then one for this Instagram ID.
  select sa.id into v_account_id
    from public.social_accounts sa
   where sa.profile_id = p_profile_id
     and sa.platform = 'instagram'
     and sa.username = p_username
   order by (sa.verification_status = 'verified') desc
   limit 1;

  if v_account_id is null then
    select sa.id into v_account_id
      from public.social_accounts sa
     where sa.profile_id = p_profile_id
       and sa.platform = 'instagram'
       and sa.platform_user_id = p_platform_user_id
     limit 1;
  end if;

  if v_account_id is null then
    insert into public.social_accounts (
      profile_id, platform, username, platform_user_id, follower_count,
      verification_status, verification_method, verified_at
    ) values (
      p_profile_id, 'instagram', p_username, p_platform_user_id,
      p_follower_count, 'verified', 'oauth', now()
    )
    returning id into v_account_id;
  else
    -- Merge duplicates of the same account before updating.
    delete from public.social_accounts sa
     where sa.profile_id = p_profile_id
       and sa.platform = 'instagram'
       and sa.id <> v_account_id
       and (sa.username = p_username
            or sa.platform_user_id = p_platform_user_id);

    update public.social_accounts sa
       set username            = p_username,
           platform_user_id    = p_platform_user_id,
           follower_count      = p_follower_count,
           verification_status = 'verified',
           verification_method = 'oauth',
           verified_at         = now()
     where sa.id = v_account_id;
  end if;

  insert into public.instagram_connections (
    profile_id, social_account_id, ig_user_id, token_ciphertext, token_iv,
    token_tag, token_expires_at, scopes, status
  ) values (
    p_profile_id, v_account_id, p_platform_user_id, p_token_ciphertext,
    p_token_iv, p_token_tag, p_token_expires_at, coalesce(p_scopes, '{}'),
    'connected'
  )
  on conflict (profile_id) do update set
    social_account_id = excluded.social_account_id,
    ig_user_id        = excluded.ig_user_id,
    token_ciphertext  = excluded.token_ciphertext,
    token_iv          = excluded.token_iv,
    token_tag         = excluded.token_tag,
    token_expires_at  = excluded.token_expires_at,
    scopes            = excluded.scopes,
    status            = 'connected';

  return v_account_id;
end;
$$;

revoke all on function public.connect_instagram_account(
  uuid, text, text, bigint, text, text, text, timestamptz, text[]
) from public, anon, authenticated;
grant execute on function public.connect_instagram_account(
  uuid, text, text, bigint, text, text, text, timestamptz, text[]
) to authenticated;

-- Disconnect: delete the encrypted token and the verified account rows.
create or replace function public.disconnect_instagram_account(p_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account_id uuid;
  v_ig_user_id text;
begin
  if auth.uid() is null or auth.uid() <> p_profile_id then
    raise exception 'Not authorized to disconnect this Instagram account'
      using errcode = '42501';
  end if;

  select ic.social_account_id, ic.ig_user_id
    into v_account_id, v_ig_user_id
    from public.instagram_connections ic
   where ic.profile_id = p_profile_id;

  if v_ig_user_id is null then
    return false;
  end if;

  delete from public.instagram_connections ic
   where ic.profile_id = p_profile_id;

  if v_account_id is not null then
    delete from public.social_accounts sa
     where sa.id = v_account_id and sa.profile_id = p_profile_id;
  else
    delete from public.social_accounts sa
     where sa.profile_id = p_profile_id
       and sa.platform = 'instagram'
       and sa.platform_user_id = v_ig_user_id;
  end if;

  return true;
end;
$$;

revoke all on function public.disconnect_instagram_account(uuid)
  from public, anon, authenticated;
grant execute on function public.disconnect_instagram_account(uuid)
  to authenticated;

-- is_admin (unchanged)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- handle_new_user [EDITED: Google sign-in; also reads provider 'name'
-- and 'avatar_url' metadata]
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role text := case
    when new.raw_user_meta_data ->> 'role' = 'business' then 'business'
    else 'creator'
  end;
  v_username text := nullif(coalesce(new.raw_user_meta_data ->> 'username', ''), '');
  v_full_name text := nullif(
    btrim(coalesce(new.raw_user_meta_data ->> 'full_name',
                   new.raw_user_meta_data ->> 'name', '')), '');
  v_avatar_url text := nullif(
    btrim(coalesce(new.raw_user_meta_data ->> 'avatar_url', '')), '');
begin
  if v_username is not null and v_username !~ '^[A-Za-z0-9_]{3,30}$' then
    v_username := null;
  end if;

  insert into public.profiles (id, role, email, full_name, username, avatar_url)
  values (new.id, v_role, new.email, v_full_name, v_username, v_avatar_url)
  on conflict (id) do nothing;

  if v_role = 'creator' then
    insert into public.creator_profiles (profile_id)
    values (new.id)
    on conflict (profile_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- [NEW] apply_google_signup_role (Google sign-in file)
create or replace function public.apply_google_signup_role(
  p_role text,
  p_started_at timestamptz
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_role not in ('creator', 'business') or p_started_at is null then
    return false;
  end if;

  if p_role = 'creator' then
    return true;
  end if;

  update public.profiles
     set role = p_role, updated_at = now()
   where id = auth.uid()
     and role = 'creator'
     and created_at >= p_started_at - interval '1 minute'
     and created_at <= now() + interval '1 minute';

  if not found then
    return false;
  end if;

  delete from public.creator_profiles where profile_id = auth.uid();
  return true;
end;
$$;

comment on function public.apply_google_signup_role(text, timestamptz) is
  'Applies the role chosen during a fresh Google sign-in; existing roles are never changed.';
revoke all on function public.apply_google_signup_role(text, timestamptz) from public, anon;
grant execute on function public.apply_google_signup_role(text, timestamptz) to authenticated;

-- [NEW] set_campaign_slug (final, corrected regex: lowercase first)
create or replace function public.set_campaign_slug()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_base text;
  v_slug text;
  i integer;
begin
  if new.slug is not null and btrim(new.slug) <> '' then
    return new;
  end if;

  v_base := left(
    trim(both '-' from regexp_replace(
      lower(coalesce(nullif(btrim(new.title), ''), 'campaign')),
      '[^a-z0-9]+', '-', 'g')),
    40);
  if v_base = '' then
    v_base := 'campaign';
  end if;

  for i in 1..10 loop
    v_slug := v_base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    exit when not exists (select 1 from public.campaigns where slug = v_slug);
  end loop;

  new.slug := v_slug;
  return new;
end;
$$;

drop trigger if exists campaigns_set_slug on public.campaigns;
create trigger campaigns_set_slug before insert on public.campaigns
  for each row execute function public.set_campaign_slug();

-- [EDITED] application status transitions (shortlist step removed)
--   creator:  pending -> withdrawn; accepted -> rejected
--   business: pending -> accepted | rejected; accepted -> finalized | rejected
create or replace function public.enforce_application_status_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_old text := old.status;
  v_new text := new.status;
  v_is_campaign_owner boolean;
begin
  if v_old = v_new then
    return new;
  end if;

  if v_actor is null or public.is_admin() then
    return new;
  end if;

  if new.creator_profile_id = v_actor then
    if v_old = 'pending' and v_new = 'withdrawn' then
      return new;
    end if;
    if v_old = 'accepted' and v_new = 'rejected' then
      return new;
    end if;
    raise exception 'Creators may only withdraw pending applications or decline offers';
  end if;

  select exists (
    select 1
    from public.campaigns c
    join public.business_profiles bp on bp.profile_id = c.business_profile_id
    where c.id = new.campaign_id and bp.profile_id = v_actor
  ) into v_is_campaign_owner;

  if v_is_campaign_owner then
    if (v_old = 'pending' and v_new in ('accepted', 'rejected'))
       or (v_old = 'accepted' and v_new in ('finalized', 'rejected')) then
      return new;
    end if;
    raise exception 'Invalid application status transition';
  end if;

  raise exception 'Not authorized to change application status';
end;
$$;

drop trigger if exists campaign_applications_status_transition on public.campaign_applications;
create trigger campaign_applications_status_transition
  before update of status on public.campaign_applications
  for each row execute function public.enforce_application_status_transition();

-- [EDITED] collaboration status transitions (selection-finalization bypass flag)
create or replace function public.enforce_collaboration_status_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_old text := old.status;
  v_new text := new.status;
  v_allowed boolean := false;
begin
  if v_old = v_new then
    return new;
  end if;

  if v_actor is null or public.is_admin() then
    return new;
  end if;

  if coalesce(current_setting('app.selection_finalization', true), '') = 'on'
     and v_new = 'cancelled'
     and v_old <> 'completed' then
    return new;
  end if;

  if new.creator_profile_id = v_actor then
    v_allowed :=
         (v_old = 'negotiating' and v_new = 'agreement_pending')
      or (v_old = 'agreement_pending' and v_new in ('negotiating', 'active'))
      or (v_old = 'active' and v_new in ('submitted', 'disputed'))
      or (v_old = 'revision_requested' and v_new in ('submitted', 'disputed'))
      or (v_old = 'submitted' and v_new = 'disputed')
      or (v_old = 'approved' and v_new = 'completed')
      or (v_old in ('negotiating', 'agreement_pending') and v_new = 'cancelled');
  elsif exists (
    select 1 from public.business_profiles bp
    where bp.profile_id = new.business_profile_id and bp.profile_id = v_actor
  ) then
    v_allowed :=
         (v_old = 'negotiating' and v_new = 'agreement_pending')
      or (v_old = 'agreement_pending' and v_new in ('negotiating', 'active'))
      or (v_old = 'active' and v_new = 'disputed')
      or (v_old = 'submitted'
          and v_new in ('approved', 'revision_requested', 'disputed'))
      or (v_old = 'revision_requested' and v_new = 'disputed')
      or (v_old = 'approved' and v_new in ('completed', 'disputed'))
      or (v_old in ('negotiating', 'agreement_pending') and v_new = 'cancelled');
  end if;

  if not v_allowed then
    raise exception 'Invalid collaboration status transition for this user';
  end if;

  return new;
end;
$$;

drop trigger if exists collaborations_status_transition on public.collaborations;
create trigger collaborations_status_transition
  before update of status on public.collaborations
  for each row execute function public.enforce_collaboration_status_transition();

-- collaboration milestones (phase 9, unchanged since)
create or replace function public.set_collaboration_milestones()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'submitted'
     and old.status is distinct from new.status
     and new.submitted_at is null then
    new.submitted_at := now();
  end if;

  if new.status = 'completed'
     and old.status is distinct from new.status
     and new.completed_at is null then
    new.completed_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists collaborations_set_milestones on public.collaborations;
create trigger collaborations_set_milestones before update on public.collaborations
  for each row execute function public.set_collaboration_milestones();

-- [NEW] accepted application -> collaboration + conversation
-- (replaces create_collaboration_from_request(), which is REMOVED)
create or replace function public.create_collaboration_from_application()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_business_id        uuid;
  v_collaboration_id   uuid;
  v_existing_collab_id uuid;
begin
  if old.status is not distinct from new.status or new.status <> 'accepted' then
    return new;
  end if;

  select c.business_profile_id into v_business_id
    from public.campaigns c where c.id = new.campaign_id;

  if not found or v_business_id is null then
    return new;
  end if;

  select c.id into v_existing_collab_id
    from public.collaborations c
   where c.application_id = new.id
   limit 1;

  if v_existing_collab_id is not null then
    v_collaboration_id := v_existing_collab_id;
  else
    insert into public.collaborations (
      campaign_id, application_id, creator_profile_id, business_profile_id,
      status, currency, terms, deliverables
    ) values (
      new.campaign_id, new.id, new.creator_profile_id, v_business_id,
      'negotiating', coalesce(new.currency, 'INR'), null, '[]'::jsonb
    )
    returning id into v_collaboration_id;
  end if;

  insert into public.conversations (collaboration_id, created_by)
  values (v_collaboration_id, new.creator_profile_id)
  on conflict (collaboration_id) do nothing;

  return new;
end;
$$;

drop trigger if exists campaign_applications_create_collaboration on public.campaign_applications;
create trigger campaign_applications_create_collaboration
  after update of status on public.campaign_applications
  for each row execute function public.create_collaboration_from_application();

-- touch conversation on new message (unchanged)
create or replace function public.touch_conversation_on_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set updated_at = now()
   where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function public.touch_conversation_on_message();

-- ---------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------
create or replace function public.create_notification(
  p_profile_id uuid,
  p_type       text,
  p_title      text,
  p_body       text default null,
  p_link_path  text default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_profile_id is null then
    return;
  end if;

  insert into public.notifications (profile_id, type, title, body, link_path, read_at)
  values (p_profile_id, p_type, left(p_title, 200), left(p_body, 500), p_link_path, null);
end;
$$;

-- Trigger-only helper: no direct calls from API roles (phase 9)
revoke all on function public.create_notification(uuid, text, text, text, text)
  from public, anon, authenticated;

-- notify_collaboration_request()          [REMOVED with collaboration_requests]
-- notify_business_invitation_response()   [REMOVED with collaboration_requests]

-- [EDITED] creator notified on application decision (no 'shortlisted')
create or replace function public.notify_application_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_campaign text;
  v_title    text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  if auth.uid() is null or auth.uid() = new.creator_profile_id then
    return new;
  end if;

  select c.title into v_campaign from public.campaigns c where c.id = new.campaign_id;

  v_title := case new.status
    when 'accepted' then 'Application accepted'
    when 'rejected' then 'Application update'
    when 'withdrawn' then 'Application withdrawn'
    else 'Application update'
  end;

  perform public.create_notification(
    new.creator_profile_id,
    'application_status',
    v_title,
    coalesce(v_campaign, 'Your application') || ' — status: ' || new.status,
    '/creator/applications'
  );

  return new;
end;
$$;

drop trigger if exists campaign_applications_notify_status on public.campaign_applications;
create trigger campaign_applications_notify_status
  after update of status on public.campaign_applications
  for each row execute function public.notify_application_status();

-- message notifications (unchanged)
create or replace function public.notify_message_recipient()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_creator   uuid;
  v_business  uuid;
  v_recipient uuid;
  v_link      text;
begin
  if auth.uid() is null then
    return new;
  end if;

  select c.creator_profile_id, c.business_profile_id
    into v_creator, v_business
    from public.conversations co
    join public.collaborations c on c.id = co.collaboration_id
   where co.id = new.conversation_id;

  if not found then
    return new;
  end if;

  if new.sender_profile_id = v_creator then
    v_recipient := v_business;
    v_link := '/business/messages/' || new.conversation_id::text;
  elsif new.sender_profile_id = v_business then
    v_recipient := v_creator;
    v_link := '/creator/messages/' || new.conversation_id::text;
  else
    return new;
  end if;

  perform public.create_notification(v_recipient, 'message', 'New message', new.body, v_link);
  return new;
end;
$$;

drop trigger if exists messages_notify_recipient on public.messages;
create trigger messages_notify_recipient after insert on public.messages
  for each row execute function public.notify_message_recipient();

-- collaboration status -> creator (unchanged)
create or replace function public.notify_collaboration_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_type  text;
  v_title text;
  v_body  text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  if auth.uid() is null or auth.uid() = new.creator_profile_id then
    return new;
  end if;

  case new.status
    when 'revision_requested' then
      v_type := 'revision_request';
      v_title := 'Changes requested';
      v_body := coalesce(new.revision_notes,
                         'The business requested changes to your deliverables.');
    when 'approved' then
      v_type := 'approval'; v_title := 'Your work was approved';
      v_body := 'A collaboration was approved.';
    when 'completed' then
      v_type := 'completion'; v_title := 'Collaboration completed';
      v_body := 'A collaboration was marked complete.';
    when 'active' then
      v_type := 'approval'; v_title := 'Collaboration is active';
      v_body := 'Terms were agreed and the collaboration is now active.';
    when 'cancelled' then
      v_type := 'system'; v_title := 'Collaboration cancelled';
      v_body := 'A collaboration was cancelled.';
    when 'disputed' then
      v_type := 'system'; v_title := 'Collaboration disputed';
      v_body := 'A collaboration was marked as disputed.';
    else
      return new;
  end case;

  perform public.create_notification(
    new.creator_profile_id, v_type, v_title, v_body,
    '/creator/collaborations/' || new.id::text);

  return new;
end;
$$;

drop trigger if exists collaborations_notify_status on public.collaborations;
create trigger collaborations_notify_status
  after update of status on public.collaborations
  for each row execute function public.notify_collaboration_status();

-- [EDITED] verification review notifications (link -> /creator/profile#verification)
create or replace function public.notify_verification_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  v_title := case new.status
    when 'verified' then 'Verification approved'
    when 'rejected' then 'Verification rejected'
    when 'expired' then 'Verification expired'
    when 'revoked' then 'Verification revoked'
    else 'Verification update'
  end;

  perform public.create_notification(
    new.profile_id, 'system', v_title,
    coalesce(new.review_notes,
             'Your verification status changed to ' || new.status || '.'),
    '/creator/profile#verification');

  return new;
end;
$$;

drop trigger if exists verifications_notify_status on public.verifications;
create trigger verifications_notify_status
  after update of status on public.verifications
  for each row execute function public.notify_verification_status();

-- [EDITED] business notified of new application (link uses campaign slug)
create or replace function public.notify_business_new_application()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_campaign text;
  v_slug     text;
  v_creator  text;
begin
  if auth.uid() is null then
    return new;
  end if;

  select c.business_profile_id, c.title, c.slug
    into v_business, v_campaign, v_slug
    from public.campaigns c
   where c.id = new.campaign_id;

  if not found or auth.uid() = v_business then
    return new;
  end if;

  select coalesce(p.full_name, p.username, 'A creator')
    into v_creator
    from public.profiles p
   where p.id = new.creator_profile_id;

  perform public.create_notification(
    v_business,
    'application_status',
    'New application received',
    coalesce(v_creator, 'A creator') || ' applied to '
      || coalesce(v_campaign, 'your campaign') || '.',
    '/business/campaigns/' || coalesce(v_slug, new.campaign_id::text) || '/applications'
  );

  return new;
end;
$$;

drop trigger if exists campaign_applications_notify_business on public.campaign_applications;
create trigger campaign_applications_notify_business
  after insert on public.campaign_applications
  for each row execute function public.notify_business_new_application();

-- collaboration status -> business (unchanged)
create or replace function public.notify_business_collaboration_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_type  text;
  v_title text;
  v_body  text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  if auth.uid() is null or auth.uid() is distinct from new.creator_profile_id then
    return new;
  end if;

  case new.status
    when 'negotiating' then
      v_type := 'system'; v_title := 'Collaboration back in negotiation';
      v_body := 'The creator reopened the collaboration terms.';
    when 'agreement_pending' then
      v_type := 'approval'; v_title := 'Terms ready for review';
      v_body := 'The creator proposed terms for your review.';
    when 'active' then
      v_type := 'approval'; v_title := 'Collaboration is active';
      v_body := 'The creator agreed to the collaboration terms.';
    when 'submitted' then
      v_type := 'approval'; v_title := 'Work submitted for review';
      v_body := 'The creator submitted deliverables for your review.';
    when 'revision_requested' then
      v_type := 'revision_request'; v_title := 'Changes requested';
      v_body := 'The creator asked to revise the collaboration.';
    when 'approved' then
      v_type := 'approval'; v_title := 'Collaboration approved';
      v_body := 'The collaboration was approved.';
    when 'completed' then
      v_type := 'completion'; v_title := 'Collaboration completed';
      v_body := 'The creator marked the collaboration complete.';
    when 'cancelled' then
      v_type := 'system'; v_title := 'Collaboration cancelled';
      v_body := 'The creator cancelled the collaboration.';
    when 'disputed' then
      v_type := 'system'; v_title := 'Collaboration disputed';
      v_body := 'The creator marked the collaboration as disputed.';
    else
      return new;
  end case;

  perform public.create_notification(
    new.business_profile_id, v_type, v_title, v_body,
    '/business/collaborations/' || new.id::text);

  return new;
end;
$$;

drop trigger if exists collaborations_notify_business_status on public.collaborations;
create trigger collaborations_notify_business_status
  after update of status on public.collaborations
  for each row execute function public.notify_business_collaboration_status();

-- ---------------------------------------------------------------------
-- Selection / finalization helpers
-- ---------------------------------------------------------------------

-- [EDITED] bidding-style selection: several creators may be finalized per
-- campaign; the creator's quoted rate becomes agreed_price if none set.
create or replace function public.finalize_campaign_application(p_application_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_campaign_id uuid;
  v_campaign_status text;
  v_business_id uuid;
  v_application_status text;
  v_expected_price numeric;
  v_collaboration_id uuid;
  v_collaboration_status text;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  select ca.campaign_id, c.status, c.business_profile_id, ca.status, ca.expected_price
    into v_campaign_id, v_campaign_status, v_business_id, v_application_status, v_expected_price
    from public.campaign_applications ca
    join public.campaigns c on c.id = ca.campaign_id
   where ca.id = p_application_id;

  if not found then
    raise exception 'Application not found';
  end if;
  if v_business_id is distinct from v_actor then
    raise exception 'Not authorized to select this creator';
  end if;
  if v_campaign_status in ('closed', 'completed') then
    raise exception 'Reopen the campaign before selecting creators';
  end if;
  if v_application_status not in ('pending', 'accepted') then
    raise exception 'This creator can no longer be selected';
  end if;

  if v_application_status = 'pending' then
    update public.campaign_applications set status = 'accepted'
     where id = p_application_id;
  end if;

  select id, status into v_collaboration_id, v_collaboration_status
    from public.collaborations
   where application_id = p_application_id
   order by created_at
   limit 1;

  if v_collaboration_id is null then
    raise exception 'No collaboration exists for this application';
  end if;
  if v_collaboration_status not in ('negotiating', 'agreement_pending', 'active') then
    raise exception 'This collaboration is already closed';
  end if;

  update public.collaborations
     set agreed_price = coalesce(agreed_price, v_expected_price)
   where id = v_collaboration_id;

  if v_collaboration_status = 'negotiating' then
    update public.collaborations set status = 'agreement_pending'
     where id = v_collaboration_id;
  end if;

  if v_collaboration_status <> 'active' then
    update public.collaborations set status = 'active'
     where id = v_collaboration_id;
  end if;

  update public.campaign_applications set status = 'finalized'
   where id = p_application_id;

  return true;
end;
$$;

revoke all on function public.finalize_campaign_application(uuid) from public;
grant execute on function public.finalize_campaign_application(uuid) to authenticated;

-- [NEW] business declines an accepted application, closing its collaboration
create or replace function public.reject_accepted_application(p_application_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_business_id uuid;
  v_status text;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  select ca.status, c.business_profile_id
    into v_status, v_business_id
    from public.campaign_applications ca
    join public.campaigns c on c.id = ca.campaign_id
   where ca.id = p_application_id;

  if not found then
    raise exception 'Application not found';
  end if;
  if v_business_id is distinct from v_actor then
    raise exception 'Not authorized to review this application';
  end if;
  if v_status <> 'accepted' then
    raise exception 'Only accepted applications can be declined here';
  end if;

  perform set_config('app.selection_finalization', 'on', true);

  update public.collaborations set status = 'cancelled'
   where application_id = p_application_id
     and status not in ('completed', 'cancelled');

  perform set_config('app.selection_finalization', '', true);

  update public.campaign_applications set status = 'rejected'
   where id = p_application_id;

  return true;
end;
$$;

revoke all on function public.reject_accepted_application(uuid) from public;
grant execute on function public.reject_accepted_application(uuid) to authenticated;

-- [NEW, EDITED by shortlist removal] creator declines the work
create or replace function public.decline_creator_collaboration(p_collaboration_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_application_id uuid;
  v_collaboration_status text;
  v_application_status text;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  select application_id, status
    into v_application_id, v_collaboration_status
    from public.collaborations
   where id = p_collaboration_id and creator_profile_id = v_actor;

  if not found then
    raise exception 'Collaboration not found';
  end if;
  if v_collaboration_status not in ('negotiating', 'agreement_pending') then
    raise exception 'This collaboration is no longer open for negotiation';
  end if;

  if v_application_id is not null then
    select status into v_application_status
      from public.campaign_applications where id = v_application_id;

    if v_application_status = 'accepted' then
      update public.campaign_applications set status = 'rejected'
       where id = v_application_id;
    end if;
  end if;

  update public.collaborations set status = 'cancelled'
   where id = p_collaboration_id;

  return true;
end;
$$;

revoke all on function public.decline_creator_collaboration(uuid) from public;
grant execute on function public.decline_creator_collaboration(uuid) to authenticated;

-- [NEW] boolean-only helper that avoids recursive RLS in campaigns_select
create or replace function public.has_creator_applied_to_campaign(p_campaign_id uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (
    select 1 from public.campaign_applications ca
    where ca.campaign_id = p_campaign_id
      and ca.creator_profile_id = auth.uid()
  );
$$;

revoke all on function public.has_creator_applied_to_campaign(uuid) from public;
grant execute on function public.has_creator_applied_to_campaign(uuid) to authenticated;

-- [NEW] niche-based recommendation feed (final: includes slug + image fields)
-- Tiers: 100 primary niche, 60 secondary, 30 related, 10 no relationship.
drop function if exists public.recommend_creator_campaigns(text, integer, integer);
create function public.recommend_creator_campaigns(
  p_section text default null,
  p_limit   integer default 12,
  p_offset  integer default 0
)
returns table (
  id                   uuid,
  slug                 text,
  business_profile_id  uuid,
  title                text,
  description          text,
  category             text,
  platforms            text[],
  collaboration_type   text,
  budget_min           numeric,
  budget_max           numeric,
  currency             text,
  deliverables         text[],
  application_deadline timestamptz,
  location             text,
  status               text,
  image_url            text,
  image_public_id      text,
  image_alt            text,
  created_at           timestamptz,
  updated_at           timestamptz,
  target_niches        text[],
  match_score          integer,
  match_section        text,
  total_count          bigint
)
language sql
stable
set search_path = ''
as $$
  with my_niches as (
    select
      coalesce(max(cn.niche_slug) filter (where cn.is_primary), '') as primary_slug,
      coalesce(array_agg(cn.niche_slug) filter (where not cn.is_primary), '{}') as secondary_slugs,
      coalesce(array_agg(cn.niche_slug), '{}') as all_slugs
    from public.creator_niches cn
    where cn.creator_profile_id = auth.uid()
  ),
  eligible as (
    select
      c.id, c.slug, c.business_profile_id, c.title, c.description, c.category,
      c.platforms, c.collaboration_type, c.budget_min, c.budget_max, c.currency,
      c.deliverables, c.application_deadline, c.location, c.status,
      c.image_url, c.image_public_id, c.image_alt, c.created_at, c.updated_at,
      coalesce(t.niches, '{}') as target_niches
    from public.campaigns c
    left join lateral (
      select array_agg(cn.niche_slug order by cn.niche_slug) as niches
      from public.campaign_niches cn
      where cn.campaign_id = c.id
    ) t on true
    where c.status in ('published', 'active')
      and (c.application_deadline is null or c.application_deadline > now())
  ),
  scored as (
    select
      e.*,
      case
        when (select primary_slug from my_niches) <> ''
             and e.target_niches && array[(select primary_slug from my_niches)]
          then 100
        when e.target_niches && (select secondary_slugs from my_niches)
          then 60
        when exists (
          select 1
          from unnest(e.target_niches) as tgt(slug)
          cross join my_niches m
          join public.related_niches rn
            on (rn.niche_a = tgt.slug and rn.niche_b = any (m.all_slugs))
            or (rn.niche_b = tgt.slug and rn.niche_a = any (m.all_slugs))
        )
          then 30
        else 10
      end as match_score
    from eligible e
  ),
  sectioned as (
    select
      s.*,
      case
        when s.match_score >= 60 then 'recommended'
        when s.match_score = 30  then 'related'
        else 'explore'
      end as match_section
    from scored s
  )
  select
    sec.id, sec.slug, sec.business_profile_id, sec.title, sec.description,
    sec.category, sec.platforms, sec.collaboration_type, sec.budget_min,
    sec.budget_max, sec.currency, sec.deliverables, sec.application_deadline,
    sec.location, sec.status, sec.image_url, sec.image_public_id, sec.image_alt,
    sec.created_at, sec.updated_at, sec.target_niches, sec.match_score,
    sec.match_section,
    count(*) over () as total_count
  from sectioned sec
  where p_section is null or sec.match_section = p_section
  order by sec.match_score desc, sec.created_at desc, sec.id desc
  limit greatest(coalesce(p_limit, 12), 1)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke execute on function public.recommend_creator_campaigns(text, integer, integer)
  from public, anon;
grant execute on function public.recommend_creator_campaigns(text, integer, integer)
  to authenticated;

-- ---------------------------------------------------------------------
-- Inbox query helpers (20261202000003)
-- ---------------------------------------------------------------------

-- Latest message per conversation. Restricted to conversation participants;
-- service_role (auth.uid() is null) may call it for system workflows.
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

-- Unread message counts per conversation; own sent messages are excluded.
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
  where m.conversation_id    = any(p_conversation_ids)
    and m.read_at            is null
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

-- Total unread count across all conversations belonging to a creator.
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
  where col.creator_profile_id = p_user_id
    and m.read_at           is null
    and m.sender_profile_id <> p_user_id
    and (auth.uid() = p_user_id or auth.uid() is null);
$$;

-- Total unread count across all conversations belonging to a business.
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
  where col.business_profile_id = p_user_id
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

grant execute on function public.latest_messages_for_conversations(uuid[])
  to authenticated, service_role;
grant execute on function public.unread_counts_for_conversations(uuid[], uuid)
  to authenticated, service_role;
grant execute on function public.count_unread_messages_for_creator(uuid)
  to authenticated, service_role;
grant execute on function public.count_unread_messages_for_business(uuid)
  to authenticated, service_role;

-- Functions REMOVED overall:
--   create_collaboration_from_request(), notify_collaboration_request(),
--   notify_business_invitation_response()


-- =====================================================================
-- 3. ROW LEVEL SECURITY
-- =====================================================================

alter table public.profiles enable row level security;
alter table public.creator_profiles enable row level security;
alter table public.business_profiles enable row level security;
alter table public.social_accounts enable row level security;
alter table public.instagram_connections enable row level security;
alter table public.portfolio_items enable row level security;
alter table public.creator_services enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_applications enable row level security;
alter table public.collaborations enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.verifications enable row level security;
alter table public.notifications enable row level security;
alter table public.reviews enable row level security;
alter table public.niches enable row level security;            -- [NEW]
alter table public.creator_niches enable row level security;    -- [NEW]
alter table public.campaign_niches enable row level security;   -- [NEW]
alter table public.related_niches enable row level security;    -- [NEW]
-- collaboration_requests [REMOVED]

-- Column-level UPDATE grants (final)
revoke update on public.profiles from authenticated;
grant update (full_name, username, avatar_url, city, state, phone)
  on public.profiles to authenticated;

revoke update on public.creator_profiles from authenticated;
grant update (bio, niches, languages, content_types, collaboration_preferences,
              onboarding_step, onboarding_completed,
              custom_niche)                                       -- [EDITED]
  on public.creator_profiles to authenticated;

revoke update on public.business_profiles from authenticated;
grant update (company_name, website, description, industry, onboarding_completed)
  on public.business_profiles to authenticated;

revoke update on public.social_accounts from authenticated;
grant update (username, platform_user_id, follower_count)
  on public.social_accounts to authenticated;

revoke update on public.portfolio_items from authenticated;
grant update (title, description, media_type, media_url, position)
  on public.portfolio_items to authenticated;

revoke update on public.creator_services from authenticated;
grant update (title, description, price, currency, active)
  on public.creator_services to authenticated;

revoke update on public.campaigns from authenticated;
grant update (title, description, category, platforms, collaboration_type,
              budget_min, budget_max, currency, deliverables,
              application_deadline, location, status,
              image_url, image_public_id, image_alt,
              creator_slots)                                      -- [EDITED]
  on public.campaigns to authenticated;

revoke update on public.campaign_applications from authenticated;
grant update (status) on public.campaign_applications to authenticated;

-- Phase 9 version. Note revision_notes, submitted_at, completed_at are NOT
-- user-writable (milestones come from the trigger above).
revoke update on public.collaborations from authenticated;
grant update (status, agreed_price, currency, terms, deliverables, deadline)
  on public.collaborations to authenticated;

revoke update on public.conversations from authenticated;

revoke update on public.messages from authenticated;
grant update (read_at) on public.messages to authenticated;

revoke update on public.verifications from authenticated;
grant update (status, method, review_notes, reviewed_by, expires_at)
  on public.verifications to authenticated;

revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke update on public.reviews from authenticated;
grant update (rating, comment) on public.reviews to authenticated;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (id = auth.uid() or public.is_admin());

-- creator_profiles
drop policy if exists creator_profiles_select on public.creator_profiles;
create policy creator_profiles_select on public.creator_profiles for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());
drop policy if exists creator_profiles_insert on public.creator_profiles;
create policy creator_profiles_insert on public.creator_profiles for insert to authenticated
  with check (profile_id = auth.uid());
drop policy if exists creator_profiles_update on public.creator_profiles;
create policy creator_profiles_update on public.creator_profiles for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
drop policy if exists creator_profiles_delete on public.creator_profiles;
create policy creator_profiles_delete on public.creator_profiles for delete to authenticated
  using (profile_id = auth.uid());

-- business_profiles
drop policy if exists business_profiles_select on public.business_profiles;
create policy business_profiles_select on public.business_profiles for select to authenticated
  using (true);
drop policy if exists business_profiles_insert on public.business_profiles;
create policy business_profiles_insert on public.business_profiles for insert to authenticated
  with check (profile_id = auth.uid());
drop policy if exists business_profiles_update on public.business_profiles;
create policy business_profiles_update on public.business_profiles for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
drop policy if exists business_profiles_delete on public.business_profiles;
create policy business_profiles_delete on public.business_profiles for delete to authenticated
  using (profile_id = auth.uid());

-- social_accounts
drop policy if exists social_accounts_select on public.social_accounts;
create policy social_accounts_select on public.social_accounts for select to anon, authenticated
  using (true);
drop policy if exists social_accounts_insert on public.social_accounts;
create policy social_accounts_insert on public.social_accounts for insert to authenticated
  with check (
    profile_id = auth.uid()
    and verification_status = 'unverified'
    and verification_method is null
    and verified_at is null
  );
drop policy if exists social_accounts_update on public.social_accounts;
create policy social_accounts_update on public.social_accounts for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
drop policy if exists social_accounts_delete on public.social_accounts;
create policy social_accounts_delete on public.social_accounts for delete to authenticated
  using (profile_id = auth.uid());

-- portfolio_items
drop policy if exists portfolio_items_select on public.portfolio_items;
create policy portfolio_items_select on public.portfolio_items for select to anon, authenticated
  using (true);
drop policy if exists portfolio_items_insert on public.portfolio_items;
create policy portfolio_items_insert on public.portfolio_items for insert to authenticated
  with check (profile_id = auth.uid());
drop policy if exists portfolio_items_update on public.portfolio_items;
create policy portfolio_items_update on public.portfolio_items for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
drop policy if exists portfolio_items_delete on public.portfolio_items;
create policy portfolio_items_delete on public.portfolio_items for delete to authenticated
  using (profile_id = auth.uid());

-- creator_services
drop policy if exists creator_services_select on public.creator_services;
create policy creator_services_select on public.creator_services for select to anon, authenticated
  using (true);
drop policy if exists creator_services_insert on public.creator_services;
create policy creator_services_insert on public.creator_services for insert to authenticated
  with check (profile_id = auth.uid());
drop policy if exists creator_services_update on public.creator_services;
create policy creator_services_update on public.creator_services for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
drop policy if exists creator_services_delete on public.creator_services;
create policy creator_services_delete on public.creator_services for delete to authenticated
  using (profile_id = auth.uid());

-- campaigns [EDITED: select now also shows ended campaigns to applicants,
-- through the security-definer helper to avoid recursive RLS]
drop policy if exists campaigns_select on public.campaigns;
create policy campaigns_select on public.campaigns for select to authenticated
  using (
    status in ('published', 'active')
    or exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = campaigns.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
    or (
      status in ('closed', 'completed')
      and public.has_creator_applied_to_campaign(campaigns.id)
    )
  );

drop policy if exists campaigns_insert on public.campaigns;
create policy campaigns_insert on public.campaigns for insert to authenticated
  with check (
    status in ('draft', 'published')
    and exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = campaigns.business_profile_id
        and bp.profile_id = auth.uid()
    )
  );

drop policy if exists campaigns_update on public.campaigns;
create policy campaigns_update on public.campaigns for update to authenticated
  using (
    exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = campaigns.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  )
  with check (
    exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = campaigns.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  );

drop policy if exists campaigns_delete on public.campaigns;
create policy campaigns_delete on public.campaigns for delete to authenticated
  using (
    exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = campaigns.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  );

-- campaign_applications (unchanged)
drop policy if exists campaign_applications_select on public.campaign_applications;
create policy campaign_applications_select on public.campaign_applications
  for select to authenticated
  using (
    creator_profile_id = auth.uid()
    or exists (
      select 1 from public.campaigns c
      join public.business_profiles bp on bp.profile_id = c.business_profile_id
      where c.id = campaign_applications.campaign_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  );

drop policy if exists campaign_applications_insert on public.campaign_applications;
create policy campaign_applications_insert on public.campaign_applications
  for insert to authenticated
  with check (
    creator_profile_id = auth.uid()
    and status = 'pending'
    and exists (
      select 1 from public.campaigns c
      where c.id = campaign_applications.campaign_id
        and c.status in ('published', 'active')
        and (c.application_deadline is null or c.application_deadline > now())
    )
  );

drop policy if exists campaign_applications_update on public.campaign_applications;
create policy campaign_applications_update on public.campaign_applications
  for update to authenticated
  using (
    creator_profile_id = auth.uid()
    or exists (
      select 1 from public.campaigns c
      join public.business_profiles bp on bp.profile_id = c.business_profile_id
      where c.id = campaign_applications.campaign_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  )
  with check (
    creator_profile_id = auth.uid()
    or exists (
      select 1 from public.campaigns c
      join public.business_profiles bp on bp.profile_id = c.business_profile_id
      where c.id = campaign_applications.campaign_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  );

-- collaboration_requests policies [REMOVED with the table]

-- collaborations (unchanged)
drop policy if exists collaborations_select on public.collaborations;
create policy collaborations_select on public.collaborations for select to authenticated
  using (
    creator_profile_id = auth.uid()
    or exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = collaborations.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  );

drop policy if exists collaborations_insert on public.collaborations;
create policy collaborations_insert on public.collaborations for insert to authenticated
  with check (
    status = 'negotiating'
    and (
      exists (
        select 1 from public.business_profiles bp
        where bp.profile_id = collaborations.business_profile_id
          and bp.profile_id = auth.uid()
      )
      or public.is_admin()
    )
  );

drop policy if exists collaborations_update on public.collaborations;
create policy collaborations_update on public.collaborations for update to authenticated
  using (
    creator_profile_id = auth.uid()
    or exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = collaborations.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  )
  with check (
    creator_profile_id = auth.uid()
    or exists (
      select 1 from public.business_profiles bp
      where bp.profile_id = collaborations.business_profile_id
        and bp.profile_id = auth.uid()
    )
    or public.is_admin()
  );

-- conversations (unchanged)
drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations for select to authenticated
  using (
    exists (
      select 1 from public.collaborations c
      where c.id = conversations.collaboration_id
        and (c.creator_profile_id = auth.uid() or c.business_profile_id = auth.uid())
    )
    or public.is_admin()
  );

drop policy if exists conversations_insert on public.conversations;
create policy conversations_insert on public.conversations for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.collaborations c
      where c.id = conversations.collaboration_id
        and (c.creator_profile_id = auth.uid() or c.business_profile_id = auth.uid())
    )
  );

-- messages (unchanged)
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.conversations cv
      join public.collaborations c on c.id = cv.collaboration_id
      where cv.id = messages.conversation_id
        and (c.creator_profile_id = auth.uid() or c.business_profile_id = auth.uid())
    )
    or public.is_admin()
  );

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_profile_id = auth.uid()
    and read_at is null
    and exists (
      select 1 from public.conversations cv
      join public.collaborations c on c.id = cv.collaboration_id
      where cv.id = messages.conversation_id
        and (c.creator_profile_id = auth.uid() or c.business_profile_id = auth.uid())
    )
  );

drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (
    sender_profile_id <> auth.uid()
    and exists (
      select 1 from public.conversations cv
      join public.collaborations c on c.id = cv.collaboration_id
      where cv.id = messages.conversation_id
        and (c.creator_profile_id = auth.uid() or c.business_profile_id = auth.uid())
    )
  )
  with check (
    sender_profile_id <> auth.uid()
    and exists (
      select 1 from public.conversations cv
      join public.collaborations c on c.id = cv.collaboration_id
      where cv.id = messages.conversation_id
        and (c.creator_profile_id = auth.uid() or c.business_profile_id = auth.uid())
    )
  );

-- verifications (insert policy = phase 9 version)
drop policy if exists verifications_select on public.verifications;
create policy verifications_select on public.verifications for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());

drop policy if exists verifications_insert on public.verifications;
create policy verifications_insert on public.verifications for insert to authenticated
  with check (
    profile_id = auth.uid()
    and status = 'pending'
    and method is null
    and reviewed_by is null
    and review_notes is null
    and expires_at is null
    and (
      social_account_id is null
      or exists (
        select 1 from public.social_accounts sa
        where sa.id = social_account_id and sa.profile_id = auth.uid()
      )
    )
    and (
      evidence_path is null
      or evidence_path ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(png|jpg|pdf)$')
    )
  );

drop policy if exists verifications_update on public.verifications;
create policy verifications_update on public.verifications for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists verifications_delete on public.verifications;
create policy verifications_delete on public.verifications for delete to authenticated
  using (
    (profile_id = auth.uid() and status in ('pending', 'expired'))
    or public.is_admin()
  );

-- notifications [EDITED in phase 9: insert is admin-only]
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (profile_id = auth.uid());

drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (public.is_admin() and read_at is null);

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using (profile_id = auth.uid());

-- reviews (unchanged)
drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to anon, authenticated
  using (true);

drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews for insert to authenticated
  with check (
    reviewer_profile_id = auth.uid()
    and exists (
      select 1 from public.collaborations c
      where c.id = reviews.collaboration_id
        and c.status = 'completed'
        and (
          (c.creator_profile_id = auth.uid()
           and reviews.reviewee_profile_id = c.business_profile_id)
          or (c.business_profile_id = auth.uid()
              and reviews.reviewee_profile_id = c.creator_profile_id)
        )
    )
  );

drop policy if exists reviews_update on public.reviews;
create policy reviews_update on public.reviews for update to authenticated
  using (reviewer_profile_id = auth.uid()) with check (reviewer_profile_id = auth.uid());

-- [NEW] niches / related_niches: read-only reference data
drop policy if exists niches_select on public.niches;
create policy niches_select on public.niches for select to authenticated using (true);
drop policy if exists related_niches_select on public.related_niches;
create policy related_niches_select on public.related_niches for select to authenticated using (true);

-- [NEW] creator_niches
drop policy if exists creator_niches_select on public.creator_niches;
create policy creator_niches_select on public.creator_niches for select to authenticated
  using (creator_profile_id = auth.uid() or public.is_admin());
drop policy if exists creator_niches_insert on public.creator_niches;
create policy creator_niches_insert on public.creator_niches for insert to authenticated
  with check (creator_profile_id = auth.uid());
drop policy if exists creator_niches_update on public.creator_niches;
create policy creator_niches_update on public.creator_niches for update to authenticated
  using (creator_profile_id = auth.uid()) with check (creator_profile_id = auth.uid());
drop policy if exists creator_niches_delete on public.creator_niches;
create policy creator_niches_delete on public.creator_niches for delete to authenticated
  using (creator_profile_id = auth.uid());

-- [NEW] campaign_niches
drop policy if exists campaign_niches_select on public.campaign_niches;
create policy campaign_niches_select on public.campaign_niches for select to authenticated
  using (
    exists (
      select 1 from public.campaigns c
      where c.id = campaign_niches.campaign_id
        and (
          c.status in ('published', 'active')
          or c.business_profile_id = auth.uid()
          or public.is_admin()
        )
    )
  );

drop policy if exists campaign_niches_write on public.campaign_niches;
create policy campaign_niches_write on public.campaign_niches for all to authenticated
  using (
    exists (
      select 1 from public.campaigns c
      where c.id = campaign_niches.campaign_id and c.business_profile_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.campaigns c
      where c.id = campaign_niches.campaign_id and c.business_profile_id = auth.uid()
    )
  );


-- =====================================================================
-- 4. VIEW
-- =====================================================================

-- creator_directory [EDITED: + custom_niche as the last column]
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
join public.creator_profiles cp on cp.profile_id = p.id
where p.role = 'creator';

grant select on public.creator_directory to anon, authenticated;


-- =====================================================================
-- 5. STORAGE (final: phase 9 folder-pinned policies)
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880,
   array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('portfolio', 'portfolio', true, 5242880,
   array['image/png', 'image/jpeg', 'image/webp']),
  ('verification-docs', 'verification-docs', false, 10485760,
   array['image/png', 'image/jpeg', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "public_media_read" on storage.objects;
create policy "public_media_read" on storage.objects for select to anon, authenticated
  using (bucket_id in ('avatars', 'portfolio'));

drop policy if exists "public_media_insert" on storage.objects;
create policy "public_media_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('avatars', 'portfolio')
    and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "public_media_update" on storage.objects;
create policy "public_media_update" on storage.objects for update to authenticated
  using (
    bucket_id in ('avatars', 'portfolio') and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('avatars', 'portfolio') and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "public_media_delete" on storage.objects;
create policy "public_media_delete" on storage.objects for delete to authenticated
  using (
    bucket_id in ('avatars', 'portfolio') and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "verification_docs_insert" on storage.objects;
create policy "verification_docs_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'verification-docs' and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "verification_docs_select" on storage.objects;
create policy "verification_docs_select" on storage.objects for select to authenticated
  using (
    bucket_id = 'verification-docs'
    and (owner = auth.uid() or public.is_admin())
  );

drop policy if exists "verification_docs_update" on storage.objects;
create policy "verification_docs_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'verification-docs' and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'verification-docs' and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "verification_docs_delete" on storage.objects;
create policy "verification_docs_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'verification-docs' and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );


-- =====================================================================
-- 6. REALTIME
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

alter table public.messages replica identity full;
alter table public.notifications replica identity full;


-- =====================================================================
-- 7. ANONYMOUS ROLE (keep last: revokes then re-grants read-only access)
-- =====================================================================

revoke all on all tables in schema public from anon;

grant select on
  public.social_accounts,
  public.portfolio_items,
  public.creator_services,
  public.reviews,
  public.creator_directory
to anon;

-- =====================================================================
-- END OF CONSOLIDATED SCHEMA
-- =====================================================================