import { ownMedia } from '@/lib/server';
import { sendFile } from '@/lib/send-file';

export async function GET(request: Request, { params }: { params: Promise<{ id: string; file: string }> }): Promise<Response> {
  const { id, file } = await params;
  const { item } = await ownMedia(id);
  return ['film.jpg', 'film.mp4', 'thumb.jpg'].includes(file) ? sendFile(request, `${item.dir}/${file}`) : new Response(null, { status: 404 });
}
