import { Agent, type ContentBlockData, tool } from '@strands-agents/sdk';
import { OpenAIModel } from '@strands-agents/sdk/openai';
import { z } from 'zod';
import { searchDocs, searchExamples, browseWeb, validateCode, evaluateVisual, searchWeb } from './tools';
import { evaluateVisualCore } from './tools/evaluateVisual';
import { AGENT_SYSTEM_PROMPT, buildContextPrompt } from './prompts';
import { searchDocChunks, searchExamples as searchExamplesDb } from '../services/vectorSearch';
import { IterationTracker, IterationAttempt, StopReason } from './iterationTracker';
import { StreamingEventEmitter } from '../streaming/eventEmitter';
import { createStreamingAgentInvoker, emitThinkingPhase } from './streamingWrapper';
import { imageStorage } from '../services/imageStorage';
import { ContextAnalyzer, ChatMessage, ContextAnalysis } from './contextAnalyzer';
import { ClarifyingQuestionsSystem, ClarificationResult } from './clarifyingQuestions';

const model = new OpenAIModel({ 
  modelId: process.env.AGENT_MODEL || 'gpt-4o'
});

// Initialize context analyzer and clarifying questions system
const contextAnalyzer = new ContextAnalyzer();
const clarifyingQuestionsSystem = new ClarifyingQuestionsSystem();

export const codeGenAgent = new Agent({
  model,
  tools: [searchDocs, searchExamples, browseWeb, searchWeb, validateCode, evaluateVisual],
  systemPrompt: AGENT_SYSTEM_PROMPT
});

/**
 * Tracks visual evaluation results captured from tool calls
 */
interface CapturedVisualResult {
  iteration: number;
  score: number;
  issues: string[];
  suggestions: string[];
  looksCorrect: boolean;
  images?: string[];
  code: string;
}

/**
 * Creates a wrapped evaluateVisual tool that emits intermediate model events
 * and tracks results for the final response.
 * 
 * @param emitter - StreamingEventEmitter to emit events to
 * @param capturedResults - Array to store captured visual results
 * @returns Wrapped tool that emits events when evaluation completes
 */
function createStreamingEvaluateVisual(
  emitter: StreamingEventEmitter,
  capturedResults: CapturedVisualResult[]
) {
  return tool({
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
      referenceUrl: z.string().optional().describe('Optional reference URL for comparison')
    }),
    callback: async (input: { code: string; prompt: string; referenceUrl?: string }) => {
      console.log(`[Tool:evaluate_visual:streaming] Starting evaluation for iteration ${capturedResults.length + 1}`);
      
      // Call the core evaluation logic
      const result = await evaluateVisualCore(input);
      
      const iteration = capturedResults.length + 1;
      
      // Capture the result for later use
      capturedResults.push({
        iteration,
        score: result.score,
        issues: result.issues,
        suggestions: result.suggestions,
        looksCorrect: result.looksCorrect,
        images: result.images,
        code: input.code
      });
      
      console.log(`[Tool:evaluate_visual:streaming] Evaluation complete: score=${result.score}, looksCorrect=${result.looksCorrect}, hasImages=${!!result.images?.length}`);
      
      // Emit progress event for evaluating phase
      emitter.emitProgress(iteration, 10, 'evaluating', result.score);
      
      // Emit intermediate model event if we have images (regardless of looksCorrect)
      if (result.success && result.images && result.images.length > 0) {
        const intermediateImages = result.images.map((imageContent, index) => {
          const angles = ['front', 'top', 'isometric'];
          return {
            angle: angles[index] || `view_${index}`,
            content: imageContent
          };
        });
        
        console.log(`[Tool:evaluate_visual:streaming] Emitting intermediate_model event with ${intermediateImages.length} images`);
        emitter.emitIntermediateModel(
          iteration,
          input.code,
          intermediateImages,
          result.score
        );
        
        // Also emit individual image events
        intermediateImages.forEach(img => {
          emitter.emitImage(img.angle, img.content);
        });
      }
      
      // Return result as a JSON string for the agent (avoids complex type issues)
      return JSON.stringify({
        success: result.success,
        score: result.score,
        issues: result.issues,
        suggestions: result.suggestions,
        looksCorrect: result.looksCorrect,
        error: result.error ?? null
      });
    }
  });
}

/**
 * Creates a streaming-enabled agent with wrapped tools
 * 
 * @param emitter - StreamingEventEmitter to emit events to
 * @param capturedResults - Array to store captured visual results
 * @returns Agent configured with streaming-enabled tools
 */
function createStreamingAgent(
  emitter: StreamingEventEmitter,
  capturedResults: CapturedVisualResult[]
): Agent {
  const streamingEvaluateVisual = createStreamingEvaluateVisual(emitter, capturedResults);
  
  return new Agent({
    model,
    tools: [searchDocs, searchExamples, browseWeb, searchWeb, validateCode, streamingEvaluateVisual],
    systemPrompt: AGENT_SYSTEM_PROMPT
  });
}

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
  // New fields for intelligent refinement
  contextAnalysis?: ContextAnalysis;
  clarificationResult?: ClarificationResult;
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
 * @param chatHistory - Optional chat history for context analysis
 * @returns GenerateResult with code, validation status, and iteration metadata
 */
export async function generateWithAgent(
  prompt: string, 
  referenceUrl?: string,
  chatHistory?: ChatMessage[]
): Promise<GenerateResult> {
  console.log(`[Agent] Starting generation for prompt: ${prompt.slice(0, 100)}...`);
  if (referenceUrl) console.log(`[Agent] Reference URL: ${referenceUrl}`);
  
  // Create iteration tracker for this generation
  const tracker = new IterationTracker();
  
  // Analyze context if chat history is provided
  let contextAnalysis: ContextAnalysis | undefined;
  let clarificationResult: ClarificationResult | undefined;
  
  if (chatHistory && chatHistory.length > 0) {
    console.log(`[Agent] Analyzing context from ${chatHistory.length} messages...`);
    contextAnalysis = await contextAnalyzer.analyze(prompt, chatHistory);
    console.log(`[Agent] Context analysis: requestType=${contextAnalysis.requestType}`);
    
    // Check for ambiguity if not a clear refinement
    if (contextAnalysis.requestType === 'ambiguous') {
      clarificationResult = await clarifyingQuestionsSystem.detectAmbiguity(prompt);
      console.log(`[Agent] Clarification needed: ${clarificationResult.shouldAsk}, questions: ${clarificationResult.questions.length}`);
    }
  } else {
    // No chat history - check for ambiguity in new request
    clarificationResult = await clarifyingQuestionsSystem.detectAmbiguity(prompt);
    if (clarificationResult.shouldAsk) {
      console.log(`[Agent] New request is ambiguous, ${clarificationResult.questions.length} questions suggested`);
    }
  }
  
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
  
  // Build context-aware prompt
  let enhancedPrompt = prompt;
  if (contextAnalysis?.requestType === 'refinement' && contextAnalysis.previousCode) {
    enhancedPrompt = `REFINEMENT REQUEST:
Previous code to modify:
\`\`\`python
${contextAnalysis.previousCode}
\`\`\`

User's modification request: ${prompt}

${contextAnalysis.intendedChanges?.length ? `Intended changes: ${contextAnalysis.intendedChanges.join(', ')}` : ''}
${contextAnalysis.preservedAspects?.length ? `Preserve: ${contextAnalysis.preservedAspects.join(', ')}` : ''}`;
    console.log('[Agent] Built refinement prompt with previous code');
  }
  
  if (referenceUrl) {
    // Try to fetch the reference image from storage
    const imageData = fetchReferenceImage(referenceUrl);
    
    if (imageData) {
      // Create a multimodal message with text and image
      const textContent = `${enhancedPrompt}\n\nI've attached a reference image that shows what I want to create. Please analyze this image and generate build123d code that creates a similar 3D model.${contextPrompt}`;
      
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
      messageInput = `${enhancedPrompt}\n\nNote: A reference image was provided but could not be loaded.${contextPrompt}`;
      console.log('[Agent] Reference image not available, using text-only message');
    }
  } else {
    messageInput = `${enhancedPrompt}${contextPrompt}`;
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
      finalImages,
      contextAnalysis,
      clarificationResult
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
      iterationHistory: state.attempts,
      contextAnalysis,
      clarificationResult
    };
  }
}

/**
 * Generates build123d code using the AI agent with streaming support
 * 
 * This function wraps the agent execution to emit real-time events via SSE,
 * including thinking phases, tool calls, iteration completions, and rendered images.
 * 
 * The key improvement is that we create a streaming-enabled agent with a wrapped
 * evaluateVisual tool that emits intermediate_model events as soon as each
 * evaluation completes, rather than waiting for the final response.
 * 
 * @param prompt - User's description of the 3D model to create
 * @param referenceUrl - Optional URL to a reference image
 * @param emitter - StreamingEventEmitter for emitting events to the client
 * @param chatHistory - Optional chat history for context analysis
 * @returns GenerateResult with code, validation status, and iteration metadata
 * 
 * @see Requirements 3.3, 3.4
 * @see Requirements 1.1, 1.6, 5.1 (spec 008 - intermediate progress display)
 */
export async function generateWithAgentStreaming(
  prompt: string,
  referenceUrl: string | undefined,
  emitter: StreamingEventEmitter,
  chatHistory?: ChatMessage[]
): Promise<GenerateResult> {
  console.log(`[Agent:Streaming] Starting generation for prompt: ${prompt.slice(0, 100)}...`);
  if (referenceUrl) console.log(`[Agent:Streaming] Reference URL: ${referenceUrl}`);
  
  // Array to capture visual evaluation results from tool calls
  const capturedVisualResults: CapturedVisualResult[] = [];
  
  // Create streaming-enabled agent with wrapped evaluateVisual tool
  const streamingAgent = createStreamingAgent(emitter, capturedVisualResults);
  
  // Emit analyzing phase
  emitThinkingPhase(emitter, 'analyzing');
  
  // Analyze context if chat history is provided
  let contextAnalysis: ContextAnalysis | undefined;
  let clarificationResult: ClarificationResult | undefined;
  
  if (chatHistory && chatHistory.length > 0) {
    console.log(`[Agent:Streaming] Analyzing context from ${chatHistory.length} messages...`);
    contextAnalysis = await contextAnalyzer.analyze(prompt, chatHistory);
    console.log(`[Agent:Streaming] Context analysis: requestType=${contextAnalysis.requestType}`);
    
    // Check for ambiguity if not a clear refinement
    if (contextAnalysis.requestType === 'ambiguous') {
      clarificationResult = await clarifyingQuestionsSystem.detectAmbiguity(prompt);
      console.log(`[Agent:Streaming] Clarification needed: ${clarificationResult.shouldAsk}, questions: ${clarificationResult.questions.length}`);
    }
  } else {
    // No chat history - check for ambiguity in new request
    clarificationResult = await clarifyingQuestionsSystem.detectAmbiguity(prompt);
    if (clarificationResult.shouldAsk) {
      console.log(`[Agent:Streaming] New request is ambiguous, ${clarificationResult.questions.length} questions suggested`);
    }
  }
  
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
  
  // Build context-aware prompt
  let enhancedPrompt = prompt;
  if (contextAnalysis?.requestType === 'refinement' && contextAnalysis.previousCode) {
    enhancedPrompt = `REFINEMENT REQUEST:
Previous code to modify:
\`\`\`python
${contextAnalysis.previousCode}
\`\`\`

User's modification request: ${prompt}

${contextAnalysis.intendedChanges?.length ? `Intended changes: ${contextAnalysis.intendedChanges.join(', ')}` : ''}
${contextAnalysis.preservedAspects?.length ? `Preserve: ${contextAnalysis.preservedAspects.join(', ')}` : ''}`;
    console.log('[Agent:Streaming] Built refinement prompt with previous code');
  }
  
  if (referenceUrl) {
    // Try to fetch the reference image from storage
    const imageData = fetchReferenceImage(referenceUrl);
    
    if (imageData) {
      // Create a multimodal message with text and image
      const textContent = `${enhancedPrompt}\n\nI've attached a reference image that shows what I want to create. Please analyze this image and generate build123d code that creates a similar 3D model.${contextPrompt}`;
      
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
      messageInput = `${enhancedPrompt}\n\nNote: A reference image was provided but could not be loaded.${contextPrompt}`;
      console.log('[Agent:Streaming] Reference image not available, using text-only message');
    }
  } else {
    messageInput = `${enhancedPrompt}${contextPrompt}`;
  }
  
  // Create streaming agent invoker using the streaming-enabled agent
  const invokeWithStreaming = createStreamingAgentInvoker(streamingAgent, emitter);
  
  // Configuration for programmatic iteration loop
  const MIN_ACCEPTABLE_SCORE = 7;
  const MAX_PROGRAMMATIC_ITERATIONS = 3; // Additional iterations if agent stops early
  
  try {
    // Emit generating phase
    emitThinkingPhase(emitter, 'generating');
    
    let currentMessageInput = messageInput;
    let programmaticIteration = 0;
    
    // Programmatic iteration loop - re-invoke agent if it stops with low score
    while (programmaticIteration < MAX_PROGRAMMATIC_ITERATIONS) {
      programmaticIteration++;
      console.log(`[Agent:Streaming] Programmatic iteration ${programmaticIteration}/${MAX_PROGRAMMATIC_ITERATIONS}`);
      
      // Invoke agent with streaming support
      const result = await invokeWithStreaming(currentMessageInput);
      
      const text = result.text;
      const code = extractCode(text);
      const validationResult = extractValidationResult(text);
      
      // Check the last captured visual result
      const lastCapturedResult = capturedVisualResults.length > 0 
        ? capturedVisualResults[capturedVisualResults.length - 1] 
        : undefined;
      
      // If we have a good result (score >= 7 and looksCorrect), we're done
      if (lastCapturedResult && lastCapturedResult.score >= MIN_ACCEPTABLE_SCORE && lastCapturedResult.looksCorrect) {
        console.log(`[Agent:Streaming] Quality achieved: score=${lastCapturedResult.score}, looksCorrect=${lastCapturedResult.looksCorrect}`);
        break;
      }
      
      // If we've reached max programmatic iterations, stop
      if (programmaticIteration >= MAX_PROGRAMMATIC_ITERATIONS) {
        console.log(`[Agent:Streaming] Max programmatic iterations reached (${MAX_PROGRAMMATIC_ITERATIONS})`);
        break;
      }
      
      // If we have a low score, re-invoke with feedback
      if (lastCapturedResult && lastCapturedResult.score < MIN_ACCEPTABLE_SCORE) {
        console.log(`[Agent:Streaming] Score ${lastCapturedResult.score} is below threshold ${MIN_ACCEPTABLE_SCORE}, re-invoking agent with feedback`);
        
        // Emit refining phase
        emitThinkingPhase(emitter, 'refining', `Score was ${lastCapturedResult.score}/10, improving the model...`);
        
        // Build feedback message with the previous code and issues
        const feedbackMessage = `IMPORTANT: Your previous attempt scored ${lastCapturedResult.score}/10 which is below the acceptable threshold of ${MIN_ACCEPTABLE_SCORE}.

Previous code that needs improvement:
\`\`\`python
${lastCapturedResult.code}
\`\`\`

Issues identified:
${lastCapturedResult.issues.length > 0 ? lastCapturedResult.issues.map(i => `- ${i}`).join('\n') : '- Visual evaluation indicated the model does not match the request well'}

Suggestions:
${lastCapturedResult.suggestions.length > 0 ? lastCapturedResult.suggestions.map(s => `- ${s}`).join('\n') : '- Analyze the feedback and make significant improvements'}

You MUST improve this code to achieve a score of at least ${MIN_ACCEPTABLE_SCORE}. Focus on the issues identified above.
After modifying the code, call validate_code and then evaluate_visual again.

Original request: ${prompt}`;
        
        currentMessageInput = feedbackMessage;
      } else if (!lastCapturedResult) {
        // No visual evaluation was done - agent might have failed validation
        console.log(`[Agent:Streaming] No visual evaluation captured, checking if we should retry`);
        
        // If validation failed, the agent should have tried to fix it
        // If we still don't have a visual result, something went wrong
        if (!validationResult.success) {
          console.log(`[Agent:Streaming] Validation failed and no visual result, stopping`);
          break;
        }
        
        // Agent validated but didn't evaluate visually - re-invoke with instruction to evaluate
        const retryMessage = `Your code validated successfully but you did not call evaluate_visual to check the result.

Previous code:
\`\`\`python
${code}
\`\`\`

You MUST call evaluate_visual to see how well the model matches the request.
If the score is below ${MIN_ACCEPTABLE_SCORE}, improve the code and try again.

Original request: ${prompt}`;
        
        currentMessageInput = retryMessage;
      } else {
        // We have a result but looksCorrect is false even with decent score
        console.log(`[Agent:Streaming] looksCorrect=false, re-invoking to improve`);
        
        emitThinkingPhase(emitter, 'refining', `Model doesn't look correct, improving...`);
        
        const feedbackMessage = `Your previous attempt scored ${lastCapturedResult.score}/10 but looksCorrect was false.

Previous code:
\`\`\`python
${lastCapturedResult.code}
\`\`\`

Issues:
${lastCapturedResult.issues.length > 0 ? lastCapturedResult.issues.map(i => `- ${i}`).join('\n') : '- The model does not visually match the request'}

You MUST improve this code until looksCorrect is true and score >= ${MIN_ACCEPTABLE_SCORE}.

Original request: ${prompt}`;
        
        currentMessageInput = feedbackMessage;
      }
    }
    
    // After the loop, process the final results
    const text = ''; // We don't need the text anymore, we use captured results
    const code = capturedVisualResults.length > 0 
      ? capturedVisualResults[capturedVisualResults.length - 1].code 
      : extractCode(text);
    const validationResult = { success: capturedVisualResults.length > 0 };
    
    // Use captured visual results instead of parsing from text
    // This gives us the actual tool results, not just what the agent summarized
    const lastCapturedResult = capturedVisualResults.length > 0 
      ? capturedVisualResults[capturedVisualResults.length - 1] 
      : undefined;
    
    // Find the best result (highest score with looksCorrect=true, or just highest score)
    const bestCapturedResult = capturedVisualResults.length > 0
      ? capturedVisualResults.reduce((best, current) => {
          // Prefer looksCorrect=true results
          if (current.looksCorrect && !best.looksCorrect) return current;
          if (!current.looksCorrect && best.looksCorrect) return best;
          // Among same looksCorrect status, prefer higher score
          return current.score > best.score ? current : best;
        })
      : undefined;
    
    console.log(`[Agent:Streaming] Captured ${capturedVisualResults.length} visual evaluation(s) across ${programmaticIteration} programmatic iteration(s)`);
    if (lastCapturedResult) {
      console.log(`[Agent:Streaming] Last evaluation: score=${lastCapturedResult.score}, looksCorrect=${lastCapturedResult.looksCorrect}`);
    }
    if (bestCapturedResult) {
      console.log(`[Agent:Streaming] Best evaluation: iteration=${bestCapturedResult.iteration}, score=${bestCapturedResult.score}, looksCorrect=${bestCapturedResult.looksCorrect}`);
    }
    
    // Determine final values from captured results
    const finalCode = bestCapturedResult?.code ?? code;
    const finalValidated = validationResult.success;
    const finalScore = bestCapturedResult?.score ?? lastCapturedResult?.score;
    const finalImages = bestCapturedResult?.images ?? lastCapturedResult?.images;
    const totalIterations = capturedVisualResults.length || 1;
    
    // Determine stop reason (use valid StopReason values)
    let stopReason: StopReason = 'max_iterations';
    if (bestCapturedResult?.looksCorrect) {
      stopReason = 'quality_achieved';
    } else if (!finalValidated) {
      stopReason = 'validation_failed';
    }
    
    // Build iteration history from captured results
    const iterationHistory: IterationAttempt[] = capturedVisualResults.map((captured, index) => ({
      attemptNumber: index + 1,
      timestamp: new Date(),
      code: captured.code,
      validationResult: { success: true }, // If we got to evaluation, validation passed
      visualResult: {
        score: captured.score,
        issues: captured.issues,
        suggestions: captured.suggestions,
        looksCorrect: captured.looksCorrect,
        images: captured.images
      }
    }));
    
    // If no captured results, add one from the text parsing (fallback)
    if (iterationHistory.length === 0) {
      const visualResult = extractVisualResult(text);
      iterationHistory.push({
        attemptNumber: 1,
        timestamp: new Date(),
        code,
        validationResult,
        visualResult
      });
    }
    
    // Emit iteration event for the final state
    emitter.emitIteration({
      number: totalIterations,
      code: finalCode,
      validation: { success: finalValidated },
      visual: finalScore !== undefined ? {
        score: finalScore,
        issues: bestCapturedResult?.issues ?? [],
        suggestions: bestCapturedResult?.suggestions ?? [],
        looksCorrect: bestCapturedResult?.looksCorrect ?? false
      } : undefined
    });
    
    console.log(`[Agent:Streaming] Generation complete. Validated: ${finalValidated}, Visual score: ${finalScore ?? 'N/A'}, Iterations: ${totalIterations}`);
    
    return {
      code: finalCode,
      validated: finalValidated,
      error: finalValidated ? undefined : 'Code validation failed after max attempts',
      visualScore: finalScore,
      totalIterations,
      stopReason,
      iterationHistory,
      finalImages,
      contextAnalysis,
      clarificationResult
    };
  } catch (err) {
    console.error('[Agent:Streaming] Error during generation:', err);
    
    // Build iteration history from any captured results before the error
    const iterationHistory: IterationAttempt[] = capturedVisualResults.map((captured, index) => ({
      attemptNumber: index + 1,
      timestamp: new Date(),
      code: captured.code,
      validationResult: { success: true },
      visualResult: {
        score: captured.score,
        issues: captured.issues,
        suggestions: captured.suggestions,
        looksCorrect: captured.looksCorrect,
        images: captured.images
      }
    }));
    
    return {
      code: '',
      validated: false,
      error: err instanceof Error ? err.message : 'Unknown error during generation',
      totalIterations: capturedVisualResults.length,
      stopReason: 'validation_failed' as StopReason,
      iterationHistory,
      contextAnalysis,
      clarificationResult
    };
  }
}

// Re-export types for external use
export type { ChatMessage, ContextAnalysis } from './contextAnalyzer';
export type { ClarificationResult, ClarifyingQuestion } from './clarifyingQuestions';
