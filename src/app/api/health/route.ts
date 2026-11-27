import provenanceJson from '@/data/distillation/provenance.json';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({
    ok: true,
    app: 'ProcessX',
    modelVersion: provenanceJson.modelVersion,
    timestamp: new Date().toISOString(),
  });
}
