/**
 * Unit tests for EventFilter class
 *
 * Tests the event filtering logic for hiding internal tool calls
 * and filtering intermediate models based on validation status.
 *
 * @see Requirements 4.5, 6.1, 6.2, 6.4, 6.5 (spec 008)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  EventFilter,
  EventFilterConfig,
  defaultFilterConfig,
} from '../eventFilter';
import {
  StreamEvent,
  ToolCallEvent,
  IntermediateModelEvent,
  ThinkingEvent,
  IterationEvent,
  ProgressEvent,
  PreviewImageEvent,
} from '../types';

describe('EventFilter', () => {
  let filter: EventFilter;

  beforeEach(() => {
    filter = new EventFilter();
  });

  describe('constructor', () => {
    it('should use default config when no config provided', () => {
      const config = filter.getConfig();
      expect(config).toEqual(defaultFilterConfig);
    });

    it('should use provided config', () => {
      const customConfig: EventFilterConfig = {
        hideToolCalls: ['customTool', 'anotherTool'],
        requireValidation: false,
        requireRender: false,
      };
      const customFilter = new EventFilter(customConfig);
      expect(customFilter.getConfig()).toEqual(customConfig);
    });
  });

  describe('defaultFilterConfig', () => {
    it('should have imageSearch in hidden tools list', () => {
      expect(defaultFilterConfig.hideToolCalls).toContain('imageSearch');
    });

    it('should require validation by default', () => {
      expect(defaultFilterConfig.requireValidation).toBe(true);
    });

    it('should require render by default', () => {
      expect(defaultFilterConfig.requireRender).toBe(true);
    });
  });

  describe('filter() - tool_call events', () => {
    it('should filter out imageSearch tool calls', () => {
      const event: ToolCallEvent = {
        type: 'tool_call',
        tool: 'imageSearch',
        input: { query: 'wooden chair' },
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toBeNull();
    });

    it('should pass through non-hidden tool calls', () => {
      const event: ToolCallEvent = {
        type: 'tool_call',
        tool: 'validateCode',
        input: { code: 'from build123d import *' },
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toEqual(event);
    });

    it('should filter out custom hidden tools', () => {
      const customFilter = new EventFilter({
        hideToolCalls: ['customTool'],
        requireValidation: true,
        requireRender: true,
      });

      const event: ToolCallEvent = {
        type: 'tool_call',
        tool: 'customTool',
        input: {},
        timestamp: Date.now(),
      };

      const result = customFilter.filter(event);
      expect(result).toBeNull();
    });

    it('should pass through tool calls not in hidden list', () => {
      const event: ToolCallEvent = {
        type: 'tool_call',
        tool: 'renderModel',
        input: { code: 'test' },
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toEqual(event);
    });
  });

  describe('filter() - intermediate_model events', () => {
    const createIntermediateModelEvent = (
      overrides: Partial<IntermediateModelEvent> = {}
    ): IntermediateModelEvent => ({
      type: 'intermediate_model',
      iteration: 1,
      code: 'from build123d import *',
      images: [{ angle: 'front', content: 'base64content' }],
      validation: { success: true },
      timestamp: Date.now(),
      ...overrides,
    });

    it('should pass through valid intermediate models with images', () => {
      const event = createIntermediateModelEvent();
      const result = filter.filter(event);
      expect(result).toEqual(event);
    });

    it('should filter out intermediate models with validation.success=false', () => {
      // Note: TypeScript enforces validation.success: true for IntermediateModelEvent
      // but we test the runtime behavior with a cast
      const event = createIntermediateModelEvent({
        validation: { success: false } as unknown as { success: true },
      });

      const result = filter.filter(event);
      expect(result).toBeNull();
    });

    it('should filter out intermediate models with empty images array', () => {
      const event = createIntermediateModelEvent({
        images: [],
      });

      const result = filter.filter(event);
      expect(result).toBeNull();
    });

    it('should filter out intermediate models with missing images', () => {
      const event = createIntermediateModelEvent();
      // @ts-expect-error - Testing runtime behavior with missing images
      delete event.images;

      const result = filter.filter(event);
      expect(result).toBeNull();
    });

    it('should pass through intermediate models when requireValidation is false', () => {
      const customFilter = new EventFilter({
        hideToolCalls: [],
        requireValidation: false,
        requireRender: true,
      });

      const event = createIntermediateModelEvent({
        validation: { success: false } as unknown as { success: true },
      });

      const result = customFilter.filter(event);
      expect(result).toEqual(event);
    });

    it('should pass through intermediate models when requireRender is false', () => {
      const customFilter = new EventFilter({
        hideToolCalls: [],
        requireValidation: true,
        requireRender: false,
      });

      const event = createIntermediateModelEvent({
        images: [],
      });

      const result = customFilter.filter(event);
      expect(result).toEqual(event);
    });

    it('should include visualScore when present', () => {
      const event = createIntermediateModelEvent({
        visualScore: 8,
      });

      const result = filter.filter(event);
      expect(result).toEqual(event);
      expect((result as IntermediateModelEvent).visualScore).toBe(8);
    });
  });

  describe('filter() - other event types', () => {
    it('should pass through thinking events', () => {
      const event: ThinkingEvent = {
        type: 'thinking',
        message: 'Analyzing the prompt...',
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toEqual(event);
    });

    it('should pass through iteration events', () => {
      const event: IterationEvent = {
        type: 'iteration',
        number: 1,
        code: 'from build123d import *',
        validation: { success: true },
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toEqual(event);
    });

    it('should pass through progress events', () => {
      const event: ProgressEvent = {
        type: 'progress',
        currentIteration: 2,
        maxIterations: 10,
        phase: 'rendering',
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toEqual(event);
    });

    it('should pass through preview_image events', () => {
      const event: PreviewImageEvent = {
        type: 'preview_image',
        content: 'base64content',
        context: 'Reference sketch',
        iteration: 1,
        timestamp: Date.now(),
      };

      const result = filter.filter(event);
      expect(result).toEqual(event);
    });
  });

  describe('shouldShowIntermediateModel()', () => {
    const createEvent = (
      overrides: Partial<IntermediateModelEvent> = {}
    ): IntermediateModelEvent => ({
      type: 'intermediate_model',
      iteration: 1,
      code: 'from build123d import *',
      images: [{ angle: 'front', content: 'base64content' }],
      validation: { success: true },
      timestamp: Date.now(),
      ...overrides,
    });

    it('should return true for valid model with images', () => {
      const event = createEvent();
      expect(filter.shouldShowIntermediateModel(event)).toBe(true);
    });

    it('should return false for model with validation.success=false', () => {
      const event = createEvent({
        validation: { success: false } as unknown as { success: true },
      });
      expect(filter.shouldShowIntermediateModel(event)).toBe(false);
    });

    it('should return false for model with empty images', () => {
      const event = createEvent({ images: [] });
      expect(filter.shouldShowIntermediateModel(event)).toBe(false);
    });

    it('should return false for model with missing validation', () => {
      const event = createEvent();
      // @ts-expect-error - Testing runtime behavior
      delete event.validation;
      expect(filter.shouldShowIntermediateModel(event)).toBe(false);
    });
  });

  describe('configuration methods', () => {
    describe('getConfig()', () => {
      it('should return a copy of the config', () => {
        const config = filter.getConfig();
        config.hideToolCalls.push('newTool');

        // Original config should not be modified
        expect(filter.getConfig().hideToolCalls).not.toContain('newTool');
      });
    });

    describe('updateConfig()', () => {
      it('should merge partial config', () => {
        filter.updateConfig({ requireValidation: false });

        const config = filter.getConfig();
        expect(config.requireValidation).toBe(false);
        expect(config.requireRender).toBe(true); // Unchanged
        expect(config.hideToolCalls).toContain('imageSearch'); // Unchanged
      });

      it('should replace hideToolCalls array', () => {
        filter.updateConfig({ hideToolCalls: ['newTool'] });

        const config = filter.getConfig();
        expect(config.hideToolCalls).toEqual(['newTool']);
      });
    });

    describe('addHiddenTool()', () => {
      it('should add a tool to the hidden list', () => {
        filter.addHiddenTool('newTool');
        expect(filter.isToolHidden('newTool')).toBe(true);
      });

      it('should not add duplicate tools', () => {
        filter.addHiddenTool('imageSearch');
        const config = filter.getConfig();
        const count = config.hideToolCalls.filter(
          (t) => t === 'imageSearch'
        ).length;
        expect(count).toBe(1);
      });
    });

    describe('removeHiddenTool()', () => {
      it('should remove a tool from the hidden list', () => {
        filter.removeHiddenTool('imageSearch');
        expect(filter.isToolHidden('imageSearch')).toBe(false);
      });

      it('should handle removing non-existent tool', () => {
        filter.removeHiddenTool('nonExistent');
        // Should not throw
        expect(filter.getConfig().hideToolCalls).toContain('imageSearch');
      });
    });

    describe('isToolHidden()', () => {
      it('should return true for hidden tools', () => {
        expect(filter.isToolHidden('imageSearch')).toBe(true);
      });

      it('should return false for non-hidden tools', () => {
        expect(filter.isToolHidden('validateCode')).toBe(false);
      });
    });
  });
});
