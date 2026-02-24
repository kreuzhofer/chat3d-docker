/**
 * Streaming Event Emitter for agent execution
 *
 * Wraps agent execution to capture and emit typed events to the SSE stream.
 * Provides methods for emitting different event types and accessing pending
 * user messages for injection into the agent context.
 *
 * @see Requirements 3.1, 3.2, 3.3, 3.4, 3.6
 * @see Requirements 1.1, 2.1, 3.5, 5.2 (spec 008 - intermediate progress)
 */

import { EventEmitter } from 'events';
import {
  StreamingEventEmitter as IStreamingEventEmitter,
  SSEWriter,
  ThinkingEvent,
  ToolCallEvent,
  IterationEvent,
  ImageEvent,
  IntermediateModelEvent,
  PreviewImageEvent,
  ProgressEvent,
  AgentMessageEvent,
  CompleteEvent,
  ErrorEvent,
} from './types';
import { Parameter } from '../utils/parameters';
import { EventFilter, defaultFilterConfig } from './eventFilter';

/**
 * StreamingEventEmitter class that captures agent activity and emits
 * corresponding stream events to the SSE writer.
 *
 * This class extends Node's EventEmitter to allow internal event handling
 * while also writing events to the SSE stream for client consumption.
 */
export class StreamingEventEmitter
  extends EventEmitter
  implements IStreamingEventEmitter
{
  private sessionId: string;
  private sseWriter: SSEWriter;
  private messageQueue: () => string[];
  private eventFilter: EventFilter;

  /**
   * Create a new StreamingEventEmitter
   *
   * @param sessionId - The session ID for this generation
   * @param sseWriter - The SSE writer to send events to
   * @param messageQueue - Function that returns pending user messages
   * @param eventFilter - Optional EventFilter for filtering events before SSE (defaults to defaultFilterConfig)
   */
  constructor(
    sessionId: string,
    sseWriter: SSEWriter,
    messageQueue: () => string[],
    eventFilter?: EventFilter
  ) {
    super();
    this.sessionId = sessionId;
    this.sseWriter = sseWriter;
    this.messageQueue = messageQueue;
    this.eventFilter = eventFilter ?? new EventFilter(defaultFilterConfig);
  }

  /**
   * Emit a thinking event when the agent is reasoning
   *
   * @param message - Description of what the agent is thinking about
   * @see Requirement 3.1
   */
  emitThinking(message: string): void {
    const event: ThinkingEvent = {
      type: 'thinking',
      message,
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('thinking', event);
  }

  /**
   * Emit a tool call event when the agent invokes a tool
   *
   * Events are filtered through EventFilter before being written to SSE.
   * Internal tools (like imageSearch) will be filtered out.
   *
   * @param tool - Name of the tool being called
   * @param input - Input parameters passed to the tool
   * @see Requirement 3.2
   * @see Requirements 4.5, 6.4, 6.5 (spec 008 - filter internal tools)
   */
  emitToolCall(tool: string, input: Record<string, unknown>): void {
    const event: ToolCallEvent = {
      type: 'tool_call',
      tool,
      input,
      timestamp: Date.now(),
    };

    // Filter event before writing to SSE
    const filteredEvent = this.eventFilter.filter(event);
    if (filteredEvent) {
      this.sseWriter.write(filteredEvent);
    }
    
    // Always emit internal event for logging/debugging
    this.emit('tool_call', event);
  }

  /**
   * Emit an iteration event when an iteration completes
   *
   * @param data - Iteration data (number, code, validation, visual)
   * @see Requirement 3.3
   */
  emitIteration(data: Omit<IterationEvent, 'type' | 'timestamp'>): void {
    const event: IterationEvent = {
      type: 'iteration',
      ...data,
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('iteration', event);
  }

  /**
   * Emit an image event when a rendered image is available
   *
   * @param angle - View angle identifier ('front', 'side', 'top', 'iso')
   * @param content - Base64-encoded PNG image content
   * @see Requirement 3.4
   */
  emitImage(angle: string, content: string): void {
    const event: ImageEvent = {
      type: 'image',
      angle,
      content,
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('image', event);
  }

  /**
   * Emit an intermediate model event when an iteration produces renderable code
   *
   * Events are filtered through EventFilter before being written to SSE.
   * Only models that pass validation and render successfully will be sent to the client.
   *
   * @param iteration - Iteration number (1-indexed)
   * @param code - Generated code for this iteration
   * @param images - Rendered images from multiple angles
   * @param visualScore - Optional visual quality score (1-10)
   * @see Requirement 1.1 (spec 008 - update preview pane with rendered model)
   * @see Requirements 6.1, 6.2 (spec 008 - filter failed models)
   */
  emitIntermediateModel(
    iteration: number,
    code: string,
    images: { angle: string; content: string }[],
    visualScore?: number
  ): void {
    const event: IntermediateModelEvent = {
      type: 'intermediate_model',
      iteration,
      code,
      images,
      validation: { success: true },
      ...(visualScore !== undefined && { visualScore }),
      timestamp: Date.now(),
    };

    // Filter event before writing to SSE
    const filteredEvent = this.eventFilter.filter(event);
    if (filteredEvent) {
      this.sseWriter.write(filteredEvent);
    }

    // Always emit internal event for logging/debugging
    this.emit('intermediate_model', event);
  }

  /**
   * Emit a preview image event for display in the chat
   *
   * @param content - Base64-encoded PNG image content
   * @param context - Optional description of the preview image
   * @param iteration - Optional associated iteration number
   * @see Requirement 2.1 (spec 008 - display preview images in chat)
   */
  emitPreviewImage(
    content: string,
    context?: string,
    iteration?: number
  ): void {
    const event: PreviewImageEvent = {
      type: 'preview_image',
      content,
      ...(context !== undefined && { context }),
      ...(iteration !== undefined && { iteration }),
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('preview_image', event);
  }

  /**
   * Emit a progress update event
   *
   * @param currentIteration - Current iteration number (1-indexed)
   * @param maxIterations - Maximum number of iterations
   * @param phase - Current phase of the iteration
   * @param visualScore - Optional visual quality score (1-10)
   * @see Requirement 5.2 (spec 008 - show iteration progress)
   */
  emitProgress(
    currentIteration: number,
    maxIterations: number,
    phase: 'validating' | 'rendering' | 'evaluating',
    visualScore?: number
  ): void {
    const event: ProgressEvent = {
      type: 'progress',
      currentIteration,
      maxIterations,
      phase,
      ...(visualScore !== undefined && { visualScore }),
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('progress', event);
  }

  /**
   * Emit an agent message event (e.g., clarifying questions)
   *
   * @param message - The message content from the agent
   * @param requiresResponse - Whether this message requires user response
   * @param messageType - Type of message for UI handling
   * @see Requirements 2.1, 2.2 (spec 009 - clarifying questions)
   */
  emitAgentMessage(
    message: string,
    requiresResponse?: boolean,
    messageType?: 'clarifying_question' | 'info' | 'warning'
  ): void {
    const event: AgentMessageEvent = {
      type: 'agent_message',
      message,
      ...(requiresResponse !== undefined && { requiresResponse }),
      ...(messageType !== undefined && { messageType }),
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('agent_message', event);
  }

  /**
   * Emit a complete event when generation succeeds
   *
   * @param code - Final generated code
   * @param parameters - Extracted parameters from the code
   * @param totalIterations - Total number of iterations performed
   * @param finalScore - Optional final visual quality score
   */
  emitComplete(
    code: string,
    parameters: Parameter[],
    totalIterations: number,
    finalScore?: number
  ): void {
    const event: CompleteEvent = {
      type: 'complete',
      code,
      parameters,
      totalIterations,
      ...(finalScore !== undefined && { finalScore }),
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    this.emit('complete', event);
  }

  /**
   * Emit an error event when generation fails
   *
   * Note: We use 'streamError' as the internal event name to avoid
   * Node's EventEmitter special handling of 'error' events (which
   * throws if there's no listener).
   *
   * @param message - Human-readable error message
   * @param code - Optional machine-readable error code
   */
  emitError(message: string, code?: string): void {
    const event: ErrorEvent = {
      type: 'error',
      message,
      ...(code !== undefined && { code }),
      timestamp: Date.now(),
    };

    this.sseWriter.write(event);
    // Use 'streamError' to avoid Node's special 'error' event handling
    this.emit('streamError', event);
  }

  /**
   * Get pending user messages for injection into agent context
   *
   * Called by the agent before its next reasoning step to receive
   * any messages the user has sent during generation.
   *
   * @returns Array of pending user messages
   * @see Requirement 4.4
   */
  getPendingMessages(): string[] {
    return this.messageQueue();
  }

  /**
   * Check if the client is still connected
   *
   * Used to determine if events should continue to be emitted.
   * If the client has disconnected, the agent may choose to
   * continue generation silently or abort.
   *
   * @returns true if the client connection is still open
   * @see Requirement 6.1
   */
  isClientConnected(): boolean {
    return this.sseWriter.isOpen();
  }

  /**
   * Get the session ID for this emitter
   *
   * @returns The session ID
   */
  getSessionId(): string {
    return this.sessionId;
  }
}
