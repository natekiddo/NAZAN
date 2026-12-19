import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { exchangeCodeForTokens } from '@/lib/google-drive';

const STATE_COOKIE = 'projecthub_gdrive_oauth_state';

function statesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');
  const returnedState = searchParams.get('state');

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const isProd = process.env.NODE_ENV === 'production';

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(STATE_COOKIE)?.value;

  const finish = (url: string) => {
    const res = NextResponse.redirect(url);
    // State is single-use: always clear it.
    res.cookies.set(STATE_COOKIE, '', { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: 0, path: '/api/auth/google' });
    return res;
  };

  // CSRF check: the state Google sends back must match the one we issued to this browser.
  if (!statesMatch(returnedState, expectedState)) {
    return finish(`${appUrl}/drive?error=${encodeURIComponent('invalid_state')}`);
  }

  if (error || !code) {
    return finish(`${appUrl}/drive?error=${encodeURIComponent(error || 'cancelled')}`);
  }

  // The tokens are attached ONLY to the currently logged-in user, never to an ID from the URL.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return finish(`${appUrl}/login`);
  }

  const tokenRes = await exchangeCodeForTokens(code);
  if (tokenRes.error || !tokenRes.access_token) {
    return finish(`${appUrl}/drive?error=${encodeURIComponent('token_exchange_failed')}`);
  }

  const expiresAt = new Date(Date.now() + tokenRes.expires_in * 1000).toISOString();
  const redirectResponse = finish(`${appUrl}/drive?connected=true`);

  redirectResponse.cookies.set('projecthub_gdrive_auth', JSON.stringify({
    access_token: tokenRes.access_token,
    refresh_token: tokenRes.refresh_token || null,
    expires_at: expiresAt,
    user_id: user.id,
    email: tokenRes.userInfo?.email,
    name: tokenRes.userInfo?.name,
  }), {
    httpOnly: true,
    secure: isProd, // HTTPS-only in production, still works on localhost in dev
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60,
    path: '/',
  });

  try {
    const db = createAdminClient() || supabase;
    await db.from('integrations').upsert(
      {
        user_id: user.id,
        provider: 'google_drive',
        access_token: tokenRes.access_token,
        refresh_token: tokenRes.refresh_token || null,
        expires_at: expiresAt,
        scope: tokenRes.scope,
        status: 'active',
        metadata: tokenRes.userInfo || {},
        updated_at: new Date().toISOString(),
      } as any,
      { onConflict: 'user_id,provider' }
    );
  } catch (err) {
    console.warn('Database save skipped, continuing with session cookie:', err);
  }

  return redirectResponse;
}
