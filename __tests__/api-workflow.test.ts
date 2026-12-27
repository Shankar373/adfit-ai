import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const fixture = vi.hoisted(() => ({ owner:'session-A' }));
vi.mock('../lib/session', () => ({guestOwner:async()=>fixture.owner}));
vi.mock('../services/scraper', () => ({scrapeUrl:async()=>({
  title:'Synthetic landing',metaDescription:'',h1s:['Try our tool'],h2s:[],heroText:'Try our tool',ctas:[{text:'Start',href:'/start'}],
  testimonials:[],faqs:[],pricing:[],images:[],buttons:[],navigation:[],footer:'',trustBadges:[],aboveFoldContent:'Try our tool',socialProof:[],guarantees:[],riskReversal:[]
})}));
const directory = fs.mkdtempSync(path.join(os.tmpdir(),'adfit-api-tests-'));
vi.stubEnv('ADFIT_LOCAL_DB_PATH', path.join(directory,'db.json'));
vi.stubEnv('DATABASE_URL','');
vi.stubEnv('GROQ_API_KEY','');
const analyze = await import('../app/api/analyze/route');
const history = await import('../app/api/history/route');
const pdf = await import('../app/api/export/route');
const chat = await import('../app/api/chat/route');
const post = (url:string, body:unknown) => new NextRequest('http://localhost/api/'+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
let id:string;

describe('Synthetic API workflow (network and model mocked)',()=>{
  afterAll(()=>fs.rmSync(directory,{force:true,recursive:true}));
  it('returns streamed analysis, preserves private session data and persists report',async()=>{
    const response=await analyze.POST(post('analyze',{landingPageUrl:'https://example.com',adCopy:'Try it'}));
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const body=await response.text();
    const complete=body.match(/event: complete\ndata: (.+)/);
    expect(complete).not.toBeNull();
    const payload=JSON.parse(complete![1]);id=payload.id;
    expect(payload.report.ownerKey).toBeUndefined();
    expect(payload.report.report.summary).toContain('Demo mode');
    const saved=await history.GET(new NextRequest('http://localhost/api/history?id='+id));
    expect(saved.status).toBe(200);
    expect((await saved.json()).analysis.id).toBe(id);
  });
  it('provides a downloadable PDF and safe demo chat for the owner',async()=>{
    const exported=await pdf.POST(post('export',{id}));
    expect(exported.status).toBe(200);
    expect(Buffer.from(await exported.arrayBuffer()).subarray(0,4).toString()).toBe('%PDF');
    const result=await chat.POST(post('chat',{analysisId:id,chatId:'chat-a',message:'What is the CTA?'}));
    expect(result.status).toBe(200);
    expect(await result.text()).toContain('no live AI call');
  });
  it('prevents a different session from reading, exporting, duplicating or deleting the report',async()=>{
    fixture.owner='session-B';
    const get=await history.GET(new NextRequest('http://localhost/api/history?id='+id));
    expect(get.status).toBe(404);
    expect((await pdf.POST(post('export',{id}))).status).toBe(404);
    expect((await history.POST(post('history',{id,action:'duplicate'}))).status).toBe(404);
    expect((await chat.POST(post('chat',{analysisId:id,chatId:'chat-b',message:'Read it'}))).status).toBe(404);
    await history.DELETE(new NextRequest('http://localhost/api/history?id='+id,{method:'DELETE'}));
    fixture.owner='session-A';
    expect((await history.GET(new NextRequest('http://localhost/api/history?id='+id))).status).toBe(200);
  });
});
