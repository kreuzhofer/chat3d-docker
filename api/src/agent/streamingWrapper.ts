/**
 * Streaming Wrapper for Agent Execution
 *
 * Wraps the agent execution to capture reasoning steps, intercept tool calls,
 * and inject user messages before reasoning. This enables real-time streaming
 * of agent activity to clients via SSE.
 *
 * @see Requirements 3.1, 3.2, 4.4
 */

import { Agent, type ContentBlockData } from '@strands-agents/sdk';
import { StreamingEventEmitter } from '../streaming/eventEmitter';

/**
 * Type for agent invocation arguments - matches InvokeArgs from SDK
 */
export type AgentInvokeArgs = string | ContentBlockData[];

/**
 * Configuration for the streaming wrapper
 */
export interface StreamingWrapperConfig {
  /** Whether to emit thinking events (default: true) */
  emitThinking?: boolean;
  /** Whether to emit tool call events (default: true) */
  emitToolCalls?: boolean;
  /** Whether to check for pending messages (default: true) */
  checkPendingMessages?: boolean;
}

const DEFAULT_CONFIG: Required<StreamingWrapperConfig> = {
  emitThinking: true,
  emitToolCalls: true,
  checkPendingMessages: true,
};

/**
 * Result of a wrapped agent invocation
 */
export interface WrappedAgentResult {
  /** The text response from the agent */
  text: string;
  /** The raw result from the agent */
  rawResult: unknown;
  /** Number of tool calls made during execution */
  toolCallCount: number;
  /** Number of user messages injected */
  messagesInjected: number;
}

/**
 * Creates a wrapped agent invocation function that emits streaming events
 *
 * This wrapper intercepts the agent execution flow to:
 * 1. Emit 'thinking' events when the agent starts reasoning
 * 2. Emit 'tool_call' events when tools are invoked
 * 3. Inject pending user messages into the agent context
 *
 * The wrapper uses the agent's stream() method to capture events in real-time,
 * emitting tool_call events as they occur during execution.
 *
 * @param agent - The agent to wrap
 * @param emitter - The streaming event emitter
 * @param config - Optional configuration for the wrapper
 * @returns A function that invokes the agent with streaming support
 *
 * @see Requirements 3.1, 3.2, 4.4
 */
export function createStreamingAgentInvoker(
  agent: Agent,
  emitter: StreamingEventEmitter,
  config: StreamingWrapperConfig = {}
): (message: AgentInvokeArgs) => Promise<WrappedAgentResult> {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  return async (message: AgentInvokeArgs): Promise<WrappedAgentResult> => {
    let toolCallCount = 0;
    let messagesInjected = 0;

    // Check for pending user messages before starting
    // Note: Message injection only works with string messages
    if (mergedConfig.checkPendingMessages && typeof message === 'string') {
      const pendingMessages = emitter.getPendingMessages();
      if (pendingMessages.length > 0) {
        messagesInjected = pendingMessages.length;
        // Prepend user messages to the prompt
        const userContext = pendingMessages
          .map((msg) => `[User Message]: ${msg}`)
          .join('\n');
        message = `${userContext}\n\n${message}`;
      }
    }

    // Emit thinking event at the start of reasoning
    if (mergedConfig.emitThinking && emitter.isClientConnected()) {
      emitter.emitThinking('Analyzing the request and planning approach...');
    }

    // Use the agent's stream() method to capture events in real-time
    let result: unknown;
    let text = '';

    for await (const event of agent.stream(message)) {
      // Handle tool call events - emit them as they happen
      if (mergedConfig.emitToolCalls && event.type === 'beforeToolCallEvent') {
        const toolEvent = event as { toolUse?: { name: string; input: Record<string, unknown> } };
        if (toolEvent.toolUse && emitter.isClientConnected()) {
          toolCallCount++;
          emitter.emitToolCall(toolEvent.toolUse.name, toolEvent.toolUse.input as Record<string, unknown>);
        }
      }

      // Capture the final result
      if (event.type === 'agentResult') {
        result = event;
        // Extract text from the result
        const agentResult = event as { lastMessage?: { content?: Array<{ text?: string }> } };
        const lastMsg = agentResult.lastMessage;
        if (lastMsg?.content) {
          for (const block of lastMsg.content) {
            if (typeof block === 'object' && 'text' in block && typeof block.text === 'string') {
              text = block.text;
              break;
            }
          }
        }
      }
    }

    return {
      text,
      rawResult: result,
      toolCallCount,
      messagesInjected,
    };
  };
}

/**
 * Wraps tool callbacks to emit events when tools are called
 *
 * This is an alternative approach that wraps individual tools rather than
 * processing the agent's message history. Use this when you need real-time
 * tool call events during execution rather than after completion.
 *
 * @param tools - Array of tools to wrap
 * @param emitter - The streaming event emitter
 * @returns Array of wrapped tools
 */
export function wrapToolsWithEmitter<T extends { name: string; callback: (...args: unknown[]) => unknown }>(
  tools: T[],
  emitter: StreamingEventEmitter
): T[] {
  return tools.map((tool) => ({
    ...tool,
    callback: async (...args: unknown[]) => {
      // Emit tool call event
      if (emitter.isClientConnected()) {
        const input = args[0] as Record<string, unknown> | undefined;
        emitter.emitToolCall(tool.name, input ?? {});
      }

      // Check for pending messages before tool execution
      const pendingMessages = emitter.getPendingMessages();
      if (pendingMessages.length > 0) {
        // Log that we received messages (they'll be processed in next reasoning step)
        console.log(`[StreamingWrapper] ${pendingMessages.length} pending message(s) received during tool execution`);
      }

      // Execute the original tool
      return tool.callback(...args);
    },
  }));
}

/**
 * Creates a streaming-aware agent that emits events during execution
 *
 * This function creates a new agent instance with wrapped tools that emit
 * events during execution. Use this when you need a fully wrapped agent
 * rather than just a wrapped invocation function.
 *
 * Note: This creates a new Agent instance. If you need to preserve the
 * original agent, use createStreamingAgentInvoker instead.
 *
 * @param originalAgent - The original agent to base the new agent on
 * @param emitter - The streaming event emitter
 * @param config - Optional configuration for the wrapper
 * @returns A new agent with streaming support
 */
export function createStreamingAgent(
  originalAgent: Agent,
  emitter: StreamingEventEmitter,
  config: StreamingWrapperConfig = {}
): {
  invoke: (message: string) => Promise<WrappedAgentResult>;
  emitter: StreamingEventEmitter;
} {
  const invoker = createStreamingAgentInvoker(originalAgent, emitter, config);

  return {
    invoke: invoker,
    emitter,
  };
}

/**
 * Injects pending user messages into the agent context
 *
 * Call this before each reasoning step to check for and inject any
 * messages the user has sent during generation.
 *
 * @param emitter - The streaming event emitter
 * @param currentContext - The current context/prompt
 * @returns Updated context with injected messages
 *
 * @see Requirement 4.4
 */
export function injectPendingMessages(
  emitter: StreamingEventEmitter,
  currentContext: string
): { context: string; messagesInjected: number } {
  const pendingMessages = emitter.getPendingMessages();

  if (pendingMessages.length === 0) {
    return { context: currentContext, messagesInjected: 0 };
  }

  // Format user messages for injection
  const userContext = pendingMessages
    .map((msg, index) => `[User Feedback ${index + 1}]: ${msg}`)
    .join('\n');

  // Prepend user messages to provide context
  const updatedContext = `The user has provided additional feedback during generation:\n${userContext}\n\nPlease consider this feedback in your response.\n\n${currentContext}`;

  return {
    context: updatedContext,
    messagesInjected: pendingMessages.length,
  };
}

/**
 * Emits a thinking event with context about the current phase
 *
 * @param emitter - The streaming event emitter
 * @param phase - The current phase of generation
 * @param details - Optional additional details
 */
export function emitThinkingPhase(
  emitter: StreamingEventEmitter,
  phase: 'analyzing' | 'planning' | 'generating' | 'validating' | 'refining',
  details?: string
): void {
  if (!emitter.isClientConnected()) {
    return;
  }

  const phaseMessages: Record<typeof phase, string> = {
    analyzing: 'Analyzing the request and understanding requirements...',
    planning: 'Planning the approach and selecting appropriate techniques...',
    generating: 'Generating build123d code based on the plan...',
    validating: 'Validating the generated code for correctness...',
    refining: 'Refining the code based on feedback...',
  };

  const message = details
    ? `${phaseMessages[phase]} ${details}`
    : phaseMessages[phase];

  emitter.emitThinking(message);
}
