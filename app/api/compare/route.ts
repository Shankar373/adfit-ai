import { NextRequest } from 'next/server';
import { scrapeUrl } from '@/services/scraper';
import Groq from 'groq-sdk';
import { textModel } from '@/services/models';
import { guestOwner } from '@/lib/session';
import { checkUsage, readBoundedJson } from '@/lib/request-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ownerKey = await guestOwner();
    checkUsage(ownerKey, 'compare', 3);
    const { landingPageUrl, competitorUrl } = await readBoundedJson(req, 32_000) as Record<string, any>;

    if (!landingPageUrl || !competitorUrl) {
      return new Response(JSON.stringify({ error: 'Missing URLs' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const uuid = crypto.randomUUID();
    
    // Scrape both pages
    let landingScraped;
    let competitorScraped;

    try {
      landingScraped = await scrapeUrl(landingPageUrl, `${uuid}-main`);
      competitorScraped = await scrapeUrl(competitorUrl, `${uuid}-comp`);
    } catch (scrapeErr: any) {
      return new Response(JSON.stringify({ error: `Scraping failed: ${scrapeErr.message}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const groqApiKey = process.env.GROQ_API_KEY;

    if (!groqApiKey) {
      // Mock comparison for Demo Mode
      const mockComparison = {
        headline: 'Demo: ' + (competitorScraped.h1s.join(' | ') || 'No H1 extracted'),
        offer: 'Not assessed', pricing: 'Not assessed', trust: 'Not assessed',
        cta: competitorScraped.ctas.map(c=>c.text).join(' | ') || 'No CTA extracted',
        positioning: 'Not assessed', strengths: 'Not assessed', weaknesses: 'Not assessed',
        recommendations: 'Review extracted fields manually. No live AI inference.'
      };

      return new Response(JSON.stringify({ comparison: mockComparison }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const prompt = `
Compare these two scraped landing pages and generate a structured JSON object representing the comparative conversion audit.

YOUR PAGE:
H1: ${JSON.stringify(landingScraped.h1s)}
Hero Text: ${landingScraped.heroText}
CTAs: ${JSON.stringify(landingScraped.ctas)}
Pricing: ${JSON.stringify(landingScraped.pricing)}
Trust Badges: ${JSON.stringify(landingScraped.trustBadges)}

COMPETITOR PAGE:
H1: ${JSON.stringify(competitorScraped.h1s)}
Hero Text: ${competitorScraped.heroText}
CTAs: ${JSON.stringify(competitorScraped.ctas)}
Pricing: ${JSON.stringify(competitorScraped.pricing)}
Trust Badges: ${JSON.stringify(competitorScraped.trustBadges)}

Output ONLY a JSON block adhering to this structure:
{
  "headline": "headline comparison text",
  "offer": "offer comparison text",
  "pricing": "pricing comparison text",
  "trust": "trust comparison text",
  "cta": "cta comparison text",
  "positioning": "positioning comparison text",
  "strengths": "competitor strengths",
  "weaknesses": "competitor weaknesses",
  "recommendations": "actionable recommendations to beat them"
}
    `;

    const groq = new Groq({ apiKey: groqApiKey });
    const response = await groq.chat.completions.create({
      model: textModel(),
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }]
    });
    const jsonResponse = response.choices[0]?.message?.content || '{}';
    const comparison = JSON.parse(jsonResponse);

    return new Response(JSON.stringify({ comparison }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    console.error('[API Compare] Error:', err);
    return new Response(JSON.stringify({ error: err.message || err }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
