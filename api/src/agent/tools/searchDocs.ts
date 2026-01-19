import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import { searchDocChunks } from '../../services/vectorSearch';

export const searchDocs = tool({
  name: 'search_docs',
  description: 'Search build123d documentation for primitives, operations, and usage examples',
  inputSchema: z.object({
    query: z.string().describe('What to search for in the documentation'),
    limit: z.number().optional().default(5).describe('Max results to return')
  }),
  callback: async (input) => {
    console.log(`[Tool:search_docs] Query: "${input.query}", limit: ${input.limit}`);
    const results = await searchDocChunks(input.query, input.limit);
    console.log(`[Tool:search_docs] Found ${results.length} results`);
    return {
      results: results.map(r => ({
        content: r.content,
        source: r.source,
        score: r.score
      }))
    };
  }
});
