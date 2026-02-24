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
  // New fields for contextual evaluation (Requirements 4.1, 4.4)
  isRefinement?: boolean;
  intendedChanges?: string[];
  preservedAspects?: string[];
  previousImages?: string[];  // Images from previous iteration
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
 * Builds an enhanced prompt for refinement evaluations
 * Includes context about intended changes and preserved aspects
 *
 * @see Requirements 4.1, 4.4
 */
function buildRefinementPrompt(input: EvaluateVisualInput): string {
  if (!input.isRefinement) {
    return input.prompt;
  }

  let enhancedPrompt = input.prompt;

  if (input.intendedChanges && input.intendedChanges.length > 0) {
    enhancedPrompt += `\n\nINTENDED CHANGES (verify these were made):\n`;
    enhancedPrompt += input.intendedChanges.map(c => `- ${c}`).join('\n');
  }

  if (input.preservedAspects && input.preservedAspects.length > 0) {
    enhancedPrompt += `\n\nPRESERVED ASPECTS (verify these remain unchanged):\n`;
    enhancedPrompt += input.preservedAspects.map(a => `- ${a}`).join('\n');
  }

  enhancedPrompt += `\n\nThis is a REFINEMENT request. Evaluate:
1. Were the intended changes successfully made?
2. Were the preserved aspects maintained?
3. Did the refinement break anything that was working before?`;

  return enhancedPrompt;
}

/**
 * Core evaluation logic - exported for testing
 */
export async function evaluateVisualCore(input: EvaluateVisualInput): Promise<EvaluateVisualResult> {
  console.log(`[Tool:evaluate_visual] Evaluating code (${input.code.length} chars) against prompt: ${input.prompt.slice(0, 50)}...`);
  
  if (input.isRefinement) {
    console.log(`[Tool:evaluate_visual] Refinement evaluation with ${input.intendedChanges?.length || 0} intended changes`);
  }
  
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
  
  // Step 3: Build enhanced prompt for refinement evaluations
  const evaluationPrompt = buildRefinementPrompt(input);
  
  // Step 4: Collect all reference images (from URL and previous iterations)
  const allReferenceImages: string[] = [];
  if (referenceImage) {
    allReferenceImages.push(referenceImage);
  }
  if (input.previousImages && input.previousImages.length > 0) {
    console.log(`[Tool:evaluate_visual] Including ${input.previousImages.length} previous images for comparison`);
    allReferenceImages.push(...input.previousImages);
  }
  
  // Step 5: Call visual evaluation service
  try {
    const evalResult = await evaluateModel(
      evaluationPrompt,
      renderResult.images,
      allReferenceImages.length > 0 ? allReferenceImages[0] : undefined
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
async function evaluateVisualCallback(input: {
  code: string;
  prompt: string;
  referenceUrl?: string;
  isRefinement?: boolean;
  intendedChanges?: string[];
  preservedAspects?: string[];
  previousImages?: string[];
}): Promise<JSONValue> {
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
 * 
 * @see Requirements 4.1, 4.4 - Contextual evaluation for refinements
 */
export const evaluateVisual = tool({
  name: 'evaluate_visual',
  description: `Render the code to images and evaluate visually how well it matches the user's request.
Call this AFTER validate_code succeeds to see if the model looks correct.

CRITICAL ITERATION RULES:
- If score < 7 OR looksCorrect is false: You MUST modify your code and try again. DO NOT stop.
- Read the issues and suggestions carefully - they tell you exactly what to fix.
- After modifying code, call validate_code, then call evaluate_visual again.
- Only stop when: score >= 8 AND looksCorrect is true, OR you've reached 10 total iterations.
- A score of 5-6 means significant improvements are needed - keep iterating!

For refinement requests, include isRefinement=true with intendedChanges and preservedAspects.`,
  inputSchema: z.object({
    code: z.string().min(1).describe('The validated build123d code'),
    prompt: z.string().min(1).describe('The original user prompt'),
    referenceUrl: z.string().optional().describe('Optional reference URL for comparison'),
    isRefinement: z.boolean().optional().describe('Whether this is a refinement of a previous model'),
    intendedChanges: z.array(z.string()).optional().describe('List of changes that should be made'),
    preservedAspects: z.array(z.string()).optional().describe('List of aspects that should remain unchanged'),
    previousImages: z.array(z.string()).optional().describe('Base64 images from previous iteration for comparison')
  }),
  callback: evaluateVisualCallback
});
