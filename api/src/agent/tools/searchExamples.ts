import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import { searchExamples as searchExamplesDb } from '../../services/vectorSearch';

export const searchExamples = tool({
  name: 'search_examples',
  description: 'Search user-approved build123d code examples similar to the request',
  inputSchema: z.object({
    query: z.string().describe('Description of what to search for'),
    limit: z.number().optional().default(3).describe('Max results to return')
  }),
  callback: async (input) => {
    console.log(`[Tool:search_examples] Query: "${input.query}", limit: ${input.limit}`);
    const results = await searchExamplesDb(input.query, input.limit);
    console.log(`[Tool:search_examples] Found ${results.length} examples`);
    return {
      results: results.map(r => ({
        code: r.code,
        description: r.description,
        tags: r.tags,
        score: r.score
      }))
    };
  }
});
