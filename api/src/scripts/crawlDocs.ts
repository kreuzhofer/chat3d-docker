import { PrismaClient } from '@prisma/client';
import OpenAI from 'openai';
import * as cheerio from 'cheerio';

const prisma = new PrismaClient();
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SCRAPERAPI_KEY = process.env.SCRAPERAPI_KEY;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
const SEED_URL = 'https://build123d.readthedocs.io/en/latest/introduction.html';
const MAX_PAGES = 50;

const visited = new Set<string>();
const toVisit: string[] = [SEED_URL];

async function fetchPage(url: string): Promise<string> {
  const apiUrl = `http://api.scraperapi.com?api_key=${SCRAPERAPI_KEY}&url=${encodeURIComponent(url)}`;
  const response = await fetch(apiUrl);
  if (!response.ok) throw new Error(`Failed to fetch ${url}`);
  return response.text();
}

function extractLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const regex = /href="([^"]+)"/g;
  let match;
  
  while ((match = regex.exec(html)) !== null) {
    let href = match[1];
    if (href.startsWith('/')) {
      const base = new URL(baseUrl);
      href = `${base.origin}${href}`;
    } else if (!href.startsWith('http')) {
      href = new URL(href, baseUrl).href;
    }
    
    // Only crawl HTML doc pages
    if (href.includes('build123d.readthedocs.io/en/latest/') && 
        href.endsWith('.html') &&
        !href.includes('#') && 
        !href.includes('genindex') &&
        !href.includes('search.html') &&
        !visited.has(href)) {
      links.push(href);
    }
  }
  
  return links;
}

function extractContent(html: string): string {
  const $ = cheerio.load(html);
  
  // Remove nav, scripts, styles
  $('script, style, nav, footer, .wy-nav-side').remove();
  
  // Get main content area
  const main = $('[role="main"]').text() || $('article').text() || $('body').text();
  
  return main.replace(/\s+/g, ' ').trim();
}

function chunkContent(content: string, source: string, chunkSize = 1500, overlap = 200): { content: string; source: string }[] {
  const chunks: { content: string; source: string }[] = [];
  
  if (content.length <= chunkSize) {
    chunks.push({ content, source });
    return chunks;
  }
  
  let start = 0;
  while (start < content.length) {
    const end = Math.min(start + chunkSize, content.length);
    chunks.push({
      content: content.slice(start, end),
      source
    });
    start = end - overlap;
  }
  
  return chunks;
}

async function generateEmbedding(text: string): Promise<number[]> {
  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: text
  });
  return response.data[0].embedding;
}

async function crawl() {
  if (!SCRAPERAPI_KEY) {
    console.error('SCRAPERAPI_KEY not set');
    process.exit(1);
  }
  
  console.log('Starting crawl of build123d documentation...');
  let pageCount = 0;
  
  while (toVisit.length > 0 && pageCount < MAX_PAGES) {
    const url = toVisit.shift()!;
    if (visited.has(url)) continue;
    
    visited.add(url);
    pageCount++;
    
    console.log(`[${pageCount}/${MAX_PAGES}] Crawling: ${url}`);
    
    try {
      const html = await fetchPage(url);
      const links = extractLinks(html, url);
      toVisit.push(...links.filter(l => !visited.has(l)));
      
      const content = extractContent(html);
      if (content.length < 100) {
        console.log(`  Skipped (content too short: ${content.length} chars)`);
        continue;
      }
      
      const chunks = chunkContent(content, url);
      console.log(`  Extracted ${chunks.length} chunks from ${content.length} chars`);
      
      for (const chunk of chunks) {
        const embedding = await generateEmbedding(chunk.content);
        const vectorStr = `[${embedding.join(',')}]`;
        
        await prisma.$executeRaw`
          INSERT INTO "DocChunk" (content, source, embedding)
          VALUES (${chunk.content}, ${chunk.source}, ${vectorStr}::vector)
        `;
      }
      
      console.log(`  Inserted ${chunks.length} chunks`);
      
      // Rate limiting
      await new Promise(r => setTimeout(r, 1000));
      
    } catch (error) {
      console.error(`  Error: ${error}`);
    }
  }
  
  console.log(`\nCrawl complete. Visited ${pageCount} pages.`);
  await prisma.$disconnect();
}

crawl();
