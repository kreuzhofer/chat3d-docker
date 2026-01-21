/**
 * Image Upload Routes
 *
 * Handles image upload and retrieval for reference images used in 3D model generation.
 *
 * Requirements:
 * - 2.1: Store image and return unique identifier
 * - 2.2: Reject uploads exceeding size limit (10MB)
 * - 2.3: Reject unsupported file types
 * - 2.4: Return URL for image retrieval
 * - 2.5: Return error response on storage failure
 * - 5.1: Return image data with appropriate content type
 * - 5.2: Return 404 for invalid or expired image IDs
 * - 5.3: Serve images with appropriate caching headers
 */

import { Router, Request, Response, NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import { authenticate } from '../middleware/auth.js';
import { imageStorage } from '../services/imageStorage.js';
import {
  SUPPORTED_MIME_TYPES,
  MAX_FILE_SIZE,
  isSupportedMimeType,
  ImageUploadResponse,
} from '../types/upload.js';

const router = Router();

/**
 * Configure multer for memory storage with file validation.
 *
 * - Uses memory storage to keep files in buffer (no disk writes)
 * - Limits file size to MAX_FILE_SIZE (10MB)
 * - Filters files by MIME type (PNG, JPEG, WebP only)
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
  fileFilter: (_req, file, cb) => {
    if (isSupportedMimeType(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Please upload a PNG, JPG, or WebP image.'));
    }
  },
});

/**
 * Error handler for multer errors.
 * Converts multer-specific errors to appropriate HTTP responses.
 */
function handleMulterError(
  err: Error,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      // Requirement 2.2: Reject uploads exceeding size limit
      res.status(413).json({ error: 'File too large. Maximum size is 10MB.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }

  if (err.message.includes('Unsupported file type')) {
    // Requirement 2.3: Reject unsupported file types
    res.status(400).json({ error: err.message });
    return;
  }

  next(err);
}

/**
 * POST /api/upload/image - Upload a reference image
 *
 * Requires authentication.
 * Accepts multipart/form-data with 'image' field.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5
 *
 * @returns ImageUploadResponse on success
 * @returns 400 if no file provided or invalid file type
 * @returns 401 if not authenticated
 * @returns 413 if file exceeds size limit
 * @returns 500 on storage failure
 */
router.post(
  '/image',
  authenticate,
  upload.single('image'),
  handleMulterError,
  async (req: Request, res: Response): Promise<void> => {
    try {
      // Check if file was provided
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided' });
        return;
      }

      // Store the image
      // Requirement 2.1: Store image and return unique identifier
      const stored = imageStorage.store(req.file);

      // Requirement 2.4: Return URL for image retrieval
      const response: ImageUploadResponse = {
        id: stored.id,
        url: imageStorage.getUrl(stored.id),
        filename: stored.filename,
        mimeType: stored.mimeType,
        size: stored.size,
      };

      res.json(response);
    } catch (error) {
      // Requirement 2.5: Return error response on storage failure
      console.error('Image upload error:', error);
      res.status(500).json({ error: 'Failed to store image' });
    }
  }
);

/**
 * GET /api/upload/image/:id - Retrieve an uploaded image
 *
 * Does NOT require authentication (images need to be accessible for visual evaluation).
 *
 * Requirements: 5.1, 5.2, 5.3
 *
 * @returns Image data with appropriate content type
 * @returns 404 if image not found or expired
 */
router.get('/image/:id', async (req: Request, res: Response): Promise<void> => {
  const id = req.params.id as string;

  // Requirement 5.2: Return 404 for invalid or expired image IDs
  const image = imageStorage.get(id);

  if (!image) {
    res.status(404).json({ error: 'Image not found' });
    return;
  }

  // Requirement 5.1: Return image data with appropriate content type
  // Requirement 5.3: Serve images with appropriate caching headers
  res.setHeader('Content-Type', image.mimeType);
  res.setHeader('Content-Length', image.size);
  res.setHeader('Cache-Control', 'private, max-age=1800'); // 30 min cache

  res.send(image.data);
});

export default router;
