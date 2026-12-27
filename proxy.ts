import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';

// Establish the session before concurrent client-side history requests.
// API-only users can still obtain a session via the route handler.
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  if (!/^[a-f0-9]{64}$/.test(request.cookies.get('adfit_guest')?.value || '')) {
    response.cookies.set('adfit_guest', randomBytes(32).toString('hex'), {
      httpOnly:true, sameSite:'strict', secure:process.env.NODE_ENV==='production',
      path:'/', maxAge:60*60*24*30
    });
  }
  return response;
}
export const config = { matcher: ['/', '/analyze', '/dashboard', '/report/:path*'] };
