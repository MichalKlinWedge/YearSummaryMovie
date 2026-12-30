import { ownRender } from '@/lib/server';
import { sendFile } from '@/lib/send-file';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { render, film } = await ownRender((await params).id);
  if (!render.file) return new Response(null, { status: 404 });
  return sendFile(request, render.file, { cache: 'private, no-cache', ...(new URL(request.url).searchParams.has('pobierz') ? { download: `${film.title.replace(/[\\/:*?"<>|]/g, '')}.mp4` } : {}) });
}
