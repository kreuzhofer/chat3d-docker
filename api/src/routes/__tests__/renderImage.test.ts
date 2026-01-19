import { describe, it, expect, vi, beforeEach, afterEach, Mock } from 'vitest';
import express, { Express } from 'express';
import request from 'supertest';

// Mock the authenticate middleware to bypass JWT validation
vi.mock('../../middleware/auth', () => ({
  authenticate: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    // Set minimal user object for authentication (cast to any to bypass type checking in tests)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).user = { 
      id: 'test-user-id', 
      email: 'test@example.com', 
      role: 'USER',
      passwordHash: 'test-hash',
      createdAt: new Date(),
      updatedAt: new Date()
    };
    next();
  }
}));

// Mock the build123d service
vi.mock('../../services/build123d', () => ({
  renderCode: vi.fn()
}));

// Mock the imageRenderer service
vi.mock('../../services/imageRenderer', () => ({
  renderStlToImages: vi.fn(),
  ImageRendererError: class ImageRendererError extends Error {
    type: 'client' | 'server';
    constructor(message: string, type: 'client' | 'server') {
      super(message);
      this.name = 'ImageRendererError';
      this.type = type;
    }
  }
}));

import renderImageRoutes from '../renderImage';
import { renderCode } from '../../services/build123d';
import { renderStlToImages, ImageRendererError } from '../../services/imageRenderer';

// Sample valid STL content (base64)
const VALID_STL_BASE64 = Buffer.from('solid cube\nendsolid cube').toString('base64');

// Sample PNG content (base64)
const MOCK_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('POST /api/render/image', () => {
  let app: Express;

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Create Express app with the route
    app = express();
    app.use(express.json());
    app.use('/api/render/image', renderImageRoutes);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Input validation', () => {
    it('returns 400 when code is missing', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBeDefined();
    });

    it('returns 400 when code is empty string', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: '' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Code is required');
    });

    it('returns 400 when width is below minimum (64)', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'test code', width: 32 });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('returns 400 when width is above maximum (2048)', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'test code', width: 4096 });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('returns 400 when height is below minimum (64)', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'test code', height: 32 });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('returns 400 when height is above maximum (2048)', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'test code', height: 4096 });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('Successful render response format', () => {
    beforeEach(() => {
      // Mock successful build123d render
      (renderCode as Mock).mockResolvedValue({
        success: true,
        files: [
          { filename: 'output.stl', content: VALID_STL_BASE64 },
          { filename: 'output.step', content: 'step-content' }
        ],
        message: 'Success'
      });

      // Mock successful image rendering
      (renderStlToImages as Mock).mockResolvedValue([
        { angle: 'front', content: MOCK_PNG_BASE64 },
        { angle: 'top', content: MOCK_PNG_BASE64 },
        { angle: 'isometric', content: MOCK_PNG_BASE64 }
      ]);
    });

    it('returns 200 with success=true on successful render', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('returns images array with 3 angles', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.body.images).toHaveLength(3);
      expect(response.body.images.map((img: { angle: string }) => img.angle)).toEqual([
        'front', 'top', 'isometric'
      ]);
    });

    it('each image has base64 PNG content', async () => {
      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      for (const image of response.body.images) {
        expect(image.content).toBeDefined();
        expect(image.content.length).toBeGreaterThan(0);
        // Should not have data URL prefix
        expect(image.content).not.toContain('data:');
      }
    });

    it('passes custom width and height to imageRenderer', async () => {
      await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)', width: 1024, height: 768 });

      expect(renderStlToImages).toHaveBeenCalledWith(
        VALID_STL_BASE64,
        expect.objectContaining({ width: 1024, height: 768 })
      );
    });

    it('uses default width and height (512) when not specified', async () => {
      await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(renderStlToImages).toHaveBeenCalledWith(
        VALID_STL_BASE64,
        expect.objectContaining({ width: 512, height: 512 })
      );
    });
  });

  describe('Error response format', () => {
    it('returns 400 with success=false when build123d fails', async () => {
      (renderCode as Mock).mockResolvedValue({
        success: false,
        files: [],
        message: 'Syntax error: invalid Python code'
      });

      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'invalid python code' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Syntax error: invalid Python code');
    });

    it('returns 400 when no STL file is generated', async () => {
      (renderCode as Mock).mockResolvedValue({
        success: true,
        files: [{ filename: 'output.step', content: 'step-content' }],
        message: 'Success'
      });

      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('No STL file generated');
    });

    it('returns 400 for ImageRendererError with type "client"', async () => {
      (renderCode as Mock).mockResolvedValue({
        success: true,
        files: [{ filename: 'output.stl', content: VALID_STL_BASE64 }],
        message: 'Success'
      });
      (renderStlToImages as Mock).mockRejectedValue(
        new ImageRendererError('Invalid model data', 'client')
      );

      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid model data');
    });

    it('returns 500 for ImageRendererError with type "server"', async () => {
      (renderCode as Mock).mockResolvedValue({
        success: true,
        files: [{ filename: 'output.stl', content: VALID_STL_BASE64 }],
        message: 'Success'
      });
      (renderStlToImages as Mock).mockRejectedValue(
        new ImageRendererError('Renderer unavailable', 'server')
      );

      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Renderer unavailable');
    });

    it('returns 500 for ImageRendererError with "Render timeout exceeded"', async () => {
      (renderCode as Mock).mockResolvedValue({
        success: true,
        files: [{ filename: 'output.stl', content: VALID_STL_BASE64 }],
        message: 'Success'
      });
      (renderStlToImages as Mock).mockRejectedValue(
        new ImageRendererError('Render timeout exceeded', 'server')
      );

      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Render timeout exceeded');
    });

    it('returns 500 for unknown errors', async () => {
      (renderCode as Mock).mockResolvedValue({
        success: true,
        files: [{ filename: 'output.stl', content: VALID_STL_BASE64 }],
        message: 'Success'
      });
      (renderStlToImages as Mock).mockRejectedValue(new Error('Unknown error'));

      const response = await request(app)
        .post('/api/render/image')
        .send({ code: 'root_part = Box(10, 10, 10)' });

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Failed to render images');
    });
  });
});
