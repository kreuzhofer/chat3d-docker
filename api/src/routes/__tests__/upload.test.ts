/**
 * Unit Tests for Upload Routes
 *
 * Tests for the image upload and retrieval endpoints.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.5, 5.1, 5.2, 5.3
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express, { Express, Request, Response, NextFunction } from 'express';
import request from 'supertest';

// Track whether auth should be mocked or not for each test
let mockAuthEnabled = true;

// Mock the authenticate middleware - conditionally bypass JWT validation
vi.mock('../../middleware/auth', () => ({
  authenticate: (req: Request, res: Response, next: NextFunction) => {
    if (mockAuthEnabled) {
      // Set minimal user object for authentication
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (req as any).user = {
        id: 'test-user-id',
        email: 'test@example.com',
        role: 'USER',
      };
      next();
    } else {
      // Simulate unauthenticated request
      res.status(401).json({ message: 'Unauthorized' });
    }
  },
}));

// Import after mocking
import uploadRoutes from '../upload';
import { imageStorage } from '../../services/imageStorage';

// Sample valid PNG file content (minimal valid PNG header)
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, // IHDR chunk
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // 1x1 dimensions
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, // bit depth, color type, etc.
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, // IDAT chunk
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59,
  0xe7, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, // IEND chunk
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

// Sample valid JPEG file content (minimal valid JPEG header)
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, // JPEG SOI and APP0
  0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, // DQT
  0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c,
  0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d,
  0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
  0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
  0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34,
  0x32, 0xff, 0xd9, // EOI
]);

describe('Upload Routes - Unit Tests', () => {
  let app: Express;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthEnabled = true;

    // Create Express app with the upload routes
    app = express();
    app.use(express.json());
    app.use('/api/upload', uploadRoutes);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ============================================================================
  // Authentication Tests
  // ============================================================================

  describe('Authentication', () => {
    /**
     * Test 401 without auth
     * Requirements: 2.1 (authentication required for upload)
     */
    it('returns 401 when not authenticated', async () => {
      // Disable auth mock to simulate unauthenticated request
      mockAuthEnabled = false;

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'test.png',
          contentType: 'image/png',
        });

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Unauthorized');
    });
  });

  // ============================================================================
  // POST /api/upload/image Tests
  // ============================================================================

  describe('POST /api/upload/image', () => {
    /**
     * Test 400 for no file
     * Requirements: 2.1
     */
    it('returns 400 when no file is provided', async () => {
      const response = await request(app)
        .post('/api/upload/image')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('No image file provided');
    });

    /**
     * Test 400 for invalid type
     * Requirements: 2.3
     */
    it('returns 400 for unsupported file type (GIF)', async () => {
      const gifBuffer = Buffer.from('GIF89a test content');

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', gifBuffer, {
          filename: 'test.gif',
          contentType: 'image/gif',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Unsupported file type');
    });

    it('returns 400 for unsupported file type (PDF)', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 test content');

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', pdfBuffer, {
          filename: 'test.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Unsupported file type');
    });

    it('returns 400 for unsupported file type (text/plain)', async () => {
      const textBuffer = Buffer.from('plain text content');

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', textBuffer, {
          filename: 'test.txt',
          contentType: 'text/plain',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Unsupported file type');
    });

    /**
     * Test 413 for oversized file
     * Requirements: 2.2
     */
    it('returns 413 for file exceeding size limit (10MB)', async () => {
      // Create a buffer larger than 10MB
      const oversizedBuffer = Buffer.alloc(11 * 1024 * 1024, 0);

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', oversizedBuffer, {
          filename: 'large.png',
          contentType: 'image/png',
        });

      expect(response.status).toBe(413);
      expect(response.body.error).toContain('File too large');
    });

    /**
     * Test 200 for valid upload
     * Requirements: 2.1, 2.4
     */
    it('returns 200 with image ID for valid PNG upload', async () => {
      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'test.png',
          contentType: 'image/png',
        });

      expect(response.status).toBe(200);
      expect(response.body.id).toBeDefined();
      expect(response.body.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      expect(response.body.url).toBe(`/api/upload/image/${response.body.id}`);
      expect(response.body.filename).toBe('test.png');
      expect(response.body.mimeType).toBe('image/png');
      expect(response.body.size).toBe(VALID_PNG_BUFFER.length);
    });

    it('returns 200 with image ID for valid JPEG upload', async () => {
      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_JPEG_BUFFER, {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        });

      expect(response.status).toBe(200);
      expect(response.body.id).toBeDefined();
      expect(response.body.mimeType).toBe('image/jpeg');
    });

    it('returns 200 with image ID for valid WebP upload', async () => {
      // Minimal WebP header
      const webpBuffer = Buffer.from([
        0x52, 0x49, 0x46, 0x46, // RIFF
        0x24, 0x00, 0x00, 0x00, // File size
        0x57, 0x45, 0x42, 0x50, // WEBP
        0x56, 0x50, 0x38, 0x20, // VP8
        0x18, 0x00, 0x00, 0x00, // Chunk size
        0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00,
        0x01, 0x00, 0x00, 0x34, 0x25, 0x9f, 0x00, 0x03,
        0x70, 0x00, 0xfe, 0xfb, 0x94, 0x00, 0x00,
      ]);

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', webpBuffer, {
          filename: 'test.webp',
          contentType: 'image/webp',
        });

      expect(response.status).toBe(200);
      expect(response.body.id).toBeDefined();
      expect(response.body.mimeType).toBe('image/webp');
    });

    it('stores the image in imageStorage', async () => {
      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'stored-test.png',
          contentType: 'image/png',
        });

      expect(response.status).toBe(200);

      // Verify image is stored
      const storedImage = imageStorage.get(response.body.id);
      expect(storedImage).toBeDefined();
      expect(storedImage!.filename).toBe('stored-test.png');
      expect(storedImage!.mimeType).toBe('image/png');
    });
  });

  // ============================================================================
  // GET /api/upload/image/:id Tests
  // ============================================================================

  describe('GET /api/upload/image/:id', () => {
    /**
     * Test GET returns image with correct content type
     * Requirements: 5.1
     */
    it('returns image data with correct content type for PNG', async () => {
      // First upload an image
      const uploadResponse = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'test.png',
          contentType: 'image/png',
        });

      expect(uploadResponse.status).toBe(200);
      const imageId = uploadResponse.body.id;

      // Then retrieve it
      const getResponse = await request(app).get(`/api/upload/image/${imageId}`);

      expect(getResponse.status).toBe(200);
      expect(getResponse.headers['content-type']).toBe('image/png');
      expect(getResponse.headers['content-length']).toBe(String(VALID_PNG_BUFFER.length));
    });

    it('returns image data with correct content type for JPEG', async () => {
      // First upload an image
      const uploadResponse = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_JPEG_BUFFER, {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        });

      expect(uploadResponse.status).toBe(200);
      const imageId = uploadResponse.body.id;

      // Then retrieve it
      const getResponse = await request(app).get(`/api/upload/image/${imageId}`);

      expect(getResponse.status).toBe(200);
      expect(getResponse.headers['content-type']).toBe('image/jpeg');
    });

    it('returns the actual image data', async () => {
      // First upload an image
      const uploadResponse = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'test.png',
          contentType: 'image/png',
        });

      expect(uploadResponse.status).toBe(200);
      const imageId = uploadResponse.body.id;

      // Then retrieve it
      const getResponse = await request(app).get(`/api/upload/image/${imageId}`);

      expect(getResponse.status).toBe(200);
      expect(Buffer.compare(getResponse.body, VALID_PNG_BUFFER)).toBe(0);
    });

    /**
     * Test GET returns 404 for invalid ID
     * Requirements: 5.2
     */
    it('returns 404 for non-existent image ID', async () => {
      const nonExistentId = '00000000-0000-4000-8000-000000000000';

      const response = await request(app).get(`/api/upload/image/${nonExistentId}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Image not found');
    });

    it('returns 404 for invalid UUID format', async () => {
      const invalidId = 'not-a-valid-uuid';

      const response = await request(app).get(`/api/upload/image/${invalidId}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Image not found');
    });

    /**
     * Test GET sets appropriate cache headers
     * Requirements: 5.3
     */
    it('sets appropriate cache headers', async () => {
      // First upload an image
      const uploadResponse = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'test.png',
          contentType: 'image/png',
        });

      expect(uploadResponse.status).toBe(200);
      const imageId = uploadResponse.body.id;

      // Then retrieve it
      const getResponse = await request(app).get(`/api/upload/image/${imageId}`);

      expect(getResponse.status).toBe(200);
      expect(getResponse.headers['cache-control']).toBe('private, max-age=1800');
    });

    /**
     * Test GET does not require authentication
     * Requirements: 5.1 (images need to be accessible for visual evaluation)
     */
    it('does not require authentication for image retrieval', async () => {
      // First upload an image (with auth)
      const uploadResponse = await request(app)
        .post('/api/upload/image')
        .attach('image', VALID_PNG_BUFFER, {
          filename: 'test.png',
          contentType: 'image/png',
        });

      expect(uploadResponse.status).toBe(200);
      const imageId = uploadResponse.body.id;

      // Disable auth mock
      mockAuthEnabled = false;

      // Retrieve should still work without auth
      const getResponse = await request(app).get(`/api/upload/image/${imageId}`);

      expect(getResponse.status).toBe(200);
      expect(getResponse.headers['content-type']).toBe('image/png');
    });
  });

  // ============================================================================
  // Error Handling Tests
  // ============================================================================

  describe('Error Handling', () => {
    /**
     * Test error message includes guidance for valid types
     * Requirements: 2.3
     */
    it('error message for invalid type includes guidance for valid types', async () => {
      const gifBuffer = Buffer.from('GIF89a test content');

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', gifBuffer, {
          filename: 'test.gif',
          contentType: 'image/gif',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/PNG|JPG|WebP/i);
    });

    /**
     * Test error message for oversized file includes size limit
     * Requirements: 2.2
     */
    it('error message for oversized file includes size limit', async () => {
      const oversizedBuffer = Buffer.alloc(11 * 1024 * 1024, 0);

      const response = await request(app)
        .post('/api/upload/image')
        .attach('image', oversizedBuffer, {
          filename: 'large.png',
          contentType: 'image/png',
        });

      expect(response.status).toBe(413);
      expect(response.body.error).toMatch(/10MB/i);
    });
  });
});
