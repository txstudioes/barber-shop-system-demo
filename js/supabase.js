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
export const PROFESSIONAL_SESSION_KEY = 'kora-real-professional-session-v1';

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
  const code = String(err?.code || '');
  // Limite de e-mail do remetente de teste (cadastro/recuperacao): a
  // pessoa precisa saber que nao foi erro dela e o que fazer agora.
  if (code === 'over_email_send_rate_limit'
      || /over_email_send_rate_limit|email rate limit/i.test(raw)) {
    return 'O envio de e-mails da Kora atingiu o limite temporário. '
      + 'Espere alguns minutos, confira a caixa de entrada e o spam e '
      + 'tente entrar com “Já tenho conta”: sua conta pode já ter sido '
      + 'criada. Se não resolver, fale com a empresa pelo WhatsApp.';
  }
  // Espera de seguranca do Auth (ex.: pedir cadastro/recuperacao de
  // novo logo em seguida): vem em ingles com os segundos restantes.
  const espera = raw.match(/for security purposes, you can only request this after (\d+) seconds?/i);
  if (espera) {
    return `Por segurança, espere ${espera[1]} segundos e tente de novo. `
      + 'Se você acabou de criar a conta, confira seu e-mail e toque em '
      + '“Já tenho conta”.';
  }
  if (/for security purposes, you can only request this/i.test(raw)) {
    return 'Por segurança, espere alguns segundos e tente de novo. '
      + 'Se você acabou de criar a conta, confira seu e-mail e toque em '
      + '“Já tenho conta”.';
  }
  if (code === 'captcha_failed' || /captcha/i.test(raw)) {
    return 'A verificação anti-robô não foi concluída ou venceu. '
      + 'Faça a verificação de novo e tente outra vez.';
  }
  if (code === 'over_request_rate_limit'
      || /over_request_rate_limit/i.test(raw)) {
    return 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
  }
  if (/email_address_invalid|invalid email|unable to validate email/i.test(raw)
      || code === 'email_address_invalid') {
    return 'Digite um e-mail válido, por exemplo voce@email.com.';
  }
  if (/signup_disabled|signups not allowed/i.test(raw)) {
    return 'Cadastro temporariamente indisponível. Fale com a empresa pelo WhatsApp.';
  }
  if (/otp_expired|token has expired|link is invalid/i.test(raw)) {
    return 'Este link venceu ou já foi usado. Peça um novo e tente de novo.';
  }
  if (/invalid login credentials/i.test(raw)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(raw)) {
    return 'Confirme seu e-mail pelo link que enviamos e tente entrar de novo.';
  }
  if (/user already registered|already been registered/i.test(raw)
      || code === 'user_already_exists' || code === 'email_exists') {
    return 'Esse e-mail já tem conta. Use “Já tenho conta”.';
  }
  if (/password should be at least|weak password/i.test(raw)
      || code === 'weak_password') {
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
  // Regra do banco ja vem em portugues e e a explicacao para a
  // pessoa: mantem. Qualquer outro texto nao mapeado (ingles
  // tecnico, codigo interno) nao vai para a tela: detalhe so no
  // console e mensagem generica em portugues com o que fazer.
  if (raw && looksPortuguese(raw)) return raw;
  if (raw) console.error('[kora] erro nao mapeado:', raw);
  return 'Algo deu errado. Tente de novo. Se continuar, fale com '
    + 'o suporte da Kora pelo e-mail suporte@koraagenda.com.br.';
}

// Portugues reconhecivel: acento ou palavra comum das mensagens de
// regra do banco (que nem sempre vem acentuada).
function looksPortuguese(text) {
  if (/[à-öø-ÿ]/i.test(text)) return true;
  return /\b(esse|essa|este|esta|voce|não|nao|ja|já|venceu|horario|horário|cliente|empresa|pedido|agendamento|senha|conta|codigo|código|estoque|produto|servico|serviço|indisponivel|indisponível|tente|confira|escolha|digite)\b/i.test(text);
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

// Token do captcha no formato que o Supabase Auth confere no servidor.
// Sem token (captcha desligado), nada e enviado: o Auth so exige token
// depois que a protecao e ligada no painel dele.
export function captchaPayload(captchaToken) {
  const token = String(captchaToken || '').trim();
  return token ? { gotrue_meta_security: { captcha_token: token } } : {};
}

export async function signIn(key, email, password, captchaToken = '') {
  const data = await authFetch('token?grant_type=password', {
    email: String(email || '').trim().toLowerCase(),
    password: String(password || ''),
    ...captchaPayload(captchaToken),
  });
  const session = normalizeSession(data);
  if (!session) throw new SupabaseError('E-mail ou senha incorretos.');
  saveSession(key, session);
  return session;
}

// Cadastro do cliente final. Se o Auth pedir confirmacao de e-mail, nao
// vem sessao: a tela avisa para confirmar antes de finalizar.
export async function signUpCustomer(email, password,
  { name = '', phone = '', cpf = '', captchaToken = '',
    sessionKey = CUSTOMER_SESSION_KEY, emailRedirectTo = '' } = {}) {
  const data = await authFetch('signup'
    + (emailRedirectTo
      ? `?redirect_to=${encodeURIComponent(emailRedirectTo)}` : ''), {
    email: String(email || '').trim().toLowerCase(),
    password: String(password || ''),
    data: { name: String(name).slice(0, 80), phone: String(phone).slice(0, 30), cpf: String(cpf).replace(/\D/g, '').slice(0, 11) },
    ...captchaPayload(captchaToken),
  });
  const session = normalizeSession(data);
  if (session) saveSession(sessionKey, session);
  return { session, needsEmailConfirm: !session };
}


// Entrar com Google (cliente final, 16/12/2026): OAuth do Supabase
// Auth. A volta cai na propria vitrine (redirect_to = /<slug>) com a
// sessao no fragmento da URL; a tela captura, guarda SO na sessao do
// cliente e limpa a URL. Login de empresa/Master nao usa este caminho.
export function googleOAuthUrl(redirectTo) {
  const q = new URLSearchParams({ provider: 'google', redirect_to: String(redirectTo || '') });
  return `${SUPABASE_URL}/auth/v1/authorize?${q}`;
}
export function parseOAuthReturn(hash = '', search = '') {
  const frag = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const query = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const error = frag.get('error_description') || frag.get('error')
    || query.get('error_description') || query.get('error') || '';
  if (error) return { session: null, error: friendlyError(error) };
  const access = frag.get('access_token') || '';
  if (!access) return { session: null, error: '' };
  return {
    error: '',
    session: {
      access_token: access,
      refresh_token: frag.get('refresh_token') || '',
      expires_at: Number(frag.get('expires_at'))
        || Math.floor(Date.now() / 1000) + (Number(frag.get('expires_in')) || 3600),
      user: null,
    },
  };
}
export async function captureOAuthCustomerSession(hash = '', search = '') {
  const { session, error } = parseOAuthReturn(hash, search);
  if (error || !session) return { session: null, error };
  const user = await authFetch('user', undefined, session.access_token, 'GET');
  if (!user?.id) throw new SupabaseError('Não consegui concluir a entrada com Google. Tente de novo.');
  const full = { ...session, user: { id: user.id, email: user.email || '',
    name: user.user_metadata?.full_name || user.user_metadata?.name || '' } };
  saveSession(CUSTOMER_SESSION_KEY, full);
  return { session: full, error: '' };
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
// Ordem segura das duas etapas (16/12/2026): conferir o MFA ANTES de
// entrar de novo. Entrar de novo com a senha derruba a sessao forte
// (aal2) para fraca (aal1); se a conferencia falhasse depois disso, a
// pessoa ficaria com sessao fraca e a senha trocada sem codigo. Entao:
// erro ao conferir = nao troca nada e a sessao atual fica como esta.
// Se algo falhar depois da reentrada, a sessao forte anterior (quando
// existia) e restaurada em vez de deixar a fraca no lugar.
export async function updatePassword(key, current, next, confirm,
  { captchaToken = '', mfaCode = '' } = {}) {
  const problem = validatePasswordChange(current, next, confirm);
  if (problem) throw new SupabaseError(problem);
  const session = await ensureSession(key);
  if (!session?.user?.email) {
    throw new SupabaseError('Sua sessão expirou. Entre de novo para alterar a senha.');
  }
  // Fail-closed: sem conferir as duas etapas, nao segue. Quem nao
  // ativou (enabled false) continua trocando so com a senha atual.
  const before = await mfaStatus(key);
  if (before.enabled) {
    const codeProblem = validateMfaCode(mfaCode);
    if (codeProblem) {
      throw new SupabaseError(
        'Digite o código do aplicativo autenticador para alterar a senha.');
    }
  }
  try {
    await signIn(key, session.user.email, current, captchaToken);
  } catch (err) {
    // Captcha/limite nao e senha errada: mostra o motivo de verdade.
    if (err?.code === 'captcha_failed' || /captcha|rate limit/i.test(err?.message || '')) throw err;
    throw new SupabaseError('Senha atual incorreta.');
  }
  try {
    // A sessao nova nasceu fraca (aal1). Quem ativou duas etapas
    // confirma o codigo para ela voltar ao nivel forte (aal2) antes
    // de trocar a senha. Conferencia de novo, tambem fail-closed.
    const status = await mfaStatus(key);
    if (status.needsMfa) {
      if (!String(mfaCode || '').trim()) {
        throw new SupabaseError(
          'Digite o código do aplicativo autenticador para alterar a senha.');
      }
      await verifyMfa(key, status.factorId, mfaCode);
    }
  } catch (err) {
    // Nao deixa a sessao fraca substituir a forte: restaura a anterior
    // (o token forte continua valido ate vencer) e a senha nao muda.
    if (sessionAal(session) === 'aal2') saveSession(key, session);
    throw err;
  }
  const fresh = readSession(key);
  await authFetch('user', { password: String(next) }, fresh.access_token, 'PUT');
  return true;
}

// ---------- Verificacao em duas etapas (MFA TOTP do Supabase Auth) ----------
// Opcional por conta: quem nao ativou entra so com e-mail e senha, como
// hoje. Quem ativou precisa do codigo de 6 digitos do aplicativo
// autenticador a cada entrada nova (sessao sobe de aal1 para aal2).
// Nada aqui finge protecao: o codigo e conferido pelo servidor do Auth.
export function decodeJwtPayload(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch { return null; }
}

export function sessionAal(session) {
  return decodeJwtPayload(session?.access_token)?.aal || 'aal1';
}

export function verifiedTotpFactor(factors) {
  return (Array.isArray(factors) ? factors : [])
    .find(f => f?.factor_type === 'totp' && f?.status === 'verified')
    || (Array.isArray(factors) ? factors : [])
      .find(f => f?.type === 'totp' && f?.status === 'verified')
    || null;
}

// Estado puro (testavel sem rede): ativado? sessao ja forte? falta codigo?
export function mfaState(session, factors) {
  const factor = verifiedTotpFactor(factors);
  const aal = sessionAal(session);
  return {
    enabled: Boolean(factor),
    factorId: factor?.id || '',
    aal,
    needsMfa: Boolean(factor) && aal !== 'aal2',
  };
}

export function validateMfaCode(code) {
  if (!/^\d{6}$/.test(String(code || '').trim())) {
    return 'Digite o código de 6 dígitos do aplicativo autenticador.';
  }
  return '';
}

async function requireSession(key) {
  const session = await ensureSession(key);
  if (!session) throw new SupabaseError('Sua sessão expirou. Entre de novo.');
  return session;
}

// Erro ao conferir as duas etapas NUNCA vira "nao ativou" (fail-closed,
// 16/12/2026): painel nao abre e senha nao troca sem essa conferencia.
// Quem nao ativou e conferido normalmente (enabled false) e entra como
// sempre; o que barra e a falha da conferencia, nao a ausencia de MFA.
export const MFA_CHECK_FAILED_MESSAGE =
  'Não consegui conferir a verificação em duas etapas agora. '
  + 'Por segurança, o painel não foi aberto. Confira a internet e '
  + 'tente entrar de novo.';

export async function listMfaFactors(key) {
  const session = await requireSession(key);
  const user = await authFetch('user', undefined, session.access_token, 'GET');
  // O Auth omite "factors" de quem nunca ativou duas etapas (o cliente
  // oficial do Supabase trata a ausencia como lista vazia). Usuario
  // valido sem factors = sem MFA. Resposta sem usuario, ou factors em
  // formato inesperado, e falha de conferencia: nunca libera.
  if (!user?.id || (user.factors !== undefined && !Array.isArray(user.factors))) {
    throw new SupabaseError(MFA_CHECK_FAILED_MESSAGE, 0, 'mfa_check_failed');
  }
  return user.factors || [];
}

export async function mfaStatus(key) {
  const session = await requireSession(key);
  let factors;
  try {
    factors = await listMfaFactors(key);
  } catch (err) {
    if (err?.code === 'mfa_check_failed') throw err;
    if (/sessão expirou/i.test(err?.message || '')) throw err;
    // Detalhe tecnico sem segredo (status/codigo/mensagem do Auth) para
    // a pessoa poder mostrar o erro real no suporte, sem token nem senha.
    const detail = [err?.status, err?.code, String(err?.message || '').slice(0, 160)]
      .filter(Boolean).join(' · ');
    throw new SupabaseError(
      MFA_CHECK_FAILED_MESSAGE + (detail ? ` Detalhe técnico: ${detail}` : ''),
      0, 'mfa_check_failed');
  }
  return { ...mfaState(session, factors), factors };
}

// Comeca a ativacao: devolve QR (imagem) e a chave manual para digitar
// no autenticador. So vale depois de confirmar com um codigo (verifyMfa).
export async function enrollMfa(key, friendlyName = 'Kora') {
  const session = await requireSession(key);
  const data = await authFetch('factors', {
    factor_type: 'totp',
    friendly_name: String(friendlyName || 'Kora').slice(0, 60),
    issuer: 'Kora',
  }, session.access_token);
  const qr = String(data?.totp?.qr_code || '');
  return {
    factorId: data?.id || '',
    qrCode: qr.startsWith('<svg')
      ? `data:image/svg+xml;utf8,${encodeURIComponent(qr)}` : qr,
    secret: String(data?.totp?.secret || ''),
    uri: String(data?.totp?.uri || ''),
  };
}

// Confirma um codigo: na ativacao, liga as duas etapas; na entrada,
// sobe a sessao para aal2. A sessao nova e guardada no lugar da antiga.
export async function verifyMfa(key, factorId, code) {
  const problem = validateMfaCode(code);
  if (problem) throw new SupabaseError(problem);
  const session = await requireSession(key);
  const challenge = await authFetch(`factors/${factorId}/challenge`, {},
    session.access_token);
  const data = await authFetch(`factors/${factorId}/verify`, {
    challenge_id: challenge?.id || challenge?.challenge_id || '',
    code: String(code).trim(),
  }, session.access_token);
  const next = normalizeSession(data);
  // Sem sessao forte (aal2) de volta, o codigo nao foi confirmado:
  // nao finge sucesso nem guarda sessao fraca como se tivesse passado.
  if (!next || sessionAal(next) !== 'aal2') {
    throw new SupabaseError(
      'Não consegui confirmar o código do autenticador. '
      + 'Confira o código de 6 dígitos e tente de novo.');
  }
  if (!next.user) next.user = session.user;
  saveSession(key, next);
  return next;
}

export async function unenrollMfa(key, factorId) {
  const session = await requireSession(key);
  if (sessionAal(session) !== 'aal2') {
    throw new SupabaseError(
      'Confirme o código do autenticador antes de desligar as duas etapas.');
  }
  await authFetch(`factors/${factorId}`, undefined,
    session.access_token, 'DELETE');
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

export async function requestPasswordReset(email, captchaToken = '', redirectTo = '') {
  const problem = validateRecoveryEmail(email);
  if (problem) throw new SupabaseError(problem);
  const redirect = encodeURIComponent(redirectTo || PASSWORD_RECOVERY_REDIRECT);
  await authFetch(`recover?redirect_to=${redirect}`, {
    email: String(email).trim().toLowerCase(),
    ...captchaPayload(captchaToken),
  });
  return true;
}

// Ao voltar pelo link do e-mail, o Auth pode entregar a recuperacao de
// tres jeitos conforme template/fluxo: sessao no fragmento
// (#access_token=...&type=recovery), token_hash na query
// (?token_hash=...&type=recovery) ou codigo PKCE (?code=...). Erro do
// link tambem volta em hash/query (error_code=otp_expired etc.).
// A tela precisa reconhecer todos: antes, so o fragmento era lido e
// qualquer outro retorno caia na tela de entrar sem aviso.
function recoveryParams(search = '', hash = '') {
  const merged = new URLSearchParams();
  for (const raw of [search, hash]) {
    const clean = String(raw || '').replace(/^[?#]/, '').replace(/^\//, '');
    for (const [k, v] of new URLSearchParams(clean)) {
      if (!merged.has(k)) merged.set(k, v);
    }
  }
  return merged;
}

export function parseRecoveryReturn(search = '', hash = '') {
  const params = recoveryParams(search, hash);
  const error = params.get('error_code') || params.get('error') || '';
  if (error) {
    return {
      kind: 'error',
      error,
      message: 'Este link de recuperação venceu ou já foi usado. '
        + 'Peça um novo em “Esqueci minha senha”.',
    };
  }
  const session = parseRecoverySession(hash)
    || parseRecoverySession(search ? `#${String(search).replace(/^\?/, '')}` : '');
  if (session) return { kind: 'session', session };
  const tokenHash = params.get('token_hash') || '';
  if (tokenHash && params.get('type') === 'recovery') {
    return { kind: 'token_hash', tokenHash };
  }
  const code = params.get('code') || '';
  if (code) return { kind: 'code', code };
  return null;
}

export function parseRecoverySession(hash) {
  const params = new URLSearchParams(
    String(hash || '').replace(/^#/, '').replace(/^\//, ''));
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

// Transforma o retorno do link em sessao de recuperacao. token_hash e
// conferido no Auth; codigo PKCE so troca com o verificador guardado
// no mesmo navegador que pediu o link.
export async function resolveRecoverySession(search = '', hash = '',
  store = null) {
  const ret = parseRecoveryReturn(search, hash);
  if (!ret) return null;
  if (ret.kind === 'error') throw new SupabaseError(ret.message);
  if (ret.kind === 'session') return ret.session;
  if (ret.kind === 'token_hash') {
    const data = await authFetch('verify', {
      type: 'recovery', token_hash: ret.tokenHash,
    });
    const session = normalizeSession(data);
    if (!session) throw new SupabaseError(
      'Este link de recuperação venceu ou já foi usado. '
      + 'Peça um novo em “Esqueci minha senha”.');
    return session;
  }
  let verifier = '';
  try {
    verifier = (store || globalThis.sessionStorage)
      ?.getItem('kora-pkce-code-verifier') || '';
  } catch { verifier = ''; }
  if (!verifier) throw new SupabaseError(
    'Este link precisa ser aberto no mesmo navegador que pediu a '
    + 'recuperação. Peça um novo link aqui e abra o e-mail neste aparelho.');
  const data = await authFetch('token?grant_type=pkce', {
    auth_code: ret.code, code_verifier: verifier,
  });
  const session = normalizeSession(data);
  if (!session) throw new SupabaseError(
    'Este link de recuperação venceu ou já foi usado. '
    + 'Peça um novo em “Esqueci minha senha”.');
  try { (store || globalThis.sessionStorage)
    ?.removeItem('kora-pkce-code-verifier'); } catch {}
  return session;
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

// Pagina limitada do PostgREST: pede um item a mais para saber se ha
// proxima pagina sem contar a tabela inteira. Limite sempre fechado
// (1..200), deslocamento nunca negativo; a ordenacao estavel vem na
// query de quem chama (sempre com id como desempate).
export function pageWindow(offset = 0, limit = 50) {
  const safeLimit = Math.min(200, Math.max(1,
    Number.isInteger(Number(limit)) ? Number(limit) : 50));
  const safeOffset = Math.max(0,
    Number.isInteger(Number(offset)) ? Number(offset) : 0);
  return { offset: safeOffset, limit: safeLimit };
}

export async function selectPage(table, query = 'select=*', session = null,
  { offset = 0, limit = 50 } = {}) {
  const page = pageWindow(offset, limit);
  const sep = query ? '&' : '';
  const rows = await rest(
    `${table}?${query}${sep}limit=${page.limit + 1}&offset=${page.offset}`,
    { session });
  const list = Array.isArray(rows) ? rows : [];
  return {
    rows: list.slice(0, page.limit),
    hasMore: list.length > page.limit,
    offset: page.offset,
    limit: page.limit,
    nextOffset: page.offset + Math.min(list.length, page.limit),
  };
}

export const insertRows = (table, rows, session) =>
  rest(table, { method: 'POST', body: rows, session, prefer: 'return=representation' });

export const updateRows = (table, query, patch, session) =>
  rest(`${table}?${query}`, {
    method: 'PATCH', body: patch, session, prefer: 'return=representation',
  });

// Delete devolve a linha apagada: a sincronizacao precisa confirmar
// que o banco apagou aquela versao, nao apenas que aceitou o pedido.
export const deleteRows = (table, query, session) =>
  rest(`${table}?${query}`, { method: 'DELETE', session, prefer: 'return=representation' });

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
