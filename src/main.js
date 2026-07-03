import { armKillSwitch, disarmKillSwitch } from './utils/timeoutManager.js';
import { Actor } from 'apify';
import { CheerioCrawler, Sitemap, log } from 'crawlee';

await Actor.init();

try {
    const input = await Actor.getInput();
    const { sitemapUrl, maxUrls = 1000 } = input;

    if (!sitemapUrl) {
        throw new Error('sitemapUrl is required!');
    }

    log.info(`Fetching sitemap: ${sitemapUrl}`);
    const { urls } = await Sitemap.load(sitemapUrl);
    
    log.info(`Found ${urls.length} URLs in the sitemap. Queuing up to ${maxUrls}...`);

    let extractedCount = 0;

    const crawler = new CheerioCrawler({
        maxRequestsPerCrawl: maxUrls,
        async requestHandler({ request, $, log }) {
            const title = $('title').text();
            const description = $('meta[name="description"]').attr('content') || '';
            const keywords = $('meta[name="keywords"]').attr('content') || '';
            const canonical = $('link[rel="canonical"]').attr('href') || '';
            
            const h1s = [];
            $('h1').each((_, el) => {
                const text = $(el).text().trim();
                if (text) h1s.push(text);
            });

            const ogTags = {};
            $('meta[property^="og:"]').each((_, el) => {
                const property = $(el).attr('property');
                const content = $(el).attr('content');
                if (property && content) ogTags[property] = content;
            });

            await Actor.charge({ eventName: 'seo-extracted', count: 1 });
            await Actor.pushData({
                url: request.url,
                title,
                description,
                keywords,
                canonical,
                h1s,
                ogTags,
                scrapedAt: new Date().toISOString()
            });
            
            extractedCount++;
            log.info(`✅ Extracted SEO metadata from ${request.url}`);
        },
        async failedRequestHandler({ request, log }) {
            log.error(`Request ${request.url} failed too many times.`);
        },
    });

    await crawler.addRequests(urls);
    armKillSwitch(crawler);
    await crawler.run();
    disarmKillSwitch();

    log.info(`🎉 Successfully crawled and extracted SEO metadata from ${extractedCount} URLs!`);
} catch (error) {
    log.error('Actor failed:', error);
    throw error;
}

await Actor.exit();
