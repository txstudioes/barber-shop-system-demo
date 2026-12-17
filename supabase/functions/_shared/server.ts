// Ajudantes de servidor das Edge Functions de pagamento da Kora.
// Chave secreta do Supabase e chave do Asaas so existem aqui dentro,
// vindas dos secrets. Nada disto vai para o navegador.
import { PaymentError } from './payment-core.mjs';

export const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://koraagenda.com.br',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof PaymentError) {
    return json({ ok: false, error: err.message, code: err.code }, err.status);
  }
  console.error('kora-payment error', err instanceof Error ? err.message : err);
  return json({
    ok: false,
    error: 'Não consegui gerar o pagamento agora. Tente de novo ou finalize pelo WhatsApp.',
    code: 'payment_unavailable',
  }, 500);
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name) || '';
  if (!value) throw new PaymentError('Servidor de pagamento incompleto.', 500, 'server_env_missing');
  return value;
}

export function supabaseUrl(): string {
  return requiredEnv('SUPABASE_URL').replace(/\/$/, '');
}

function keyFromEnv(single: string, plural: string): string {
  const direct = Deno.env.get(single) || '';
  if (direct) return direct;
  // Edge Functions novas injetam SUPABASE_SECRET_KEYS /
  // SUPABASE_PUBLISHABLE_KEYS como JSON { default: "sb_..." }.
  try {
    const parsed = JSON.parse(Deno.env.get(plural) || '{}');
    if (typeof parsed === 'string') return parsed;
    return String(parsed.default || Object.values(parsed)[0] || '');
  } catch { return ''; }
}

function serviceKey(): string {
  return keyFromEnv('SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEYS')
    || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    || requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
}

function publishableKey(): string {
  return keyFromEnv('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS')
    || Deno.env.get('SUPABASE_ANON_KEY')
    || '';
}

// Chave nova sb_secret_/sb_publishable_ nao e JWT: vai so no apikey.
// Mandar tambem em Authorization Bearer faz PostgREST responder 403
// nas tabelas (ex.: shops). Bearer so para JWT legado ou sessao usuario.
export function apiKeyHeaders(key: string): Record<string, string> {
  return key.startsWith('sb_')
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };
}

export async function authenticatedUser(req: Request) {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    throw new PaymentError('Entre na sua conta para pagar pelo site.', 401, 'login_required');
  }
  const res = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: {
      apikey: publishableKey() || serviceKey(),
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new PaymentError('Sua sessão expirou. Entre de novo para pagar.', 401, 'session_expired');
  }
  const user = await res.json();
  if (!user?.id) {
    throw new PaymentError('Sua sessão expirou. Entre de novo para pagar.', 401, 'session_expired');
  }
  // aal sai do JWT ja validado pelo Auth acima (so decodifica o
  // payload, nao confia em token nao conferido). factors vem do
  // proprio /auth/v1/user; ausente = nunca ativou duas etapas.
  let aal = 'aal1';
  try {
    const part = token.split('.')[1] || '';
    const payload = JSON.parse(atob(
      part.replace(/-/g, '+').replace(/_/g, '/')));
    if (payload?.aal) aal = String(payload.aal);
  } catch { /* sem aal legivel = sessao comum, MFA decide */ }
  return {
    id: user.id as string,
    email: String(user.email || ''),
    aal,
    factors: user.factors,
  };
}

async function rest(path: string, init: RequestInit = {}) {
  const key = serviceKey();
  const res = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...apiKeyHeaders(key),
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!res.ok) {
    console.error('supabase rest error', res.status, path);
    throw new PaymentError('Não consegui confirmar os dados do pagamento no servidor.', 500, 'database_error');
  }
  return data;
}

export async function selectOne(table: string, query: string) {
  const rows = await rest(`${table}?${query}&limit=1`) as unknown[];
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function selectRows(table: string, query: string) {
  const rows = await rest(`${table}?${query}`);
  return Array.isArray(rows) ? rows : [];
}

export async function insertRow(table: string, row: Record<string, unknown>) {
  const rows = await rest(table, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify([row]),
  }) as unknown[];
  return Array.isArray(rows) ? rows[0] : null;
}

export async function updateRows(table: string, query: string, patch: Record<string, unknown>) {
  const rows = await rest(`${table}?${query}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(patch),
  }) as unknown[];
  return Array.isArray(rows) ? rows : [];
}

export async function rpc(name: string, args: Record<string, unknown>) {
  return await rest(`rpc/${name}`, {
    method: 'POST',
    body: JSON.stringify(args),
  });
}

export async function asaasFetch(
  config: { apiBaseUrl: string },
  path: string,
  init: RequestInit = {},
) {
  const apiKey = Deno.env.get('ASAAS_API_KEY') || '';
  if (!apiKey) {
    throw new PaymentError('Pagamento pelo site ainda não foi configurado no servidor.', 503, 'payment_key_missing');
  }
  const res = await fetch(`${config.apiBaseUrl}${path}`, {
    ...init,
    headers: {
      access_token: apiKey,
      'Content-Type': 'application/json',
      'User-Agent': 'Kora/1.0',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
  }
  if (!res.ok) {
    const providerMessage = data?.errors?.[0]?.description || data?.message || '';
    console.error('asaas error', res.status, path, providerMessage);
    throw new PaymentError(
      res.status === 400 && providerMessage
        ? `O Asaas recusou a cobrança: ${String(providerMessage).slice(0, 220)}`
        : 'O Asaas não respondeu como esperado. Tente de novo em alguns minutos.',
      res.status >= 400 && res.status < 500 ? 422 : 502,
      'asaas_error',
    );
  }
  return data;
}
