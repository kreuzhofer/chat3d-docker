/**
 * Clarifying Questions System
 *
 * Detects ambiguity in user requests and generates clarifying questions
 * to help the agent understand user intent before generating code.
 *
 * @see Requirements 2.1, 2.2, 2.4, 2.5
 */

import OpenAI from 'openai';

/**
 * A single clarifying question with reason and optional choices
 */
export interface ClarifyingQuestion {
  question: string;
  reason: string;
  options?: string[];      // Optional predefined choices
  defaultBehavior?: string; // What happens if user skips
}

/**
 * Result of ambiguity detection
 */
export interface ClarificationResult {
  shouldAsk: boolean;
  questions: ClarifyingQuestion[];
  canProceedWithDefaults: boolean;
  defaultAssumptions?: string[];
}

/**
 * Ambiguity detection criteria
 */
export interface AmbiguityIndicators {
  missingDimensions: boolean;
  unclearReferences: boolean;
  multipleInterpretations: boolean;
  domainSpecificTerms: boolean;
  conflictingRequirements: boolean;
}

/**
 * Patterns that indicate missing critical information
 */
const VAGUE_PATTERNS = [
  /\b(something|thing|stuff|object)\b/i,
  /\b(it|this|that)\b(?!\s+(?:is|was|has|should|will|can|could|would))/i,
  /\b(big|small|large|tiny|huge)\b(?!\s+\d)/i,  // Size without numbers
  /\b(some|few|many|several)\b/i,
  /\b(nice|good|cool|awesome|great)\b/i,  // Subjective terms
];

/**
 * Patterns that indicate unclear references
 */
const UNCLEAR_REFERENCE_PATTERNS = [
  /\bthe (?:same|other|previous)\b/i,
  /\blike (?:that|this|before)\b/i,
  /\b(?:similar|different)\b(?!\s+(?:to|from|than))/i,
];

/**
 * Domain-specific terms that may need clarification
 */
const DOMAIN_TERMS = [
  'fillet', 'chamfer', 'loft', 'sweep', 'extrude', 'revolve',
  'boolean', 'union', 'intersection', 'difference',
  'parametric', 'topology', 'manifold', 'mesh'
];

/**
 * Detects ambiguity indicators in a user request
 *
 * @param request - The user's request
 * @returns Ambiguity indicators
 */
export function detectAmbiguityIndicators(request: string): AmbiguityIndicators {
  const lowerRequest = request.toLowerCase();

  return {
    missingDimensions: !(/\d+\s*(?:mm|cm|m|in|inch|ft|foot|feet)?\b/.test(request)) &&
                       VAGUE_PATTERNS.some(p => p.test(request)),
    unclearReferences: UNCLEAR_REFERENCE_PATTERNS.some(p => p.test(request)),
    multipleInterpretations: /\b(?:or|either|maybe|perhaps|possibly)\b/i.test(request),
    domainSpecificTerms: DOMAIN_TERMS.some(term => lowerRequest.includes(term)),
    conflictingRequirements: /\bbut\s+(?:also|not|without)\b/i.test(request)
  };
}

/**
 * Determines if a request is ambiguous based on indicators
 *
 * @param indicators - Ambiguity indicators
 * @returns True if the request is considered ambiguous
 */
export function isAmbiguous(indicators: AmbiguityIndicators): boolean {
  // Count how many indicators are true
  const count = Object.values(indicators).filter(Boolean).length;
  // Consider ambiguous if 2+ indicators are present
  return count >= 2;
}

/**
 * Generates clarifying questions based on ambiguity indicators
 *
 * @param request - The user's request
 * @param indicators - Detected ambiguity indicators
 * @returns Array of clarifying questions
 *
 * @see Requirements 2.1, 2.2
 */
export function generateQuestionsFromIndicators(
  request: string,
  indicators: AmbiguityIndicators
): ClarifyingQuestion[] {
  const questions: ClarifyingQuestion[] = [];

  if (indicators.missingDimensions) {
    questions.push({
      question: 'What dimensions would you like for this model?',
      reason: 'Specific dimensions help create an accurate model. Without them, I\'ll need to make assumptions about size.',
      options: ['Small (fits in hand)', 'Medium (desktop size)', 'Large (furniture scale)', 'Specify exact dimensions'],
      defaultBehavior: 'I\'ll use reasonable default dimensions based on the object type.'
    });
  }

  if (indicators.unclearReferences) {
    questions.push({
      question: 'Could you clarify what you\'re referring to?',
      reason: 'I want to make sure I understand which element or previous design you\'re referencing.',
      defaultBehavior: 'I\'ll interpret the reference based on the most recent context.'
    });
  }

  if (indicators.multipleInterpretations) {
    questions.push({
      question: 'I see multiple options in your request. Which approach would you prefer?',
      reason: 'Your request could be interpreted in different ways, and I want to create what you have in mind.',
      defaultBehavior: 'I\'ll choose the most common interpretation.'
    });
  }

  if (indicators.domainSpecificTerms) {
    questions.push({
      question: 'You mentioned some technical CAD terms. Would you like me to explain how I\'ll apply them?',
      reason: 'These terms have specific meanings in 3D modeling, and I want to ensure we\'re on the same page.',
      defaultBehavior: 'I\'ll apply standard CAD conventions for these operations.'
    });
  }

  if (indicators.conflictingRequirements) {
    questions.push({
      question: 'Your request seems to have conflicting requirements. Could you help me prioritize?',
      reason: 'I want to balance the different aspects of your request correctly.',
      defaultBehavior: 'I\'ll try to find a reasonable compromise between the requirements.'
    });
  }

  return questions;
}

/**
 * System prompt for LLM-based ambiguity detection
 */
const AMBIGUITY_DETECTION_PROMPT = `You are analyzing a 3D modeling request to determine if clarification is needed.

Analyze the request for:
1. Missing critical dimensions (size, scale, proportions)
2. Unclear object references ("the thing", "it", "that part")
3. Multiple valid interpretations
4. Domain-specific terms that might be misunderstood
5. Conflicting requirements

Respond in JSON format:
{
  "isAmbiguous": boolean,
  "ambiguityReasons": ["list of reasons why it's ambiguous"],
  "questions": [
    {
      "question": "the clarifying question",
      "reason": "why this information is needed",
      "options": ["optional", "predefined", "choices"],
      "defaultBehavior": "what happens if user skips"
    }
  ],
  "canProceedWithDefaults": boolean,
  "defaultAssumptions": ["assumptions if proceeding without clarification"]
}`;

/**
 * Clarifying Questions System
 *
 * Detects ambiguity in user requests and generates appropriate
 * clarifying questions to improve model generation accuracy.
 */
export class ClarifyingQuestionsSystem {
  private openai: OpenAI;
  private model: string;
  private maxQuestions: number;
  private enabled: boolean;

  constructor(options?: {
    openai?: OpenAI;
    model?: string;
    maxQuestions?: number;
    enabled?: boolean;
  }) {
    this.openai = options?.openai || new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });
    this.model = options?.model || process.env.AGENT_MODEL || 'gpt-4o';
    this.maxQuestions = options?.maxQuestions || 
      parseInt(process.env.MAX_CLARIFYING_QUESTIONS || '2', 10);
    this.enabled = options?.enabled ?? 
      (process.env.ENABLE_CLARIFYING_QUESTIONS !== 'false');
  }

  /**
   * Detects ambiguity in a user request
   *
   * @param request - The user's request
   * @returns ClarificationResult with questions if ambiguous
   *
   * @see Requirements 2.1 - Ask clarifying questions for ambiguous requests
   */
  async detectAmbiguity(request: string): Promise<ClarificationResult> {
    if (!this.enabled) {
      return {
        shouldAsk: false,
        questions: [],
        canProceedWithDefaults: true
      };
    }

    // First, use rule-based detection
    const indicators = detectAmbiguityIndicators(request);
    const ruleBasedAmbiguous = isAmbiguous(indicators);

    // If rule-based detection finds ambiguity, generate questions
    if (ruleBasedAmbiguous) {
      const questions = generateQuestionsFromIndicators(request, indicators);
      return {
        shouldAsk: questions.length > 0,
        questions: questions.slice(0, this.maxQuestions),
        canProceedWithDefaults: true,
        defaultAssumptions: this.generateDefaultAssumptions(indicators)
      };
    }

    // For more nuanced cases, use LLM
    try {
      return await this.detectAmbiguityWithLLM(request);
    } catch (error) {
      console.error('[ClarifyingQuestions] LLM detection failed:', error);
      // Fall back to rule-based result
      return {
        shouldAsk: false,
        questions: [],
        canProceedWithDefaults: true
      };
    }
  }

  /**
   * Uses LLM for sophisticated ambiguity detection
   */
  private async detectAmbiguityWithLLM(request: string): Promise<ClarificationResult> {
    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: AMBIGUITY_DETECTION_PROMPT },
        { role: 'user', content: `Analyze this 3D modeling request:\n\n"${request}"` }
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 1024,
      temperature: 0.3
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('No response from LLM');
    }

    const parsed = JSON.parse(content);

    // Validate and normalize questions
    const questions: ClarifyingQuestion[] = (parsed.questions || [])
      .slice(0, this.maxQuestions)
      .map((q: Record<string, unknown>) => ({
        question: String(q.question || ''),
        reason: String(q.reason || ''),
        options: Array.isArray(q.options) ? q.options.map(String) : undefined,
        defaultBehavior: q.defaultBehavior ? String(q.defaultBehavior) : undefined
      }))
      .filter((q: ClarifyingQuestion) => q.question && q.reason);

    return {
      shouldAsk: parsed.isAmbiguous === true && questions.length > 0,
      questions,
      canProceedWithDefaults: parsed.canProceedWithDefaults !== false,
      defaultAssumptions: Array.isArray(parsed.defaultAssumptions) 
        ? parsed.defaultAssumptions.map(String)
        : undefined
    };
  }

  /**
   * Generates default assumptions based on ambiguity indicators
   */
  private generateDefaultAssumptions(indicators: AmbiguityIndicators): string[] {
    const assumptions: string[] = [];

    if (indicators.missingDimensions) {
      assumptions.push('Using standard dimensions appropriate for the object type');
    }
    if (indicators.unclearReferences) {
      assumptions.push('Interpreting references based on most recent context');
    }
    if (indicators.multipleInterpretations) {
      assumptions.push('Choosing the most common interpretation');
    }
    if (indicators.domainSpecificTerms) {
      assumptions.push('Applying standard CAD conventions');
    }
    if (indicators.conflictingRequirements) {
      assumptions.push('Balancing requirements with reasonable compromises');
    }

    return assumptions;
  }

  /**
   * Generates questions for a specific request
   *
   * @param request - The user's request
   * @returns Array of clarifying questions
   *
   * @see Requirements 2.2 - Explain what information is needed and why
   */
  async generateQuestions(request: string): Promise<ClarifyingQuestion[]> {
    const result = await this.detectAmbiguity(request);
    return result.questions;
  }

  /**
   * Checks if the system is enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Gets the maximum number of questions
   */
  getMaxQuestions(): number {
    return this.maxQuestions;
  }
}

/**
 * Default clarifying questions system instance
 */
export const clarifyingQuestionsSystem = new ClarifyingQuestionsSystem();
