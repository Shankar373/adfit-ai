import { NextRequest } from 'next/server';
import { z } from 'zod';
import { guestOwner } from '@/lib/session';
import { checkUsage, readBoundedJson } from '@/lib/request-guard';
import { scrapeUrl } from '@/services/scraper';
import { DEMO_URL, demoPage } from '@/services/demo-fixture';
import { analyzeFit, AnalysisReport } from '@/services/analyzer';
import { storage, LocalAnalysis } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const analyzeSchema = z.object({
  adCopy: z.string().trim().max(10000).optional(),
  screenshotUrl: z.string().max(2_900_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).optional(),
  landingPageUrl: z.string().max(2048).url('Invalid landing page URL'),
  competitorUrl: z.string().max(2048).url('Invalid competitor URL').optional().or(z.literal('')),
  demoFixture: z.boolean().optional()
});

export async function POST(req: NextRequest) {
  const ownerKey = await guestOwner();
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();

  // Helper to send SSE messages
  let pendingWrite: Promise<void> = Promise.resolve();
  const sendEvent = (type: string, data: any) => {
    const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    pendingWrite = pendingWrite.then(() => writer.write(encoder.encode(payload)));
    return pendingWrite;
  };

  // Run the analysis asynchronously to stream events
  (async () => {
    try {
      checkUsage(ownerKey, 'analyze', 3);
      const body = await readBoundedJson(req, 3_000_000);
      const validation = analyzeSchema.safeParse(body);
      
      if (!validation.success) {
        sendEvent('error', { message: 'Validation failed', errors: validation.error.format() });
        await pendingWrite;
        await writer.close();
        return;
      }

      const input = validation.data;
      const analysisId = crypto.randomUUID();

      // 1. Scraping Landing Page
      const isFixture = input.demoFixture === true;
      if (isFixture && (process.env.GROQ_API_KEY || input.landingPageUrl !== DEMO_URL || input.competitorUrl || input.screenshotUrl)) {
        sendEvent('error',{message:'The synthetic sample is available only in offline demo mode.'});
        await pendingWrite; await writer.close(); return;
      }
      sendEvent('progress', { status: isFixture ? 'Loading synthetic sample data...' : 'Extracting landing page content...' });
      console.log('[API Analyze] Starting landing page capture');
      let scrapedLanding;
      try {
        scrapedLanding = isFixture ? demoPage : await scrapeUrl(input.landingPageUrl, analysisId);
      } catch (scrapeError: any) {
        console.error('[API Analyze] Scraper failed:', scrapeError);
        sendEvent('error', { message: 'Landing page could not be extracted. Check the permitted HTTPS hostname, availability and size limits.' });
        await pendingWrite;
        await writer.close();
        return;
      }

      // 2. Scraping Competitor (if specified)
      let scrapedCompetitor = null;
      if (input.competitorUrl) {
        sendEvent('progress', { status: 'Scraping competitor landing page...' });
        console.log('[API Analyze] Extracting competitor page');
        try {
          scrapedCompetitor = await scrapeUrl(input.competitorUrl, `${analysisId}-competitor`);
        } catch (compError) {
          console.warn('[API Analyze] Competitor scraping failed', compError);
          sendEvent('error',{message:'Competitor page could not be extracted. Remove that URL or retry.'});
          await pendingWrite; await writer.close(); return;
        }
      }

      // 3. Run fit comparison
      let finalReport: AnalysisReport | null = null;
      try {
        finalReport = await analyzeFit(
          {
            adCopy: input.adCopy,
            screenshotUrl: input.screenshotUrl,
            landingPageUrl: input.landingPageUrl,
            competitorUrl: input.competitorUrl || undefined,
            demoFixture: isFixture
          },
          scrapedLanding,
          scrapedCompetitor,
          (status, markdownChunk) => {
            sendEvent('progress', { status, chunk: markdownChunk });
          }
        );
      } catch (analysisError: any) {
        console.error('[API Analyze] Analysis core failed:', analysisError);
        sendEvent('error', { message: 'AI analysis failed. Check the configured model and API access, then retry.' });
        await pendingWrite;
        await writer.close();
        return;
      }

      if (!finalReport) {
        sendEvent('error', { message: 'Failed to generate fit report.' });
        await pendingWrite;
        await writer.close();
        return;
      }

      // 4. Save to Storage
      sendEvent('progress', { status: 'Saving results to history...' });
      const record: LocalAnalysis = {
        id: analysisId,
        ownerKey,
        adCopy: input.adCopy,
        screenshotUrl: scrapedLanding.screenshotPath, // Never label an uploaded ad as a landing-page screenshot
        landingPageUrl: input.landingPageUrl,
        competitorUrl: input.competitorUrl || undefined,
        createdAt: new Date().toISOString(),
        report: {
          score: finalReport.score,
          confidence: finalReport.confidence,
          summary: finalReport.summary,
          details: finalReport.details,
          problems: finalReport.problems,
          copywriting: finalReport.copywriting,
        },
        competitor: finalReport.competitor,
        experiments: finalReport.experiments,
        chats: []
      };

      await storage.saveAnalysis(record);

      // 5. Complete
      const { ownerKey: _privateOwner, ...publicRecord } = record;
      sendEvent('complete', { id: analysisId, report: publicRecord });
      await pendingWrite;
        await writer.close();
    } catch (err: any) {
      console.error('[API Analyze] Unexpected error:', err);
      sendEvent('error', { message: err instanceof Error && /too many requests|too large|busy/i.test(err.message) ? err.message : 'Analysis could not be completed. Check the inputs or server configuration.' });
      await pendingWrite;
        await writer.close();
    }
  })();

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store, no-transform',
      'Connection': 'keep-alive'
    }
  });
}
