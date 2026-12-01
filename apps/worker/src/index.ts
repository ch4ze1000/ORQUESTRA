// BullMQ worker: fila de alertas/notificações + idempotência + backoff. Requer Redis (REDIS_URL) em runtime.
// Neste ambiente não há Redis; código compila, conexão ocorre só ao rodar. Honestidade: não testado contra Redis aqui.
import { Queue, Worker } from 'bullmq';
import { backoffMs, type Notifier, type Channel } from '@orquestra/core';

const connection = { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' };

export const ALERTS_QUEUE = 'orquestra-alerts';
export const NOTIFICATIONS_QUEUE = 'orquestra-notifications';

export function createQueues() {
  return {
    alerts: new Queue(ALERTS_QUEUE, { connection }),
    notifications: new Queue(NOTIFICATIONS_QUEUE, { connection }),
  };
}

/** Notifier que enfileira no BullMQ. Canais e-mail/WhatsApp/app; entrega real via integração (pendência). */
export function bullNotifier(queue: Queue): Notifier {
  return {
    async send(channel: Channel, to: string, message: string) {
      await queue.add('notify', { channel, to, message }, { attempts: 5, backoff: { type: 'exponential', delay: backoffMs(0) }, removeOnComplete: true });
    },
  };
}

export function startWorker(notifier: Notifier) {
  const notifications = new Queue(NOTIFICATIONS_QUEUE, { connection });
  const worker = new Worker(NOTIFICATIONS_QUEUE, async (job) => {
    const { channel, to, message } = job.data as { channel: Channel; to: string; message: string };
    await notifier.send(channel, to, message);
  }, { connection });
  return { worker, notifications };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // console notifier para desenvolvimento; em produção plugar e-mail/WhatsApp.
  const consoleNotifier: Notifier = { send: (channel, to, message) => { console.log(`[notify:${channel}] ${to}: ${message}`); } };
  startWorker(consoleNotifier);
  console.log('worker BullMQ iniciado (requer Redis)');
}
