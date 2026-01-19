import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import { fetchWithScraperAPI, extractText, extractCodeBlocks } from '../../services/scraper';

export const browseWeb = tool({
  name: 'browse_web',
  description: 'Fetch content from a URL to get reference information or design inspiration',
  inputSchema: z.object({
    url: z.string().describe('URL to fetch')
  }),
  callback: async (input) => {
    console.log(`[Tool:browse_web] Fetching: ${input.url}`);
    const html = await fetchWithScraperAPI(input.url);
    const content = extractText(html);
    const codeBlocks = extractCodeBlocks(html);
    console.log(`[Tool:browse_web] Extracted ${content.length} chars, ${codeBlocks.length} code blocks`);
    
    return {
      content: content.slice(0, 8000),
      code_blocks: codeBlocks,
      source_url: input.url
    };
  }
});
