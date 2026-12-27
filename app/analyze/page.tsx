'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  UploadCloud, 
  FileText, 
  Link2, 
  Sparkles, 
  BrainCircuit, 
  Compass, 
  Loader2, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// Simple markdown formatter helper for streamed text
function StreamedMarkdown({ text }: { text: string }) {
  if (!text) return null;

  const lines = text.split('\n');
  return (
    <div className="space-y-2 text-sm text-slate-300 leading-relaxed max-w-none">
      {lines.map((line, idx) => {
        // H1
        if (line.startsWith('# ')) {
          return <h1 key={idx} className="text-xl font-bold text-slate-100 mt-4 mb-2 font-heading">{line.substring(2)}</h1>;
        }
        // H2
        if (line.startsWith('## ')) {
          return <h2 key={idx} className="text-lg font-bold text-slate-100 mt-3 mb-1.5 font-heading">{line.substring(3)}</h2>;
        }
        // H3
        if (line.startsWith('### ')) {
          return <h3 key={idx} className="text-base font-bold text-slate-200 mt-2 mb-1.5 font-heading">{line.substring(4)}</h3>;
        }
        // Bullet
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return <li key={idx} className="ml-4 list-disc pl-1 text-slate-300">{line.substring(2)}</li>;
        }
        // Bold rephrasing
        if (line.includes('**')) {
          const parts = line.split('**');
          return (
            <p key={idx} className="text-slate-300">
              {parts.map((part, pIdx) => pIdx % 2 === 1 ? <strong key={pIdx} className="text-indigo-400 font-semibold">{part}</strong> : part)}
            </p>
          );
        }
        // Empty line
        if (!line.trim()) return <div key={idx} className="h-2" />;

        return <p key={idx} className="text-slate-300">{line}</p>;
      })}
    </div>
  );
}

export default function NewAnalysis() {
  const router = useRouter();
  const [adCopy, setAdCopy] = useState('');
  const [landingPageUrl, setLandingPageUrl] = useState('');
  const [competitorUrl, setCompetitorUrl] = useState('');
  const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
  const [screenshotName, setScreenshotName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoFixture, setDemoFixture] = useState(false);

  // Streaming Analysis States
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [currentStatus, setCurrentStatus] = useState('');
  const [phase, setPhase] = useState(0);
  const [streamedSummary, setStreamedSummary] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/history')
      .then(res => res.json())
      .then(data => {
        if (data.isDemoMode) {
          setIsDemoMode(true);
        }
      })
      .catch(err => console.error('Failed to load config', err));
  }, []);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const processFile = (file: File) => {
    if (fileLoading) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setFileError('Choose a PNG, JPG or WebP image up to 2 MB.');
      return;
    }

    setFileError(null);
    setDemoFixture(false);
    setFileLoading(true);
    setScreenshotBase64(null);
    setScreenshotName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setScreenshotBase64(event.target.result as string);
      }
      setFileLoading(false);
    };
    reader.onerror = () => { setFileLoading(false); setScreenshotName(null); setFileError('Could not read this image. Choose another file.'); };
    reader.readAsDataURL(file);
  };

  const triggerAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnalyzing || fileLoading) return;
    if (!adCopy.trim() && !screenshotBase64) {
      setErrorMessage('Paste ad copy or upload an ad screenshot before running an analysis.');
      return;
    }
    try {
      for (const url of [landingPageUrl, competitorUrl].filter(Boolean)) {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) throw new Error();
      }
    } catch {
      setErrorMessage('Enter a valid HTTPS page URL, without credentials or a custom port.');
      return;
    }

    setIsAnalyzing(true);
    setPhase(0);
    setCurrentStatus('Connecting to the landing page...');
    setStreamedSummary('');
    setErrorMessage(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adCopy: adCopy || undefined,
          screenshotUrl: screenshotBase64 || undefined,
          landingPageUrl,
          competitorUrl: competitorUrl || undefined,
          demoFixture
        })
      });

      if (!response.ok) {
        throw new Error('Analysis request failed. Please check your inputs.');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error('No readable stream available');

      let buffer = '';
      let terminal = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        
        // Save the last partial event back to buffer
        buffer = events.pop() || '';

        for (const event of events) {
          if (!event.trim()) continue;

          // Parse event name and JSON data
          const lines = event.split('\n');
          let eventType = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event: ')) {
              eventType = line.substring(7).trim();
            } else if (line.startsWith('data: ')) {
              dataStr = line.substring(6).trim();
            }
          }

          if (dataStr) {
            try {
              const data = JSON.parse(dataStr);
              if (eventType === 'progress') {
                setCurrentStatus(data.status);
                const status = String(data.status).toLowerCase();
                if (status.includes('saving results')) setPhase(2);
                else if (/comparing page|finalizing report|preparing report|vision model|preparing a labeled demo|preparing demo report/.test(status)) setPhase(previous => Math.max(previous, 1));

                if (data.chunk) {
                  setStreamedSummary(prev => prev + data.chunk);
                }
              } else if (eventType === 'complete') {
                terminal = true;
                setPhase(3);
                setCurrentStatus('Analysis complete. Opening the saved report.');
                // Redirect on success
                setTimeout(() => {
                  router.push(`/report/${data.id}`);
                }, 1000);
              } else if (eventType === 'error') {
                terminal = true;
                setErrorMessage(data.message || 'An unexpected analysis error occurred.');
                setIsAnalyzing(false);
              }
            } catch (err) {
              console.error('Failed to parse SSE JSON', err, dataStr);
            }
          }
        }
      }
      if (!terminal) {
        setErrorMessage('The analysis stream ended before a result was received. Please retry.');
        setIsAnalyzing(false);
      }
    } catch (err: any) {
      console.error('Connection failed:', err);
      setErrorMessage(err.message || 'Failed to establish connection. Check your local API variables.');
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-950 text-slate-100 flex flex-col pb-20">

      {/* Header */}
      <header className="relative z-10 w-full max-w-4xl mx-auto px-6 py-6 flex items-center gap-4">
        <Link href="/dashboard" aria-label="Back to reports" className="p-2 hover:bg-slate-900 border border-slate-700 hover:border-slate-800 rounded-lg text-slate-400 hover:text-slate-100 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100 font-heading">New Fit Analysis</h1>
          <p className="text-xs text-slate-500">Run audit between advertisement materials and landing pages</p>
        </div>
      </header>

      {/* Content body */}
      <main className="relative z-10 w-full max-w-4xl mx-auto px-6 mt-6 flex-1 flex flex-col">
        <AnimatePresence mode="wait">
          {!isAnalyzing ? (
            /* Analysis Input Form */
            <motion.form 
              key="input-form"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              onSubmit={triggerAnalyze}
              className="space-y-6 flex-1 flex flex-col justify-between"
            >
              <div className="space-y-6">
                
                {/* Error Banner */}
                {errorMessage && (
                  <div role="alert" className="p-4 bg-red-50 border border-red-900/30 rounded-lg flex items-start gap-3 text-sm text-red-400">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold">Analysis Failed</h4>
                      <p className="text-xs text-red-400/80 mt-1">{errorMessage}</p>
                    </div>
                  </div>
                )}

                {isDemoMode && (
                  <button type="button" className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white text-sm font-semibold"
                    disabled={fileLoading} onClick={() => {setAdCopy('Try our fictional productivity tool instantly.');setLandingPageUrl('https://example.com/adfit-demo');setCompetitorUrl('');setScreenshotBase64(null);setScreenshotName(null);setFileError(null);setErrorMessage(null);setDemoFixture(true);}}>
                    Load synthetic offline sample
                  </button>
                )}
                {/* AD DETAILS BLOCK */}
                <div className="glass-panel p-5 rounded-lg  space-y-4">
                  <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider font-heading flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    <span>Step 1: Advertisement Content</span>
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Copy Input */}
                    <div className="flex flex-col gap-2">
                      <label htmlFor="ad-copy" className="text-sm font-semibold text-slate-400">Ad copy (text)</label>
                      <textarea
                        id="ad-copy" maxLength={10000} aria-describedby="ad-copy-help"
                        value={adCopy}
                        onChange={(e) => setAdCopy(e.target.value)}
                        placeholder="Paste headlines, body descriptions, hooks, or core offers here..."
                        className="flex-1 min-h-[140px] bg-slate-950/40 border border-slate-800/80 rounded-lg p-3 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500/50 resize-none transition-colors"
                      />
                      <p id="ad-copy-help" className="text-xs text-slate-500">Enter ad copy or upload an image. {adCopy.length.toLocaleString()} / 10,000 characters.</p>
                    </div>

                    {/* Screenshot drag-and-drop */}
                    <div className="flex flex-col gap-2">
                      <label htmlFor="file-upload" className="text-sm font-semibold text-slate-400">Or upload an ad screenshot</label>
                      <div 
                        onDragEnter={handleDrag}
                        onDragOver={handleDrag}
                        onDragLeave={handleDrag}
                        onDrop={handleDrop}
                        className={`flex-1 min-h-[140px] border border-dashed rounded-lg flex flex-col items-center justify-center p-4 text-center transition-all ${dragActive ? 'border-indigo-500 bg-indigo-500/5' : screenshotBase64 ? 'border-emerald-500 bg-emerald-500/5' : 'border-slate-800 hover:border-slate-700 bg-slate-950/40'}`}
                      >
                        <input 
                          type="file" 
                          id="file-upload" 
                          onChange={handleFileChange} disabled={fileLoading}
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only peer" 
                        />
                        <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center gap-2 peer-focus-visible:outline-2 peer-focus-visible:outline-indigo-500 rounded-md">
                          <UploadCloud className={`w-8 h-8 ${screenshotBase64 ? 'text-emerald-400' : 'text-slate-500'}`} />
                          <div className="text-xs font-semibold text-slate-300">
                            {fileLoading ? 'Reading image…' : screenshotName ? screenshotName : 'Drag & drop image, or browse'}
                          </div>
                          <div className="text-[10px] text-slate-500">Supports PNG, JPG, WebP · max 2 MB</div>
                        </label>
                      </div>
                      {fileError && <p role="alert" className="text-xs text-red-400">{fileError}</p>}
                      {screenshotName && !fileLoading && <button type="button" className="text-sm text-indigo-600 underline self-start" onClick={() => { setScreenshotName(null); setScreenshotBase64(null); setFileError(null); const input = document.getElementById('file-upload') as HTMLInputElement; if (input) input.value = ''; }}>Remove image</button>}
                    </div>
                  </div>
                </div>

                {/* TARGET LANDING PAGE DETAILS */}
                <div className="glass-panel p-5 rounded-lg  space-y-4">
                  <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider font-heading flex items-center gap-2">
                    <Compass className="w-4 h-4" />
                    <span>Step 2: Conversion Channels</span>
                  </h3>

                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="landing-url" className="text-sm font-semibold text-slate-400 flex items-center gap-1">
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Landing Page URL</span>
                      </label>
                      <input
                        id="landing-url" type="url" maxLength={2048} aria-describedby="url-help"
                        value={landingPageUrl}
                        onChange={(e) => {setLandingPageUrl(e.target.value); setDemoFixture(false);}}
                        placeholder="https://yourproduct.com/landing-page"
                        required
                        className="w-full bg-slate-950/40 border border-slate-800/80 rounded-lg p-3 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500/50 transition-colors"
                      />
                      <p id="url-help" className="text-xs text-slate-500">Use an HTTPS website allowed by the app configuration.</p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="competitor-url" className="text-sm font-semibold text-slate-400 flex items-center gap-1">
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Competitor Landing Page URL (Optional)</span>
                      </label>
                      <input
                        id="competitor-url" type="url" maxLength={2048}
                        value={competitorUrl}
                        onChange={(e) => {setCompetitorUrl(e.target.value); setDemoFixture(false);}}
                        placeholder="https://competitor.com/landing-page"
                        className="w-full bg-slate-950/40 border border-slate-800/80 rounded-lg p-3 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500/50 transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {isDemoMode && (
                  <div className="glass-panel p-4 rounded-lg border border-amber-500/20 bg-amber-500/5 text-amber-400 text-xs flex items-center gap-2.5 shadow-md ">
                    <span className="flex h-2.5 w-2.5 relative shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                    </span>
                    <span><strong>Demo Mode Active:</strong> GROQ_API_KEY is not configured. Results are illustrative, not live AI inference. Load the synthetic sample for an offline walkthrough.</span>
                  </div>
                )}

              </div>

              {/* Submit buttons */}
              <div className="mt-8 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={!landingPageUrl || fileLoading}
                  className="w-full md:w-auto px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-900 disabled:border-slate-800 disabled:text-slate-600 border border-transparent text-white font-semibold rounded-lg transition-all cursor-pointer shadow-lg flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Run Fit Analysis</span>
                </button>
              </div>
            </motion.form>
          ) : (
            /* STREAMING PROGRESS DASHBOARD */
            <motion.div 
              key="progress-stream"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="flex-1 flex flex-col gap-6"
            >
              <section className="glass-panel p-6 md:p-8 rounded-lg" aria-live="polite">
                <div className="flex gap-4 items-center mb-6">
                  <div className="relative flex items-center justify-center w-14 h-14 shrink-0 rounded-lg border border-indigo-500/30 bg-indigo-500/10">
                    {phase === 3 ? <CheckCircle2 className="w-7 h-7 text-emerald-400" /> : <Loader2 className="w-7 h-7 text-indigo-400 animate-spin motion-reduce:animate-none" />}
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-slate-100">{currentStatus}</h3>
                    <p className="text-sm text-slate-400 mt-1">Progress follows each stage of the analysis.</p>
                  </div>
                </div>
                <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden" role="progressbar" aria-label="Analysis stages completed" aria-valuemin={0} aria-valuemax={3} aria-valuenow={phase}>
                  <motion.div
                    initial={false}
                    animate={{ width: (phase / 3 * 100) + '%' }}
                    transition={{ duration: 0.4, ease: 'easeOut' }}
                    className="h-full bg-indigo-500 rounded-full"
                  />
                </div>
                <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6">
                  {[
                    {label: 'Extract page', icon: Link2},
                    {label: 'Analyze alignment', icon: BrainCircuit},
                    {label: 'Save report', icon: FileText}
                  ].map(({label, icon: Icon}, index) => (
                    <li key={label} className={'flex items-center gap-3 rounded-md border p-3 ' + (phase === index ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-700')}>
                      <div className="w-7 shrink-0">
                        {phase > index ? <CheckCircle2 className="w-5 h-5 text-emerald-400" /> : phase === index ? <motion.div animate={{opacity:[0.5,1,0.5]}} transition={{repeat:Infinity,duration:1.8}}><Icon className="w-5 h-5 text-indigo-400" /></motion.div> : <Icon className="w-5 h-5 text-slate-500" />}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-100">{label}</p>
                        <p className="text-xs text-slate-400">{phase > index ? 'Done' : phase === index ? 'In progress' : 'Waiting'}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {/* Streaming Output Box */}
              {streamedSummary && (
                <div className="flex-1 flex flex-col min-h-[300px]">
                  <div className="px-4 py-2 border border-slate-800/80 border-b-0 rounded-t-2xl bg-slate-900/40 text-xs font-bold text-slate-400 tracking-wide flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-indigo-400" />
                      <span>ANALYSIS SUMMARY</span>
                    </div>
                    <span className="flex h-2 w-2 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                    </span>
                  </div>

                  <div className="flex-1 glass-panel border-t-0 p-6 rounded-b-2xl max-h-[45vh] overflow-y-auto ">
                    <StreamedMarkdown text={streamedSummary} />
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
