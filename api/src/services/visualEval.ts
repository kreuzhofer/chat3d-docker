/**
 * Visual Evaluation Service
 *
 * Uses vision-capable model to evaluate rendered 3D model images
 * against user prompts and optional reference images.
 */

import OpenAI from 'openai';
import { buildEvaluationPrompt } from '../prompts/visualEval';

const EVALUATION_TIMEOUT_MS = 60000; // 60 seconds max for vision API call

/**
 * Get the vision model to use for evaluation.
 * Uses VISION_MODEL env var if set, otherwise falls back to AGENT_MODEL, then gpt-4o.
 */
function getVisionModel(): string {
  return process.env.VISION_MODEL || process.env.AGENT_MODEL || 'gpt-4o';
}

/**
 * Lazily initialized OpenAI client to avoid errors during test imports
 */
let openaiClient: OpenAI | null = null;

function getOpenAIClient(): OpenAI {
  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });
  }
  return openaiClient;
}

/**
 * Result of a visual evaluation
 */
export interface EvaluationResult {
  score: number;           // 1-10 quality score
  issues: string[];        // List of identified problems
  suggestions: string[];   // Code-level fix suggestions
  looksCorrect: boolean;   // true if score >= 7
}

/**
 * Expected JSON structure from GPT-4o vision
 */
interface GPT4oEvaluationResponse {
  score: number;
  issues: string[];
  suggestions: string[];
}

/**
 * Creates an error result for failed evaluations
 */
function createErrorResult(errorMessage: string): EvaluationResult {
  return {
    score: 1,
    issues: [`Evaluation failed: ${errorMessage}`],
    suggestions: [],
    looksCorrect: false
  };
}

/**
 * Clamps a score to the valid 1-10 range
 */
function clampScore(score: number): number {
  if (typeof score !== 'number' || isNaN(score)) {
    return 1;
  }
  return Math.max(1, Math.min(10, Math.round(score)));
}

/**
 * Derives looksCorrect from score
 * Returns true if score >= 7
 */
function deriveLooksCorrect(score: number): boolean {
  return score >= 7;
}

/**
 * Parses a GPT-4o vision response into an EvaluationResult.
 * Handles valid JSON, malformed JSON with fallback extraction, and complete failures.
 *
 * @param content - The raw response content from GPT-4o vision
 * @returns A typed EvaluationResult
 */
export function parseEvaluationResponse(content: string): EvaluationResult {
  if (!content || typeof content !== 'string') {
    return createErrorResult('Empty response');
  }

  // Try to extract JSON from code blocks first
  let jsonStr = content;
  const jsonBlockMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonBlockMatch) {
    jsonStr = jsonBlockMatch[1].trim();
  }

  // Try direct JSON parsing
  try {
    const parsed = JSON.parse(jsonStr) as GPT4oEvaluationResponse;
    return buildResultFromParsed(parsed);
  } catch {
    // JSON parsing failed, try fallback extraction
  }

  // Fallback: try to extract structured data from text
  return extractFromText(content);
}

/**
 * Builds an EvaluationResult from a parsed GPT-4o response
 */
function buildResultFromParsed(parsed: GPT4oEvaluationResponse): EvaluationResult {
  const score = clampScore(parsed.score);
  const issues = Array.isArray(parsed.issues) 
    ? parsed.issues.filter((i): i is string => typeof i === 'string')
    : [];
  const suggestions = Array.isArray(parsed.suggestions)
    ? parsed.suggestions.filter((s): s is string => typeof s === 'string')
    : [];

  return {
    score,
    issues,
    suggestions,
    looksCorrect: deriveLooksCorrect(score)
  };
}

/**
 * Fallback text extraction when JSON parsing fails.
 * Attempts to extract score, issues, and suggestions from unstructured text.
 */
function extractFromText(content: string): EvaluationResult {
  // Try to find a score - handle both "score: 8" and "score": 8 formats
  const scoreMatch = content.match(/["']?score["']?\s*[:=]\s*(\d+)/i);
  const score = scoreMatch ? clampScore(parseInt(scoreMatch[1], 10)) : 1;

  // Try to find issues (look for bullet points or numbered lists after "issues")
  const issues: string[] = [];
  const issuesSection = content.match(/issues[:\s]*\n?([\s\S]*?)(?=suggestions|$)/i);
  if (issuesSection) {
    const issueMatches = issuesSection[1].match(/[-•*]\s*(.+)/g);
    if (issueMatches) {
      issues.push(...issueMatches.map(m => m.replace(/^[-•*]\s*/, '').trim()));
    }
  }

  // Try to find suggestions
  const suggestions: string[] = [];
  const suggestionsSection = content.match(/suggestions[:\s]*\n?([\s\S]*?)$/i);
  if (suggestionsSection) {
    const suggestionMatches = suggestionsSection[1].match(/[-•*]\s*(.+)/g);
    if (suggestionMatches) {
      suggestions.push(...suggestionMatches.map(m => m.replace(/^[-•*]\s*/, '').trim()));
    }
  }

  // If we couldn't extract anything meaningful, return error result
  if (!scoreMatch && issues.length === 0 && suggestions.length === 0) {
    return {
      score: 1,
      issues: ['Failed to parse evaluation response'],
      suggestions: [],
      looksCorrect: false
    };
  }

  return {
    score,
    issues,
    suggestions,
    looksCorrect: deriveLooksCorrect(score)
  };
}


/**
 * Vision message content types for OpenAI API
 */
interface VisionTextContent {
  type: 'text';
  text: string;
}

interface VisionImageContent {
  type: 'image_url';
  image_url: {
    url: string;
    detail?: 'low' | 'high' | 'auto';
  };
}

type VisionContent = VisionTextContent | VisionImageContent;

interface VisionMessage {
  role: 'user' | 'system';
  content: string | VisionContent[];
}

/**
 * Evaluates rendered 3D model images against the original user prompt.
 * Uses GPT-4o vision to assess how well the model matches the request.
 *
 * @param prompt - The original user request describing what they wanted
 * @param images - Array of base64-encoded PNG images of the model from different angles
 * @param referenceImage - Optional base64-encoded reference image to compare against
 * @returns EvaluationResult with score, issues, suggestions, and looksCorrect
 */
export async function evaluateModel(
  prompt: string,
  images: string[],
  referenceImage?: string
): Promise<EvaluationResult> {
  // Input validation
  if (!images || images.length === 0) {
    return {
      score: 1,
      issues: ['No images provided for evaluation'],
      suggestions: [],
      looksCorrect: false
    };
  }

  if (!prompt || typeof prompt !== 'string') {
    return {
      score: 1,
      issues: ['No prompt provided for evaluation'],
      suggestions: [],
      looksCorrect: false
    };
  }

  try {
    const client = getOpenAIClient();
    const hasReferenceImage = !!referenceImage;
    const systemPrompt = buildEvaluationPrompt(prompt, hasReferenceImage);

    // Build the vision message content
    const content: VisionContent[] = [
      { type: 'text', text: 'Please evaluate the following 3D model images:' }
    ];

    // Add model images
    for (const image of images) {
      const imageUrl = image.startsWith('data:') ? image : `data:image/png;base64,${image}`;
      content.push({
        type: 'image_url',
        image_url: { url: imageUrl, detail: 'high' }
      });
    }

    // Add reference image if provided
    if (referenceImage) {
      content.push({ type: 'text', text: 'Reference image to compare against:' });
      const refUrl = referenceImage.startsWith('data:') 
        ? referenceImage 
        : `data:image/png;base64,${referenceImage}`;
      content.push({
        type: 'image_url',
        image_url: { url: refUrl, detail: 'high' }
      });
    }

    // Create the API request with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), EVALUATION_TIMEOUT_MS);

    try {
      const response = await client.chat.completions.create({
        model: getVisionModel(),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content }
        ],
        max_completion_tokens: 1024,
        response_format: { type: 'json_object' }
      }, { signal: controller.signal });

      clearTimeout(timeoutId);

      const responseContent = response.choices[0]?.message?.content;
      if (!responseContent) {
        console.error('Visual evaluation error: Empty response from OpenAI');
        return createErrorResult('Empty response from vision model');
      }

      return parseEvaluationResponse(responseContent);
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  } catch (error) {
    // Handle specific error types
    if (error instanceof Error) {
      if (error.name === 'AbortError' || error.message.includes('aborted')) {
        console.error('Visual evaluation error: Evaluation timeout exceeded');
        return {
          score: 1,
          issues: ['Evaluation timeout exceeded'],
          suggestions: [],
          looksCorrect: false
        };
      }
      
      console.error('Visual evaluation error:', error.message);
      return createErrorResult(`API error: ${error.message}`);
    }

    console.error('Visual evaluation error: Unknown error', error);
    return createErrorResult('Unknown evaluation error');
  }
}
