import { ApplyMovementSchema } from '@orquestra/schemas';
import { applyMovement } from '../../../../lib/ledger';

export const dynamic = 'force-dynamic';

// POST /api/v1/movements — cria movimentação (atômica + idempotente + RBAC no app; aqui tenant do body).
export async function POST(req: Request) {
  let json: unknown;
  try { json = await req.json(); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  const parsed = ApplyMovementSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: 'validação', issues: parsed.error.issues }, { status: 422 });
  try {
    const mov = await applyMovement({ ...parsed.data, packagingFactor: parsed.data.packagingFactor, cost: parsed.data.cost });
    return Response.json({ movement: mov }, { status: 201 });
  } catch (err) {
    const name = (err as Error).name;
    const status = name === 'InsufficientStockError' ? 409 : name === 'AuthorizationError' ? 403 : name === 'DuplicateIdempotencyError' ? 409 : 400;
    return Response.json({ error: (err as Error).message, type: name }, { status });
  }
}
