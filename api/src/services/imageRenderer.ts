import puppeteer, { Browser, Page } from 'puppeteer';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Viewing angles for rendering STL models
 * - front: Camera at (0, 0, distance) looking at model center
 * - top: Camera at (0, distance, 0) looking down at model center
 * - isometric: Camera at (distance, distance, distance) looking at model center
 */
export type ViewingAngle = 'front' | 'top' | 'isometric';

/**
 * Options for rendering STL to images
 */
export interface ImageRendererOptions {
  width: number;
  height: number;
  angles: ViewingAngle[];
}

/**
 * Result of rendering a single angle
 */
export interface RenderedImage {
  angle: ViewingAngle;
  content: string; // base64 PNG (without data URL prefix)
}

/**
 * Error types for categorizing errors (used by API route for HTTP status)
 */
export type ImageRendererErrorType = 'client' | 'server';

/**
 * Custom error class for image renderer errors
 */
export class ImageRendererError extends Error {
  public readonly type: ImageRendererErrorType;
  
  constructor(message: string, type: ImageRendererErrorType) {
    super(message);
    this.name = 'ImageRendererError';
    this.type = type;
  }
}

/**
 * Default options for image rendering
 */
const DEFAULT_OPTIONS: ImageRendererOptions = {
  width: 512,
  height: 512,
  angles: ['front', 'top', 'isometric']
};

/**
 * Timeout configuration per design doc
 */
export const RENDER_TIMEOUT_MS = 30000; // 30 seconds max per render
export const PUPPETEER_LAUNCH_TIMEOUT_MS = 10000; // 10 seconds to launch browser

/**
 * Path to the HTML template for Three.js rendering
 */
const TEMPLATE_PATH = join(__dirname, '..', 'templates', 'stlRenderer.html');

/**
 * Renders STL data to PNG images from multiple viewing angles
 * 
 * @param stlData - Base64-encoded STL data
 * @param options - Rendering options (width, height, angles)
 * @returns Array of rendered images with angle and base64 PNG content
 * @throws ImageRendererError with type 'client' for invalid input (HTTP 400)
 * @throws ImageRendererError with type 'server' for server errors (HTTP 500)
 */
export async function renderStlToImages(
  stlData: string,
  options: Partial<ImageRendererOptions> = {}
): Promise<RenderedImage[]> {
  // Merge with default options
  const renderOptions: ImageRendererOptions = {
    ...DEFAULT_OPTIONS,
    ...options,
    angles: options.angles || DEFAULT_OPTIONS.angles
  };

  // Validate STL data - return "Invalid model data" per design doc (HTTP 400)
  if (!stlData || stlData.trim() === '') {
    throw new ImageRendererError('Invalid model data', 'client');
  }

  // Validate base64 encoding
  try {
    const decoded = Buffer.from(stlData, 'base64');
    if (decoded.length === 0) {
      throw new ImageRendererError('Invalid model data', 'client');
    }
  } catch (error) {
    if (error instanceof ImageRendererError) {
      throw error;
    }
    throw new ImageRendererError('Invalid model data', 'client');
  }

  // Verify template exists - return "Renderer unavailable" per design doc (HTTP 500)
  if (!existsSync(TEMPLATE_PATH)) {
    console.error('Image renderer error: HTML template not found at', TEMPLATE_PATH);
    throw new ImageRendererError('Renderer unavailable', 'server');
  }

  let browser: Browser | null = null;
  let page: Page | null = null;

  try {
    // Launch Puppeteer with Docker-compatible configuration
    // Requirement 4.1: Handle Puppeteer launch failures gracefully
    // Note: WebGL requires specific flags for headless rendering in containers
    browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--enable-webgl',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--ignore-gpu-blocklist'
      ],
      timeout: PUPPETEER_LAUNCH_TIMEOUT_MS
    });

    page = await browser.newPage();

    // Set viewport to match requested dimensions
    await page.setViewport({
      width: renderOptions.width,
      height: renderOptions.height
    });

    // Load the HTML template
    const templateUrl = `file://${TEMPLATE_PATH}`;
    await page.goto(templateUrl, { waitUntil: 'networkidle0' });

    // Wait for renderer to be ready
    await page.waitForFunction('window.rendererReady === true', {
      timeout: RENDER_TIMEOUT_MS
    });

    // Render each angle
    const renderedImages: RenderedImage[] = [];

    for (const angle of renderOptions.angles) {
      // Set the STL data and render options in the page context
      await page.evaluate(`
        window.stlData = ${JSON.stringify(stlData)};
        window.renderOptions = ${JSON.stringify({
          width: renderOptions.width,
          height: renderOptions.height,
          angle
        })};
      `);

      // Requirement 4.2: 30-second render timeout with Promise.race
      const dataUrl = await Promise.race([
        page.evaluate('window.renderImage()'),
        new Promise<never>((_, reject) => 
          setTimeout(() => reject(new Error('Render timeout exceeded')), RENDER_TIMEOUT_MS)
        )
      ]) as string;

      // Extract base64 content from data URL (strip "data:image/png;base64," prefix)
      const base64Prefix = 'data:image/png;base64,';
      if (!dataUrl || !dataUrl.startsWith(base64Prefix)) {
        // Requirement 4.3: Invalid STL data returns descriptive error
        throw new ImageRendererError('Invalid model data', 'client');
      }
      const content = dataUrl.substring(base64Prefix.length);

      renderedImages.push({
        angle,
        content
      });

      // Reload page for next render to ensure clean state
      if (renderOptions.angles.indexOf(angle) < renderOptions.angles.length - 1) {
        await page.reload({ waitUntil: 'networkidle0' });
        await page.waitForFunction('window.rendererReady === true', {
          timeout: RENDER_TIMEOUT_MS
        });
      }
    }

    return renderedImages;
  } catch (error) {
    // Re-throw ImageRendererError as-is
    if (error instanceof ImageRendererError) {
      throw error;
    }
    
    // Categorize errors per design doc:
    // - "Invalid model data" for STL parsing issues (HTTP 400 - client error)
    // - "Renderer unavailable" for Puppeteer launch failures (HTTP 500 - server error)
    // - "Render timeout exceeded" for timeout errors (HTTP 500 - server error)
    if (error instanceof Error) {
      // Requirement 4.1: Puppeteer launch failures -> "Renderer unavailable" (HTTP 500)
      if (error.message.includes('Failed to launch') || 
          error.message.includes('Browser') ||
          error.message.includes('ENOENT') ||
          error.message.includes('spawn') ||
          error.message.includes('Chromium') ||
          error.message.includes('executablePath')) {
        console.error('Image renderer error: Puppeteer launch failed:', error.message);
        throw new ImageRendererError('Renderer unavailable', 'server');
      }
      
      // Requirement 4.2: Timeout errors -> "Render timeout exceeded" (HTTP 500)
      if (error.message.includes('timeout') || 
          error.message.includes('Timeout') ||
          error.message === 'Render timeout exceeded') {
        console.error('Image renderer error: Render timeout exceeded');
        throw new ImageRendererError('Render timeout exceeded', 'server');
      }
      
      // Requirement 4.3: STL parsing errors -> "Invalid model data" (HTTP 400)
      if (error.message.includes('STLLoader') || 
          error.message.includes('parse') ||
          error.message.includes('Invalid render output')) {
        throw new ImageRendererError('Invalid model data', 'client');
      }
    }
    
    // Unknown errors - log details and return server error
    console.error('Image renderer error:', error);
    throw new ImageRendererError('Renderer unavailable', 'server');
  } finally {
    // Cleanup resources
    if (page) {
      await page.close().catch(() => {});
    }
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
