/**
 * Event Filter for Streaming Events
 *
 * Filters events before they reach the user to hide internal operations
 * and ensure only successful intermediate models are displayed.
 *
 * @see Requirements 4.5, 6.1, 6.2, 6.4, 6.5 (spec 008)
 */

import {
  StreamEvent,
  IntermediateModelEvent,
  ToolCallEvent,
} from './types';

// ============================================================================
// Configuration Types
// ============================================================================

/**
 * Configuration for the EventFilter
 */
export interface EventFilterConfig {
  /** Tool names to hide from the user stream (e.g., 'imageSearch') */
  hideToolCalls: string[];
  /** Only emit intermediate models that pass validation */
  requireValidation: boolean;
  /** Only emit intermediate models that render successfully */
  requireRender: boolean;
}

// ============================================================================
// Default Configuration
// ============================================================================

/**
 * Default filter configuration
 * - Hides imageSearch tool calls from user stream
 * - Requires validation success for intermediate models
 * - Requires successful render for intermediate models
 *
 * @see Requirements 4.5, 6.1, 6.2, 6.4, 6.5
 */
export const defaultFilterConfig: EventFilterConfig = {
  hideToolCalls: ['imageSearch'],
  requireValidation: true,
  requireRender: true,
};

// ============================================================================
// EventFilter Class
// ============================================================================

/**
 * Filters streaming events to hide internal operations from users
 *
 * The EventFilter ensures:
 * - Internal tool calls (like imageSearch) are not shown to users
 * - Only intermediate models that pass validation are displayed
 * - Only intermediate models that render successfully are displayed
 *
 * @see Requirements 4.5, 6.1, 6.2, 6.4, 6.5
 */
export class EventFilter {
  private config: EventFilterConfig;

  /**
   * Creates a new EventFilter with the specified configuration
   * @param config - Filter configuration (defaults to defaultFilterConfig)
   */
  constructor(config: EventFilterConfig = defaultFilterConfig) {
    // Deep copy the config to avoid mutating the original
    this.config = {
      ...config,
      hideToolCalls: [...config.hideToolCalls],
    };
  }

  /**
   * Filter an event, returns null if the event should be hidden
   *
   * @param event - The stream event to filter
   * @returns The event if it should be shown, null if it should be hidden
   *
   * @see Requirements 4.5, 6.4, 6.5 - Filter internal operations
   * @see Requirements 6.1, 6.2 - Filter failed intermediate models
   */
  filter(event: StreamEvent): StreamEvent | null {
    // Check if this is a tool call that should be hidden
    if (event.type === 'tool_call') {
      if (this.shouldHideToolCall((event as ToolCallEvent).tool)) {
        return null;
      }
    }

    // Check if this is an intermediate model that should be filtered
    if (event.type === 'intermediate_model') {
      if (!this.shouldShowIntermediateModel(event as IntermediateModelEvent)) {
        return null;
      }
    }

    // All other events pass through
    return event;
  }

  /**
   * Check if a tool call should be hidden from the user stream
   *
   * @param toolName - The name of the tool being called
   * @returns true if the tool call should be hidden, false otherwise
   *
   * @see Requirements 4.5, 6.4 - Hide imageSearch and internal tool calls
   */
  private shouldHideToolCall(toolName: string): boolean {
    return this.config.hideToolCalls.includes(toolName);
  }

  /**
   * Check if an intermediate model should be shown to the user
   *
   * An intermediate model should only be shown if:
   * - It passes validation (validation.success === true)
   * - It has rendered images (images array is non-empty)
   *
   * @param event - The intermediate model event to check
   * @returns true if the model should be shown, false otherwise
   *
   * @see Requirement 6.1 - Only stream models that pass validation
   * @see Requirement 6.2 - Only stream models that render without errors
   */
  shouldShowIntermediateModel(event: IntermediateModelEvent): boolean {
    // Check validation requirement
    if (this.config.requireValidation) {
      if (!event.validation || event.validation.success !== true) {
        return false;
      }
    }

    // Check render requirement (images must exist and be non-empty)
    if (this.config.requireRender) {
      if (!event.images || event.images.length === 0) {
        return false;
      }
    }

    return true;
  }

  /**
   * Get the current filter configuration
   * @returns A deep copy of the current EventFilterConfig
   */
  getConfig(): EventFilterConfig {
    return {
      ...this.config,
      hideToolCalls: [...this.config.hideToolCalls],
    };
  }

  /**
   * Update the filter configuration
   * @param config - Partial configuration to merge with current config
   */
  updateConfig(config: Partial<EventFilterConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Add a tool name to the hidden tools list
   * @param toolName - The tool name to hide
   */
  addHiddenTool(toolName: string): void {
    if (!this.config.hideToolCalls.includes(toolName)) {
      this.config.hideToolCalls.push(toolName);
    }
  }

  /**
   * Remove a tool name from the hidden tools list
   * @param toolName - The tool name to show
   */
  removeHiddenTool(toolName: string): void {
    this.config.hideToolCalls = this.config.hideToolCalls.filter(
      (name) => name !== toolName
    );
  }

  /**
   * Check if a specific tool is in the hidden list
   * @param toolName - The tool name to check
   * @returns true if the tool is hidden, false otherwise
   */
  isToolHidden(toolName: string): boolean {
    return this.config.hideToolCalls.includes(toolName);
  }
}
