import { NextRequest } from 'next/server';
import { storage } from '@/lib/storage';
import { guestOwner } from '@/lib/session';
import { checkUsage, readBoundedJson } from '@/lib/request-guard';
import Groq from 'groq-sdk';
import { textModel } from '@/services/models';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();

  try {
    const ownerKey = await guestOwner();
    checkUsage(ownerKey, 'chat', 10);
    const { analysisId, chatId, message } = await readBoundedJson(req, 32_000) as Record<string, any>;

    if (typeof analysisId !== "string" || typeof chatId !== "string" || typeof message !== "string" || !message.trim() || message.length > 4000) {
      return new Response(JSON.stringify({ error: 'Missing parameters' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Load analysis context
    const analysis = await storage.getAnalysis(analysisId, ownerKey);
    if (!analysis || !analysis.report) {
      return new Response(JSON.stringify({ error: 'Report not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Load existing chat history
    const existingChats = analysis.chats?.find(c => c.id === chatId);
    const messagesHistory = existingChats?.messages || [];

    // Save User message immediately
    await storage.addChatMessage(analysisId, chatId, 'user', message, ownerKey);

    const groqApiKey = process.env.GROQ_API_KEY;

    if (!groqApiKey) {
      // Mock streaming response for Demo Mode
      (async () => {
        const mockResponses = [
          'Demo mode: no live AI call was made. ',
          'Review the extracted headline and call-to-action shown in the report. ',
          'Configure a supported Groq API model for context-aware recommendations.'
        ];

        for (const chunk of mockResponses) {
          await writer.write(encoder.encode(chunk));
          await new Promise(r => setTimeout(r, 300));
        }

        // Save Assistant message to history
        const fullResponse = mockResponses.join('');
        await storage.addChatMessage(analysisId, chatId, 'assistant', fullResponse, ownerKey);
        writer.close();
      })();

      return new Response(readable, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive'
        }
      });
    }

    // Direct Groq execution with context injection
    const systemPrompt = `
You are AdFit AI, an elite Conversion Rate Optimization (CRO) copywriter and growth consultant assistant.
You are assisting a client with their Ad-to-Landing Page Fit Audit Report.

REPORT CONTEXT:
Target URL: ${analysis.landingPageUrl}
Fit Score: ${analysis.report.score}/100
Confidence: ${analysis.report.confidence}

SUMMARY FINDINGS:
${analysis.report.summary}

PRIORITIZED PROBLEMS:
${analysis.report.problems.map((p, i) => `${i + 1}. [RICE: ${p.riceScore}] ${p.problem}\n   - Evidence: ${p.evidence}\n   - Fix: ${p.suggestedFix}`).join('\n')}

COPY REWRITES PROVIDED:
- Headline: ${analysis.report.copywriting.headline}
- Subheadline: ${analysis.report.copywriting.subheadline}
- CTA: ${analysis.report.copywriting.cta}

Instructions:
- Use the report context to answer conversion queries.
- Keep your answers conversion-focused, actionable, and visually clear (use markdown formatting).
- Limit responses to relevant scope. Focus on headline matches, pricing, CTAs, and trust building.
`;

    const chatMessages = [
      ...messagesHistory.map(m => ({
        role: m.role,
        content: m.content
      })),
      { role: 'user', content: message }
    ];

    const groq = new Groq({ apiKey: groqApiKey });
    let fullAssistantResponse = '';

    (async () => {
      try {
        const stream = await groq.chat.completions.create({
          model: textModel(),
          messages: [
            { role: 'system', content: systemPrompt },
            ...chatMessages as any
          ],
          stream: true
        });

        for await (const chunk of stream) {
          const text = chunk.choices[0]?.delta?.content || '';
          fullAssistantResponse += text;
          await writer.write(encoder.encode(text));
        }

        // Save assistant reply
        await storage.addChatMessage(analysisId, chatId, 'assistant', fullAssistantResponse, ownerKey);
        writer.close();
      } catch (streamErr: any) {
        console.error('[Groq Chat Stream Error]:', streamErr);
        await writer.write(encoder.encode('\n[AI response failed. Please retry.]'));
        writer.close();
      }
    })();

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }
    });

  } catch (err: any) {
    console.error('[API Chat] Error in Chat API:', err);
    return new Response(JSON.stringify({ error: 'Chat request could not be completed.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
