import { describe, it, expect } from 'vitest';
import { AGENT_SYSTEM_PROMPT, buildContextPrompt } from '../prompts';

describe('Agent System Prompt', () => {
  describe('visual evaluation workflow', () => {
    it('contains evaluate_visual workflow instructions', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('evaluate_visual');
      expect(AGENT_SYSTEM_PROMPT).toContain('AFTER validation succeeds');
      expect(AGENT_SYSTEM_PROMPT).toContain('call evaluate_visual');
    });

    it('contains score threshold instructions for modifying code', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('score < 7');
      expect(AGENT_SYSTEM_PROMPT).toContain('modify');
    });

    it('contains score threshold instructions for stopping', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('score >= 8');
      expect(AGENT_SYSTEM_PROMPT).toContain('stop');
    });

    it('contains max iterations limit (10)', () => {
      // The prompt uses MAX_ITERATIONS env var which defaults to 10
      expect(AGENT_SYSTEM_PROMPT).toContain('10');
      expect(AGENT_SYSTEM_PROMPT).toContain('total iterations');
    });

    it('contains visual feedback analysis instructions', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('VISUAL FEEDBACK RULES');
      expect(AGENT_SYSTEM_PROMPT).toContain('issues');
      expect(AGENT_SYSTEM_PROMPT).toContain('suggestions');
    });

    it('instructs to read issues and suggestions', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('Read the issues and suggestions');
    });

    it('provides guidance for different score ranges', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('score is low');
      expect(AGENT_SYSTEM_PROMPT).toContain('score is medium');
      expect(AGENT_SYSTEM_PROMPT).toContain('score is close');
    });
  });

  describe('workflow steps', () => {
    it('includes step 8 for visual evaluation after validation', () => {
      expect(AGENT_SYSTEM_PROMPT).toMatch(/8\.\s*AFTER validation succeeds.*evaluate_visual/);
    });

    it('includes step 10 for analyzing feedback', () => {
      expect(AGENT_SYSTEM_PROMPT).toMatch(/10\.\s*If visual score < 7/);
    });

    it('includes step 11 for iteration loop', () => {
      expect(AGENT_SYSTEM_PROMPT).toMatch(/11\.\s*Repeat until score >= 8/);
    });

    it('includes step 12 for returning result', () => {
      expect(AGENT_SYSTEM_PROMPT).toMatch(/12\.\s*Return your best result/);
    });
  });

  describe('validation requirements', () => {
    it('still requires validate_code before returning code', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('MANDATORY');
      expect(AGENT_SYSTEM_PROMPT).toContain('validate_code');
      expect(AGENT_SYSTEM_PROMPT).toContain('never skip');
    });

    it('requires evaluate_visual after validation succeeds', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('After validation succeeds, ALWAYS call evaluate_visual');
    });
  });

  describe('looksCorrect flag', () => {
    it('mentions looksCorrect in stopping condition', () => {
      expect(AGENT_SYSTEM_PROMPT).toContain('looksCorrect');
    });
  });
});

describe('buildContextPrompt', () => {
  it('returns empty string when no docs or examples', () => {
    expect(buildContextPrompt([], [])).toBe('');
  });

  it('includes docs when provided', () => {
    const result = buildContextPrompt(['doc1', 'doc2'], []);
    expect(result).toContain('RELEVANT DOCUMENTATION');
    expect(result).toContain('doc1');
    expect(result).toContain('doc2');
  });

  it('includes examples when provided', () => {
    const result = buildContextPrompt([], ['example1', 'example2']);
    expect(result).toContain('SIMILAR EXAMPLES');
    expect(result).toContain('example1');
    expect(result).toContain('example2');
  });

  it('includes both docs and examples when provided', () => {
    const result = buildContextPrompt(['doc'], ['example']);
    expect(result).toContain('RELEVANT DOCUMENTATION');
    expect(result).toContain('SIMILAR EXAMPLES');
  });
});
