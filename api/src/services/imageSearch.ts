/**
 * Image Search Service
 *
 * Provides image search functionality for the agent to find reference images
 * when the user hasn't provided one. This is an internal tool that helps
 * the agent understand what the target object should look like.
 *
 * @see Requirements 4.2, 4.6, 4.7 (spec 008)
 */

// ============================================================================
// Types
// ============================================================================

/**
 * Result from an image search query
 */
export interface ImageSearchResult {
  /** Full URL to the image */
  url: string;
  /** Image title or description */
  title: string;
  /** Source website domain */
  source: string;
  /** Optional thumbnail URL for preview */
  thumbnailUrl?: string;
  /** Image width in pixels */
  width?: number;
  /** Image height in pixels */
  height?: number;
}

/**
 * Interface for image search services
 */
export interface ImageSearchService {
  /**
   * Search for images matching the query
   * @param query - Search query string
   * @param maxResults - Maximum number of results to return (default 5)
   * @returns Array of image search results
   */
  search(query: string, maxResults: number): Promise<ImageSearchResult[]>;
}

// ============================================================================
// Environment Configuration
// ============================================================================

const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;
const GOOGLE_SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID;

/** Default maximum number of results to return */
const DEFAULT_MAX_RESULTS = 5;

// ============================================================================
// Google Custom Search API Response Types
// ============================================================================

interface GoogleSearchItem {
  title: string;
  link: string;
  displayLink: string;
  image?: {
    thumbnailLink?: string;
    width?: number;
    height?: number;
  };
}

interface GoogleSearchResponse {
  items?: GoogleSearchItem[];
  error?: {
    code: number;
    message: string;
  };
}

// ============================================================================
// Google Image Search Service Implementation
// ============================================================================

/**
 * Image search service using Google Custom Search API
 *
 * Requires GOOGLE_API_KEY and GOOGLE_SEARCH_ENGINE_ID environment variables.
 * The search engine must be configured for image search.
 *
 * @see https://developers.google.com/custom-search/v1/overview
 */
export class GoogleImageSearchService implements ImageSearchService {
  private apiKey: string;
  private searchEngineId: string;

  constructor(apiKey: string, searchEngineId: string) {
    this.apiKey = apiKey;
    this.searchEngineId = searchEngineId;
  }

  /**
   * Search for images using Google Custom Search API
   *
   * @param query - Search query string
   * @param maxResults - Maximum number of results to return
   * @returns Array of image search results, empty array on error
   *
   * @see Requirement 4.2: Return relevant image URLs matching the search term
   * @see Requirement 4.6: Handle API errors gracefully by returning empty array
   * @see Requirement 4.7: Limit results to maxResults parameter
   */
  async search(query: string, maxResults: number = DEFAULT_MAX_RESULTS): Promise<ImageSearchResult[]> {
    // Validate inputs
    if (!query || query.trim().length === 0) {
      return [];
    }

    // Ensure maxResults is within valid range (Google API allows 1-10)
    const limitedResults = Math.min(Math.max(1, maxResults), 10);

    try {
      const url = new URL('https://www.googleapis.com/customsearch/v1');
      url.searchParams.set('key', this.apiKey);
      url.searchParams.set('cx', this.searchEngineId);
      url.searchParams.set('q', query.trim());
      url.searchParams.set('searchType', 'image');
      url.searchParams.set('num', String(limitedResults));

      const response = await fetch(url.toString());

      if (!response.ok) {
        console.error(`Google Image Search API error: ${response.status} ${response.statusText}`);
        return [];
      }

      const data = (await response.json()) as GoogleSearchResponse;

      if (data.error) {
        console.error(`Google Image Search API error: ${data.error.message}`);
        return [];
      }

      if (!data.items || data.items.length === 0) {
        return [];
      }

      // Map Google API response to our ImageSearchResult format
      const results: ImageSearchResult[] = data.items.map((item) => ({
        url: item.link,
        title: item.title,
        source: item.displayLink,
        thumbnailUrl: item.image?.thumbnailLink,
        width: item.image?.width,
        height: item.image?.height,
      }));

      // Ensure we don't return more than maxResults
      return results.slice(0, maxResults);
    } catch (error) {
      // Log error but return empty array to allow agent to continue
      // @see Requirement 4.6: Continue generation without reference images on failure
      console.error('Image search failed:', error);
      return [];
    }
  }
}

// ============================================================================
// Mock Image Search Service Implementation
// ============================================================================

/**
 * Mock image search service for testing and development
 *
 * Returns placeholder results when API keys are not configured.
 * This allows the agent to function without external API dependencies.
 */
export class MockImageSearchService implements ImageSearchService {
  /**
   * Return mock image search results
   *
   * @param query - Search query string
   * @param maxResults - Maximum number of results to return
   * @returns Array of mock image search results
   */
  async search(query: string, maxResults: number = DEFAULT_MAX_RESULTS): Promise<ImageSearchResult[]> {
    // Validate inputs
    if (!query || query.trim().length === 0) {
      return [];
    }

    // Generate mock results based on query
    const mockResults: ImageSearchResult[] = [];
    const resultCount = Math.min(Math.max(1, maxResults), 5);

    for (let i = 0; i < resultCount; i++) {
      mockResults.push({
        url: `https://example.com/images/${encodeURIComponent(query)}-${i + 1}.jpg`,
        title: `${query} - Image ${i + 1}`,
        source: 'example.com',
        thumbnailUrl: `https://example.com/thumbnails/${encodeURIComponent(query)}-${i + 1}.jpg`,
        width: 800,
        height: 600,
      });
    }

    return mockResults;
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create an image search service based on environment configuration
 *
 * Returns GoogleImageSearchService if API keys are configured,
 * otherwise returns MockImageSearchService for development/testing.
 *
 * @returns ImageSearchService instance
 */
export function createImageSearchService(): ImageSearchService {
  if (GOOGLE_API_KEY && GOOGLE_SEARCH_ENGINE_ID) {
    return new GoogleImageSearchService(GOOGLE_API_KEY, GOOGLE_SEARCH_ENGINE_ID);
  }

  console.warn(
    'Image search API keys not configured (GOOGLE_API_KEY, GOOGLE_SEARCH_ENGINE_ID). ' +
      'Using mock image search service.'
  );
  return new MockImageSearchService();
}
