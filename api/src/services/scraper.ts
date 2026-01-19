const SCRAPERAPI_KEY = process.env.SCRAPERAPI_KEY;

export async function fetchWithScraperAPI(url: string): Promise<string> {
  if (!SCRAPERAPI_KEY) {
    throw new Error('SCRAPERAPI_KEY not configured');
  }
  
  const apiUrl = `http://api.scraperapi.com?api_key=${SCRAPERAPI_KEY}&url=${encodeURIComponent(url)}`;
  const response = await fetch(apiUrl);
  
  if (!response.ok) {
    throw new Error(`ScraperAPI request failed: ${response.status}`);
  }
  
  return response.text();
}

export function extractText(html: string): string {
  // Remove script and style tags
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  // Remove HTML tags
  text = text.replace(/<[^>]+>/g, ' ');
  // Normalize whitespace
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

export function extractCodeBlocks(html: string): string[] {
  const codeBlocks: string[] = [];
  const regex = /<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi;
  let match;
  
  while ((match = regex.exec(html)) !== null) {
    // Decode HTML entities
    let code = match[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"');
    codeBlocks.push(code.trim());
  }
  
  return codeBlocks;
}
