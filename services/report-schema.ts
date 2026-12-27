import { z } from 'zod';
import type { AnalysisReport } from './analyzer';

const score = z.number().finite().min(0).max(100);
const text = z.string().max(20000);
const confidence = z.enum(['High', 'Medium', 'Low']);
const reportSchema = z.object({
  score, confidence, summary: text,
  details: z.object({ headline: score, offer: score, cta: score, trust: score, socialProof: score, objectionHandling: score, aboveFold: score, pricing: score }),
  problems: z.array(z.object({
    problem: text, evidence: text, explanation: text, businessImpact: text, suggestedFix: text,
    expectedConversionLift: text, confidence, priority: confidence, impact: z.number().min(1).max(10),
    effort: z.number().min(1).max(10), riceScore: z.number().finite().nonnegative(),
    region: z.object({x: score, y: score, width: score, height: score, label: text}).optional()
  })).max(50),
  copywriting: z.object({headline:text,subheadline:text,cta:text,hero:text,benefits:text,faq:text,testimonials:text,guarantee:text,pricingCopy:text}),
  competitor: z.object({headline:text,offer:text,pricing:text,trust:text,cta:text,positioning:text,strengths:text,weaknesses:text,recommendations:text}).optional(),
  experiments: z.array(z.object({hypothesis:text,variantA:text,variantB:text,metric:text,traffic:text,duration:text})).max(30)
});
// Strict JSON output for supported Groq models. Optional coordinates are excluded;
// competitor fields appear only when a competitor was actually requested.
export function providerReportSchema(includeCompetitor: boolean) {
  // Keep the provider schema small and structural. The full local Zod schema
  // still enforces numeric ranges, text/array limits and derived scores.
  const string = z.string();
  const problem = z.object({
    problem:string, evidence:string, explanation:string, businessImpact:string, suggestedFix:string,
    expectedConversionLift:string, confidence, priority:confidence,
    impact:z.number(), effort:z.number(), riceScore:z.number()
  });
  const brief = z.object({
    score:z.number(), confidence,
    details:z.object({headline:z.number(),offer:z.number(),cta:z.number(),trust:z.number(),socialProof:z.number(),objectionHandling:z.number(),aboveFold:z.number(),pricing:z.number()}),
    problems:z.array(problem),
    copywriting:z.object({headline:string,subheadline:string,cta:string,hero:string,benefits:string,faq:string,testimonials:string,guarantee:string,pricingCopy:string}),
    experiments:z.array(z.object({hypothesis:string,variantA:string,variantB:string,metric:string,traffic:string,duration:string}))
  });
  const competitor = z.object({headline:string,offer:string,pricing:string,trust:string,cta:string,positioning:string,strengths:string,weaknesses:string,recommendations:string});
  const schema = z.toJSONSchema(includeCompetitor ? brief.extend({competitor}) : brief, {target:'draft-7'});
  const { $schema: _dialect, ...body } = schema;
  return body;
}
export function validateAnalysis(value: unknown): AnalysisReport {
  const report = reportSchema.parse(value);
  const categories = Object.values(report.details);
  report.score = Math.round(categories.reduce((total, value) => total + value, 0) / categories.length);
  // Derive the priority score consistently instead of trusting the model's arithmetic.
  for (const problem of report.problems) {
    const weight = { High: 1, Medium: 0.8, Low: 0.5 }[problem.confidence];
    problem.riceScore = Math.round(problem.impact * weight * 10 / problem.effort * 10) / 10;
    // Generated coordinates are not reliable evidence of DOM positions.
    delete problem.region;
    problem.expectedConversionLift = "Not measured; validate through an experiment.";
  }
  report.problems.sort((a,b) => b.riceScore - a.riceScore);
  return report;
}
