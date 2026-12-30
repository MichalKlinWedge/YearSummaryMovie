import { spawn } from 'node:child_process';

/** Uruchamia ffmpeg/ffprobe i oddaje wyjście; przy błędzie końcówkę komunikatu. */
export function run(tool: 'ffmpeg' | 'ffprobe', args: readonly string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, tool === 'ffmpeg' ? ['-hide_banner', '-loglevel', 'error', '-y', ...args] : ['-v', 'error', ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const out: Buffer[] = [];
    let problem = '';
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => (problem = (problem + chunk.toString()).slice(-1500)));
    child.on('error', (error) => reject(new Error(`Nie udało się uruchomić ${tool}: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${tool}: ${problem.trim().split('\n').slice(-3).join(' ') || `kod ${code}`}`))));
  });
}

export type Probe = { seconds: number; width: number; height: number; tags: Record<string, string>; video: boolean };
export async function probe(file: string): Promise<Probe> {
  const data = JSON.parse((await run('ffprobe', ['-print_format', 'json', '-show_format', '-show_streams', file])).toString()) as { format?: { duration?: string; tags?: Record<string, string> }; streams?: { codec_type?: string; width?: number; height?: number; tags?: Record<string, string>; side_data_list?: { rotation?: number }[] }[] };
  const stream = data.streams?.find((each) => each.codec_type === 'video');
  const turned = Math.abs(stream?.side_data_list?.find((each) => each.rotation !== undefined)?.rotation ?? 0) % 180 === 90;
  const [width, height] = [stream?.width ?? 0, stream?.height ?? 0];
  return { seconds: Number(data.format?.duration ?? 0), width: turned ? height : width, height: turned ? width : height, tags: { ...stream?.tags, ...data.format?.tags }, video: stream !== undefined };
}
