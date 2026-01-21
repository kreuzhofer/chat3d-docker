import { Agent, ImageBlock, type ContentBlockData } from '@strands-agents/sdk';
import { OpenAIModel } from '@strands-agents/sdk/openai';
import { searchDocs, searchExamples, browseWeb, validateCode, evaluateVisual } from './tools';
import { AGENT_SYSTEM_PROMPT, buildContextPrompt } from './prompts';
import { searchDocChunks, searchExamples as searchExamplesDb } from '../services/vectorSearch';
import { IterationTracker, IterationAttempt, StopReason } from './iterationTracker';
import { StreamingEventEmitter } from '../streaming/eventEmitter';
import { createStreamingAgentInvoker, emitThinkingPhase } from './streamingWrapper';
import { imageStorage } from '../services/imageStorage';

const model = new OpenAIModel({ 
  modelId: process.env.AGENT_MODEL || 'gpt-4o'
});

export const codeGenAgent = new Agent({
  model,
  tools: [searchDocs, searchExamples, browseWeb, validateCode, evaluateVisual],
  systemPrompt: AGENT_SYSTEM_PROMPT
});

/**
 * Extracts image ID from a reference URL path
 * @param referenceUrl - URL like "/api/upload/image/{uuid}"
 * @returns The UUID or null if not a valid image URL
 */
function extractImageId(referenceUrl: string): string | null {
  const match = referenceUrl.match(/\/api\/upload\/image\/([a-f0-9-]+)$/i);
  return match ? match[1] : null;
}

/**
 * Fetches image data from storage and returns it as a data URL
 * @param referenceUrl - URL like "/api/upload/image/{uuid}"
 * @returns Data URL and format, or null if not found
 */
function fetchReferenceImage(referenceUrl: string): { dataUrl: string; format: 'png' | 'jpg' | 'jpeg' | 'webp' } | null {
  const imageId = extractImageId(referenceUrl);
  if (!imageId) {
    console.log(`[Agent] Invalid reference URL format: ${referenceUrl}`);
    return null;
  }

  const storedImage = imageStorage.get(imageId);
  if (!storedImage) {
    console.log(`[Agent] Reference image not found or expired: ${imageId}`);
    return null;
  }

  // Convert buffer to base64
  const base64 = storedImage.data.toString('base64');
  
  // Map MIME type to format
  const formatMap: Record<string, 'png' | 'jpg' | 'jpeg' | 'webp'> = {
    'image/png': 'png',
    'image/jpeg': 'jpeg',
    'image/jpg': 'jpg',
    'image/webp': 'webp'
  };
  const format = formatMap[storedImage.mimeType] || 'png';

  console.log(`[Agent] Fetched reference image: ${imageId} (${format}, ${storedImage.size} bytes)`);
  
  // Return as data URL to avoid stack overflow with large byte arrays
  const dataUrl = `data:${storedImage.mimeType};base64,${base64}`;
  return { dataUrl, format };
}

/**
 * Result of code generation with iteration support
 */
export interface GenerateResult {
  code: string;
  validated: boolean;
  error?: string;
  // New fields for iteration support
  visualScore?: number;
  totalIterations: number;
  stopReason: StopReason;
  iterationHistory: IterationAttempt[];
  finalImages?: string[];
}

/**
 * Extracts code from agent response text
 */
function extractCode(content: string): string {
  const codeBlockMatch = content.match(/```python\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  return content.trim();
}

/**
 * Extracts validation result from agent response
 */
function extractValidationResult(text: string): { success: boolean; error?: string } {
  const hasError = text.toLowerCase().includes('validation failed') || 
                   text.toLowerCase().includes('could not fix');
  return {
    success: !hasError,
    error: hasError ? 'Code validation failed' : undefined
  };
}

/**
 * Extracts visual evaluation result from agent response
 */
function extractVisualResult(text: string): { score: number; issues: string[]; suggestions: string[]; looksCorrect: boolean; images?: string[] } | undefined {
  // Look for score mentions in the text
  const scoreMatch = text.match(/score[:\s]*(\d+)/i);
  if (!scoreMatch) {
    return undefined;
  }

  const score = parseInt(scoreMatch[1], 10);
  const looksCorrect = score >= 7;

  // Extract issues if mentioned
  const issues: string[] = [];
  const issuesMatch = text.match(/issues?[:\s]*([^\n]+)/i);
  if (issuesMatch && issuesMatch[1].trim() !== 'none' && issuesMatch[1].trim() !== '[]') {
    issues.push(issuesMatch[1].trim());
  }

  // Extract suggestions if mentioned
  const suggestions: string[] = [];
  const suggestionsMatch = text.match(/suggestions?[:\s]*([^\n]+)/i);
  if (suggestionsMatch && suggestionsMatch[1].trim() !== 'none' && suggestionsMatch[1].trim() !== '[]') {
    suggestions.push(suggestionsMatch[1].trim());
  }

  return { score, issues, suggestions, looksCorrect };
}

/**
 * Generates build123d code using the AI agent with visual feedback loop
 * 
 * @param prompt - User's description of the 3D model to create
 * @param referenceUrl - Optional URL to a reference image
 * @returns GenerateResult with code, validation status, and iteration metadata
 */
export async function generateWithAgent(prompt: string, referenceUrl?: string): Promise<GenerateResult> {
  console.log(`[Agent] Starting generation for prompt: ${prompt.slice(0, 100)}...`);
  if (referenceUrl) console.log(`[Agent] Reference URL: ${referenceUrl}`);
  
  // Create iteration tracker for this generation
  const tracker = new IterationTracker();
  
  // Pre-fetch relevant context
  console.log('[Agent] Pre-fetching relevant documentation...');
  const [docResults, exampleResults] = await Promise.all([
    searchDocChunks(prompt, 5),
    searchExamplesDb(prompt, 3)
  ]);
  
  const docs = docResults.map(d => `[${d.source}]: ${d.content}`);
  const examples = exampleResults.map(e => `// ${e.description}\n${e.code}`);
  
  console.log(`[Agent] Found ${docs.length} docs, ${examples.length} examples`);
  
  const contextPrompt = buildContextPrompt(docs, examples);
  
  // Build the message content - either text only or text + image
  let messageInput: string | ContentBlockData[];
  
  if (referenceUrl) {
    // Try to fetch the reference image from storage
    const imageData = fetchReferenceImage(referenceUrl);
    
    if (imageData) {
      // Create a multimodal message with text and image
      const textContent = `${prompt}\n\nI've attached a reference image that shows what I want to create. Please analyze this image and generate build123d code that creates a similar 3D model.${contextPrompt}`;
      
      // Use URL source with data URL to avoid stack overflow with large byte arrays
      messageInput = [
        { text: textContent },
        { 
          image: {
            format: imageData.format,
            source: { url: imageData.dataUrl }
          }
        }
      ];
      console.log('[Agent] Sending multimodal message with reference image');
    } else {
      // Fallback to text-only if image couldn't be fetched
      messageInput = `${prompt}\n\nNote: A reference image was provided but could not be loaded.${contextPrompt}`;
      console.log('[Agent] Reference image not available, using text-only message');
    }
  } else {
    messageInput = `${prompt}${contextPrompt}`;
  }
  
  try {
    const result = await codeGenAgent.invoke(messageInput);
    
    // Extract text from last message
    let text = '';
    const lastMsg = result.lastMessage;
    if (lastMsg?.content) {
      for (const block of lastMsg.content) {
        if (typeof block === 'object' && 'text' in block && typeof block.text === 'string') {
          text = block.text;
          break;
        }
      }
    }
    
    const code = extractCode(text);
    const validationResult = extractValidationResult(text);
    const visualResult = extractVisualResult(text);
    
    // Record the final attempt
    tracker.recordAttempt({
      code,
      validationResult,
      visualResult
    });
    
    const state = tracker.getState();
    const bestAttempt = tracker.getBestAttempt();
    
    console.log(`[Agent] Generation complete. Validated: ${validationResult.success}, Visual score: ${visualResult?.score ?? 'N/A'}`);
    
    // Determine final code - use best attempt if available, otherwise last attempt
    const finalCode = bestAttempt?.code ?? code;
    const finalValidated = bestAttempt?.validationResult.success ?? validationResult.success;
    const finalScore = bestAttempt?.visualResult?.score ?? visualResult?.score;
    const finalImages = bestAttempt?.visualResult?.images ?? visualResult?.images;
    
    return {
      code: finalCode,
      validated: finalValidated,
      error: finalValidated ? undefined : 'Code validation failed after max attempts',
      visualScore: finalScore,
      totalIterations: state.attempts.length,
      stopReason: state.stopReason,
      iterationHistory: state.attempts,
      finalImages
    };
  } catch (err) {
    console.error('[Agent] Error during generation:', err);
    
    // Return error result with iteration history
    const state = tracker.getState();
    
    return {
      code: '',
      validated: false,
      error: err instanceof Error ? err.message : 'Unknown error during generation',
      totalIterations: state.attempts.length,
      stopReason: 'validation_failed' as StopReason,
      iterationHistory: state.attempts
    };
  }
}

/**
 * Default max iterations for the iteration tracker
 * Used for progress event emission
 */
const DEFAULT_MAX_ITERATIONS = 10;

/**
 * Generates build123d code using the AI agent with streaming support
 * 
 * This function wraps the agent execution to emit real-time events via SSE,
 * including thinking phases, tool calls, iteration completions, and rendered images.
 * 
 * @param prompt - User's description of the 3D model to create
 * @param referenceUrl - Optional URL to a reference image
 * @param emitter - StreamingEventEmitter for emitting events to the client
 * @returns GenerateResult with code, validation status, and iteration metadata
 * 
 * @see Requirements 3.3, 3.4
 * @see Requirements 1.1, 1.6, 5.1 (spec 008 - intermediate progress display)
 */
export async function generateWithAgentStreaming(
  prompt: string,
  referenceUrl: string | undefined,
  emitter: StreamingEventEmitter
): Promise<GenerateResult> {
  console.log(`[Agent:Streaming] Starting generation for prompt: ${prompt.slice(0, 100)}...`);
  if (referenceUrl) console.log(`[Agent:Streaming] Reference URL: ${referenceUrl}`);
  
  // Create iteration tracker for this generation
  const tracker = new IterationTracker();
  
  // Emit analyzing phase
  emitThinkingPhase(emitter, 'analyzing');
  
  // Pre-fetch relevant context
  console.log('[Agent:Streaming] Pre-fetching relevant documentation...');
  const [docResults, exampleResults] = await Promise.all([
    searchDocChunks(prompt, 5),
    searchExamplesDb(prompt, 3)
  ]);
  
  const docs = docResults.map(d => `[${d.source}]: ${d.content}`);
  const examples = exampleResults.map(e => `// ${e.description}\n${e.code}`);
  
  console.log(`[Agent:Streaming] Found ${docs.length} docs, ${examples.length} examples`);
  
  // Emit planning phase
  emitThinkingPhase(emitter, 'planning', `Found ${docs.length} relevant docs and ${examples.length} examples.`);
  
  const contextPrompt = buildContextPrompt(docs, examples);
  
  // Build the message content - either text only or text + image
  let messageInput: string | ContentBlockData[];
  
  if (referenceUrl) {
    // Try to fetch the reference image from storage
    const imageData = fetchReferenceImage(referenceUrl);
    
    if (imageData) {
      // Create a multimodal message with text and image
      const textContent = `${prompt}\n\nI've attached a reference image that shows what I want to create. Please analyze this image and generate build123d code that creates a similar 3D model.${contextPrompt}`;
      
      // Use URL source with data URL to avoid stack overflow with large byte arrays
      messageInput = [
        { text: textContent },
        { 
          image: {
            format: imageData.format,
            source: { url: imageData.dataUrl }
          }
        }
      ];
      console.log('[Agent:Streaming] Sending multimodal message with reference image');
    } else {
      // Fallback to text-only if image couldn't be fetched
      messageInput = `${prompt}\n\nNote: A reference image was provided but could not be loaded.${contextPrompt}`;
      console.log('[Agent:Streaming] Reference image not available, using text-only message');
    }
  } else {
    messageInput = `${prompt}${contextPrompt}`;
  }
  
  // Create streaming agent invoker
  const invokeWithStreaming = createStreamingAgentInvoker(codeGenAgent, emitter);
  
  try {
    // Emit generating phase
    emitThinkingPhase(emitter, 'generating');
    
    // Invoke agent with streaming support
    const result = await invokeWithStreaming(messageInput);
    
    const text = result.text;
    const code = extractCode(text);
    
    // Get current iteration number for progress events
    const currentIteration = tracker.getAttemptCount() + 1;
    
    // Emit progress: validating phase
    // @see Requirement 5.1 (spec 008 - progress indicator)
    emitter.emitProgress(currentIteration, DEFAULT_MAX_ITERATIONS, 'validating');
    
    const validationResult = extractValidationResult(text);
    
    // Emit progress: rendering phase (only if validation succeeded)
    // @see Requirement 5.1 (spec 008 - progress indicator)
    if (validationResult.success) {
      emitter.emitProgress(currentIteration, DEFAULT_MAX_ITERATIONS, 'rendering');
    }
    
    const visualResult = extractVisualResult(text);
    
    // Emit progress: evaluating phase (only if we have visual results)
    // @see Requirement 5.1 (spec 008 - progress indicator)
    if (visualResult) {
      emitter.emitProgress(currentIteration, DEFAULT_MAX_ITERATIONS, 'evaluating', visualResult.score);
    }
    
    // Record the attempt
    tracker.recordAttempt({
      code,
      validationResult,
      visualResult
    });
    
    // Emit iteration event
    const attemptNumber = tracker.getAttemptCount();
    emitter.emitIteration({
      number: attemptNumber,
      code,
      validation: validationResult,
      visual: visualResult ? {
        score: visualResult.score,
        issues: visualResult.issues,
        suggestions: visualResult.suggestions,
        looksCorrect: visualResult.looksCorrect
      } : undefined
    });
    
    // Emit intermediate model event if validation passed AND images are available
    // @see Requirement 1.1 (spec 008 - update preview pane with rendered model)
    // @see Requirement 1.6 (spec 008 - only display models that render without errors)
    if (validationResult.success && visualResult?.images && visualResult.images.length > 0) {
      const intermediateImages = visualResult.images.map((imageContent, index) => {
        const angles = ['front', 'side', 'top', 'iso'];
        return {
          angle: angles[index] || `view_${index}`,
          content: imageContent
        };
      });
      
      emitter.emitIntermediateModel(
        attemptNumber,
        code,
        intermediateImages,
        visualResult.score
      );
    }
    
    // Emit image events if renders are available
    if (visualResult?.images && visualResult.images.length > 0) {
      const angles = ['front', 'side', 'top', 'iso'];
      visualResult.images.forEach((imageContent, index) => {
        const angle = angles[index] || `view_${index}`;
        emitter.emitImage(angle, imageContent);
      });
    }
    
    const state = tracker.getState();
    const bestAttempt = tracker.getBestAttempt();
    
    console.log(`[Agent:Streaming] Generation complete. Validated: ${validationResult.success}, Visual score: ${visualResult?.score ?? 'N/A'}`);
    
    // Determine final code - use best attempt if available, otherwise last attempt
    const finalCode = bestAttempt?.code ?? code;
    const finalValidated = bestAttempt?.validationResult.success ?? validationResult.success;
    const finalScore = bestAttempt?.visualResult?.score ?? visualResult?.score;
    const finalImages = bestAttempt?.visualResult?.images ?? visualResult?.images;
    
    return {
      code: finalCode,
      validated: finalValidated,
      error: finalValidated ? undefined : 'Code validation failed after max attempts',
      visualScore: finalScore,
      totalIterations: state.attempts.length,
      stopReason: state.stopReason,
      iterationHistory: state.attempts,
      finalImages
    };
  } catch (err) {
    console.error('[Agent:Streaming] Error during generation:', err);
    
    // Return error result with iteration history
    const state = tracker.getState();
    
    return {
      code: '',
      validated: false,
      error: err instanceof Error ? err.message : 'Unknown error during generation',
      totalIterations: state.attempts.length,
      stopReason: 'validation_failed' as StopReason,
      iterationHistory: state.attempts
    };
  }
}
