// Tela de verificacao em duas etapas (MFA) reutilizavel: painel do
// dono (Configuracoes) e Kora Master (Seguranca). Ativar pede o QR no
// aplicativo autenticador e um codigo de confirmacao; sem confirmar,
// nada fica ligado. Quem nao ativou nao e trancado: continua entrando
// so com e-mail e senha.
import {
  realMfaStatus, realEnrollMfa, realVerifyMfa, realUnenrollMfa,
  friendlyError,
} from './real.js?v=20261215aa';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

export function mountMfaSettings(element, { realMode = true } = {}) {
  if (!element) return;
  if (!realMode) {
    element.innerHTML = '<h3>Verificação em duas etapas</h3>'
      + '<p class="sub">DEMONSTRAÇÃO: conta de treino não ativa duas '
      + 'etapas de verdade. Na conta real, a ativação fica aqui, com QR '
      + 'para o aplicativo autenticador.</p>';
    return;
  }
  element.innerHTML = '<h3>Verificação em duas etapas</h3>'
    + '<p class="sub">Conferindo o estado da sua conta...</p>';
  render(element).catch(err => {
    element.innerHTML = '<h3>Verificação em duas etapas</h3>'
      + `<div class="msg err" role="alert">${esc(friendlyError(err))}</div>`;
  });
}

async function render(element, notice = '') {
  const status = await realMfaStatus();
  if (status.enabled) {
    element.innerHTML = `
      <h3>Verificação em duas etapas</h3>
      <p class="sub"><strong>Ativada.</strong> A cada entrada nova, depois
        da senha, a Kora pede o código de 6 dígitos do seu aplicativo
        autenticador.</p>
      ${status.needsMfa ? `<p class="sub">Esta sessão ainda não confirmou
        o código. Confirme para liberar ações sensíveis, como desligar.</p>
        <label>Código do autenticador</label>
        <input data-mfa-code inputmode="numeric" autocomplete="one-time-code"
          maxlength="6" placeholder="000000">` : ''}
      <button type="button" class="ghost danger" data-mfa-off>
        Desligar duas etapas</button>
      <div class="msg" data-mfa-msg role="status">${esc(notice)}</div>`;
    element.querySelector('[data-mfa-off]').onclick = async () => {
      const msg = element.querySelector('[data-mfa-msg]');
      try {
        if (status.needsMfa) {
          await realVerifyMfa(status.factorId,
            element.querySelector('[data-mfa-code]')?.value || '');
        }
        if (!confirm('Desligar a verificação em duas etapas desta conta? '
          + 'A entrada volta a pedir só e-mail e senha.')) return;
        await realUnenrollMfa(status.factorId);
        await render(element, 'Duas etapas desligadas.');
      } catch (err) {
        msg.textContent = friendlyError(err);
        msg.className = 'msg err';
      }
    };
    return;
  }
  element.innerHTML = `
    <h3>Verificação em duas etapas</h3>
    <p class="sub">Ainda não ativada nesta conta. Ativando, a entrada
      passa a pedir, além da senha, o código de 6 dígitos de um
      aplicativo autenticador (Google Authenticator, Authy e afins).
      Quem não ativa continua entrando só com e-mail e senha.</p>
    <button type="button" data-mfa-start>Ativar duas etapas</button>
    <div data-mfa-enroll></div>
    <div class="msg" data-mfa-msg role="status">${esc(notice)}</div>`;
  element.querySelector('[data-mfa-start]').onclick = async () => {
    const area = element.querySelector('[data-mfa-enroll]');
    const msg = element.querySelector('[data-mfa-msg]');
    area.innerHTML = '<p class="sub">Gerando o QR...</p>';
    try {
      const enroll = await realEnrollMfa();
      area.innerHTML = `
        <p class="sub">1. Abra o aplicativo autenticador e escaneie o QR.
          Sem câmera, digite a chave manual.</p>
        ${enroll.qrCode ? `<img class="mfa-qr" alt="QR para ativar duas etapas"
          src="${esc(enroll.qrCode)}" width="220" height="220">` : ''}
        ${enroll.secret ? `<p class="sub">Chave manual:
          <code class="mfa-secret">${esc(enroll.secret)}</code></p>` : ''}
        <p class="sub">2. Digite o código de 6 dígitos que o aplicativo
          mostrar. Só depois de confirmar é que fica ativado.</p>
        <label>Código do autenticador</label>
        <input data-mfa-code inputmode="numeric" autocomplete="one-time-code"
          maxlength="6" placeholder="000000">
        <button type="button" data-mfa-confirm>Confirmar ativação</button>`;
      area.querySelector('[data-mfa-confirm]').onclick = async () => {
        try {
          await realVerifyMfa(enroll.factorId,
            area.querySelector('[data-mfa-code]').value);
          await render(element,
            'Duas etapas ativadas! Na próxima entrada, a Kora pede o código.');
        } catch (err) {
          msg.textContent = friendlyError(err);
          msg.className = 'msg err';
        }
      };
      area.querySelector('[data-mfa-code]').focus();
    } catch (err) {
      area.innerHTML = '';
      msg.textContent = friendlyError(err);
      msg.className = 'msg err';
    }
  };
}
