// The challenge id is a short-lived sign-in secret, so it travels in session storage between the
// password and code screens, never in the URL.
const KEY = 'tnp:2fa-challenge';

export function saveChallenge(challengeId: string, next: string | null) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ challengeId, next }));
  } catch {
    // Storage blocked: the code screen will ask the user to sign in again.
  }
}

export function readChallenge(): { challengeId: string; next: string | null } | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as { challengeId: string; next: string | null }) : undefined;
  } catch {
    return undefined;
  }
}

export function clearChallenge() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
