import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-700">
        <div className="mx-auto max-w-5xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="text-xl font-semibold">AdFit AI</Link>
          <nav className="flex items-center gap-5 text-sm">
            <a href="#how-it-works" className="text-slate-300 hover:text-slate-100">How it works</a>
            <Link href="/dashboard" className="text-slate-300 hover:text-slate-100">Reports</Link>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
        <section className="max-w-3xl">
          <p className="text-sm text-slate-400 mb-4">Ad-to-landing page analyzer</p>
          <h1 className="text-3xl md:text-4xl font-semibold leading-tight mb-4">Does your landing page match your ad?</h1>
          <p className="text-slate-300 text-base leading-relaxed max-w-2xl">
            Compare your advertisement with its landing page. Find mismatched headlines, offers and calls to action, then get suggestions for improving the page.
          </p>
          <div className="flex flex-wrap gap-3 mt-7">
            <Link href="/analyze" className="px-5 py-3 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm">New analysis</Link>
            <Link href="/dashboard" className="px-5 py-3 rounded-md border border-slate-600 hover:bg-slate-800 text-sm font-medium">View reports</Link>
          </div>
        </section>
        <section id="how-it-works" className="border-t border-slate-700 mt-12 pt-8">
          <h2 className="text-xl font-semibold mb-5">How it works</h2>
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              ['1. Add your ad', 'Paste ad copy or upload a screenshot.'],
              ['2. Enter a page URL', 'Provide a permitted website URL. AdFit extracts available HTML content.'],
              ['3. Review the report', 'See the fit score, suggested fixes and test ideas. Save a PDF if needed.']
            ].map(([title, description]) => (
              <li key={title} className="glass-panel rounded-md p-5">
                <h3 className="font-semibold mb-2">{title}</h3>
                <p className="text-sm leading-relaxed text-slate-300">{description}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs leading-relaxed text-slate-400 mt-5">Scores and recommendations are estimates, not measured conversion results. Some page content may be unavailable to the HTML extractor.</p>
        </section>
      </div>
      <footer className="border-t border-slate-700">
        <div className="max-w-5xl mx-auto px-6 py-5 text-sm text-slate-400">AdFit AI · Full-stack project</div>
      </footer>
    </main>
  );
}
