import { activity } from '@film/db';

import { ownProject } from '@/lib/server';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { db, project } = await ownProject((await params).id);
  return Response.json(await activity(db, project.id), { headers: { 'Cache-Control': 'no-store' } });
}
