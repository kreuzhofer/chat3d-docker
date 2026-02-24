import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Unit tests for Context Analyzer
 *
 * Tests the context analyzer's ability to:
 * - Detect new requests vs refinement requests
 * - Extract code from chat history
 * - Identify refinement keywords
 *
 * @see Requirements 1.1, 1.4
 */

// Mock OpenAI before importing the module
vi.mock('openai', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            choices: [{
              message: {
                content: JSON.stringify({
                  requestType: 'new',
                  searchSuggestions: []
                })
              }
            }]
          })
        }
      }
    }))
  };
});

// Import after mocking
import {
  ContextAnalyzer,
  ChatMessage,
  extractCodeFromMessage,
  extractPreviousCode,
  containsRefinementKeywords
} from '../contextAnalyzer';
import type OpenAI from 'openai';

// Helper to create mock OpenAI client
const createMockOpenAI = (response: Record<string, unknown>) => {
  return {
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{
            message: {
              content: JSON.stringify(response)
            }
          }]
        })
      }
    }
  } as unknown as OpenAI;
};

// Helper to create a chat message
const createMessage = (
  role: 'user' | 'assistant',
  content: string,
  code?: string
): ChatMessage => ({
  role,
  content,
  code,
  timestamp: new Date()
});

describe('ContextAnalyzer', () => {
  describe('extractCodeFromMessage', () => {
    it('extracts Python code from a code block', () => {
      const content = `Here's the code:
\`\`\`python
with BuildPart() as part:
    Box(50, 30, 20)
root_part = part.part
\`\`\`
Done!`;

      const code = extractCodeFromMessage(content);
      expect(code).toBe(`with BuildPart() as part:
    Box(50, 30, 20)
root_part = part.part`);
    });

    it('returns undefined when no code block is present', () => {
      const content = 'This is just a regular message without any code.';
      const code = extractCodeFromMessage(content);
      expect(code).toBeUndefined();
    });

    it('extracts code from message with multiple paragraphs', () => {
      const content = `I've created a simple box for you.

\`\`\`python
from build123d import *

with BuildPart() as part:
    Box(100, 50, 25)

root_part = part.part
\`\`\`

Let me know if you'd like any changes!`;

      const code = extractCodeFromMessage(content);
      expect(code).toContain('from build123d import *');
      expect(code).toContain('Box(100, 50, 25)');
    });

    it('handles empty code blocks', () => {
      const content = `\`\`\`python
\`\`\``;
      const code = extractCodeFromMessage(content);
      expect(code).toBe('');
    });

    it('only extracts the first Python code block', () => {
      const content = `First block:
\`\`\`python
code_one = 1
\`\`\`

Second block:
\`\`\`python
code_two = 2
\`\`\``;

      const code = extractCodeFromMessage(content);
      expect(code).toBe('code_one = 1');
    });

    it('ignores non-Python code blocks', () => {
      const content = `\`\`\`javascript
const x = 1;
\`\`\``;

      const code = extractCodeFromMessage(content);
      expect(code).toBeUndefined();
    });
  });

  describe('extractPreviousCode', () => {
    it('returns undefined for empty chat history', () => {
      const code = extractPreviousCode([]);
      expect(code).toBeUndefined();
    });

    it('extracts code from the most recent assistant message', () => {
      const history: ChatMessage[] = [
        createMessage('user', 'Create a box'),
        createMessage('assistant', '```python\nBox(10, 10, 10)\n```'),
        createMessage('user', 'Make it bigger'),
        createMessage('assistant', '```python\nBox(50, 50, 50)\n```')
      ];

      const code = extractPreviousCode(history);
      expect(code).toBe('Box(50, 50, 50)');
    });

    it('uses pre-extracted code property if available', () => {
      const history: ChatMessage[] = [
        createMessage('user', 'Create a box'),
        createMessage('assistant', 'Here is your code', 'PreExtractedCode()')
      ];

      const code = extractPreviousCode(history);
      expect(code).toBe('PreExtractedCode()');
    });

    it('falls back to content extraction if code property is missing', () => {
      const history: ChatMessage[] = [
        createMessage('user', 'Create a box'),
        createMessage('assistant', '```python\nExtractedFromContent()\n```')
      ];

      const code = extractPreviousCode(history);
      expect(code).toBe('ExtractedFromContent()');
    });

    it('skips user messages when looking for code', () => {
      const history: ChatMessage[] = [
        createMessage('assistant', '```python\nOldCode()\n```'),
        createMessage('user', '```python\nUserCode()\n```')
      ];

      const code = extractPreviousCode(history);
      expect(code).toBe('OldCode()');
    });

    it('returns undefined if no assistant messages have code', () => {
      const history: ChatMessage[] = [
        createMessage('user', 'Hello'),
        createMessage('assistant', 'Hi there! How can I help?'),
        createMessage('user', 'Create something')
      ];

      const code = extractPreviousCode(history);
      expect(code).toBeUndefined();
    });

    it('finds code in older messages if recent ones have none', () => {
      const history: ChatMessage[] = [
        createMessage('assistant', '```python\nOldCode()\n```'),
        createMessage('user', 'Thanks'),
        createMessage('assistant', 'You are welcome!')
      ];

      const code = extractPreviousCode(history);
      expect(code).toBe('OldCode()');
    });
  });

  describe('containsRefinementKeywords', () => {
    describe('detects "make it" keyword', () => {
      it('detects "make it bigger"', () => {
        expect(containsRefinementKeywords('make it bigger')).toBe(true);
      });

      it('detects "Make it red"', () => {
        expect(containsRefinementKeywords('Make it red')).toBe(true);
      });

      it('detects "can you make it taller?"', () => {
        expect(containsRefinementKeywords('can you make it taller?')).toBe(true);
      });
    });

    describe('detects "change" keyword', () => {
      it('detects "change the color"', () => {
        expect(containsRefinementKeywords('change the color')).toBe(true);
      });

      it('detects "Change it to blue"', () => {
        expect(containsRefinementKeywords('Change it to blue')).toBe(true);
      });

      it('detects "please change the size"', () => {
        expect(containsRefinementKeywords('please change the size')).toBe(true);
      });
    });

    describe('detects "adjust" keyword', () => {
      it('detects "adjust the height"', () => {
        expect(containsRefinementKeywords('adjust the height')).toBe(true);
      });

      it('detects "Adjust the proportions"', () => {
        expect(containsRefinementKeywords('Adjust the proportions')).toBe(true);
      });

      it('detects "can you adjust it?"', () => {
        expect(containsRefinementKeywords('can you adjust it?')).toBe(true);
      });
    });

    describe('detects "instead" keyword', () => {
      it('detects "use a cylinder instead"', () => {
        expect(containsRefinementKeywords('use a cylinder instead')).toBe(true);
      });

      it('detects "Instead of a box"', () => {
        expect(containsRefinementKeywords('Instead of a box')).toBe(true);
      });
    });

    describe('detects "but" keyword', () => {
      it('detects "same but bigger"', () => {
        expect(containsRefinementKeywords('same but bigger')).toBe(true);
      });

      it('detects "keep it but add a hole"', () => {
        expect(containsRefinementKeywords('keep it but add a hole')).toBe(true);
      });
    });

    describe('detects other refinement keywords', () => {
      it('detects "modify"', () => {
        expect(containsRefinementKeywords('modify the shape')).toBe(true);
      });

      it('detects "update"', () => {
        expect(containsRefinementKeywords('update the dimensions')).toBe(true);
      });

      it('detects "fix"', () => {
        expect(containsRefinementKeywords('fix the alignment')).toBe(true);
      });

      it('detects "tweak"', () => {
        expect(containsRefinementKeywords('tweak the corners')).toBe(true);
      });

      it('detects "more"', () => {
        expect(containsRefinementKeywords('more rounded')).toBe(true);
      });

      it('detects "less"', () => {
        expect(containsRefinementKeywords('less tall')).toBe(true);
      });

      it('detects "bigger"', () => {
        expect(containsRefinementKeywords('bigger please')).toBe(true);
      });

      it('detects "smaller"', () => {
        expect(containsRefinementKeywords('smaller version')).toBe(true);
      });

      it('detects "add"', () => {
        expect(containsRefinementKeywords('add a handle')).toBe(true);
      });

      it('detects "remove"', () => {
        expect(containsRefinementKeywords('remove the top')).toBe(true);
      });
    });

    describe('does not detect refinement in new requests', () => {
      it('returns false for "create a box"', () => {
        expect(containsRefinementKeywords('create a box')).toBe(false);
      });

      it('returns false for "make me a coffee mug"', () => {
        // Note: "make me" is different from "make it"
        expect(containsRefinementKeywords('make me a coffee mug')).toBe(false);
      });

      it('returns false for "design a phone case"', () => {
        expect(containsRefinementKeywords('design a phone case')).toBe(false);
      });

      it('returns false for "I want a simple cube"', () => {
        expect(containsRefinementKeywords('I want a simple cube')).toBe(false);
      });
    });

    it('is case insensitive', () => {
      expect(containsRefinementKeywords('MAKE IT BIGGER')).toBe(true);
      expect(containsRefinementKeywords('CHANGE THE COLOR')).toBe(true);
      expect(containsRefinementKeywords('Adjust It')).toBe(true);
    });
  });

  describe('ContextAnalyzer.analyze()', () => {
    describe('new request detection', () => {
      it('returns "new" for empty chat history (first message)', async () => {
        const mockOpenAI = createMockOpenAI({ requestType: 'new' });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const result = await analyzer.analyze('Create a simple box', []);

        expect(result.requestType).toBe('new');
      });

      it('returns "new" for explicit new request phrases', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'new',
          searchSuggestions: []
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Create a box'),
          createMessage('assistant', '```python\nBox(10, 10, 10)\n```')
        ];

        // Even with history, LLM determines it's a new request
        const result = await analyzer.analyze('Create a completely new cylinder', history);

        expect(result.requestType).toBe('new');
      });

      it('does not include previousCode for new requests', async () => {
        const mockOpenAI = createMockOpenAI({ requestType: 'new' });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const result = await analyzer.analyze('Create a box', []);

        expect(result.previousCode).toBeUndefined();
      });
    });

    describe('refinement detection', () => {
      it('returns "refinement" when LLM detects refinement intent', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'refinement',
          intendedChanges: ['make it bigger'],
          preservedAspects: ['overall shape']
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Create a box'),
          createMessage('assistant', '```python\nBox(10, 10, 10)\n```')
        ];

        const result = await analyzer.analyze('make it bigger', history);

        expect(result.requestType).toBe('refinement');
      });

      it('includes previousCode for refinement requests', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'refinement',
          intendedChanges: ['change color']
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Create a box'),
          createMessage('assistant', '```python\nBox(50, 50, 50)\n```')
        ];

        const result = await analyzer.analyze('change the color', history);

        expect(result.requestType).toBe('refinement');
        expect(result.previousCode).toBe('Box(50, 50, 50)');
      });

      it('includes intendedChanges for refinement requests', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'refinement',
          intendedChanges: ['increase height', 'add rounded corners'],
          preservedAspects: ['base dimensions']
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Create a box'),
          createMessage('assistant', '```python\nBox(10, 10, 10)\n```')
        ];

        const result = await analyzer.analyze('make it taller with rounded corners', history);

        expect(result.intendedChanges).toEqual(['increase height', 'add rounded corners']);
        expect(result.preservedAspects).toEqual(['base dimensions']);
      });
    });

    describe('keyword-based fallback', () => {
      it('falls back to keyword analysis when LLM fails', async () => {
        const failingMockOpenAI = {
          chat: {
            completions: {
              create: vi.fn().mockRejectedValue(new Error('API Error'))
            }
          }
        } as unknown as OpenAI;

        const analyzer = new ContextAnalyzer(failingMockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Create a box'),
          createMessage('assistant', '```python\nBox(10, 10, 10)\n```')
        ];

        // Should use keyword fallback and detect "make it" as refinement
        const result = await analyzer.analyze('make it bigger', history);

        expect(result.requestType).toBe('refinement');
        expect(result.previousCode).toBe('Box(10, 10, 10)');
      });

      it('keyword fallback returns "new" when no previous code exists', async () => {
        const failingMockOpenAI = {
          chat: {
            completions: {
              create: vi.fn().mockRejectedValue(new Error('API Error'))
            }
          }
        } as unknown as OpenAI;

        const analyzer = new ContextAnalyzer(failingMockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Hello'),
          createMessage('assistant', 'Hi! How can I help?')
        ];

        const result = await analyzer.analyze('make it bigger', history);

        // No previous code, so it's treated as new
        expect(result.requestType).toBe('new');
      });

      it('keyword fallback returns "ambiguous" when has code but no refinement keywords', async () => {
        const failingMockOpenAI = {
          chat: {
            completions: {
              create: vi.fn().mockRejectedValue(new Error('API Error'))
            }
          }
        } as unknown as OpenAI;

        const analyzer = new ContextAnalyzer(failingMockOpenAI, 'gpt-4o');

        const history: ChatMessage[] = [
          createMessage('user', 'Create a box'),
          createMessage('assistant', '```python\nBox(10, 10, 10)\n```')
        ];

        // Ambiguous: has previous code but message doesn't clearly indicate refinement
        const result = await analyzer.analyze('a cylinder', history);

        expect(result.requestType).toBe('ambiguous');
        expect(result.ambiguityReasons).toBeDefined();
        expect(result.suggestedQuestions).toBeDefined();
      });
    });

    describe('search suggestions', () => {
      it('includes search suggestions from LLM response', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'new',
          searchSuggestions: ['Tesla Cybertruck 3D model reference']
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const result = await analyzer.analyze('Create a Tesla Cybertruck', []);

        expect(result.searchSuggestions).toContain('Tesla Cybertruck 3D model reference');
      });

      it('generates search suggestions for product names', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'new',
          searchSuggestions: [] // Empty from LLM
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        const result = await analyzer.analyze('Create an Eames Chair', []);

        // Should have generated suggestions based on the message
        expect(result.searchSuggestions).toBeDefined();
      });
    });

    describe('ambiguous request handling', () => {
      it('returns "ambiguous" when LLM detects ambiguity', async () => {
        const mockOpenAI = createMockOpenAI({
          requestType: 'ambiguous',
          ambiguityReasons: ['Missing dimensions', 'Unclear shape'],
          suggestedQuestions: ['What size should it be?', 'What shape do you want?']
        });
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        // Need non-empty history to trigger LLM analysis (empty history returns 'new' immediately)
        const history: ChatMessage[] = [
          createMessage('user', 'Hello'),
          createMessage('assistant', 'Hi! How can I help you today?')
        ];

        const result = await analyzer.analyze('make something', history);

        expect(result.requestType).toBe('ambiguous');
        expect(result.ambiguityReasons).toEqual(['Missing dimensions', 'Unclear shape']);
        expect(result.suggestedQuestions).toEqual(['What size should it be?', 'What shape do you want?']);
      });
    });
  });
});
