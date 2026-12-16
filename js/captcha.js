// Protecao anti-robo da Kora (15/12/2026).
//
// O Supabase Auth aceita hCaptcha ou Cloudflare Turnstile e confere o
// token no servidor dele (gotrue_meta_security.captcha_token). A chave
// PUBLICA (site key) entra aqui; a chave SECRETA nunca entra no site:
// ela vai so no painel do Supabase, em Authentication > Bot and Abuse
// Protection. Passo a passo em PASSO-A-PASSO-EMAIL-CAPTCHA-MFA.md.
//
// Widget Turnstile de koraagenda.com.br programado em 15/12/2026.
// A site key abaixo e publica por natureza e pode ficar no navegador.
// Publicar esta versao antes de ligar a protecao no Supabase: so depois
// a chave secreta correspondente entra no painel do Auth. Inverter a
// ordem tranca todo mundo fora, porque o Auth passa a exigir token de
// telas que ainda nao mandam token.
export const CAPTCHA_PROVIDER = 'turnstile'; // 'turnstile' ou 'hcaptcha'
export const CAPTCHA_SITE_KEY = '0x4AAAAAAGxsR7tcNgX2iB8n';
export const CAPTCHA_ENABLED = Boolean(CAPTCHA_SITE_KEY)
  && ['turnstile', 'hcaptcha'].includes(CAPTCHA_PROVIDER);

export const CAPTCHA_DISABLED_NOTICE =
  'Proteção anti-robô ainda não ativada nesta tela. '
  + 'Ela entra assim que a Kora ligar a verificação.';

const SCRIPT_URL = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  hcaptcha: 'https://js.hcaptcha.com/1/api.js?render=explicit',
};

export const CAPTCHA_SCRIPT_TIMEOUT_MS = 8000;
export const CAPTCHA_TOKEN_WAIT_MS = 6000;
export const CAPTCHA_RETRY_INTERVAL_MS = 2000;

let scriptPromise = null;
function loadScript() {
  if (globalThis[CAPTCHA_PROVIDER]) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };
      const timer = setTimeout(() => {
        s.remove();
        finish(reject, new Error(
          'A verificação anti-robô demorou para carregar. Toque em tentar de novo.'));
      }, CAPTCHA_SCRIPT_TIMEOUT_MS);
      s.src = SCRIPT_URL[CAPTCHA_PROVIDER];
      s.async = true;
      s.fetchPriority = 'high';
      s.onload = () => finish(resolve);
      s.onerror = () => finish(reject, new Error(
        'Não consegui carregar a verificação anti-robô. Confira a internet e tente de novo.'));
      document.head.appendChild(s);
    }).catch(err => {
      // Falha nao fica guardada para sempre: a proxima montagem ou o
      // botao tentar de novo baixa o script outra vez.
      scriptPromise = null;
      throw err;
    });
  }
  return scriptPromise;
}

// Comeca a baixar assim que o modulo entra na pagina, em paralelo com
// o resto da tela, em vez de esperar a montagem do widget.
if (CAPTCHA_ENABLED && typeof document !== 'undefined') {
  loadScript().catch(() => { /* erro aparece na montagem, com retry */ });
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
    status: CAPTCHA_ENABLED ? 'loading' : 'disabled',
    waiters: new Set(),
    notify() {
      for (const wake of [...this.waiters]) wake();
    },
    async getToken(waitMs = CAPTCHA_TOKEN_WAIT_MS) {
      if (!CAPTCHA_ENABLED) return '';
      if (this.token) return this.token;
      if (this.status === 'error') {
        throw new Error(
          'A verificação anti-robô falhou ao carregar. Toque em tentar de novo acima.');
      }
      // Clicar antes do Sucesso nao e erro imediato: espera um pouco o
      // token chegar. Botao fica ocupado so nesse limite curto.
      const deadline = Date.now() + Math.max(0, waitMs);
      while (!this.token && this.status !== 'error') {
        const left = deadline - Date.now();
        if (left <= 0) break;
        await new Promise(resolve => {
          const wake = () => { clearTimeout(timer); resolve(); };
          const timer = setTimeout(() => {
            this.waiters.delete(wake);
            resolve();
          }, left);
          this.waiters.add(wake);
        });
      }
      if (this.token) return this.token;
      throw new Error(this.status === 'error'
        ? 'A verificação anti-robô falhou ao carregar. Toque em tentar de novo acima.'
        : 'A verificação anti-robô ainda está conferindo. Aguarde o Sucesso e tente de novo.');
    },
    reset() {
      this.token = '';
      if (CAPTCHA_ENABLED && this.status === 'ready') this.status = 'loading';
      const api = globalThis[CAPTCHA_PROVIDER];
      try {
        if (api && this.widgetId !== null) api.reset(this.widgetId);
      } catch { /* widget ja removido da tela */ }
      this.notify();
    },
  };
  if (!element) return controller;
  if (!CAPTCHA_ENABLED) {
    element.innerHTML = `<p class="captcha-notice" role="note">${
      CAPTCHA_DISABLED_NOTICE}</p>`;
    return controller;
  }
  const render = () => {
    controller.status = 'loading';
    controller.token = '';
    element.innerHTML = '<p class="captcha-notice" role="status">'
      + 'Carregando verificação anti-robô...</p>';
    loadScript().then(() => {
      const api = globalThis[CAPTCHA_PROVIDER];
      if (!api) throw new Error(
        'Não consegui carregar a verificação anti-robô. Toque em tentar de novo.');
      if (!element.isConnected) return;
      element.innerHTML = '';
      controller.widgetId = api.render(element, {
        sitekey: CAPTCHA_SITE_KEY,
        action,
        language: 'pt-BR',
        theme: 'auto',
        retry: 'auto',
        'retry-interval': CAPTCHA_RETRY_INTERVAL_MS,
        'refresh-expired': 'auto',
        'refresh-timeout': 'auto',
        callback: token => {
          controller.token = token;
          controller.status = 'ready';
          controller.notify();
        },
        'expired-callback': () => {
          controller.token = '';
          controller.status = 'loading';
          controller.notify();
        },
        'timeout-callback': () => {
          controller.token = '';
          controller.status = 'loading';
          controller.notify();
        },
        'error-callback': () => {
          controller.token = '';
          controller.status = 'error';
          controller.notify();
        },
      });
    }).catch(err => {
      controller.status = 'error';
      controller.notify();
      if (!element.isConnected) return;
      element.innerHTML = `<p class="captcha-notice" role="alert">${
        String(err?.message || err)}</p>`
        + '<button type="button" class="ghost captcha-retry">'
        + 'Tentar verificação de novo</button>';
      element.querySelector('.captcha-retry').onclick = render;
    });
  };
  controller.retry = render;
  render();
  return controller;
}
