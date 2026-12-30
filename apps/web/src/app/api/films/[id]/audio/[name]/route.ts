import { ownFilm } from '@/lib/server';
import { sendFile } from '@/lib/send-file';

export async function GET(request: Request, { params }: { params: Promise<{ id: string; name: string }> }): Promise<Response> {
  const { id, name } = await params;
  const { film } = await ownFilm(id);
  if (/^[0-9a-f]{40}\.wav$/.test(name)) return sendFile(request, `narration/${film.id}/${name}`);
  return film.music?.file.endsWith(`/${name}`) ? sendFile(request, film.music.file) : new Response(null, { status: 404 });
}
