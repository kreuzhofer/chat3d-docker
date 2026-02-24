import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Unit tests for Clarifying Questions System
 *
 * Tests question generation for:
 * - Missing dimensions
 * - Unclear references
 * - Default assumption documentation
 *
 * @see Requirements 2.1, 2.2, 2.5
 */

// Mock OpenAI before importing
vi.mock('openai', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            choices: [{
              message: {
                content: JSON.stringify({
                  isAmbiguous: false,
                  questions: [],
                  canProceedWithDefaults: true
                })
              }
            }]
          })
        }
      }
    }))
  };
});

import {
  ClarifyingQuestionsSystem,
  detectAmbiguityIndicators,
  generateQuestionsFromIndicators,
  isAmbiguous,
  AmbiguityIndicators
} from '../clarifyingQuestions';
import type OpenAI from 'openai';

// Helper to create mock OpenAI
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

describe('ClarifyingQuestionsSystem', () => {
  describe('detectAmbiguityIndicators', () => {
    describe('missing dimensions detection', () => {
      it('detects vague size words without numbers', () => {
        const indicators = detectAmbiguityIndicators('Create a big box');
        expect(indicators.missingDimensions).toBe(true);
      });

      it('detects "something" as vague', () => {
        const indicators = detectAmbiguityIndicators('Make something nice');
        expect(indicators.missingDimensions).toBe(true);
      });

      it('does not flag requests with specific dimensions', () => {
        const indicators = detectAmbiguityIndicators('Create a box 100mm x 50mm');
        expect(indicators.missingDimensions).toBe(false);
      });

      it('detects "thing" as vague', () => {
        const indicators = detectAmbiguityIndicators('Build a thing');
        expect(indicators.missingDimensions).toBe(true);
      });
    });

    describe('unclear references detection', () => {
      it('detects "the same" as unclear reference', () => {
        const indicators = detectAmbiguityIndicators('Make the same thing');
        expect(indicators.unclearReferences).toBe(true);
      });

      it('detects "like that" as unclear reference', () => {
        const indicators = detectAmbiguityIndicators('Create something like that');
        expect(indicators.unclearReferences).toBe(true);
      });

      it('detects "the previous" as unclear reference', () => {
        const indicators = detectAmbiguityIndicators('Modify the previous design');
        expect(indicators.unclearReferences).toBe(true);
      });

      it('does not flag clear references', () => {
        const indicators = detectAmbiguityIndicators('Create a new cylinder');
        expect(indicators.unclearReferences).toBe(false);
      });
    });

    describe('multiple interpretations detection', () => {
      it('detects "or" as multiple interpretations', () => {
        const indicators = detectAmbiguityIndicators('Make it red or blue');
        expect(indicators.multipleInterpretations).toBe(true);
      });

      it('detects "maybe" as multiple interpretations', () => {
        const indicators = detectAmbiguityIndicators('Maybe add a handle');
        expect(indicators.multipleInterpretations).toBe(true);
      });

      it('detects "either" as multiple interpretations', () => {
        const indicators = detectAmbiguityIndicators('Either a box or cylinder');
        expect(indicators.multipleInterpretations).toBe(true);
      });
    });

    describe('domain-specific terms detection', () => {
      it('detects "fillet" as domain term', () => {
        const indicators = detectAmbiguityIndicators('Add a fillet to the edges');
        expect(indicators.domainSpecificTerms).toBe(true);
      });

      it('detects "chamfer" as domain term', () => {
        const indicators = detectAmbiguityIndicators('Apply chamfer to corners');
        expect(indicators.domainSpecificTerms).toBe(true);
      });

      it('detects "boolean" as domain term', () => {
        const indicators = detectAmbiguityIndicators('Use boolean union');
        expect(indicators.domainSpecificTerms).toBe(true);
      });

      it('does not flag common words', () => {
        const indicators = detectAmbiguityIndicators('Create a simple box');
        expect(indicators.domainSpecificTerms).toBe(false);
      });
    });

    describe('conflicting requirements detection', () => {
      it('detects "but also" as conflicting', () => {
        const indicators = detectAmbiguityIndicators('Make it small but also large');
        expect(indicators.conflictingRequirements).toBe(true);
      });

      it('detects "but not" as conflicting', () => {
        const indicators = detectAmbiguityIndicators('Add details but not too many');
        expect(indicators.conflictingRequirements).toBe(true);
      });

      it('detects "but without" as conflicting', () => {
        const indicators = detectAmbiguityIndicators('Copy it but without the handle');
        expect(indicators.conflictingRequirements).toBe(true);
      });
    });
  });

  describe('isAmbiguous', () => {
    it('returns false when no indicators are true', () => {
      const indicators: AmbiguityIndicators = {
        missingDimensions: false,
        unclearReferences: false,
        multipleInterpretations: false,
        domainSpecificTerms: false,
        conflictingRequirements: false
      };
      expect(isAmbiguous(indicators)).toBe(false);
    });

    it('returns false when only one indicator is true', () => {
      const indicators: AmbiguityIndicators = {
        missingDimensions: true,
        unclearReferences: false,
        multipleInterpretations: false,
        domainSpecificTerms: false,
        conflictingRequirements: false
      };
      expect(isAmbiguous(indicators)).toBe(false);
    });

    it('returns true when two indicators are true', () => {
      const indicators: AmbiguityIndicators = {
        missingDimensions: true,
        unclearReferences: true,
        multipleInterpretations: false,
        domainSpecificTerms: false,
        conflictingRequirements: false
      };
      expect(isAmbiguous(indicators)).toBe(true);
    });

    it('returns true when all indicators are true', () => {
      const indicators: AmbiguityIndicators = {
        missingDimensions: true,
        unclearReferences: true,
        multipleInterpretations: true,
        domainSpecificTerms: true,
        conflictingRequirements: true
      };
      expect(isAmbiguous(indicators)).toBe(true);
    });
  });

  describe('generateQuestionsFromIndicators', () => {
    describe('question generation for missing dimensions', () => {
      it('generates dimension question when missingDimensions is true', () => {
        const indicators: AmbiguityIndicators = {
          missingDimensions: true,
          unclearReferences: false,
          multipleInterpretations: false,
          domainSpecificTerms: false,
          conflictingRequirements: false
        };

        const questions = generateQuestionsFromIndicators('Create a box', indicators);

        expect(questions.length).toBe(1);
        expect(questions[0].question).toContain('dimensions');
        expect(questions[0].reason).toBeTruthy();
        expect(questions[0].options).toBeDefined();
        expect(questions[0].defaultBehavior).toBeTruthy();
      });
    });

    describe('question generation for unclear references', () => {
      it('generates clarification question when unclearReferences is true', () => {
        const indicators: AmbiguityIndicators = {
          missingDimensions: false,
          unclearReferences: true,
          multipleInterpretations: false,
          domainSpecificTerms: false,
          conflictingRequirements: false
        };

        const questions = generateQuestionsFromIndicators('Make it like that', indicators);

        expect(questions.length).toBe(1);
        expect(questions[0].question).toContain('clarify');
        expect(questions[0].reason).toContain('referencing');
      });
    });

    describe('default assumption documentation', () => {
      it('includes defaultBehavior for dimension questions', () => {
        const indicators: AmbiguityIndicators = {
          missingDimensions: true,
          unclearReferences: false,
          multipleInterpretations: false,
          domainSpecificTerms: false,
          conflictingRequirements: false
        };

        const questions = generateQuestionsFromIndicators('Create something', indicators);

        expect(questions[0].defaultBehavior).toBeTruthy();
        expect(questions[0].defaultBehavior).toContain('default');
      });

      it('includes defaultBehavior for reference questions', () => {
        const indicators: AmbiguityIndicators = {
          missingDimensions: false,
          unclearReferences: true,
          multipleInterpretations: false,
          domainSpecificTerms: false,
          conflictingRequirements: false
        };

        const questions = generateQuestionsFromIndicators('Like before', indicators);

        expect(questions[0].defaultBehavior).toBeTruthy();
      });

      it('includes defaultBehavior for interpretation questions', () => {
        const indicators: AmbiguityIndicators = {
          missingDimensions: false,
          unclearReferences: false,
          multipleInterpretations: true,
          domainSpecificTerms: false,
          conflictingRequirements: false
        };

        const questions = generateQuestionsFromIndicators('Red or blue', indicators);

        expect(questions[0].defaultBehavior).toBeTruthy();
      });
    });
  });

  describe('ClarifyingQuestionsSystem class', () => {
    describe('detectAmbiguity', () => {
      it('returns shouldAsk=false when disabled', async () => {
        const system = new ClarifyingQuestionsSystem({ enabled: false });

        const result = await system.detectAmbiguity('Create something vague');

        expect(result.shouldAsk).toBe(false);
        expect(result.questions).toHaveLength(0);
        expect(result.canProceedWithDefaults).toBe(true);
      });

      it('returns questions for ambiguous requests', async () => {
        const system = new ClarifyingQuestionsSystem({ enabled: true });

        // This request has multiple ambiguity indicators
        const result = await system.detectAmbiguity('Make something like that but different');

        expect(result.shouldAsk).toBe(true);
        expect(result.questions.length).toBeGreaterThan(0);
      });

      it('respects maxQuestions limit', async () => {
        const system = new ClarifyingQuestionsSystem({
          enabled: true,
          maxQuestions: 1
        });

        // Request with multiple ambiguity indicators
        const result = await system.detectAmbiguity('Make something like that but also different or maybe the same');

        expect(result.questions.length).toBeLessThanOrEqual(1);
      });

      it('includes defaultAssumptions when ambiguous', async () => {
        const system = new ClarifyingQuestionsSystem({ enabled: true });

        const result = await system.detectAmbiguity('Create something big like before');

        if (result.shouldAsk) {
          expect(result.defaultAssumptions).toBeDefined();
          expect(result.defaultAssumptions!.length).toBeGreaterThan(0);
        }
      });
    });

    describe('generateQuestions', () => {
      it('returns array of questions', async () => {
        const system = new ClarifyingQuestionsSystem({ enabled: true });

        const questions = await system.generateQuestions('Make something vague like that');

        expect(Array.isArray(questions)).toBe(true);
      });

      it('returns empty array for clear requests', async () => {
        const system = new ClarifyingQuestionsSystem({ enabled: true });

        const questions = await system.generateQuestions('Create a box with dimensions 100mm x 50mm x 25mm');

        expect(questions.length).toBe(0);
      });
    });

    describe('configuration', () => {
      it('isEnabled returns correct state', () => {
        const enabledSystem = new ClarifyingQuestionsSystem({ enabled: true });
        const disabledSystem = new ClarifyingQuestionsSystem({ enabled: false });

        expect(enabledSystem.isEnabled()).toBe(true);
        expect(disabledSystem.isEnabled()).toBe(false);
      });

      it('getMaxQuestions returns configured value', () => {
        const system = new ClarifyingQuestionsSystem({ maxQuestions: 3 });

        expect(system.getMaxQuestions()).toBe(3);
      });
    });
  });
});
