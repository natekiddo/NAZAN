import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { getGoogleOAuthUrl, hasGoogleOAuthCredentials } from '@/lib/google-drive';

const GOOGLE_OAUTH_STATE_COOKIE = 'projecthub_gdrive_oauth_state';

export async function GET() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Connecting Drive always requires a real, logged-in user.
  if (!user) {
    return NextResponse.redirect(new URL('/login', appUrl));
  }

  if (!hasGoogleOAuthCredentials()) {
    return NextResponse.redirect(new URL('/drive?error=missing_credentials', appUrl));
  }

  // Random, single-use state bound to this browser via an httpOnly cookie (CSRF protection).
  const state = randomBytes(32).toString('hex');
  const response = NextResponse.redirect(getGoogleOAuthUrl(state));
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 10 * 60,
    path: '/api/auth/google',
  });
  return response;
}
