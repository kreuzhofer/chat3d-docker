import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { renderCode } from '../services/build123d';
import { renderStlToImages, ImageRendererError, ViewingAngle } from '../services/imageRenderer';

const router = Router();

router.use(authenticate);

/**
 * Request validation schema per design doc
 * - code: required, non-empty string
 * - filename: optional, defaults to 'output'
 * - width: optional, 64-2048, defaults to 512
 * - height: optional, 64-2048, defaults to 512
 */
const renderImageSchema = z.object({
  code: z.string().min(1, 'Code is required'),
  filename: z.string().default('output'),
  width: z.number().int().min(64).max(2048).default(512),
  height: z.number().int().min(64).max(2048).default(512)
});

/**
 * Response type per design doc
 */
interface RenderImageResponse {
  success: boolean;
  images?: Array<{
    angle: ViewingAngle;
    content: string; // base64 PNG
  }>;
  message?: string;
}

/**
 * POST /api/render/image - Render build123d code to PNG images from multiple angles
 * 
 * Request body:
 * - code: string (required) - build123d Python code
 * - filename: string (optional) - defaults to 'output'
 * - width: number (optional) - image width, 64-2048, defaults to 512
 * - height: number (optional) - image height, 64-2048, defaults to 512
 * 
 * Response:
 * - success: boolean
 * - images: array of { angle: 'front'|'top'|'isometric', content: string (base64 PNG) }
 * - message: string (error message if success=false)
 * 
 * HTTP Status Codes:
 * - 200: Success
 * - 400: Client error (invalid input, bad code, invalid STL)
 * - 500: Server error (Puppeteer crash, timeout)
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    // Validate input
    const { code, filename, width, height } = renderImageSchema.parse(req.body);

    // Step 1: Render code to STL using build123d service
    const renderResult = await renderCode(code, filename);

    if (!renderResult.success) {
      // Build123d error - client error (bad code)
      const response: RenderImageResponse = {
        success: false,
        message: renderResult.message || 'Failed to render code'
      };
      return res.status(400).json(response);
    }

    // Step 2: Extract STL file from render result
    const stlFile = renderResult.files.find(f => f.filename.endsWith('.stl'));
    if (!stlFile) {
      const response: RenderImageResponse = {
        success: false,
        message: 'No STL file generated'
      };
      return res.status(400).json(response);
    }

    // Step 3: Render STL to PNG images
    const images = await renderStlToImages(stlFile.content, {
      width,
      height,
      angles: ['front', 'top', 'isometric']
    });

    // Success response
    const response: RenderImageResponse = {
      success: true,
      images
    };
    return res.json(response);

  } catch (error) {
    // Handle Zod validation errors - client error
    if (error instanceof z.ZodError) {
      const response: RenderImageResponse = {
        success: false,
        message: error.issues[0]?.message || 'Invalid input'
      };
      return res.status(400).json(response);
    }

    // Handle ImageRendererError with proper HTTP status
    if (error instanceof ImageRendererError) {
      const response: RenderImageResponse = {
        success: false,
        message: error.message
      };
      // Client errors (invalid STL) -> 400, Server errors (Puppeteer crash, timeout) -> 500
      const statusCode = error.type === 'client' ? 400 : 500;
      return res.status(statusCode).json(response);
    }

    // Unknown errors - server error
    console.error('Render image error:', error);
    const response: RenderImageResponse = {
      success: false,
      message: 'Failed to render images'
    };
    return res.status(500).json(response);
  }
});

export default router;
