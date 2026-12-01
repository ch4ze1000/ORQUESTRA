import { forecastSku } from '@orquestra/core';
export const dynamic = 'force-dynamic';
// Previsão v1 SKU×loja. series=1,2,3,... (demanda diária). honesta: baseline+fallback; sem prometer precisão. Calendário BR.
export function GET(req: Request) {
  const u = new URL(req.url);
  const series = (u.searchParams.get('series') ?? '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
  const horizonDays = Number(u.searchParams.get('horizonDays') ?? '7'); const leadTimeDays = Number(u.searchParams.get('leadTimeDays') ?? '0');
  const available = Number(u.searchParams.get('available') ?? '0'); const f = forecastSku({ series, horizonDays, leadTimeDays, available });
  return Response.json(f);
}
