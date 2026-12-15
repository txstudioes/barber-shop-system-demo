// Protecao anti-robo da Kora (15/12/2026).
//
// O Supabase Auth aceita hCaptcha ou Cloudflare Turnstile e confere o
// token no servidor dele (gotrue_meta_security.captcha_token). A chave
// PUBLICA (site key) entra aqui; a chave SECRETA nunca entra no site:
// ela vai so no painel do Supabase, em Authentication > Bot and Abuse
// Protection. Passo a passo em PASSO-A-PASSO-EMAIL-CAPTCHA-MFA.md.
//
// Enquanto a chave publica estiver vazia, o captcha fica DESLIGADO e a
// tela avisa isso com honestidade, sem fingir protecao. Para ligar:
// 1) crie o widget Turnstile (ou hCaptcha) para koraagenda.com.br;
// 2) cole a site key abaixo e publique o site;
// 3) so depois ligue a protecao no Supabase colando a chave secreta la.
// Inverter a ordem tranca todo mundo fora, porque o Auth passa a exigir
// token de telas que ainda nao mandam token.
export const CAPTCHA_PROVIDER = 'turnstile'; // 'turnstile' ou 'hcaptcha'
export const CAPTCHA_SITE_KEY = '';
export const CAPTCHA_ENABLED = Boolean(CAPTCHA_SITE_KEY)
  && ['turnstile', 'hcaptcha'].includes(CAPTCHA_PROVIDER);

export const CAPTCHA_DISABLED_NOTICE =
  'Proteção anti-robô ainda não ativada nesta tela. '
  + 'Ela entra assim que a Kora ligar a verificação.';

const SCRIPT_URL = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  hcaptcha: 'https://js.hcaptcha.com/1/api.js?render=explicit',
};

let scriptPromise = null;
function loadScript() {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT_URL[CAPTCHA_PROVIDER];
      s.async = true;
      s.defer = true;
      s.onload = resolve;
      s.onerror = () => reject(new Error(
        'Não consegui carregar a verificação anti-robô. Confira a internet e tente de novo.'));
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

// Monta o widget num elemento. Devolve { enabled, getToken, reset }.
// getToken() devolve '' com o captcha desligado (o Auth nao exige token
// nesse estado) e lanca mensagem em portugues se estiver ligado e a
// pessoa ainda nao tiver concluido a verificacao. Token de captcha vale
// uma vez so: chame reset() depois de cada tentativa, certa ou errada.
export function mountCaptcha(element, { action = 'auth' } = {}) {
  const controller = {
    enabled: CAPTCHA_ENABLED,
    token: '',
    widgetId: null,
    async getToken() {
      if (!CAPTCHA_ENABLED) return '';
      if (!this.token) {
        throw new Error(
          'Conclua a verificação anti-robô acima e tente de novo.');
      }
      return this.token;
    },
    reset() {
      this.token = '';
      const api = globalThis[CAPTCHA_PROVIDER];
      try {
        if (api && this.widgetId !== null) api.reset(this.widgetId);
      } catch { /* widget ja removido da tela */ }
    },
  };
  if (!element) return controller;
  if (!CAPTCHA_ENABLED) {
    element.innerHTML = `<p class="captcha-notice" role="note">${
      CAPTCHA_DISABLED_NOTICE}</p>`;
    return controller;
  }
  element.innerHTML = '<p class="captcha-notice">Carregando verificação anti-robô...</p>';
  loadScript().then(() => {
    const api = globalThis[CAPTCHA_PROVIDER];
    if (!api || !element.isConnected) return;
    element.innerHTML = '';
    controller.widgetId = api.render(element, {
      sitekey: CAPTCHA_SITE_KEY,
      action,
      language: 'pt-BR',
      theme: 'auto',
      callback: token => { controller.token = token; },
      'expired-callback': () => { controller.token = ''; },
      'error-callback': () => { controller.token = ''; },
    });
  }).catch(err => {
    element.innerHTML = `<p class="captcha-notice" role="alert">${
      String(err?.message || err)}</p>`;
  });
  return controller;
}
