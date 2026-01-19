import { describe, it, expect, vi, beforeEach, afterEach, Mock } from 'vitest';
import {
  renderStlToImages,
  ImageRendererError,
  ViewingAngle,
  RENDER_TIMEOUT_MS
} from '../imageRenderer';

// Mock puppeteer module
vi.mock('puppeteer', () => ({
  default: {
    launch: vi.fn()
  }
}));

// Mock fs.existsSync to control template existence
vi.mock('fs', () => ({
  existsSync: vi.fn(() => true)
}));

import puppeteer from 'puppeteer';
import { existsSync } from 'fs';

// Sample valid base64-encoded STL data (simple cube header)
const VALID_STL_BASE64 = Buffer.from('solid cube\nendsolid cube').toString('base64');

// Sample PNG data URL that would be returned by Three.js
const MOCK_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/**
 * Creates a mock Puppeteer page object
 */
function createMockPage() {
  return {
    setViewport: vi.fn().mockResolvedValue(undefined),
    goto: vi.fn().mockResolvedValue(undefined),
    waitForFunction: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue(MOCK_PNG_DATA_URL),
    reload: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined)
  };
}

/**
 * Creates a mock Puppeteer browser object
 */
function createMockBrowser(mockPage: ReturnType<typeof createMockPage>) {
  return {
    newPage: vi.fn().mockResolvedValue(mockPage),
    close: vi.fn().mockResolvedValue(undefined)
  };
}

describe('imageRenderer', () => {
  let mockPage: ReturnType<typeof createMockPage>;
  let mockBrowser: ReturnType<typeof createMockBrowser>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPage = createMockPage();
    mockBrowser = createMockBrowser(mockPage);
    (puppeteer.launch as Mock).mockResolvedValue(mockBrowser);
    (existsSync as Mock).mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('renderStlToImages - successful rendering', () => {
    it('returns 3 images with correct angles (front, top, isometric)', async () => {
      // Act
      const result = await renderStlToImages(VALID_STL_BASE64);

      // Assert
      expect(result).toHaveLength(3);
      expect(result.map(img => img.angle)).toEqual(['front', 'top', 'isometric']);
    });

    it('each image has valid base64 PNG content', async () => {
      // Act
      const result = await renderStlToImages(VALID_STL_BASE64);

      // Assert
      for (const image of result) {
        expect(image.content).toBeDefined();
        expect(image.content.length).toBeGreaterThan(0);
        // Verify it's valid base64 (no data URL prefix)
        expect(image.content).not.toContain('data:');
        // Should be decodable as base64
        expect(() => Buffer.from(image.content, 'base64')).not.toThrow();
      }
    });

    it('respects custom width and height options', async () => {
      // Act
      await renderStlToImages(VALID_STL_BASE64, { width: 1024, height: 768 });

      // Assert
      expect(mockPage.setViewport).toHaveBeenCalledWith({
        width: 1024,
        height: 768
      });
    });

    it('respects custom angles option', async () => {
      // Arrange
      const customAngles: ViewingAngle[] = ['front', 'top'];

      // Act
      const result = await renderStlToImages(VALID_STL_BASE64, { angles: customAngles });

      // Assert
      expect(result).toHaveLength(2);
      expect(result.map(img => img.angle)).toEqual(['front', 'top']);
    });

    it('launches Puppeteer with correct configuration', async () => {
      // Act
      await renderStlToImages(VALID_STL_BASE64);

      // Assert
      expect(puppeteer.launch).toHaveBeenCalledWith(
        expect.objectContaining({
          headless: true,
          args: expect.arrayContaining(['--no-sandbox', '--disable-setuid-sandbox'])
        })
      );
    });

    it('closes browser after successful rendering', async () => {
      // Act
      await renderStlToImages(VALID_STL_BASE64);

      // Assert
      expect(mockBrowser.close).toHaveBeenCalled();
    });
  });

  describe('renderStlToImages - error handling for invalid STL', () => {
    it('throws "Invalid model data" error with type "client" for empty STL data', async () => {
      // Act & Assert
      await expect(renderStlToImages('')).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages('');
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Invalid model data');
        expect((error as ImageRendererError).type).toBe('client');
      }
    });

    it('throws "Invalid model data" error with type "client" for whitespace-only STL data', async () => {
      // Act & Assert
      await expect(renderStlToImages('   ')).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages('   ');
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Invalid model data');
        expect((error as ImageRendererError).type).toBe('client');
      }
    });

    it('throws "Invalid model data" error with type "client" for base64 that decodes to empty buffer', async () => {
      // Arrange - base64 string that decodes to empty buffer
      // Note: Node.js Buffer.from is lenient with invalid base64 chars, so we test
      // with strings that decode to empty content (only padding or invalid chars that get stripped)
      const emptyDecodedBase64 = '===='; // Only padding, decodes to empty

      // Act & Assert
      await expect(renderStlToImages(emptyDecodedBase64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(emptyDecodedBase64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Invalid model data');
        expect((error as ImageRendererError).type).toBe('client');
      }
    });

    it('throws "Invalid model data" error when render returns invalid data URL', async () => {
      // Arrange - mock page.evaluate to return invalid data
      mockPage.evaluate.mockResolvedValue('invalid-data-url');

      // Act & Assert
      await expect(renderStlToImages(VALID_STL_BASE64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Invalid model data');
        expect((error as ImageRendererError).type).toBe('client');
      }
    });
  });

  describe('renderStlToImages - Puppeteer launch failure', () => {
    it('throws "Renderer unavailable" error with type "server" when Puppeteer fails to launch', async () => {
      // Arrange
      (puppeteer.launch as Mock).mockRejectedValue(new Error('Failed to launch browser'));

      // Act & Assert
      await expect(renderStlToImages(VALID_STL_BASE64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Renderer unavailable');
        expect((error as ImageRendererError).type).toBe('server');
      }
    });

    it('throws "Renderer unavailable" error with type "server" when Chromium executable not found', async () => {
      // Arrange
      (puppeteer.launch as Mock).mockRejectedValue(new Error('ENOENT: Chromium not found'));

      // Act & Assert
      await expect(renderStlToImages(VALID_STL_BASE64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Renderer unavailable');
        expect((error as ImageRendererError).type).toBe('server');
      }
    });

    it('throws "Renderer unavailable" error with type "server" when template file is missing', async () => {
      // Arrange
      (existsSync as Mock).mockReturnValue(false);

      // Act & Assert
      await expect(renderStlToImages(VALID_STL_BASE64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Renderer unavailable');
        expect((error as ImageRendererError).type).toBe('server');
      }
    });
  });

  describe('renderStlToImages - timeout behavior', () => {
    it('throws "Render timeout exceeded" error with type "server" when waitForFunction times out', async () => {
      // Arrange
      mockPage.waitForFunction.mockRejectedValue(new Error('Timeout exceeded'));

      // Act & Assert
      await expect(renderStlToImages(VALID_STL_BASE64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Render timeout exceeded');
        expect((error as ImageRendererError).type).toBe('server');
      }
    });

    it('throws "Render timeout exceeded" error with type "server" when page.evaluate times out', async () => {
      // Arrange - simulate timeout by making evaluate hang then reject
      mockPage.evaluate.mockImplementation(() => 
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Timeout')), 100);
        })
      );

      // Act & Assert
      await expect(renderStlToImages(VALID_STL_BASE64)).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Render timeout exceeded');
        expect((error as ImageRendererError).type).toBe('server');
      }
    });

    it('closes browser even when timeout occurs', async () => {
      // Arrange
      mockPage.waitForFunction.mockRejectedValue(new Error('Timeout exceeded'));

      // Act
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch {
        // Expected to throw
      }

      // Assert - browser should still be closed
      expect(mockBrowser.close).toHaveBeenCalled();
    });
  });

  describe('renderStlToImages - resource cleanup', () => {
    it('closes page and browser on success', async () => {
      // Act
      await renderStlToImages(VALID_STL_BASE64);

      // Assert
      expect(mockPage.close).toHaveBeenCalled();
      expect(mockBrowser.close).toHaveBeenCalled();
    });

    it('closes page and browser on error', async () => {
      // Arrange
      mockPage.evaluate.mockRejectedValue(new Error('Some error'));

      // Act
      try {
        await renderStlToImages(VALID_STL_BASE64);
      } catch {
        // Expected to throw
      }

      // Assert
      expect(mockPage.close).toHaveBeenCalled();
      expect(mockBrowser.close).toHaveBeenCalled();
    });
  });

  describe('ImageRendererError', () => {
    it('has correct name property', () => {
      const error = new ImageRendererError('Test error', 'client');
      expect(error.name).toBe('ImageRendererError');
    });

    it('has correct message property', () => {
      const error = new ImageRendererError('Test error', 'client');
      expect(error.message).toBe('Test error');
    });

    it('has correct type property for client errors', () => {
      const error = new ImageRendererError('Test error', 'client');
      expect(error.type).toBe('client');
    });

    it('has correct type property for server errors', () => {
      const error = new ImageRendererError('Test error', 'server');
      expect(error.type).toBe('server');
    });

    it('is an instance of Error', () => {
      const error = new ImageRendererError('Test error', 'client');
      expect(error).toBeInstanceOf(Error);
    });
  });
});
