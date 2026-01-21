/**
 * Property-based tests for Image Search Result Schema
 *
 * Feature: intermediate-progress-display, Property 10: Image Search Result Schema
 *
 * **Validates: Requirements 4.3**
 *
 * Property 10: Image Search Result Schema
 * For any successful image search response, each result SHALL contain:
 * url (string), title (string), and source (string).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { MockImageSearchService, ImageSearchResult } from '../../../services/imageSearch';

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate random image search result
 * Based on the design document's test data generator specification
 */
const imageSearchResultArbitrary = fc.record({
  url: fc.webUrl(),
  title: fc.string({ minLength: 1, maxLength: 100 }),
  source: fc.string({ minLength: 1, maxLength: 50 }),
  thumbnailUrl: fc.option(fc.webUrl(), { nil: undefined }),
  width: fc.option(fc.integer({ min: 100, max: 2000 }), { nil: undefined }),
  height: fc.option(fc.integer({ min: 100, max: 2000 }), { nil: undefined }),
});

/**
 * Generate random search query
 */
const searchQueryArbitrary = fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0);

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Validates that an object conforms to the ImageSearchResult schema
 * with required fields: url, title, source (all strings)
 *
 * @param result - The result object to validate
 * @returns true if the result has all required fields with correct types
 */
function hasRequiredFields(result: unknown): result is ImageSearchResult {
  if (typeof result !== 'object' || result === null) {
    return false;
  }

  const r = result as Record<string, unknown>;

  // Check url field (must be a string)
  if (typeof r.url !== 'string') {
    return false;
  }

  // Check title field (must be a string)
  if (typeof r.title !== 'string') {
    return false;
  }

  // Check source field (must be a string)
  if (typeof r.source !== 'string') {
    return false;
  }

  return true;
}

// ============================================================================
// Property Tests
// ============================================================================

describe('Image Search Result Schema Property Tests', () => {
  describe('Property 10: Image Search Result Schema', () => {
    /**
     * Feature: intermediate-progress-display, Property 10: Image Search Result Schema
     *
     * **Validates: Requirements 4.3**
     *
     * For any successful image search response, each result SHALL contain:
     * - url (string)
     * - title (string)
     * - source (string)
     */

    let service: MockImageSearchService;

    beforeEach(() => {
      service = new MockImageSearchService();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should have url field as a string for any result from MockImageSearchService', async () => {
      await fc.assert(
        fc.asyncProperty(searchQueryArbitrary, async (query) => {
          // Act - search with the generated query
          const results = await service.search(query, 5);

          // Assert - all results must have url as a string
          expect(results.length).toBeGreaterThan(0);
          for (const result of results) {
            expect(typeof result.url).toBe('string');
            expect(result.url.length).toBeGreaterThan(0);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('should have title field as a string for any result from MockImageSearchService', async () => {
      await fc.assert(
        fc.asyncProperty(searchQueryArbitrary, async (query) => {
          // Act - search with the generated query
          const results = await service.search(query, 5);

          // Assert - all results must have title as a string
          expect(results.length).toBeGreaterThan(0);
          for (const result of results) {
            expect(typeof result.title).toBe('string');
            expect(result.title.length).toBeGreaterThan(0);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('should have source field as a string for any result from MockImageSearchService', async () => {
      await fc.assert(
        fc.asyncProperty(searchQueryArbitrary, async (query) => {
          // Act - search with the generated query
          const results = await service.search(query, 5);

          // Assert - all results must have source as a string
          expect(results.length).toBeGreaterThan(0);
          for (const result of results) {
            expect(typeof result.source).toBe('string');
            expect(result.source.length).toBeGreaterThan(0);
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Comprehensive validation test that checks all required fields together
     *
     * **Validates: Requirements 4.3**
     */
    it('should have all required fields (url, title, source) as strings for any result', async () => {
      await fc.assert(
        fc.asyncProperty(searchQueryArbitrary, async (query) => {
          // Act - search with the generated query
          const results = await service.search(query, 5);

          // Assert - all results must pass complete schema validation
          expect(results.length).toBeGreaterThan(0);
          for (const result of results) {
            expect(hasRequiredFields(result)).toBe(true);

            // Explicit type checks for clarity
            expect(typeof result.url).toBe('string');
            expect(typeof result.title).toBe('string');
            expect(typeof result.source).toBe('string');
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Test that generated arbitrary results conform to the schema
     *
     * **Validates: Requirements 4.3**
     */
    it('should validate generated arbitrary results conform to ImageSearchResult schema', () => {
      fc.assert(
        fc.property(imageSearchResultArbitrary, (result) => {
          // Assert - generated result must have all required fields
          expect(hasRequiredFields(result)).toBe(true);

          // Verify required fields are strings
          expect(typeof result.url).toBe('string');
          expect(typeof result.title).toBe('string');
          expect(typeof result.source).toBe('string');

          // Verify optional fields have correct types when present
          if (result.thumbnailUrl !== undefined) {
            expect(typeof result.thumbnailUrl).toBe('string');
          }
          if (result.width !== undefined) {
            expect(typeof result.width).toBe('number');
          }
          if (result.height !== undefined) {
            expect(typeof result.height).toBe('number');
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Test that results from MockImageSearchService with various maxResults
     * all conform to the schema
     *
     * **Validates: Requirements 4.3**
     */
    it('should have all required fields regardless of maxResults parameter', async () => {
      await fc.assert(
        fc.asyncProperty(
          searchQueryArbitrary,
          fc.integer({ min: 1, max: 5 }),
          async (query, maxResults) => {
            // Act - search with generated query and maxResults
            const results = await service.search(query, maxResults);

            // Assert - all results must have required fields
            expect(results.length).toBeGreaterThan(0);
            expect(results.length).toBeLessThanOrEqual(maxResults);

            for (const result of results) {
              expect(hasRequiredFields(result)).toBe(true);
            }
          }
        ),
        { numRuns: 5 }
      );
    });
  });

  describe('Property 11: Image Search Result Limiting', () => {
    /**
     * Feature: intermediate-progress-display, Property 11: Image Search Result Limiting
     *
     * **Validates: Requirements 4.7**
     *
     * For any image search query with maxResults=N, the returned results array
     * SHALL have length <= N.
     */

    let service: MockImageSearchService;

    beforeEach(() => {
      service = new MockImageSearchService();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    /**
     * Core property test: results.length <= maxResults for any maxResults value
     *
     * **Validates: Requirements 4.7**
     */
    it('should return results with length <= maxResults for any maxResults value (1-10)', async () => {
      await fc.assert(
        fc.asyncProperty(
          searchQueryArbitrary,
          fc.integer({ min: 1, max: 10 }),
          async (query, maxResults) => {
            // Act - search with generated query and maxResults
            const results = await service.search(query, maxResults);

            // Assert - results length must be <= maxResults
            expect(results.length).toBeLessThanOrEqual(maxResults);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * Test with edge case maxResults values
     *
     * **Validates: Requirements 4.7**
     */
    it('should respect maxResults limit for edge case values', async () => {
      await fc.assert(
        fc.asyncProperty(
          searchQueryArbitrary,
          fc.constantFrom(1, 2, 3, 5, 10),
          async (query, maxResults) => {
            // Act - search with generated query and specific maxResults values
            const results = await service.search(query, maxResults);

            // Assert - results length must be <= maxResults
            expect(results.length).toBeLessThanOrEqual(maxResults);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * Test that maxResults=1 returns at most 1 result
     *
     * **Validates: Requirements 4.7**
     */
    it('should return at most 1 result when maxResults=1', async () => {
      await fc.assert(
        fc.asyncProperty(searchQueryArbitrary, async (query) => {
          // Act - search with maxResults=1
          const results = await service.search(query, 1);

          // Assert - results length must be <= 1
          expect(results.length).toBeLessThanOrEqual(1);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Test that results are limited even when more could be available
     *
     * **Validates: Requirements 4.7**
     */
    it('should limit results even when service could return more', async () => {
      await fc.assert(
        fc.asyncProperty(
          searchQueryArbitrary,
          fc.integer({ min: 1, max: 3 }),
          async (query, maxResults) => {
            // Act - search with small maxResults (service has more available)
            const results = await service.search(query, maxResults);

            // Assert - results length must be <= maxResults
            expect(results.length).toBeLessThanOrEqual(maxResults);
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
