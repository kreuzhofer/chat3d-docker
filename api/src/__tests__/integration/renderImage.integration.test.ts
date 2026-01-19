/**
 * Integration tests for the image rendering pipeline
 * 
 * These tests verify the full pipeline: code → STL → PNG
 * They require Puppeteer and Chromium to be available.
 * 
 * Note: These tests are skipped in CI environments without Chromium.
 * Run with: npm run test:run -- src/__tests__/integration/renderImage.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { renderStlToImages, ImageRendererError } from '../../services/imageRenderer';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Check if we can run integration tests (Chromium available)
const TEMPLATE_PATH = join(__dirname, '../../templates/stlRenderer.html');

// Check if Chromium/Chrome is available for Puppeteer
// In Docker, PUPPETEER_EXECUTABLE_PATH points to system Chromium
// Locally, Puppeteer needs its bundled Chrome (which we skip downloading)
function isChromiumAvailable(): boolean {
  // If PUPPETEER_EXECUTABLE_PATH is set, check if it exists
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    return existsSync(process.env.PUPPETEER_EXECUTABLE_PATH);
  }
  // Check Puppeteer's cache for Chrome
  const puppeteerCachePath = join(process.env.HOME || '', '.cache/puppeteer');
  if (existsSync(puppeteerCachePath)) {
    // Puppeteer cache exists, assume Chrome is available
    // This is a heuristic - actual availability depends on cache contents
    return true;
  }
  return false;
}

// Integration tests require both the template and Chromium
// These tests are designed to run in Docker where Chromium is installed
// Skip locally unless PUPPETEER_EXECUTABLE_PATH is set
const canRunIntegrationTests = existsSync(TEMPLATE_PATH) && 
  (process.env.PUPPETEER_EXECUTABLE_PATH !== undefined || process.env.CI === 'true');

/**
 * Generate a simple cube STL in ASCII format
 * This is a valid STL that can be parsed by Three.js STLLoader
 */
function generateCubeStl(): string {
  const stl = `solid cube
  facet normal 0 0 -1
    outer loop
      vertex 0 0 0
      vertex 1 0 0
      vertex 1 1 0
    endloop
  endfacet
  facet normal 0 0 -1
    outer loop
      vertex 0 0 0
      vertex 1 1 0
      vertex 0 1 0
    endloop
  endfacet
  facet normal 0 0 1
    outer loop
      vertex 0 0 1
      vertex 1 1 1
      vertex 1 0 1
    endloop
  endfacet
  facet normal 0 0 1
    outer loop
      vertex 0 0 1
      vertex 0 1 1
      vertex 1 1 1
    endloop
  endfacet
  facet normal 0 -1 0
    outer loop
      vertex 0 0 0
      vertex 1 0 1
      vertex 1 0 0
    endloop
  endfacet
  facet normal 0 -1 0
    outer loop
      vertex 0 0 0
      vertex 0 0 1
      vertex 1 0 1
    endloop
  endfacet
  facet normal 0 1 0
    outer loop
      vertex 0 1 0
      vertex 1 1 0
      vertex 1 1 1
    endloop
  endfacet
  facet normal 0 1 0
    outer loop
      vertex 0 1 0
      vertex 1 1 1
      vertex 0 1 1
    endloop
  endfacet
  facet normal -1 0 0
    outer loop
      vertex 0 0 0
      vertex 0 1 0
      vertex 0 1 1
    endloop
  endfacet
  facet normal -1 0 0
    outer loop
      vertex 0 0 0
      vertex 0 1 1
      vertex 0 0 1
    endloop
  endfacet
  facet normal 1 0 0
    outer loop
      vertex 1 0 0
      vertex 1 1 1
      vertex 1 1 0
    endloop
  endfacet
  facet normal 1 0 0
    outer loop
      vertex 1 0 0
      vertex 1 0 1
      vertex 1 1 1
    endloop
  endfacet
endsolid cube`;
  return Buffer.from(stl).toString('base64');
}

/**
 * Validate that a string is valid base64-encoded PNG data
 */
function isValidPngBase64(content: string): boolean {
  try {
    const buffer = Buffer.from(content, 'base64');
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    const pngMagic = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    return buffer.length > 8 && buffer.subarray(0, 8).equals(pngMagic);
  } catch {
    return false;
  }
}

describe.skipIf(!canRunIntegrationTests)('Image Rendering Integration Tests', () => {
  const cubeStlBase64 = generateCubeStl();

  describe('Full pipeline: STL → PNG', () => {
    it('renders a simple cube STL to 3 PNG images', async () => {
      const images = await renderStlToImages(cubeStlBase64);

      expect(images).toHaveLength(3);
      expect(images.map(img => img.angle)).toEqual(['front', 'top', 'isometric']);
    }, 60000); // 60 second timeout for Puppeteer

    it('each rendered image is a valid PNG', async () => {
      const images = await renderStlToImages(cubeStlBase64);

      for (const image of images) {
        expect(isValidPngBase64(image.content)).toBe(true);
      }
    }, 60000);

    it('rendered images have non-trivial size (not empty)', async () => {
      const images = await renderStlToImages(cubeStlBase64);

      for (const image of images) {
        // A real PNG should be at least a few KB
        const sizeInBytes = Buffer.from(image.content, 'base64').length;
        expect(sizeInBytes).toBeGreaterThan(1000); // At least 1KB
      }
    }, 60000);
  });

  describe('Custom resolution', () => {
    it('renders at custom resolution (256x256)', async () => {
      const images = await renderStlToImages(cubeStlBase64, {
        width: 256,
        height: 256
      });

      expect(images).toHaveLength(3);
      for (const image of images) {
        expect(isValidPngBase64(image.content)).toBe(true);
      }
    }, 60000);

    it('renders at larger resolution (1024x1024)', async () => {
      const images = await renderStlToImages(cubeStlBase64, {
        width: 1024,
        height: 1024
      });

      expect(images).toHaveLength(3);
      for (const image of images) {
        expect(isValidPngBase64(image.content)).toBe(true);
        // Larger resolution should produce larger files
        const sizeInBytes = Buffer.from(image.content, 'base64').length;
        expect(sizeInBytes).toBeGreaterThan(5000); // At least 5KB for 1024x1024
      }
    }, 60000);
  });

  describe('Custom angles', () => {
    it('renders only front view when specified', async () => {
      const images = await renderStlToImages(cubeStlBase64, {
        angles: ['front']
      });

      expect(images).toHaveLength(1);
      expect(images[0].angle).toBe('front');
      expect(isValidPngBase64(images[0].content)).toBe(true);
    }, 60000);

    it('renders only top and isometric views when specified', async () => {
      const images = await renderStlToImages(cubeStlBase64, {
        angles: ['top', 'isometric']
      });

      expect(images).toHaveLength(2);
      expect(images.map(img => img.angle)).toEqual(['top', 'isometric']);
    }, 60000);
  });

  describe('Error handling', () => {
    it('throws ImageRendererError for empty STL data', async () => {
      await expect(renderStlToImages('')).rejects.toThrow(ImageRendererError);
      
      try {
        await renderStlToImages('');
      } catch (error) {
        expect(error).toBeInstanceOf(ImageRendererError);
        expect((error as ImageRendererError).message).toBe('Invalid model data');
        expect((error as ImageRendererError).type).toBe('client');
      }
    });

    it('throws ImageRendererError for invalid base64', async () => {
      await expect(renderStlToImages('not-valid-base64!!!')).rejects.toThrow(ImageRendererError);
    });
  });
});
