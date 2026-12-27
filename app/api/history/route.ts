import { NextRequest } from 'next/server';
import { storage } from '@/lib/storage';
import { guestOwner } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ownerKey = await guestOwner();
    const id = new URL(req.url).searchParams.get('id');
    if (id) {
      const found = await storage.getAnalysis(id, ownerKey);
      if (!found) return Response.json({error:'Report not found'},{status:404});
      const {ownerKey: _owner, ...record} = found;
      return Response.json({analysis:record, isDemoMode:!process.env.GROQ_API_KEY},{headers:{'Cache-Control':'private, no-store'}});
    }
    const list = (await storage.getAnalyses(ownerKey)).map(({ownerKey: _owner, ...record}) => record);
    const stats = await storage.getStats(ownerKey);
    const isDemoMode = !process.env.GROQ_API_KEY;

    return new Response(JSON.stringify({ analyses: list, stats, isDemoMode }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
    });
  } catch (err: any) {
    console.error('[API History] GET error:', err);
    return new Response(JSON.stringify({ error: 'History operation failed. Check the server storage configuration.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
    });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ownerKey = await guestOwner();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      // Try parsing body
      try {
        const body = await req.json();
        if (body.id) {
          await storage.deleteAnalysis(body.id, ownerKey);
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
          });
        }
      } catch {}
      return new Response(JSON.stringify({ error: 'Missing ID' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
      });
    }

    await storage.deleteAnalysis(id, ownerKey);
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
    });
  } catch (err: any) {
    console.error('[API History] DELETE error:', err);
    return new Response(JSON.stringify({ error: 'History operation failed. Check the server storage configuration.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ownerKey = await guestOwner();
    const body = await req.json();
    const { action, id } = body;

    if (action === 'duplicate') {
      if (!id) {
        return new Response(JSON.stringify({ error: 'Missing ID to duplicate' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
        });
      }
      const newId = crypto.randomUUID();
      const duplicate = await storage.duplicateAnalysis(id, newId, ownerKey);
      if (!duplicate) {
        return new Response(JSON.stringify({ error: 'Source report not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
        });
      }
      return new Response(JSON.stringify({ success: true, id: duplicate.id }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
      });
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
    });
  } catch (err: any) {
    console.error('[API History] POST error:', err);
    return new Response(JSON.stringify({ error: 'History operation failed. Check the server storage configuration.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
    });
  }
}
