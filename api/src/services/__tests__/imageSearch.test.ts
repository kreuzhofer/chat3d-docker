/**
 * Unit Tests for Image Search Service
 *
 * Tests for the ImageSearchService implementations that provide image search
 * functionality for the agent to find reference images.
 *
 * Requirements: 4.2, 4.6, 4.7 (spec 008)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ImageSearchResult,
  ImageSearchService,
  GoogleImageSearchService,
  MockImageSearchService,
  createImageSearchService,
} from '../imageSearch';

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('GoogleImageSearchService', () => {
  let service: GoogleImageSearchService;
  const testApiKey = 'test-api-key';
  const testSearchEngineId = 'test-search-engine-id';

  beforeEach(() => {
    service = new GoogleImageSearchService(testApiKey, testSearchEngineId);
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('search()', () => {
    it('returns results with required fields (url, title, source)', async () => {
      // Arrange
      const mockResponse = {
        items: [
          {
            title: 'Test Image',
            link: 'https://example.com/image.jpg',
            displayLink: 'example.com',
            image: {
              thumbnailLink: 'https://example.com/thumb.jpg',
              width: 800,
              height: 600,
            },
          },
        ],
      };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toHaveLength(1);
      expect(results[0]).toEqual({
        url: 'https://example.com/image.jpg',
        title: 'Test Image',
        source: 'example.com',
        thumbnailUrl: 'https://example.com/thumb.jpg',
        width: 800,
        height: 600,
      });
    });

    it('limits results to maxResults parameter', async () => {
      // Arrange
      const mockResponse = {
        items: Array.from({ length: 10 }, (_, i) => ({
          title: `Image ${i + 1}`,
          link: `https://example.com/image${i + 1}.jpg`,
          displayLink: 'example.com',
        })),
      };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      // Act
      const results = await service.search('test query', 3);

      // Assert
      expect(results).toHaveLength(3);
    });

    it('returns empty array for empty query', async () => {
      // Act
      const results = await service.search('', 5);

      // Assert
      expect(results).toEqual([]);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('returns empty array for whitespace-only query', async () => {
      // Act
      const results = await service.search('   ', 5);

      // Assert
      expect(results).toEqual([]);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('returns empty array when API returns error status', async () => {
      // Arrange
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      });
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toEqual([]);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('returns empty array when API returns error in response body', async () => {
      // Arrange
      const mockResponse = {
        error: {
          code: 403,
          message: 'API key invalid',
        },
      };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toEqual([]);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('returns empty array when API returns no items', async () => {
      // Arrange
      const mockResponse = { items: [] };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      // Act
      const results = await service.search('nonexistent query', 5);

      // Assert
      expect(results).toEqual([]);
    });

    it('returns empty array when API returns undefined items', async () => {
      // Arrange
      const mockResponse = {};
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toEqual([]);
    });

    it('handles network errors gracefully', async () => {
      // Arrange
      mockFetch.mockRejectedValueOnce(new Error('Network error'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toEqual([]);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('handles timeout errors gracefully', async () => {
      // Arrange
      mockFetch.mockRejectedValueOnce(new Error('Request timeout'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toEqual([]);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('constructs correct API URL with parameters', async () => {
      // Arrange
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ items: [] }),
      });

      // Act
      await service.search('wooden chair', 5);

      // Assert
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const calledUrl = mockFetch.mock.calls[0][0];
      expect(calledUrl).toContain('https://www.googleapis.com/customsearch/v1');
      expect(calledUrl).toContain(`key=${testApiKey}`);
      expect(calledUrl).toContain(`cx=${testSearchEngineId}`);
      expect(calledUrl).toContain('q=wooden+chair');
      expect(calledUrl).toContain('searchType=image');
      expect(calledUrl).toContain('num=5');
    });

    it('trims whitespace from query', async () => {
      // Arrange
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ items: [] }),
      });

      // Act
      await service.search('  test query  ', 5);

      // Assert
      const calledUrl = mockFetch.mock.calls[0][0];
      expect(calledUrl).toContain('q=test+query');
    });

    it('limits maxResults to 10 (Google API maximum)', async () => {
      // Arrange
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ items: [] }),
      });

      // Act
      await service.search('test query', 20);

      // Assert
      const calledUrl = mockFetch.mock.calls[0][0];
      expect(calledUrl).toContain('num=10');
    });

    it('ensures minimum of 1 result requested', async () => {
      // Arrange
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ items: [] }),
      });

      // Act
      await service.search('test query', 0);

      // Assert
      const calledUrl = mockFetch.mock.calls[0][0];
      expect(calledUrl).toContain('num=1');
    });

    it('handles results without optional image metadata', async () => {
      // Arrange
      const mockResponse = {
        items: [
          {
            title: 'Test Image',
            link: 'https://example.com/image.jpg',
            displayLink: 'example.com',
            // No image property
          },
        ],
      };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      // Act
      const results = await service.search('test query', 5);

      // Assert
      expect(results).toHaveLength(1);
      expect(results[0]).toEqual({
        url: 'https://example.com/image.jpg',
        title: 'Test Image',
        source: 'example.com',
        thumbnailUrl: undefined,
        width: undefined,
        height: undefined,
      });
    });
  });
});

describe('MockImageSearchService', () => {
  let service: MockImageSearchService;

  beforeEach(() => {
    service = new MockImageSearchService();
  });

  describe('search()', () => {
    it('returns results with required fields (url, title, source)', async () => {
      // Act
      const results = await service.search('wooden chair', 3);

      // Assert
      expect(results).toHaveLength(3);
      results.forEach((result) => {
        expect(result).toHaveProperty('url');
        expect(result).toHaveProperty('title');
        expect(result).toHaveProperty('source');
        expect(typeof result.url).toBe('string');
        expect(typeof result.title).toBe('string');
        expect(typeof result.source).toBe('string');
      });
    });

    it('limits results to maxResults parameter', async () => {
      // Act
      const results = await service.search('test query', 2);

      // Assert
      expect(results).toHaveLength(2);
    });

    it('returns empty array for empty query', async () => {
      // Act
      const results = await service.search('', 5);

      // Assert
      expect(results).toEqual([]);
    });

    it('returns empty array for whitespace-only query', async () => {
      // Act
      const results = await service.search('   ', 5);

      // Assert
      expect(results).toEqual([]);
    });

    it('includes query in result URLs and titles', async () => {
      // Act
      const results = await service.search('wooden chair', 3);

      // Assert
      results.forEach((result) => {
        expect(result.url).toContain('wooden%20chair');
        expect(result.title).toContain('wooden chair');
      });
    });

    it('includes optional metadata (thumbnailUrl, width, height)', async () => {
      // Act
      const results = await service.search('test', 1);

      // Assert
      expect(results[0]).toHaveProperty('thumbnailUrl');
      expect(results[0]).toHaveProperty('width');
      expect(results[0]).toHaveProperty('height');
    });

    it('limits results to maximum of 5', async () => {
      // Act
      const results = await service.search('test query', 10);

      // Assert
      expect(results).toHaveLength(5);
    });

    it('ensures minimum of 1 result for valid query', async () => {
      // Act
      const results = await service.search('test query', 0);

      // Assert
      expect(results).toHaveLength(1);
    });
  });
});

describe('createImageSearchService()', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns MockImageSearchService when API keys are not configured', async () => {
    // Arrange
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_SEARCH_ENGINE_ID;
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Re-import to get fresh module with new env
    const { createImageSearchService: createService, MockImageSearchService: MockClass } =
      await import('../imageSearch');

    // Act
    const service = createService();

    // Assert - use the class from the same import
    expect(service).toBeInstanceOf(MockClass);
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('returns MockImageSearchService when only GOOGLE_API_KEY is set', async () => {
    // Arrange
    process.env.GOOGLE_API_KEY = 'test-key';
    delete process.env.GOOGLE_SEARCH_ENGINE_ID;
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Re-import to get fresh module with new env
    const { createImageSearchService: createService, MockImageSearchService: MockClass } =
      await import('../imageSearch');

    // Act
    const service = createService();

    // Assert - use the class from the same import
    expect(service).toBeInstanceOf(MockClass);
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('returns MockImageSearchService when only GOOGLE_SEARCH_ENGINE_ID is set', async () => {
    // Arrange
    delete process.env.GOOGLE_API_KEY;
    process.env.GOOGLE_SEARCH_ENGINE_ID = 'test-engine-id';
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Re-import to get fresh module with new env
    const { createImageSearchService: createService, MockImageSearchService: MockClass } =
      await import('../imageSearch');

    // Act
    const service = createService();

    // Assert - use the class from the same import
    expect(service).toBeInstanceOf(MockClass);
    expect(consoleSpy).toHaveBeenCalled();
  });
});

describe('ImageSearchResult interface compliance', () => {
  it('GoogleImageSearchService results comply with interface', async () => {
    // Arrange
    const service = new GoogleImageSearchService('key', 'id');
    const mockResponse = {
      items: [
        {
          title: 'Test',
          link: 'https://example.com/img.jpg',
          displayLink: 'example.com',
        },
      ],
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(mockResponse),
    });

    // Act
    const results = await service.search('test', 1);

    // Assert - verify required fields exist and are strings
    const result = results[0];
    expect(typeof result.url).toBe('string');
    expect(typeof result.title).toBe('string');
    expect(typeof result.source).toBe('string');
  });

  it('MockImageSearchService results comply with interface', async () => {
    // Arrange
    const service = new MockImageSearchService();

    // Act
    const results = await service.search('test', 1);

    // Assert - verify required fields exist and are strings
    const result = results[0];
    expect(typeof result.url).toBe('string');
    expect(typeof result.title).toBe('string');
    expect(typeof result.source).toBe('string');
  });
});
