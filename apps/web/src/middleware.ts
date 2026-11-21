import { errors, importSPKI, jwtVerify, type JWTPayload } from 'jose';
import { NextResponse, type NextRequest } from 'next/server';
import { canEnter, isRole, ROLE_HOME, SECURITY_SETTINGS } from '@/features/auth/routes';

let cachedKey: Promise<CryptoKey> | undefined;
let cachedPem: string | undefined;

/** The API's public key. Env files may hold the PEM on one line with literal \n escapes. */
function publicKey() {
  const pem = process.env.JWT_PUBLIC_KEY;
  if (!pem) throw new Error('JWT_PUBLIC_KEY is not set for the web app');
  if (pem !== cachedPem) {
    cachedPem = pem;
    cachedKey = importSPKI(pem.replaceAll('\\n', '\n'), 'ES256');
  }
  return cachedKey as Promise<CryptoKey>;
}

/**
 * Portal routes need a signed-in user of the right role. The API stays the real boundary; this
 * only sends people to the right place. An expired but genuine token goes through, so the page can
 * refresh the session instead of sending the user to sign in.
 */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, req.url));
  const toLogin = () => go(`/login?next=${encodeURIComponent(pathname + search)}`);

  const token = req.cookies.get('access_token')?.value;
  if (!token) return toLogin();

  // Outside the try: a missing or broken key is a deployment error, not a signed-out user.
  const key = await publicKey();
  let payload: JWTPayload;
  let expired = false;
  try {
    ({ payload } = await jwtVerify(token, key, {
      algorithms: ['ES256'],
      issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE,
    }));
  } catch (error) {
    // The signature was checked before expiry, so these claims are still ours.
    if (!(error instanceof errors.JWTExpired)) return toLogin();
    payload = error.payload;
    expired = true;
  }

  if (!isRole(payload.role)) return toLogin();
  if (payload.tfr === true && !expired) return go(SECURITY_SETTINGS);
  if (!canEnter(payload.role, pathname)) return go(ROLE_HOME[payload.role]);
  return NextResponse.next();
}

export const config = {
  // Node.js, not Edge: the key is read from the server's environment at run time.
  runtime: 'nodejs',
  // `/onboarding` alone: its `/onboarding/start` sign-up page is public.
  matcher: [
    '/student/:path*',
    '/tnp/:path*',
    '/recruiter/:path*',
    '/platform/:path*',
    '/onboarding',
  ],
};
