/**
 * Context Analyzer
 *
 * Analyzes chat history to understand user intent and determine
 * if a request is new, a refinement, or ambiguous.
 *
 * @see Requirements 1.1, 1.2, 1.3
 */

import OpenAI from 'openai';

/**
 * Represents a single message in the chat history
 */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  code?: string;           // Extracted code from assistant messages
  timestamp: Date;
}

/**
 * Result of analyzing the conversation context
 */
export interface ContextAnalysis {
  requestType: 'new' | 'refinement' | 'ambiguous';
  previousCode?: string;           // Most recent valid code
  intendedChanges?: string[];      // What should change
  preservedAspects?: string[];     // What should stay the same
  ambiguityReasons?: string[];     // Why the request is ambiguous
  suggestedQuestions?: string[];   // Questions to ask user
  searchSuggestions?: string[];    // Suggested web searches
}

/**
 * Interface for the context analyzer
 */
export interface IContextAnalyzer {
  analyze(
    currentMessage: string,
    chatHistory: ChatMessage[]
  ): Promise<ContextAnalysis>;
}

/**
 * Keywords that indicate a refinement request
 */
const REFINEMENT_KEYWORDS = [
  'make it',
  'change',
  'adjust',
  'instead',
  'but',
  'modify',
  'update',
  'fix',
  'tweak',
  'alter',
  'more',
  'less',
  'bigger',
  'smaller',
  'taller',
  'shorter',
  'wider',
  'narrower',
  'add',
  'remove',
  'keep',
  'same but',
  'like before but',
  'the same',
  'still',
  'also'
];

/**
 * Extracts code blocks from assistant message content
 * @param content - The message content to extract code from
 * @returns The extracted Python code or undefined
 */
export function extractCodeFromMessage(content: string): string | undefined {
  // Match Python code blocks
  const codeBlockMatch = content.match(/```python\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  return undefined;
}

/**
 * Extracts the most recent valid code from chat history
 * @param chatHistory - Array of chat messages
 * @returns The most recent code or undefined
 */
export function extractPreviousCode(chatHistory: ChatMessage[]): string | undefined {
  // Iterate from most recent to oldest
  for (let i = chatHistory.length - 1; i >= 0; i--) {
    const message = chatHistory[i];
    if (message.role === 'assistant') {
      // First check if code was already extracted
      if (message.code) {
        return message.code;
      }
      // Otherwise try to extract from content
      const code = extractCodeFromMessage(message.content);
      if (code) {
        return code;
      }
    }
  }
  return undefined;
}

/**
 * Checks if a message contains refinement keywords
 * @param message - The message to check
 * @returns True if refinement keywords are found
 */
export function containsRefinementKeywords(message: string): boolean {
  const lowerMessage = message.toLowerCase();
  return REFINEMENT_KEYWORDS.some(keyword => lowerMessage.includes(keyword));
}

/**
 * System prompt for the LLM to analyze context
 */
const CONTEXT_ANALYSIS_PROMPT = `You are analyzing a conversation about 3D model generation to determine user intent.

Given the current user message and chat history, determine:
1. Is this a NEW request (creating something from scratch) or a REFINEMENT (modifying existing work)?
2. If refinement: What should CHANGE? What should STAY THE SAME?
3. If ambiguous: Why is it unclear? What questions would help clarify?

CLASSIFICATION RULES:
- NEW: First message, or explicitly asking for something completely different
- REFINEMENT: References previous work, uses words like "make it", "change", "adjust", "instead", "but", "more", "less"
- AMBIGUOUS: Missing critical details (size, shape, style), unclear references, multiple interpretations possible

Respond in JSON format:
{
  "requestType": "new" | "refinement" | "ambiguous",
  "previousCode": "the most recent code if refinement",
  "intendedChanges": ["list of what should change"],
  "preservedAspects": ["list of what should stay the same"],
  "ambiguityReasons": ["why the request is unclear"],
  "suggestedQuestions": ["questions to ask the user"],
  "searchSuggestions": ["suggested web searches for reference"]
}`;

/**
 * Context Analyzer implementation
 *
 * Analyzes chat history to understand if a request is new, a refinement,
 * or ambiguous. Uses LLM for sophisticated analysis with keyword-based
 * fallback for reliability.
 */
export class ContextAnalyzer implements IContextAnalyzer {
  private openai: OpenAI;
  private model: string;

  constructor(openai?: OpenAI, model?: string) {
    this.openai = openai || new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });
    this.model = model || process.env.AGENT_MODEL || 'gpt-4o';
  }

  /**
   * Analyzes the current message in context of chat history
   *
   * @param currentMessage - The user's current message
   * @param chatHistory - Previous messages in the conversation
   * @returns Analysis result with request type and context
   *
   * @see Requirements 1.1 - Analyze messages to determine request type
   * @see Requirements 1.2 - Identify aspects that should change
   * @see Requirements 1.3 - Identify aspects that should remain unchanged
   */
  async analyze(
    currentMessage: string,
    chatHistory: ChatMessage[]
  ): Promise<ContextAnalysis> {
    // Extract previous code from history
    const previousCode = extractPreviousCode(chatHistory);

    // If no chat history, it's a new request
    if (chatHistory.length === 0) {
      return {
        requestType: 'new',
        searchSuggestions: this.extractSearchSuggestions(currentMessage)
      };
    }

    // Try LLM analysis first
    try {
      const llmResult = await this.analyzewithLLM(currentMessage, chatHistory, previousCode);
      return llmResult;
    } catch (error) {
      console.error('[ContextAnalyzer] LLM analysis failed, falling back to keyword-based:', error);
      // Fall back to keyword-based classification
      return this.analyzeWithKeywords(currentMessage, chatHistory, previousCode);
    }
  }

  /**
   * Analyzes context using LLM for sophisticated understanding
   */
  private async analyzewithLLM(
    currentMessage: string,
    chatHistory: ChatMessage[],
    previousCode?: string
  ): Promise<ContextAnalysis> {
    // Build conversation context for LLM
    const historyContext = chatHistory
      .slice(-10) // Limit to last 10 messages for context window
      .map(msg => `${msg.role.toUpperCase()}: ${msg.content.slice(0, 500)}${msg.content.length > 500 ? '...' : ''}`)
      .join('\n\n');

    const userPrompt = `CHAT HISTORY:
${historyContext}

CURRENT USER MESSAGE:
${currentMessage}

${previousCode ? `PREVIOUS CODE EXISTS: Yes (${previousCode.split('\n').length} lines)` : 'PREVIOUS CODE EXISTS: No'}

Analyze this conversation and respond with JSON.`;

    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: CONTEXT_ANALYSIS_PROMPT },
        { role: 'user', content: userPrompt }
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 1024,
      temperature: 0.3 // Lower temperature for more consistent classification
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('No response from LLM');
    }

    const parsed = JSON.parse(content);

    // Validate and normalize the response
    const requestType = this.normalizeRequestType(parsed.requestType);

    return {
      requestType,
      previousCode: requestType === 'refinement' ? previousCode : undefined,
      intendedChanges: Array.isArray(parsed.intendedChanges) ? parsed.intendedChanges : undefined,
      preservedAspects: Array.isArray(parsed.preservedAspects) ? parsed.preservedAspects : undefined,
      ambiguityReasons: Array.isArray(parsed.ambiguityReasons) ? parsed.ambiguityReasons : undefined,
      suggestedQuestions: Array.isArray(parsed.suggestedQuestions) ? parsed.suggestedQuestions : undefined,
      searchSuggestions: Array.isArray(parsed.searchSuggestions) 
        ? parsed.searchSuggestions 
        : this.extractSearchSuggestions(currentMessage)
    };
  }

  /**
   * Fallback keyword-based analysis when LLM fails
   */
  private analyzeWithKeywords(
    currentMessage: string,
    chatHistory: ChatMessage[],
    previousCode?: string
  ): ContextAnalysis {
    const hasRefinementKeywords = containsRefinementKeywords(currentMessage);
    const hasPreviousCode = !!previousCode;

    // Determine request type based on keywords and history
    let requestType: 'new' | 'refinement' | 'ambiguous';

    if (hasRefinementKeywords && hasPreviousCode) {
      requestType = 'refinement';
    } else if (!hasPreviousCode) {
      requestType = 'new';
    } else {
      // Has previous code but no clear refinement keywords - could be either
      requestType = 'ambiguous';
    }

    const result: ContextAnalysis = {
      requestType,
      searchSuggestions: this.extractSearchSuggestions(currentMessage)
    };

    if (requestType === 'refinement') {
      result.previousCode = previousCode;
      result.intendedChanges = this.extractIntendedChanges(currentMessage);
      result.preservedAspects = ['Overall structure and design'];
    }

    if (requestType === 'ambiguous') {
      result.ambiguityReasons = ['Unable to determine if this is a new request or modification'];
      result.suggestedQuestions = [
        'Would you like me to modify the existing model or create something new?'
      ];
    }

    return result;
  }

  /**
   * Normalizes request type to valid enum value
   */
  private normalizeRequestType(type: unknown): 'new' | 'refinement' | 'ambiguous' {
    if (type === 'new' || type === 'refinement' || type === 'ambiguous') {
      return type;
    }
    return 'ambiguous';
  }

  /**
   * Extracts potential search suggestions from the message
   */
  private extractSearchSuggestions(message: string): string[] {
    const suggestions: string[] = [];

    // Look for product names, brand names, or specific objects
    // Common patterns: "like a [product]", "[brand] [product]", "a [specific thing]"
    const productPatterns = [
      /like (?:a |an |the )?([A-Z][a-zA-Z]+ [A-Z][a-zA-Z]+)/g,  // "like a Tesla Cybertruck"
      /([A-Z][a-zA-Z]+ [A-Z][a-zA-Z]+)/g,  // Capitalized product names
      /(?:create|make|build|design) (?:a |an |the )?([a-zA-Z]+ [a-zA-Z]+)/gi  // "create a coffee mug"
    ];

    for (const pattern of productPatterns) {
      const matches = message.matchAll(pattern);
      for (const match of matches) {
        if (match[1] && match[1].length > 3) {
          suggestions.push(`${match[1]} 3D model reference`);
        }
      }
    }

    // If no specific products found, suggest based on the whole message
    if (suggestions.length === 0 && message.length > 10) {
      // Extract key nouns (simple heuristic)
      const words = message.split(/\s+/).filter(w => w.length > 4);
      if (words.length > 0) {
        suggestions.push(`${words.slice(0, 3).join(' ')} 3D model`);
      }
    }

    return [...new Set(suggestions)].slice(0, 3); // Dedupe and limit
  }

  /**
   * Extracts intended changes from refinement message
   */
  private extractIntendedChanges(message: string): string[] {
    const changes: string[] = [];
    const lowerMessage = message.toLowerCase();

    // Look for change patterns
    const changePatterns = [
      /make (?:it |the )?(.+?)(?:\.|,|$)/gi,
      /change (?:the )?(.+?)(?:\.|,|$)/gi,
      /add (.+?)(?:\.|,|$)/gi,
      /remove (.+?)(?:\.|,|$)/gi,
      /(?:more|less) (.+?)(?:\.|,|$)/gi
    ];

    for (const pattern of changePatterns) {
      const matches = message.matchAll(pattern);
      for (const match of matches) {
        if (match[1] && match[1].length > 2) {
          changes.push(match[1].trim());
        }
      }
    }

    return changes.length > 0 ? changes : [message]; // Fall back to whole message
  }
}

/**
 * Default context analyzer instance
 */
export const contextAnalyzer = new ContextAnalyzer();
