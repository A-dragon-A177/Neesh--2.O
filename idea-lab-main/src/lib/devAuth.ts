/**
 * Development-Only Authentication Helpers
 * Loaded dynamically only when `import.meta.env.DEV` is true.
 * Contains no hardcoded personal emails, real user IDs, or hardcoded JWT secrets.
 */

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function makeDevJwt(
  payload: Record<string, unknown>,
  secret?: string
): Promise<string> {
  if (!import.meta.env.DEV) {
    throw new Error('Dev JWT signing is disabled outside development builds');
  }
  const signingSecret = secret || import.meta.env.VITE_DEV_JWT_SECRET;
  if (!signingSecret) {
    throw new Error('VITE_DEV_JWT_SECRET must be set in local .env for dev JWT signing');
  }

  const enc = new TextEncoder();
  const header = { alg: 'HS256', typ: 'JWT' };
  const unsigned = `${toBase64Url(JSON.stringify(header))}.${toBase64Url(JSON.stringify(payload))}`;

  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(signingSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(unsigned));
  return `${unsigned}.${bufferToBase64Url(signature)}`;
}

export interface DevPersona {
  id: string;
  email: string;
  name: string;
  role: 'FOUNDER' | 'EXPLORER';
}

function resolveDevPersona(role: 'FOUNDER' | 'EXPLORER'): DevPersona {
  if (role === 'EXPLORER') {
    return {
      id: import.meta.env.VITE_DEV_EXPLORER_ID || '00000000-0000-4000-8000-000000000002',
      email: import.meta.env.VITE_DEV_EXPLORER_EMAIL || 'dev-explorer@localhost.invalid',
      name: 'Dev Explorer',
      role: 'EXPLORER',
    };
  }
  return {
    id: import.meta.env.VITE_DEV_FOUNDER_ID || '00000000-0000-4000-8000-000000000001',
    email: import.meta.env.VITE_DEV_FOUNDER_EMAIL || 'dev-founder@localhost.invalid',
    name: 'Dev Founder',
    role: 'FOUNDER',
  };
}

export async function loginAsDevUser(role: 'FOUNDER' | 'EXPLORER' = 'FOUNDER'): Promise<{
  access_token: string;
  user: Record<string, unknown>;
}> {
  if (!import.meta.env.DEV) {
    throw new Error('loginAsDevUser is only available in local development');
  }

  const persona = resolveDevPersona(role);
  const nowSecs = Math.floor(Date.now() / 1000);
  const expSecs = nowSecs + 86400;

  const jwtPayload = {
    sub: persona.id,
    email: persona.email,
    role: 'authenticated',
    user_metadata: { role: persona.role, name: persona.name, full_name: persona.name },
    app_metadata: { provider: 'email', providers: ['email'], role: persona.role },
    exp: expSecs,
    iat: nowSecs,
  };

  const token = await makeDevJwt(jwtPayload);

  const session = {
    access_token: token,
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: expSecs,
    refresh_token: `dev-refresh-${role.toLowerCase()}-${Date.now()}`,
    user: {
      id: persona.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: persona.email,
      email_confirmed_at: new Date().toISOString(),
      user_metadata: { role: persona.role, name: persona.name, full_name: persona.name },
      app_metadata: { provider: 'email', providers: ['email'], role: persona.role },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  };

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
  let projectRef = 'local';
  try {
    if (supabaseUrl) {
      projectRef = new URL(supabaseUrl).hostname.split('.')[0];
    }
  } catch {
    projectRef = 'local';
  }

  const storageKey = `sb-${projectRef}-auth-token`;
  localStorage.setItem(storageKey, JSON.stringify(session));
  localStorage.setItem('sb-mock-auth-token', JSON.stringify({ access_token: token, user: session.user }));

  return session;
}
