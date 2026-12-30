import { sendFile } from '@/lib/send-file';
import { sharedRender } from '@/lib/share';

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const shared = await sharedRender((await params).token);
  return shared ? sendFile(request, shared.file, { cache: 'private, no-store' }) : new Response(null, { status: 404 });
}
