/**
 * Search Web Tool - Tavily API Integration
 *
 * Provides web search capabilities for finding reference information
 * about real-world objects, products, or designs when no explicit URL is provided.
 *
 * @see Requirements 3.1, 3.2, 3.3
 */

import { tool } from '@strands-agents/sdk';
import { z } from 'zod';

/**
 * Result from a single Tavily search result
 */
export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;         // Snippet/description
  score: number;           // Relevance score
  imageUrls?: string[];    // Extracted image URLs
}

/**
 * Input schema for the search_web tool
 */
export interface SearchWebInput {
  query: string;
  searchDepth?: 'basic' | 'advanced';
  includeImages?: boolean;
  maxResults?: number;
}

/**
 * Output from the search_web tool
 */
export interface SearchWebOutput {
  results: TavilySearchResult[];
  images: string[];        // Aggregated image URLs
  query: string;           // The query used
}

/**
 * Raw response from Tavily API
 */
export interface TavilyAPIResponse {
  query: string;
  results: Array<{
    title: string;
    url: string;
    content: string;
    score: number;
    published_date?: string;
  }>;
  images?: Array<{
    url: string;
    description?: string;
  }>;
}

/**
 * Parses a Tavily API response into our internal format.
 * Extracts all result titles, URLs, content snippets, and image URLs.
 *
 * @param response - Raw Tavily API response
 * @returns Parsed SearchWebOutput
 *
 * @see Requirements 3.3 - Extract relevant descriptions and image URLs
 */
export function parseTavilyResponse(response: TavilyAPIResponse): SearchWebOutput {
  const results: TavilySearchResult[] = response.results.map(r => ({
    title: r.title,
    url: r.url,
    content: r.content,
    score: r.score
  }));

  // Aggregate all image URLs
  const images: string[] = response.images?.map(img => img.url) || [];

  return {
    results,
    images,
    query: response.query
  };
}

/**
 * Derives a search query from a user request.
 * Ensures the query contains significant terms from the original request.
 *
 * @param userRequest - The user's original request
 * @returns A search query string
 *
 * @see Requirements 3.2 - Formulate effective search query
 */
export function deriveSearchQuery(userRequest: string): string {
  // Remove common filler words and keep significant terms
  const fillerWords = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'must', 'shall', 'can', 'need', 'dare',
    'ought', 'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
    'from', 'as', 'into', 'through', 'during', 'before', 'after', 'above',
    'below', 'between', 'under', 'again', 'further', 'then', 'once',
    'here', 'there', 'when', 'where', 'why', 'how', 'all', 'each', 'few',
    'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only',
    'own', 'same', 'so', 'than', 'too', 'very', 'just', 'and', 'but',
    'if', 'or', 'because', 'until', 'while', 'although', 'though',
    'create', 'make', 'build', 'design', 'generate', 'model', 'please',
    'want', 'like', 'something', 'thing', 'me', 'i', 'my', 'you', 'your'
  ]);

  const words = userRequest
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !fillerWords.has(word));

  // Keep unique significant words
  const uniqueWords = [...new Set(words)];

  // Build query with significant terms, add "3D model reference" for context
  const query = uniqueWords.slice(0, 5).join(' ');
  return query ? `${query} 3D model reference` : userRequest;
}

/**
 * Calls the Tavily API to perform a web search.
 *
 * @param query - Search query
 * @param options - Search options
 * @returns Tavily API response
 *
 * @see Requirements 3.1 - Use Tavily API for web search
 */
export async function callTavilyAPI(
  query: string,
  options: {
    searchDepth?: 'basic' | 'advanced';
    includeImages?: boolean;
    maxResults?: number;
  } = {}
): Promise<TavilyAPIResponse> {
  const apiKey = process.env.TAVILY_API_KEY;

  if (!apiKey) {
    throw new Error('TAVILY_API_KEY environment variable is not set');
  }

  const {
    searchDepth = 'basic',
    includeImages = true,
    maxResults = 5
  } = options;

  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: searchDepth,
      include_images: includeImages,
      max_results: maxResults
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Tavily API error: ${response.status} - ${errorText}`);
  }

  return response.json() as Promise<TavilyAPIResponse>;
}

/**
 * search_web tool for the agent.
 *
 * Searches the web for reference information about real-world objects,
 * products, or designs. Use this when the user mentions something specific
 * but hasn't provided a reference URL.
 *
 * @see Requirements 3.1, 3.2, 3.3, 5.5
 */
export const searchWeb = tool({
  name: 'search_web',
  description: `Search the web for reference information about real-world objects, products, or designs.
Use this when the user mentions something specific (like "Tesla Cybertruck" or "Eames chair") 
but hasn't provided a reference URL. Returns descriptions and image URLs that can be used as reference.
Do NOT use this if the user already provided a specific URL - use browse_web instead.`,
  inputSchema: z.object({
    query: z.string().describe('Search query for the object/design'),
    includeImages: z.boolean().optional().describe('Whether to search for images (default: true)'),
    maxResults: z.number().optional().describe('Maximum results to return (default: 5)')
  }),
  callback: async (input) => {
    const { query, includeImages = true, maxResults = 5 } = input;

    // Log the search query (Requirement 5.5)
    console.log(`[Tool:search_web] Searching for: "${query}"`);

    try {
      const apiResponse = await callTavilyAPI(query, {
        includeImages,
        maxResults
      });

      const result = parseTavilyResponse(apiResponse);

      // Log the result count (Requirement 5.5)
      console.log(`[Tool:search_web] Found ${result.results.length} results, ${result.images.length} images`);

      return {
        results: result.results.map(r => ({
          title: r.title,
          url: r.url,
          snippet: r.content.slice(0, 500),
          relevance: r.score
        })),
        images: result.images.slice(0, 10),
        query: result.query,
        error: null as string | null
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(`[Tool:search_web] Error: ${errorMessage}`);

      // Return empty results on error, don't throw
      return {
        results: [] as Array<{ title: string; url: string; snippet: string; relevance: number }>,
        images: [] as string[],
        query,
        error: errorMessage as string | null
      };
    }
  }
});
