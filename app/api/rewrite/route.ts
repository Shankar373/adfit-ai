import { NextRequest } from 'next/server';
import Groq from 'groq-sdk';
import { textModel } from '@/services/models';
import { guestOwner } from '@/lib/session';
import { checkUsage, readBoundedJson } from '@/lib/request-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ownerKey = await guestOwner();
    checkUsage(ownerKey, 'rewrite', 10);
    const { textToRewrite, directive, sectionType = 'Headline' } = await readBoundedJson(req, 32_000) as Record<string, any>;

    if (typeof textToRewrite !== 'string' || !textToRewrite.trim() || textToRewrite.length > 10000 || (directive && (typeof directive !== 'string' || directive.length > 2000))) {
      return new Response(JSON.stringify({ error: 'Missing text to rewrite' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const groqApiKey = process.env.GROQ_API_KEY;

    if (!groqApiKey) {
      // Mock rewrite for Demo Mode
      const mockRewrites = ['Demo mode: no AI rewrite was generated. Configure a Groq key for live copy suggestions.'];

      return new Response(JSON.stringify({ rewrites: mockRewrites.join('\n\n') }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const systemPrompt = `You are an elite CRO copywriting expert. Rewrite the provided text for the "${sectionType}" section of a landing page. Directive: "${directive}". Keep it high-converting, crisp, and direct. Output your top 3 variation suggestions in Markdown.`;

    const groq = new Groq({ apiKey: groqApiKey });
    const response = await groq.chat.completions.create({
      model: textModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Text to rewrite: "${textToRewrite}"` }
      ]
    });
    const content = response.choices[0]?.message?.content || '';

    return new Response(JSON.stringify({ rewrites: content }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    console.error('[API Rewrite] Error:', err);
    return new Response(JSON.stringify({ error: err.message || err }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
