import { env } from '../../config/env.js';

// Estas viradas de dezembro de 2026 em America/Sao_Paulo correspondem a UTC-03:00.
const noticeStart = Date.parse('2026-12-10T00:00:00-03:00');
const overdueStart = Date.parse('2026-12-14T00:00:00-03:00');
const lockStart = Date.parse('2026-12-17T00:00:00-03:00');
const adminRepeatMs = 60_000;

const dueNotice = {
  title: 'Aviso de vencimento',
  paragraphs: [
    'Informamos que o pagamento da terceira e última parcela (3/3), referente ao desenvolvimento do sistema PayTrack, deverá ser efetuado até o dia 13/12/2026.',
    'Agradecemos pela atenção e colaboração.',
  ],
};

const adminOverdueNotice = {
  title: 'Pagamento pendente',
  paragraphs: [
    'Identificamos que o pagamento da terceira e última parcela (3/3), com vencimento em 13/12/2026, ainda não foi regularizado.',
    'Solicitamos que o pagamento seja efetuado até o dia 16/12/2026. Caso contrário, o sistema poderá ficar temporariamente indisponível até a regularização da pendência.',
  ],
  repeatMs: adminRepeatMs,
};

const generalOverdueNotice = {
  title: 'Aviso importante',
  paragraphs: [
    'Solicitamos que o administrador responsável pelo sistema entre em contato com a equipe de TI para verificar questões relacionadas à continuidade dos serviços da plataforma.',
    'A ausência de regularização dessas questões poderá ocasionar uma indisponibilidade temporária do sistema.',
  ],
};

const adminNotice = {
  title: 'Sistema temporariamente bloqueado',
  paragraphs: [
    'O pagamento da terceira e última parcela (3/3) não foi efetuado dentro do prazo estabelecido.',
    'O sistema encontra-se temporariamente bloqueado. Entre em contato com o responsável técnico para regularizar a pendência e restabelecer os serviços.',
  ],
};

const generalNotice = {
  title: 'Sistema temporariamente indisponível',
  paragraphs: [
    'Os serviços do PayTrack estão temporariamente indisponíveis.',
    'Entre em contato com o responsável pela empresa para que ele acione a equipe de TI e verifique a situação.',
    'Agradecemos a compreensão.',
  ],
};

export function lockedSessionUser(user, now = Date.now()) {
  if (!user || env.PAYMENT_CONFIRMED || !env.SERVICE_LOCK_ENABLED || now < lockStart) return null;
  return { id: user.id, serviceLock: user.role === 'admin' ? adminNotice : generalNotice };
}

export function sessionServiceState(user, now = Date.now()) {
  const state = { id: user.id, serviceLock: null };
  if (env.PAYMENT_CONFIRMED) return state;
  if (now >= lockStart) return lockedSessionUser(user, now) ?? state;

  const admin = user.role === 'admin';
  if (now >= overdueStart) {
    return { ...state, paymentNotice: admin ? adminOverdueNotice : generalOverdueNotice, nextServiceChangeAt: lockStart };
  }
  if (admin && now >= noticeStart) {
    return { ...state, paymentNotice: dueNotice, nextServiceChangeAt: overdueStart };
  }
  return { ...state, nextServiceChangeAt: admin ? noticeStart : overdueStart };
}
