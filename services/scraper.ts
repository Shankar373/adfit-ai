import * as cheerio from 'cheerio';
import { allowedUrl, fetchPublicHtml, validatedAddress } from './safe-url';

export interface ScrapedData {
  title: string;
  metaDescription: string;
  h1s: string[];
  h2s: string[];
  heroText: string;
  ctas: { text: string; href: string }[];
  testimonials: string[];
  faqs: { question: string; answer: string }[];
  pricing: string[];
  images: { src: string; alt: string }[];
  buttons: string[];
  navigation: string[];
  footer: string;
  trustBadges: string[];
  aboveFoldContent: string;
  socialProof: string[];
  guarantees: string[];
  riskReversal: string[];
  screenshotPath?: string;
  error?: string;
}

// Reusable Cheerio Scrape Engine - safe for Vercel Serverless
async function runCheerioScrape(url: string, warningMessage: string): Promise<ScrapedData> {
  console.log(`[Scraper] Executing Cheerio scrape for ${url}...`);
  try {
    const html = await fetchPublicHtml(url);
    const $ = cheerio.load(html);

    const title = $('title').text() || '';
    const metaDescription = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';
    
    const h1s: string[] = [];
    $('h1').each((_, el) => { h1s.push($(el).text().trim()); });
    
    const h2s: string[] = [];
    $('h2').each((_, el) => { h2s.push($(el).text().trim()); });

    const heroText = $('header, .hero, #hero').first().text().trim() || h1s[0] || '';

    const ctas: { text: string; href: string }[] = [];
    $('a[href*="signup"], a[href*="get-started"], a.btn, a.cta, button.cta').each((_, el) => {
      ctas.push({
        text: $(el).text().trim(),
        href: $(el).attr('href') || ''
      });
    });

    const buttons: string[] = [];
    $('button, input[type="submit"]').each((_, el) => { buttons.push($(el).text().trim()); });

    const navigation: string[] = [];
    $('nav a').slice(0, 10).each((_, el) => { navigation.push($(el).text().trim()); });

    const footer = $('footer').text().trim() || '';

    // Extract testimonials/reviews from body content
    const testimonials: string[] = [];
    $('.testimonial, .review, blockquote').each((_, el) => {
      testimonials.push($(el).text().trim());
    });

    const texts = (selector: string) => $(selector).map((_, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 10).map(t => t.slice(0, 600));

    return {
      title: title.trim(),
      metaDescription: metaDescription.trim(),
      h1s: h1s.filter(Boolean),
      h2s: h2s.filter(Boolean),
      heroText: heroText.trim(),
      ctas: ctas.filter(c => c.text),
      testimonials: testimonials.filter(Boolean).slice(0, 5),
      faqs: $('details').map((_, el) => ({ question: $(el).find('summary').text().trim(), answer: $(el).text().trim().slice(0, 600) })).get().filter(x => x.question).slice(0, 10),
      pricing: texts('[class*="price"], [class*="pricing"], [itemprop="price"]'),
      images: [],
      buttons: buttons.filter(Boolean).slice(0, 10),
      navigation: navigation.filter(Boolean),
      footer: footer.trim(),
      trustBadges: texts('[class*="trust"], [class*="badge"]'),
      aboveFoldContent: heroText.slice(0, 1500),
      socialProof: texts('[class*="social-proof"], [class*="testimonial"]'),
      guarantees: texts('[class*="guarantee"]'),
      riskReversal: texts('[class*="refund"], [class*="guarantee"]'),
      screenshotPath: undefined,
      error: warningMessage
    };
  } catch (cheerioError: any) {
    console.error('[Scraper] Cheerio scrape failed:', cheerioError);
    throw new Error(`Failed to scrape target landing page: ${cheerioError.message || cheerioError}`);
  }
}

export async function scrapeUrl(url: string, id: string): Promise<ScrapedData> {
  console.log(`[Scraper] Starting scrape for ${url} (ID: ${id})`);
  
  const safe = allowedUrl(url);
  await validatedAddress(safe);
  const isVercel = process.env.NODE_ENV === 'production' || !!process.env.VERCEL || process.env.ADFIT_ENABLE_LOCAL_BROWSER !== 'true';

  // On Vercel, skip Playwright entirely to prevent bundler reference errors
  if (isVercel) {
    console.log('[Scraper] Vercel detected. Bypassing browser launch and using Cheerio.');
    return runCheerioScrape(url, 'Rendered using lightweight HTML scraper because browser automation was unavailable.');
  }

  let browser: import('playwright').Browser | undefined;
  try {
    console.log('[Scraper] Attempting Playwright dynamic import...');
    // Dynamically import Playwright at runtime only (Local Dev Mode)
    const { chromium } = await import('playwright');
    
    console.log('[Scraper] Launching browser automation...');
    browser = await chromium.launch({headless:true});
    
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    });
    
    await context.route('**/*', async route => {
      try {
        const resource = allowedUrl(route.request().url());
        await validatedAddress(resource);
        await route.continue();
      } catch { await route.abort(); }
    });
    const page = await context.newPage();
    
    // Set timeout to 15s to keep it fast
    await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot of above-the-fold
    let screenshotPath: string | undefined;
    try {
      const image = await page.screenshot({ type: 'jpeg', quality: 70 });
      if (image.length <= 1024 * 1024) screenshotPath = 'data:image/jpeg;base64,' + image.toString('base64');
    } catch { console.warn('[Scraper] Screenshot capture skipped'); }

    // Evaluate and extract content
    const data = await page.evaluate(() => {
      const getMeta = (name: string) => {
        return document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content') || '';
      };

      const getTexts = (selector: string) => {
        return Array.from(document.querySelectorAll(selector))
          .map(el => el.textContent?.trim() || '')
          .filter(t => t.length > 0);
      };

      const title = document.title || '';
      const metaDescription = getMeta('description') || getMeta('og:description') || '';
      const h1s = getTexts('h1');
      const h2s = getTexts('h2');
      
      const heroEl = document.querySelector('header, .hero, [class*="hero"], [id*="hero"]');
      const heroText = heroEl?.textContent?.trim() || '';

      const ctas = Array.from(document.querySelectorAll('a[class*="cta"], a[class*="btn"], button[class*="cta"], button[class*="btn"], a[href*="signup"], a[href*="register"], a[href*="get-started"]'))
        .map(el => ({
          text: el.textContent?.trim() || '',
          href: el.getAttribute('href') || ''
        }))
        .filter(c => c.text.length > 0);

      const buttons = getTexts('button, input[type="submit"]');
      const navigation = getTexts('nav a').slice(0, 10);
      const footer = document.querySelector('footer')?.textContent?.trim() || '';

      const testimonials: string[] = [];
      document.querySelectorAll('.testimonial, .review, blockquote').forEach(el => {
        testimonials.push(el.textContent?.trim() || '');
      });

      const faqs = Array.from(document.querySelectorAll("details")).map(el => ({question: el.querySelector("summary")?.textContent?.trim() || "", answer: el.textContent?.trim().slice(0,600) || ""})).filter(x=>x.question).slice(0,10);
      const trustBadges = getTexts('[class*="trust"], [class*="badge"]').slice(0,10);
      const aboveFoldContent = heroText.slice(0,1500);
      const socialProof = getTexts('[class*="social-proof"], [class*="testimonial"]');
      const guarantees = getTexts('[class*="guarantee"]');
      const riskReversal = getTexts('[class*="refund"], [class*="guarantee"]');

      return {
        title,
        metaDescription,
        h1s,
        h2s,
        heroText,
        ctas,
        testimonials,
        faqs,
        pricing: getTexts('[class*="price"], [class*="pricing"], [itemprop="price"]').slice(0,10),
        images: [],
        buttons,
        navigation,
        footer,
        trustBadges,
        aboveFoldContent,
        socialProof: socialProof.slice(0, 5),
        guarantees: guarantees.slice(0, 3),
        riskReversal: riskReversal.slice(0, 3)
      };
    });

    return { ...data, screenshotPath };
  } catch (playwrightError: any) {
    console.warn('[Scraper] Local Playwright scrape failed, falling back to Cheerio...', playwrightError);
    await browser?.close();
    browser = undefined;
    return runCheerioScrape(url, 'Rendered using lightweight HTML scraper because browser automation was unavailable.');
  } finally {
    await browser?.close();
  }
}
