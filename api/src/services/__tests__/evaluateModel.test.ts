/**
 * Unit tests for evaluateModel function with mocked OpenAI
 * 
 * These tests verify the evaluateModel function behavior without making real API calls.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Create mock before importing the module
const mockCreate = vi.fn();

vi.mock('openai', () => {
  return {
    default: class MockOpenAI {
      chat = {
        completions: {
          create: mockCreate
        }
      };
    }
  };
});

// Import after mocking
import { evaluateModel } from '../visualEval';

describe('evaluateModel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('input validation', () => {
    it('returns error result for empty images array', async () => {
      const result = await evaluateModel('Create a mug', []);

      expect(result.score).toBe(1);
      expect(result.issues).toContain('No images provided for evaluation');
      expect(result.looksCorrect).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns error result for undefined images', async () => {
      const result = await evaluateModel('Create a mug', undefined as unknown as string[]);

      expect(result.score).toBe(1);
      expect(result.issues).toContain('No images provided for evaluation');
      expect(result.looksCorrect).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns error result for empty prompt', async () => {
      const result = await evaluateModel('', ['imageData']);

      expect(result.score).toBe(1);
      expect(result.issues).toContain('No prompt provided for evaluation');
      expect(result.looksCorrect).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns error result for undefined prompt', async () => {
      const result = await evaluateModel(undefined as unknown as string, ['imageData']);

      expect(result.score).toBe(1);
      expect(result.issues).toContain('No prompt provided for evaluation');
      expect(result.looksCorrect).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });
  });

  describe('successful evaluation flow', () => {
    /**
     * Validates: Requirements 1.1, 1.2
     */
    it('returns evaluation result for valid inputs', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 8,
              issues: ['Minor proportion issue'],
              suggestions: ['Adjust width parameter']
            })
          }
        }]
      });

      const result = await evaluateModel(
        'Create a coffee mug',
        ['base64ImageData1', 'base64ImageData2']
      );

      expect(result.score).toBe(8);
      expect(result.issues).toEqual(['Minor proportion issue']);
      expect(result.suggestions).toEqual(['Adjust width parameter']);
      expect(result.looksCorrect).toBe(true);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it('handles perfect score response', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 10,
              issues: [],
              suggestions: []
            })
          }
        }]
      });

      const result = await evaluateModel('Create a box', ['imageData']);

      expect(result.score).toBe(10);
      expect(result.issues).toEqual([]);
      expect(result.looksCorrect).toBe(true);
    });

    it('handles low score response', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 3,
              issues: ['Shape is completely wrong', 'Missing all features'],
              suggestions: ['Start over with correct base shape']
            })
          }
        }]
      });

      const result = await evaluateModel('Create a sphere', ['imageData']);

      expect(result.score).toBe(3);
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('reference image inclusion', () => {
    /**
     * Validates: Requirements 3.1
     */
    it('includes reference image in API request when provided', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 7,
              issues: [],
              suggestions: []
            })
          }
        }]
      });

      await evaluateModel(
        'Create a mug like the reference',
        ['modelImage'],
        'referenceImageData'
      );

      expect(mockCreate).toHaveBeenCalledTimes(1);
      const callArgs = mockCreate.mock.calls[0][0];
      
      // Check that the user message content includes the reference image
      const userMessage = callArgs.messages.find((m: { role: string }) => m.role === 'user');
      expect(userMessage).toBeDefined();
      
      // Content should be an array with image_url entries
      const content = userMessage.content;
      expect(Array.isArray(content)).toBe(true);
      
      // Should have reference image text and image
      const hasReferenceText = content.some(
        (c: { type: string; text?: string }) => c.type === 'text' && c.text?.includes('Reference')
      );
      expect(hasReferenceText).toBe(true);
      
      // Should have at least 2 images (model + reference)
      const imageCount = content.filter((c: { type: string }) => c.type === 'image_url').length;
      expect(imageCount).toBeGreaterThanOrEqual(2);
    });

    it('does not include reference image when not provided', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 8,
              issues: [],
              suggestions: []
            })
          }
        }]
      });

      await evaluateModel('Create a box', ['modelImage']);

      const callArgs = mockCreate.mock.calls[0][0];
      const userMessage = callArgs.messages.find((m: { role: string }) => m.role === 'user');
      const content = userMessage.content;
      
      // Should NOT have reference image text
      const hasReferenceText = content.some(
        (c: { type: string; text?: string }) => c.type === 'text' && c.text?.includes('Reference')
      );
      expect(hasReferenceText).toBe(false);
      
      // Should have only 1 image (model only)
      const imageCount = content.filter((c: { type: string }) => c.type === 'image_url').length;
      expect(imageCount).toBe(1);
    });
  });

  describe('API error handling', () => {
    /**
     * Validates: Requirements 5.1
     */
    it('returns error result when API call fails', async () => {
      mockCreate.mockRejectedValueOnce(new Error('API rate limit exceeded'));

      const result = await evaluateModel('Create a mug', ['imageData']);

      expect(result.score).toBe(1);
      expect(result.issues[0]).toContain('API error');
      expect(result.issues[0]).toContain('rate limit');
      expect(result.looksCorrect).toBe(false);
    });

    it('returns error result when API returns empty response', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: null
          }
        }]
      });

      const result = await evaluateModel('Create a mug', ['imageData']);

      expect(result.score).toBe(1);
      expect(result.issues[0]).toContain('Empty response');
      expect(result.looksCorrect).toBe(false);
    });

    it('returns error result when API returns no choices', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: []
      });

      const result = await evaluateModel('Create a mug', ['imageData']);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('timeout handling', () => {
    /**
     * Validates: Requirements 5.2
     */
    it('returns timeout error when API call is aborted', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockCreate.mockRejectedValueOnce(abortError);

      const result = await evaluateModel('Create a mug', ['imageData']);

      expect(result.score).toBe(1);
      expect(result.issues).toContain('Evaluation timeout exceeded');
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('image format handling', () => {
    it('handles images with data URL prefix', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({ score: 8, issues: [], suggestions: [] })
          }
        }]
      });

      await evaluateModel('Create a box', ['data:image/png;base64,abc123']);

      const callArgs = mockCreate.mock.calls[0][0];
      const userMessage = callArgs.messages.find((m: { role: string }) => m.role === 'user');
      const imageContent = userMessage.content.find((c: { type: string }) => c.type === 'image_url');
      
      // Should preserve the data URL as-is
      expect(imageContent.image_url.url).toBe('data:image/png;base64,abc123');
    });

    it('adds data URL prefix to raw base64 images', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({ score: 8, issues: [], suggestions: [] })
          }
        }]
      });

      await evaluateModel('Create a box', ['rawBase64Data']);

      const callArgs = mockCreate.mock.calls[0][0];
      const userMessage = callArgs.messages.find((m: { role: string }) => m.role === 'user');
      const imageContent = userMessage.content.find((c: { type: string }) => c.type === 'image_url');
      
      // Should add the data URL prefix
      expect(imageContent.image_url.url).toBe('data:image/png;base64,rawBase64Data');
    });
  });

  describe('API request structure', () => {
    it('uses gpt-4o model', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({ score: 8, issues: [], suggestions: [] })
          }
        }]
      });

      await evaluateModel('Create a box', ['imageData']);

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.model).toBe('gpt-4o');
    });

    it('requests JSON response format', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({ score: 8, issues: [], suggestions: [] })
          }
        }]
      });

      await evaluateModel('Create a box', ['imageData']);

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.response_format).toEqual({ type: 'json_object' });
    });

    it('includes system prompt with evaluation instructions', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({ score: 8, issues: [], suggestions: [] })
          }
        }]
      });

      await evaluateModel('Create a coffee mug', ['imageData']);

      const callArgs = mockCreate.mock.calls[0][0];
      const systemMessage = callArgs.messages.find((m: { role: string }) => m.role === 'system');
      
      expect(systemMessage).toBeDefined();
      expect(systemMessage.content).toContain('Create a coffee mug');
      expect(systemMessage.content).toContain('1-10');
    });
  });
});


describe('evaluateModel - Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Integration test for full evaluation flow
   * Validates: Requirements 1.2
   */
  describe('full evaluation flow', () => {
    it('completes full evaluation with valid prompt and images', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 8,
              issues: ['Handle could be thicker'],
              suggestions: ['Increase handle_thickness parameter to 10mm']
            })
          }
        }]
      });

      const result = await evaluateModel(
        'Create a coffee mug with a comfortable handle',
        ['base64EncodedFrontView', 'base64EncodedTopView', 'base64EncodedIsometricView']
      );

      // Verify complete EvaluationResult structure
      expect(result).toEqual({
        score: 8,
        issues: ['Handle could be thicker'],
        suggestions: ['Increase handle_thickness parameter to 10mm'],
        looksCorrect: true
      });

      // Verify API was called correctly
      expect(mockCreate).toHaveBeenCalledTimes(1);
      const callArgs = mockCreate.mock.calls[0][0];
      
      // Verify model
      expect(callArgs.model).toBe('gpt-4o');
      
      // Verify messages structure
      expect(callArgs.messages).toHaveLength(2);
      expect(callArgs.messages[0].role).toBe('system');
      expect(callArgs.messages[1].role).toBe('user');
      
      // Verify system prompt contains user request
      expect(callArgs.messages[0].content).toContain('coffee mug');
      
      // Verify all 3 images are included
      const userContent = callArgs.messages[1].content;
      const imageCount = userContent.filter((c: { type: string }) => c.type === 'image_url').length;
      expect(imageCount).toBe(3);
      
      // Verify JSON response format requested
      expect(callArgs.response_format).toEqual({ type: 'json_object' });
    });

    it('completes full evaluation with reference image', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 6,
              issues: ['Shape differs from reference', 'Handle position incorrect'],
              suggestions: ['Rotate handle 45 degrees', 'Adjust body proportions']
            })
          }
        }]
      });

      const result = await evaluateModel(
        'Create a mug matching the reference image',
        ['modelFrontView', 'modelSideView'],
        'referenceImageBase64'
      );

      // Verify result
      expect(result.score).toBe(6);
      expect(result.looksCorrect).toBe(false);
      expect(result.issues).toHaveLength(2);
      expect(result.suggestions).toHaveLength(2);

      // Verify API was called
      expect(mockCreate).toHaveBeenCalledTimes(1);
      
      // Verify reference image was included in the request
      const callArgs = mockCreate.mock.calls[0][0];
      const userContent = callArgs.messages[1].content;
      
      // Should have 3 images total (2 model + 1 reference)
      const imageCount = userContent.filter((c: { type: string }) => c.type === 'image_url').length;
      expect(imageCount).toBe(3);
      
      // System prompt should include reference comparison instructions
      expect(callArgs.messages[0].content.toLowerCase()).toContain('reference');
    });

    it('handles edge case of score exactly at threshold', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 7,
              issues: ['Minor edge rounding needed'],
              suggestions: ['Add 1mm fillet to top edge']
            })
          }
        }]
      });

      const result = await evaluateModel('Create a box', ['imageData']);

      // Score of 7 should result in looksCorrect = true
      expect(result.score).toBe(7);
      expect(result.looksCorrect).toBe(true);
    });

    it('handles edge case of score just below threshold', async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              score: 6,
              issues: ['Proportions are off'],
              suggestions: ['Adjust width to height ratio']
            })
          }
        }]
      });

      const result = await evaluateModel('Create a box', ['imageData']);

      // Score of 6 should result in looksCorrect = false
      expect(result.score).toBe(6);
      expect(result.looksCorrect).toBe(false);
    });
  });
});
