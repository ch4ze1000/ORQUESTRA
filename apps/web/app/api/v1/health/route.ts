export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ ok: true, service: 'orquestra', version: 'v1', time: new Date().toISOString() });
}
