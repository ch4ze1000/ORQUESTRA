import { notFound } from 'next/navigation';
import { ModuleShell } from '../../components/ModuleShell';
import { StockForm } from '../../components/StockForm';
import { MovementForm } from '../../components/MovementForm';
import { NfeParseForm } from '../../components/NfeParseForm';
import { MODULES } from '../../lib/modules';

export const dynamic = 'force-dynamic';

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const def = MODULES.find((m) => m.key === module);
  if (!def) notFound();

  return (
    <ModuleShell title={def.title} description={def.description} status={def.status}>
      {def.key === 'saldo' && <StockForm />}
      {def.key === 'movimentacoes' && <MovementForm />}
      {def.key === 'nfe' && <NfeParseForm />}
      {def.key === 'kardex' && <p>Consulte <code>/api/v1/kardex?tenantId&amp;skuId&amp;storeId&amp;warehouseId</code>. Extrato append-only com saldo corrente.</p>}
      {def.key === 'pdv' && <p>Webhook <code>POST /api/v1/webhooks/pdv</code> (HMAC obrigatório se <code>WEBHOOK_SECRET</code>). Baixa automática idempotente. Não reconstruímos PDV.</p>}
      {def.key === 'alertas' && <p>API <code>/api/v1/alerts</code>. Entrega e-mail/WhatsApp/app via worker BullMQ (pendência).</p>}
      {def.key === 'relatorios' && <p>API <code>/api/v1/reports</code> (+CSV). Saldo, kardex, CMV, shrinkage, margem; ABC/giro no núcleo.</p>}
      {def.key === 'previsao' && <p>API <code>/api/v1/forecast?series=1,2,3</code>. Baseline + fallback honesto; calendário BR; WMAPE/MASE.</p>}
      {def.status === 'scaffold' && <p>Estrutura + núcleo testado; UI completa + persistência/integração = pendência.</p>}
      {def.api && <p style={{ marginTop: 16, fontSize: 13 }}>API: <code>{def.api}</code></p>}
    </ModuleShell>
  );
}
