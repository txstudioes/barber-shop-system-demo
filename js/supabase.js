// Cliente Supabase da Kora real (15/12/2026).
// Sem biblioteca externa: Auth + PostgREST + Storage via fetch, para a
// pagina continuar leve e sem dependencia de CDN. Aqui entra SOMENTE a
// chave publica (publishable/anon), que pode ir no codigo do site: quem
// protege os dados e o RLS do banco. A chave service_role e segredo e
// nunca aparece neste projeto.
export const SUPABASE_URL = 'https://cfnozjnnuuastjevghlf.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_gifSvGMOXJhU3mqKfvPDvQ_4YRQLj0B';

// Sessoes reais separadas da demonstracao (localStorage kora-demo-v2) e
// separadas entre si: empresa/master de um lado, cliente final do outro.
// Assim a demonstracao continua funcionando e nenhum dado se mistura.
export const COMPANY_SESSION_KEY = 'kora-real-company-session-v1';
export const CUSTOMER_SESSION_KEY = 'kora-real-customer-session-v1';

const storage = () => {
  try { return globalThis.localStorage || null; } catch { return null; }
};

export function readSession(key) {
  try {
    const raw = storage()?.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s.access_token !== 'string' || !s.user?.id) return null;
    return s;
  } catch { return null; }
}

export function saveSession(key, session) {
  try {
    if (session) storage()?.setItem(key, JSON.stringify(session));
    else storage()?.removeItem(key);
  } catch { /* storage bloqueado: sessao vive so nesta visita */ }
}

export class SupabaseError extends Error {
  constructor(message, status = 0, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Mensagem amigavel em portugues, sem vazar detalhe interno do banco.
// Erro de regra do banco (exception do schema) ja vem em portugues e e
// mostrado como esta, porque e a explicacao para o cliente/dono.
export function friendlyError(err) {
  const raw = String(err?.message || err || '');
  if (/invalid login credentials/i.test(raw)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(raw)) {
    return 'Confirme seu e-mail pelo link que enviamos e tente entrar de novo.';
  }
  if (/user already registered/i.test(raw)) {
    return 'Esse e-mail já tem conta. Use “Já tenho conta”.';
  }
  if (/password should be at least/i.test(raw)) {
    return 'Crie uma senha mais forte, com pelo menos 10 caracteres.';
  }
  if (/rate limit|too many/i.test(raw)) {
    return 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return 'Sem conexão com o servidor da Kora. Confira a internet e tente de novo.';
  }
  if (/duplicate key|already exists/i.test(raw)) {
    return 'Esse cadastro já existe. Confira os dados e tente de novo.';
  }
  if (/permission denied|row-level security/i.test(raw)) {
    return 'Você não tem permissão para isso nesta empresa.';
  }
  if (/invalid input syntax for type integer/i.test(raw)) {
    return 'Quantidade inválida: escolha de 1 a 10 por item e tente de novo.';
  }
  return raw || 'Algo deu errado. Tente de novo.';
}

async function parseResponse(res) {
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    const msg = data?.msg || data?.message || data?.error_description
      || data?.error || `Erro ${res.status}`;
    throw new SupabaseError(String(msg), res.status, String(data?.code || ''));
  }
  return data;
}

function normalizeSession(data) {
  if (!data?.access_token) return null;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    expires_at: data.expires_at
      || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    user: data.user ? { id: data.user.id, email: data.user.email || '' } : null,
  };
}

async function authFetch(path, body, accessToken = '', method = 'POST') {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method,
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${accessToken || SUPABASE_PUBLISHABLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) { throw new SupabaseError(friendlyError(e)); }
  return parseResponse(res);
}

export async function signIn(key, email, password) {
  const data = await authFetch('token?grant_type=password', {
    email: String(email || '').trim().toLowerCase(),
    password: String(password || ''),
  });
  const session = normalizeSession(data);
  if (!session) throw new SupabaseError('E-mail ou senha incorretos.');
  saveSession(key, session);
  return session;
}

// Cadastro do cliente final. Se o Auth pedir confirmacao de e-mail, nao
// vem sessao: a tela avisa para confirmar antes de finalizar.
export async function signUpCustomer(email, password, { name = '', phone = '' } = {}) {
  const data = await authFetch('signup', {
    email: String(email || '').trim().toLowerCase(),
    password: String(password || ''),
    data: { name: String(name).slice(0, 80), phone: String(phone).slice(0, 30) },
  });
  const session = normalizeSession(data);
  if (session) saveSession(CUSTOMER_SESSION_KEY, session);
  return { session, needsEmailConfirm: !session };
}

export async function ensureSession(key) {
  const session = readSession(key);
  if (!session) return null;
  const now = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at - now > 60) return session;
  if (!session.refresh_token) { saveSession(key, null); return null; }
  try {
    const data = await authFetch('token?grant_type=refresh_token', {
      refresh_token: session.refresh_token,
    });
    const next = normalizeSession(data);
    if (!next) { saveSession(key, null); return null; }
    saveSession(key, next);
    return next;
  } catch {
    saveSession(key, null);
    return null;
  }
}

// Validacao da troca de senha (testavel sem rede). Devolve '' se estiver
// tudo certo, ou a mensagem em portugues para mostrar na tela.
export function validatePasswordChange(current, next, confirm) {
  if (!String(current || '')) return 'Digite sua senha atual.';
  if (String(next || '').length < 10) {
    return 'Crie uma senha nova com pelo menos 10 caracteres.';
  }
  if (next === current) return 'A senha nova precisa ser diferente da atual.';
  if (next !== confirm) return 'A confirmação não bate com a senha nova.';
  return '';
}

// Troca de senha de verdade (updateUser do Supabase Auth). Antes de
// trocar, confirma a senha atual entrando de novo: sessao aberta sozinha
// nao basta para mudar a senha da conta.
export async function updatePassword(key, current, next, confirm) {
  const problem = validatePasswordChange(current, next, confirm);
  if (problem) throw new SupabaseError(problem);
  const session = await ensureSession(key);
  if (!session?.user?.email) {
    throw new SupabaseError('Sua sessão expirou. Entre de novo para alterar a senha.');
  }
  try {
    await signIn(key, session.user.email, current);
  } catch {
    throw new SupabaseError('Senha atual incorreta.');
  }
  const fresh = readSession(key);
  await authFetch('user', { password: String(next) }, fresh.access_token, 'PUT');
  return true;
}

// Esqueci minha senha (15/12/2026). O pedido vai para o Auth, que manda
// o e-mail com link de recuperacao. A tela nunca confirma se o e-mail
// existe: a resposta para a pessoa e sempre a mesma.
export const PASSWORD_RECOVERY_REDIRECT = 'https://koraagenda.com.br/';

export function validateRecoveryEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
    return 'Digite um e-mail válido para receber o link.';
  }
  return '';
}

export async function requestPasswordReset(email) {
  const problem = validateRecoveryEmail(email);
  if (problem) throw new SupabaseError(problem);
  const redirect = encodeURIComponent(PASSWORD_RECOVERY_REDIRECT);
  await authFetch(`recover?redirect_to=${redirect}`, {
    email: String(email).trim().toLowerCase(),
  });
  return true;
}

// Ao voltar pelo link do e-mail, o Auth entrega a sessao de recuperacao
// no fragmento da URL (#access_token=...&type=recovery). So aceita esse
// tipo; link vencido ou adulterado nao abre a tela de senha nova.
export function parseRecoverySession(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (params.get('type') !== 'recovery') return null;
  const accessToken = params.get('access_token') || '';
  if (!accessToken) return null;
  return {
    access_token: accessToken,
    refresh_token: params.get('refresh_token') || '',
    expires_at: Math.floor(Date.now() / 1000)
      + (Number(params.get('expires_in')) || 3600),
    user: null,
  };
}

export function validateNewPassword(next, confirm) {
  if (String(next || '').length < 10) {
    return 'Crie uma senha nova com pelo menos 10 caracteres.';
  }
  if (next !== confirm) return 'A confirmação não bate com a senha nova.';
  return '';
}

// Grava a senha nova usando a sessao de recuperacao do link. Depois de
// trocar, a sessao de recuperacao e descartada: a pessoa entra de novo
// com a senha nova, pelo caminho normal.
export async function completePasswordRecovery(recoverySession, next, confirm) {
  const problem = validateNewPassword(next, confirm);
  if (problem) throw new SupabaseError(problem);
  if (!recoverySession?.access_token) {
    throw new SupabaseError(
      'Este link de recuperação venceu ou já foi usado. Peça um novo em “Esqueci minha senha”.');
  }
  await authFetch('user', { password: String(next) },
    recoverySession.access_token, 'PUT');
  return true;
}

export async function signOut(key) {
  const session = readSession(key);
  saveSession(key, null);
  if (!session) return;
  try { await authFetch('logout', undefined, session.access_token); } catch { /* ja saiu local */ }
}

// PostgREST. Sem sessao, usa a chave publica (leitura da vitrine).
export async function rest(path, { method = 'GET', body, session = null, prefer = '' } = {}) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session?.access_token || SUPABASE_PUBLISHABLE_KEY}`,
        'Content-Type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) { throw new SupabaseError(friendlyError(e)); }
  return parseResponse(res);
}

export const selectRows = (table, query = 'select=*', session = null) =>
  rest(`${table}?${query}`, { session });

export const insertRows = (table, rows, session) =>
  rest(table, { method: 'POST', body: rows, session, prefer: 'return=representation' });

export const updateRows = (table, query, patch, session) =>
  rest(`${table}?${query}`, {
    method: 'PATCH', body: patch, session, prefer: 'return=representation',
  });

export const deleteRows = (table, query, session) =>
  rest(`${table}?${query}`, { method: 'DELETE', session, prefer: 'return=minimal' });

export const rpc = (name, args, session = null) =>
  rest(`rpc/${name}`, { method: 'POST', body: args, session });

// Upload de midia do dono para o bucket kora-media, no caminho da propria
// empresa (<shop_id>/...), como as policies do banco exigem. Devolve a
// URL publica que vai gravada na vitrine/produto.
export async function uploadMedia(session, shopId, blob, ext) {
  const safeExt = String(ext || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${safeExt}`;
  const path = `${shopId}/${name}`;
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/storage/v1/object/kora-media/${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': blob.type || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: blob,
    });
  } catch (e) { throw new SupabaseError(friendlyError(e)); }
  await parseResponse(res);
  return `${SUPABASE_URL}/storage/v1/object/public/kora-media/${path}`;
}

export function isDemoEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  return e.endsWith('.demo') || e.endsWith('.local');
}

export const isUuid = value =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
