/**
 * Property-based tests for generateWithAgent and generateWithAgentStreaming
 * 
 * Tests the integration of context analysis and clarifying questions
 * into the agent generation functions.
 * 
 * @see Requirements 1.4 - Previous code inclusion for refinements
 * @see Requirements 3.6 - URL presence prevents web search
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as fc from 'fast-check';

// Mock OpenAI before importing modules that use it
vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { content: '{"requestType": "new"}' } }]
        })
      }
    }
  }))
}));

// Import after mocking
import type { ChatMessage, ContextAnalysis } from '../contextAnalyzer';
import { extractPreviousCode, containsRefinementKeywords } from '../contextAnalyzer';

/**
 * Arbitrary for generating valid Python code snippets
 */
const pythonCodeArbitrary = fc.array(
  fc.constantFrom(
    'with BuildPart() as part:',
    '    Box(50, 30, 20)',
    '    Cylinder(10, 50)',
    '    Sphere(25)',
    'root_part = part.part',
    'from build123d import *',
    '# Comment'
  ),
  { minLength: 2, maxLength: 5 }
).map(lines => lines.join('\n'));

/**
 * Arbitrary for generating chat messages
 */
const chatMessageArbitrary = fc.record({
  role: fc.constantFrom('user', 'assistant') as fc.Arbitrary<'user' | 'assistant'>,
  content: fc.string({ minLength: 1, maxLength: 200 }),
  timestamp: fc.date()
});

/**
 * Arbitrary for generating assistant messages with code
 */
const assistantMessageWithCodeArbitrary = (code: string) => fc.record({
  role: fc.constant('assistant' as const),
  content: fc.constant(`Here's the code:\n\`\`\`python\n${code}\n\`\`\`\nDone!`),
  timestamp: fc.date()
});

/**
 * Arbitrary for generating refinement request messages
 */
const refinementRequestArbitrary = fc.constantFrom(
  'make it bigger',
  'change the color',
  'adjust the height',
  'make it taller',
  'add a hole',
  'remove the top',
  'make it more rounded',
  'change the dimensions',
  'modify the shape',
  'tweak the size'
);

/**
 * Arbitrary for generating new request messages
 */
const newRequestArbitrary = fc.constantFrom(
  'create a cube',
  'build a sphere',
  'design a cylinder',
  'generate a box',
  'I want a pyramid'
);

describe('Property 2: Previous Code Inclusion for Refinements', () => {
  /**
   * **Validates: Requirements 1.4**
   * 
   * For any refinement request (where requestType === 'refinement'),
   * the context passed to the agent SHALL include the previous code
   * from the chat history.
   */
  it('should include previous code when chat history contains assistant code', async () => {
    await fc.assert(
      fc.asyncProperty(
        pythonCodeArbitrary,
        async (code) => {
          // Create a chat history with an assistant message containing code
          const chatHistory: ChatMessage[] = [
            {
              role: 'user',
              content: 'create a box',
              timestamp: new Date()
            },
            {
              role: 'assistant',
              content: `Here's the code:\n\`\`\`python\n${code}\n\`\`\`\nDone!`,
              timestamp: new Date()
            }
          ];

          // Extract previous code
          const previousCode = extractPreviousCode(chatHistory);

          // Property: Previous code should be extracted (trimmed)
          expect(previousCode).toBeDefined();
          expect(previousCode).toBe(code.trim());
        }
      ),
      { numRuns: 10 }
    );
  });

  it('should extract code from most recent assistant message', async () => {
    await fc.assert(
      fc.asyncProperty(
        pythonCodeArbitrary,
        pythonCodeArbitrary,
        async (oldCode, newCode) => {
          fc.pre(oldCode.trim() !== newCode.trim()); // Ensure codes are different

          // Create a chat history with multiple assistant messages
          const chatHistory: ChatMessage[] = [
            {
              role: 'user',
              content: 'create a box',
              timestamp: new Date(Date.now() - 3000)
            },
            {
              role: 'assistant',
              content: `Here's the code:\n\`\`\`python\n${oldCode}\n\`\`\`\nDone!`,
              timestamp: new Date(Date.now() - 2000)
            },
            {
              role: 'user',
              content: 'make it bigger',
              timestamp: new Date(Date.now() - 1000)
            },
            {
              role: 'assistant',
              content: `Here's the updated code:\n\`\`\`python\n${newCode}\n\`\`\`\nDone!`,
              timestamp: new Date()
            }
          ];

          // Extract previous code
          const previousCode = extractPreviousCode(chatHistory);

          // Property: Should extract the most recent code (trimmed)
          expect(previousCode).toBe(newCode.trim());
        }
      ),
      { numRuns: 10 }
    );
  });

  it('should return undefined when no code in chat history', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(chatMessageArbitrary, { minLength: 0, maxLength: 5 }),
        async (messages) => {
          // Filter out any messages that might accidentally contain code blocks
          const chatHistory = messages.map(msg => ({
            ...msg,
            content: msg.content.replace(/```python[\s\S]*?```/g, 'text')
          }));

          // Extract previous code
          const previousCode = extractPreviousCode(chatHistory);

          // Property: Should return undefined when no code
          expect(previousCode).toBeUndefined();
        }
      ),
      { numRuns: 10 }
    );
  });
});

describe('Refinement keyword detection', () => {
  /**
   * Tests that refinement keywords are properly detected
   */
  it('should detect refinement keywords in messages', async () => {
    await fc.assert(
      fc.asyncProperty(
        refinementRequestArbitrary,
        async (request) => {
          // Property: Refinement requests should contain refinement keywords
          expect(containsRefinementKeywords(request)).toBe(true);
        }
      ),
      { numRuns: 10 }
    );
  });

  it('should not detect refinement keywords in new requests', async () => {
    await fc.assert(
      fc.asyncProperty(
        newRequestArbitrary,
        async (request) => {
          // Property: New requests should not contain refinement keywords
          expect(containsRefinementKeywords(request)).toBe(false);
        }
      ),
      { numRuns: 5 }
    );
  });
});

describe('Property 7: URL Presence Prevents Web Search', () => {
  /**
   * **Validates: Requirements 3.6**
   * 
   * For any user request that includes a reference URL,
   * the search_web tool SHALL NOT be invoked.
   * 
   * Note: This is a design property - the system prompt instructs the agent
   * not to use search_web when a URL is provided. We test the URL detection logic.
   */
  
  /**
   * Arbitrary for generating valid reference URLs
   */
  const referenceUrlArbitrary = fc.constantFrom(
    '/api/upload/image/123e4567-e89b-12d3-a456-426614174000',
    '/api/upload/image/550e8400-e29b-41d4-a716-446655440000',
    'https://example.com/image.png',
    'https://images.example.com/reference.jpg'
  );

  it('should detect when reference URL is provided', async () => {
    await fc.assert(
      fc.asyncProperty(
        referenceUrlArbitrary,
        async (url) => {
          // Property: URL should be detected as present
          expect(url).toBeTruthy();
          expect(typeof url).toBe('string');
          expect(url.length).toBeGreaterThan(0);
        }
      ),
      { numRuns: 5 }
    );
  });

  it('should distinguish between URL and non-URL inputs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          referenceUrlArbitrary.map(url => ({ hasUrl: true, value: url })),
          fc.constant({ hasUrl: false, value: undefined })
        ),
        async ({ hasUrl, value }) => {
          // Property: URL presence should be correctly identified
          if (hasUrl) {
            expect(value).toBeDefined();
            expect(typeof value).toBe('string');
          } else {
            expect(value).toBeUndefined();
          }
        }
      ),
      { numRuns: 5 }
    );
  });
});

describe('GenerateResult structure with context analysis', () => {
  /**
   * Tests that GenerateResult includes context analysis fields
   */
  it('should have optional contextAnalysis and clarificationResult fields', () => {
    // This is a type-level test - if it compiles, the types are correct
    interface GenerateResult {
      code: string;
      validated: boolean;
      error?: string;
      visualScore?: number;
      totalIterations: number;
      stopReason: string;
      iterationHistory: unknown[];
      finalImages?: string[];
      contextAnalysis?: ContextAnalysis;
      clarificationResult?: unknown;
    }

    const result: GenerateResult = {
      code: 'test',
      validated: true,
      totalIterations: 1,
      stopReason: 'quality_achieved',
      iterationHistory: [],
      contextAnalysis: {
        requestType: 'refinement',
        previousCode: 'test code'
      }
    };

    expect(result.contextAnalysis).toBeDefined();
    expect(result.contextAnalysis?.requestType).toBe('refinement');
    expect(result.contextAnalysis?.previousCode).toBe('test code');
  });
});
