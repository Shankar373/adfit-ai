import { cookies } from 'next/headers';
import { randomBytes, createHash } from 'node:crypto';

const COOKIE = 'adfit_guest';
const ownerHash = (token: string) => createHash('sha256').update(token).digest('hex');
// A 256-bit random bearer token stays in an HttpOnly, same-site cookie.
// It must never be returned in API response bodies or written to logs.
export async function guestOwner(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing && /^[a-f0-9]{64}$/.test(existing)) return ownerHash(existing);
  const owner = randomBytes(32).toString('hex');
  jar.set(COOKIE, owner, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 60 * 60 * 24 * 30
  });
  return ownerHash(owner);
}
