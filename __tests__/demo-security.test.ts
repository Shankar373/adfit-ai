import { describe, it, expect } from 'vitest';
import { allowedUrl, isPublicIPv4 } from '../services/safe-url';
import { providerReportSchema, validateAnalysis } from '../services/report-schema';
import { analyzeFit } from '../services/analyzer';
import type { ScrapedData } from '../services/scraper';

describe('Demo readiness protections', () => {
  it('permits only configured HTTPS hostnames', () => {
    expect(allowedUrl('https://example.com/path','example.com').hostname).toBe('example.com');
    for (const value of ['http://example.com','https://localhost','https://example.com.evil.test','https://user@example.com','https://example.com:1234','https://127.0.0.1']) {
      expect(()=>allowedUrl(value,'example.com')).toThrow();
    }
  });
  it('rejects non-public and reserved addresses', () => {
    for (const value of ['127.0.0.1','10.0.0.1','169.254.169.254','172.16.1.2','192.168.0.1','100.64.1.1','192.0.2.1','::1']) expect(isPublicIPv4(value)).toBe(false);
    expect(isPublicIPv4('8.8.8.8')).toBe(true);
  });
  it('rejects malformed AI output', () => {
    expect(()=>validateAnalysis({score:101, confidence:'High'})).toThrow();
  });
  it('requires every strict provider schema field and excludes irrelevant competitor fields', () => {
    const base = providerReportSchema(false) as {properties:Record<string,unknown>,required:string[],additionalProperties:boolean};
    expect(base.additionalProperties).toBe(false);
    expect(base.required.sort()).toEqual(Object.keys(base.properties).sort());
    expect(base.properties.competitor).toBeUndefined();
    const withCompetitor = providerReportSchema(true) as {required:string[]};
    expect(withCompetitor.required).toContain('competitor');
  });
  it('derives one fit score from the category values and disallows unmeasured uplift claims', () => {
    const report = validateAnalysis({
      score: 99, confidence: 'Low', summary: '',
      details: {headline: 20, offer: 20, cta: 20, trust: 20, socialProof: 20, objectionHandling: 20, aboveFold: 20, pricing: 20},
      problems: [{problem:'CTA mismatch',evidence:'different copy',explanation:'review',businessImpact:'hypothesis',suggestedFix:'test',expectedConversionLift:'+10% lift',confidence:'Low',priority:'Medium',impact:4,effort:2,riceScore:1}],
      copywriting: {headline:'',subheadline:'',cta:'',hero:'',benefits:'',faq:'',testimonials:'',guarantee:'',pricingCopy:''},
      experiments: []
    });
    expect(report.score).toBe(20);
    expect(report.problems[0].expectedConversionLift).toContain('Not measured');
  });
  it('labels the demo and never invents a conversion claim', async () => {
    const data: ScrapedData = { title:'Example',metaDescription:'',h1s:['Hello'],h2s:[],heroText:'Hello',ctas:[],testimonials:[],faqs:[],pricing:[],images:[],buttons:[],navigation:[],footer:'',trustBadges:[],aboveFoldContent:'',socialProof:[],guarantees:[],riskReversal:[] };
    const previous=process.env.GROQ_API_KEY; delete process.env.GROQ_API_KEY;
    try {
      const report=await analyzeFit({ landingPageUrl:'https://example.com' },data,null,()=>{});
      expect(report.summary).toContain('no live AI inference');
      expect(report.problems).toEqual([]);
      expect(report.confidence).toBe('Low');
      expect(report.copywriting.testimonials).toBe('');
    } finally { if(previous !== undefined) process.env.GROQ_API_KEY=previous; }
  });
});
