async function authRequest(path, options) {
  const response = await fetch('/api/auth/' + path, {
    ...options,
    credentials: 'same-origin',
  });
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message || 'Authentication is temporarily unavailable. Try again.');
    error.code = data.error?.code;
    throw error;
  }
  return data;
}

export function getSession(signal) {
  return authRequest('session', { signal, cache: 'no-store' });
}

async function submitAuth(path, body, signal) {
  // Request the token for the current cookie so expired sessions and other tabs can recover.
  const session = await getSession(signal);
  if (path === 'logout' && !session.user) return null;
  if (!session.csrfToken) throw new Error('Could not start a session. Try again.');

  return authRequest(path, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrfToken },
    body: JSON.stringify(body),
  });
}

export const registerAccount = (details, signal) => submitAuth('register', details, signal);
export const signIn = (details, signal) => submitAuth('login', details, signal);
export const signOut = signal => submitAuth('logout', {}, signal);
