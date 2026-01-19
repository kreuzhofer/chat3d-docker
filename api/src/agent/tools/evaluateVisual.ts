/**
 * evaluateVisual Tool
 *
 * Agent tool that combines image rendering and visual evaluation.
 * Renders build123d code to images and evaluates how well the model
 * matches the user's request using GPT-4o vision.
 */

import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import { evaluateModel } from '../../services/visualEval';
import { renderCode } from '../../services/build123d';
import { renderStlToImages } from '../../services/imageRenderer';

/**
 * Result returned by the evaluateVisual tool
 */
export interface EvaluateVisualResult {
  success: boolean;
  score: number;
  issues: string[];
  suggestions: string[];
  looksCorrect: boolean;
  images?: string[];  // base64 PNGs for debugging
  error?: string;
}

/**
 * Input for the evaluateVisual function
 */
export interface EvaluateVisualInput {
  code: string;
  prompt: string;
  referenceUrl?: string;
}

/**
 * Creates an error result for failed evaluations
 */
function createErrorResult(errorMessage: string): EvaluateVisualResult {
  return {
    success: false,
    score: 1,
    issues: [errorMessage],
    suggestions: [],
    looksCorrect: false,
    error: errorMessage
  };
}

/**
 * Fetches a reference image from a URL
 */
export async function fetchReferenceImage(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`[Tool:evaluate_visual] Failed to fetch reference image: ${response.status}`);
      return undefined;
    }
    
    const contentType = response.headers.get('content-type');
    if (!contentType?.startsWith('image/')) {
      console.warn(`[Tool:evaluate_visual] Reference URL is not an image: ${contentType}`);
      return undefined;
    }
    
    const buffer = await response.arrayBuffer();
    return Buffer.from(buffer).toString('base64');
  } catch (error) {
    console.warn(`[Tool:evaluate_visual] Error fetching reference image:`, error);
    return undefined;
  }
}

/**
 * Renders code to images using the build123d service and image renderer
 */
export async function renderCodeToImages(code: string): Promise<{ success: boolean; images?: string[]; error?: string }> {
  try {
    // Step 1: Render code to STL using build123d service
    const renderResult = await renderCode(code, 'evaluate');
    
    if (!renderResult.success) {
      return {
        success: false,
        error: `Code render failed: ${renderResult.message || 'Unknown error'}`
      };
    }
    
    // Step 2: Extract STL file
    const stlFile = renderResult.files.find(f => f.filename.endsWith('.stl'));
    if (!stlFile) {
      return {
        success: false,
        error: 'No STL file generated from code'
      };
    }
    
    // Step 3: Render STL to PNG images
    const renderedImages = await renderStlToImages(stlFile.content, {
      width: 512,
      height: 512,
      angles: ['front', 'top', 'isometric']
    });
    
    const images = renderedImages.map(img => img.content);
    
    return {
      success: true,
      images
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown render error';
    return {
      success: false,
      error: `Render failed: ${message}`
    };
  }
}

/**
 * Core evaluation logic - exported for testing
 */
export async function evaluateVisualCore(input: EvaluateVisualInput): Promise<EvaluateVisualResult> {
  console.log(`[Tool:evaluate_visual] Evaluating code (${input.code.length} chars) against prompt: ${input.prompt.slice(0, 50)}...`);
  
  // Step 1: Render code to images
  const renderResult = await renderCodeToImages(input.code);
  
  if (!renderResult.success || !renderResult.images) {
    console.log(`[Tool:evaluate_visual] Render failed: ${renderResult.error}`);
    return createErrorResult(renderResult.error || 'Failed to render images');
  }
  
  console.log(`[Tool:evaluate_visual] Rendered ${renderResult.images.length} images`);
  
  // Step 2: Fetch reference image if URL provided
  let referenceImage: string | undefined;
  if (input.referenceUrl) {
    console.log(`[Tool:evaluate_visual] Fetching reference image from: ${input.referenceUrl}`);
    referenceImage = await fetchReferenceImage(input.referenceUrl);
    if (referenceImage) {
      console.log(`[Tool:evaluate_visual] Reference image fetched successfully`);
    }
  }
  
  // Step 3: Call visual evaluation service
  try {
    const evalResult = await evaluateModel(
      input.prompt,
      renderResult.images,
      referenceImage
    );
    
    console.log(`[Tool:evaluate_visual] Evaluation complete: score=${evalResult.score}, looksCorrect=${evalResult.looksCorrect}`);
    
    return {
      success: true,
      score: evalResult.score,
      issues: evalResult.issues,
      suggestions: evalResult.suggestions,
      looksCorrect: evalResult.looksCorrect,
      images: renderResult.images
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown evaluation error';
    console.log(`[Tool:evaluate_visual] Evaluation failed: ${message}`);
    return createErrorResult(`Evaluation failed: ${message}`);
  }
}

/**
 * JSON-compatible result type for the tool callback
 */
type JSONValue = string | number | boolean | null | JSONValue[] | { [key: string]: JSONValue };

/**
 * Callback wrapper that returns JSON-compatible result
 */
async function evaluateVisualCallback(input: { code: string; prompt: string; referenceUrl?: string }): Promise<JSONValue> {
  const result = await evaluateVisualCore(input);
  // Return as plain object for JSON serialization
  const jsonResult: { [key: string]: JSONValue } = {
    success: result.success,
    score: result.score,
    issues: result.issues,
    suggestions: result.suggestions,
    looksCorrect: result.looksCorrect
  };
  
  if (result.images) {
    jsonResult.images = result.images;
  }
  if (result.error) {
    jsonResult.error = result.error;
  }
  
  return jsonResult;
}

/**
 * evaluateVisual tool definition
 * 
 * Renders build123d code to images and evaluates how well the model
 * matches the user's request using GPT-4o vision.
 */
export const evaluateVisual = tool({
  name: 'evaluate_visual',
  description: `Render the code to images and evaluate visually how well it matches the user's request.
Call this AFTER validate_code succeeds to see if the model looks correct.
If score < 7 or issues are found, analyze the feedback and modify your code.
Stop when score >= 8 and looksCorrect is true, or after 10 total iterations.`,
  inputSchema: z.object({
    code: z.string().min(1).describe('The validated build123d code'),
    prompt: z.string().min(1).describe('The original user prompt'),
    referenceUrl: z.string().optional().describe('Optional reference URL for comparison')
  }),
  callback: evaluateVisualCallback
});
