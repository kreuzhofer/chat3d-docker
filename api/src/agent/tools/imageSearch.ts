/**
 * Image Search Agent Tool
 *
 * Internal agent tool for searching reference images when the user hasn't
 * provided one. This helps the agent understand what the target object
 * should look like.
 *
 * Note: This tool is filtered from the user's progress stream by the EventFilter.
 *
 * @see Requirements 4.1, 4.3 (spec 008)
 */

import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import { createImageSearchService, ImageSearchResult } from '../../services/imageSearch';

// ============================================================================
// Tool Definition
// ============================================================================

/**
 * Image search tool for the Strands agent
 *
 * Allows the agent to search for reference images to understand what the
 * target object should look like. Use when no reference image is provided
 * by the user.
 *
 * @see Requirement 4.1: Agent SHALL have access to Image_Search_Tool that accepts a search query string
 * @see Requirement 4.3: Image_Search_Tool SHALL return image metadata including URL, title, and source
 */
export const imageSearch = tool({
  name: 'imageSearch',
  description:
    'Search for reference images to understand what the target object should look like. Use when no reference image is provided by the user.',
  inputSchema: z.object({
    query: z.string().describe('Search query to find relevant reference images'),
    maxResults: z
      .number()
      .int()
      .min(1)
      .max(10)
      .optional()
      .default(5)
      .describe('Maximum number of results to return (default 5)'),
  }),
  callback: async (input) => {
    console.log(`[Tool:imageSearch] Searching for: ${input.query} (max: ${input.maxResults})`);

    const searchService = createImageSearchService();
    const results = await searchService.search(input.query, input.maxResults ?? 5);

    console.log(`[Tool:imageSearch] Found ${results.length} results`);

    // Map results to output format with only required fields (url, title, source)
    // @see Requirement 4.3: Return image metadata including URL, title, and source
    const mappedResults = results.map((result: ImageSearchResult) => ({
      url: result.url,
      title: result.title,
      source: result.source,
    }));

    return {
      results: mappedResults,
      query: input.query,
    };
  },
});
