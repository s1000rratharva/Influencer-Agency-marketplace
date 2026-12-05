import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import {
  GOOGLE_AUTH_COOKIE,
  parseGoogleAuthIntent,
} from "@/lib/auth/google";
import { emailOtpTypeSchema, sanitizeNextPath } from "@/lib/validations/auth";
import { homePathForRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PASSWORD_RECOVERY_COOKIE } from "@/lib/auth/password-recovery";
import { getAppOrigin } from "@/lib/instagram-oauth";
import type { ProfileRole } from "@/types/creator.types";

/**
 * Email confirmation / password-reset landing route.
 *
 * Supabase Auth redirects here with either:
 *   - ?code=...            (PKCE flow — exchanged for a session), or
 *   - ?token_hash=...&type=... (verifyOtp flow, used by the
 *     "reset password" email template's {{ .SiteURL }} link).
 *
 * After the session is established the user is sent to a sanitized
 * same-origin path, falling back to a role-based landing page.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  // Use a trusted application origin, never a request-derived `Host`/forwarded
  // host, so post-auth redirects (and emitted session cookies) can't be pushed
  // off-origin. `next` is separately sanitized to a same-origin path.
  const origin = getAppOrigin(
    process.env,
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  );
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next");
  const errorDescription = searchParams.get("error_description");

  let next = sanitizeNextPath(rawNext);
  const otpType = emailOtpTypeSchema.safeParse(type);

  const cookieStore = await cookies();
  const googleIntent = parseGoogleAuthIntent(
    cookieStore.get(GOOGLE_AUTH_COOKIE)?.value,
  );
  if (googleIntent) {
    // One-time use: the role/redirect state must not survive another callback.
    cookieStore.delete(GOOGLE_AUTH_COOKIE);
    next = next ?? googleIntent.next;
  }

  if (errorDescription) {
    const params = new URLSearchParams({ error: errorDescription });
    return NextResponse.redirect(`${origin}/login?${params.toString()}`);
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent(error.message)}`,
      );
    }
  } else if (tokenHash) {
    if (!otpType.success) {
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent("Invalid confirmation link.")}`,
      );
    }
    const { error } = await supabase.auth.verifyOtp({
      type: otpType.data,
      token_hash: tokenHash,
    });
    if (error) {
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent(error.message)}`,
      );
    }
  } else {
    // Nothing to confirm — send the user somewhere sensible.
    return NextResponse.redirect(`${origin}/login`);
  }

  // S5 hardening: only a genuine password-recovery landing may reset the
  // password without a current-password check. Mark a short-lived,
  // httpOnly recovery cookie; `resetPassword` requires + clears it.
  const isRecovery =
    (otpType.success && otpType.data === "recovery") || next === "/reset-password";
  if (isRecovery) {
    cookieStore.set(PASSWORD_RECOVERY_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
  }

  // Google OAuth cannot carry app metadata, so apply the role selected on
  // the signup form only if this profile was created by this attempt.
  if (googleIntent) {
    await supabase.rpc("apply_google_signup_role", {
      p_role: googleIntent.role,
      p_started_at: new Date(googleIntent.issuedAt).toISOString(),
    });
  }

  // Determine where to land based on the (now confirmed) session.
  const { data } = await supabase.auth.getUser();
  let defaultPath = "/";
  if (data.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();
    defaultPath = homePathForRole(profile?.role as ProfileRole | undefined);
  }

  return NextResponse.redirect(`${origin}${next ?? defaultPath}`);
}
