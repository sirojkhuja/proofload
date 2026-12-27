import { z } from 'zod';
import { trafficSchema, type Traffic } from '@proofload/challenge-schema';
import { DESIGN_LIMITS, architectureSchema, type Architecture } from '@proofload/domain';

const sharedSchema = z.strictObject({
  v: z.literal(1),
  title: z.string().min(1).max(120),
  design: architectureSchema,
  traffic: trafficSchema,
});
export interface Shared {
  title: string;
  design: Architecture;
  traffic: Traffic;
}

const PREFIX = '#design=';

const pipe = (bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) =>
  new Blob([bytes]).stream().pipeThrough(through);

/** Puts the whole design into the part of a link that browsers never send to a server. */
export async function toHash(shared: Shared): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, ...shared }));
  const packed = pipe(json, new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
  const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
  return PREFIX + btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Reads a design from a link. Anybody can write a link, so nothing in it is trusted. */
export async function fromHash(hash: string): Promise<Shared | null> {
  if (!hash.startsWith(PREFIX) || hash.length > DESIGN_LIMITS.fileBytes) return null;
  try {
    const text = atob(hash.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
    const reader = pipe(bytes, new DecompressionStream('deflate-raw')).getReader();
    const chunks: BlobPart[] = [];
    let size = 0;
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      size += next.value.length;
      // A tiny link can unpack to gigabytes, so stop as soon as it is too large to be a design.
      if (size > DESIGN_LIMITS.fileBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(next.value);
    }
    const parsed = sharedSchema.safeParse(JSON.parse(await new Blob(chunks).text()));
    if (!parsed.success) return null;
    const { title, design, traffic } = parsed.data;
    return { title, design, traffic };
  } catch {
    return null;
  }
}
