import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request } from 'node:https';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
export function allowedUrl(input: string, configured = process.env.ADFIT_ALLOWED_HOSTS || 'example.com') {
  const url = new URL(input);
  const allowed = new Set(configured.split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
  if (url.protocol !== 'https:' || url.username || url.password || url.port || isIP(url.hostname) || !allowed.has(url.hostname)) {
    throw new Error('Enter an HTTPS URL on a configured public website.');
  }
  return url;
}
// Conservative IPv4-only connection. Reject all non-public ranges; don't use IPv6
// until it can be pinned and classified as strictly as IPv4.
export function isPublicIPv4(ip: string) {
  if (isIP(ip) !== 4) return false;
  const [a,b,c] = ip.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}
export async function validatedAddress(url: URL) {
  const addresses = await lookup(url.hostname, {all:true, family:4});
  if (!addresses.length || addresses.some(a => !isPublicIPv4(a.address))) throw new Error('Website resolves to a disallowed network.');
  return addresses[0].address;
}
export async function fetchPublicHtml(input: string, hops = 0): Promise<string> {
  const url = allowedUrl(input);
  const ip = await validatedAddress(url);
  const result = await new Promise<{ redirect?: string; html?: string }>((resolve,reject)=>{
    const req = request(url, {
      method:'GET', family:4,
      lookup: (_host, _opts, cb) => cb(null, ip, 4),
      headers:{'User-Agent':'AdFitAI/1.0', Accept:'text/html,application/xhtml+xml'},
      timeout:10000
    },res=>{
      const status = res.statusCode || 0;
      if ([301,302,303,307,308].includes(status) && res.headers.location) {
        res.resume(); resolve({redirect:new URL(res.headers.location,url).href}); return;
      }
      if (status !== 200 || !/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(String(res.headers['content-type']||''))) {
        res.resume(); reject(new Error('Website did not return an HTML page.')); return;
      }
      let bytes=0; const chunks: Buffer[]=[];
      res.on('data',(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>MAX_BYTES){req.destroy(new Error('Page exceeds 2 MB limit'));return;}chunks.push(chunk);});
      res.on('end',()=>resolve({html:Buffer.concat(chunks).toString('utf8')}));
      res.on('error',reject);
    });
    const deadline = setTimeout(()=>req.destroy(new Error('Website request deadline exceeded')),12000);
    req.on('close',()=>clearTimeout(deadline));
    req.on('timeout',()=>req.destroy(new Error('Website request timed out')));
    req.on('error',reject); req.end();
  });
  if (result.redirect) {
    if (hops >= MAX_REDIRECTS) throw new Error('Too many redirects.');
    return fetchPublicHtml(result.redirect,hops+1);
  }
  if (result.html === undefined) throw new Error('Missing HTML response.');
  return result.html;
}
