const buckets = new Map<string, { count:number; expiry:number }>();
const WINDOW_MS = 60_000;
export function checkUsage(owner: string, key: string, limit = 5) {
  const now = Date.now();
  for (const [id, item] of buckets) if (item.expiry <= now) buckets.delete(id);
  if (buckets.size >= 10000) throw new Error('Service busy. Please retry shortly.');
  const id = owner + ':' + key;
  const item = buckets.get(id) || { count:0, expiry:now+WINDOW_MS };
  if (item.count >= limit) throw new Error('Too many requests. Please retry in a minute.');
  item.count += 1;
  buckets.set(id,item);
}
export async function readBoundedJson(req: Request, limit:number): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > limit) throw new Error('Request is too large.');
  const stream = req.body?.getReader();
  if (!stream) throw new Error('Request body is required.');
  const chunks:Uint8Array[] = []; let size=0;
  try {
    while (true) {
      const {value,done}=await stream.read(); if(done) break;
      size += value.byteLength;
      if(size>limit){await stream.cancel();throw new Error('Request is too large.');}
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { stream.releaseLock(); }
}
