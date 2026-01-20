/**
 * Session Store for managing active generation sessions
 *
 * Provides in-memory storage for generation sessions with TTL-based cleanup.
 * Sessions track the state of ongoing generations including message queues
 * for user message injection.
 *
 * @see Requirements 5.1, 5.2, 5.3, 5.4
 */

import { v4 as uuidv4 } from 'uuid';
import {
  GenerationSession,
  SessionState,
  SessionStatus,
  SSEWriter,
  StreamingEventEmitter,
} from './types';

/**
 * Default session TTL: 10 minutes
 * @see Requirement 5.4
 */
export const SESSION_TTL_MS = 600000;

/**
 * Cleanup interval: 1 minute
 * Sessions are checked for expiration every minute
 */
export const SESSION_CLEANUP_INTERVAL_MS = 60000;

/**
 * In-memory store for active generation sessions
 *
 * Features:
 * - Create sessions with UUID and required fields
 * - Get/update/remove sessions by ID
 * - Queue and consume messages for user injection
 * - Periodic TTL-based cleanup of expired sessions
 *
 * @see Requirements 5.1, 5.2, 5.3, 5.4, 5.6
 */
export class SessionStore {
  private sessions: Map<string, GenerationSession>;
  private cleanupInterval: NodeJS.Timeout | null = null;
  private ttlMs: number;

  /**
   * Create a new SessionStore
   *
   * @param ttlMs - Session TTL in milliseconds (default: 10 minutes)
   * @param startCleanup - Whether to start the cleanup interval (default: true)
   */
  constructor(ttlMs: number = SESSION_TTL_MS, startCleanup: boolean = true) {
    this.sessions = new Map();
    this.ttlMs = ttlMs;

    if (startCleanup) {
      this.startCleanupInterval();
    }
  }

  /**
   * Create a new generation session
   *
   * @param prompt - The user's generation prompt
   * @param referenceUrl - Optional reference URL for the generation
   * @param sseWriter - SSE writer for streaming events to the client
   * @param eventEmitter - Event emitter for capturing agent events
   * @returns The created GenerationSession
   *
   * @see Requirements 5.1, 5.2
   */
  create(
    prompt: string,
    referenceUrl: string | undefined,
    sseWriter: SSEWriter,
    eventEmitter: StreamingEventEmitter
  ): GenerationSession {
    const now = new Date();
    const session: GenerationSession = {
      id: uuidv4(),
      createdAt: now,
      status: 'active',
      prompt,
      referenceUrl,
      currentIteration: 0,
      messageQueue: [],
      sseWriter,
      eventEmitter,
      lastActivity: now,
    };

    this.sessions.set(session.id, session);
    return session;
  }

  /**
   * Get a session by ID
   *
   * @param sessionId - The session ID to look up
   * @returns The session if found, undefined otherwise
   */
  get(sessionId: string): GenerationSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Queue a message for injection into the generation
   *
   * Messages are queued and consumed by the agent before its next reasoning step.
   *
   * @param sessionId - The session ID to queue the message for
   * @param message - The message to queue
   * @returns true if the message was queued, false if session not found or not active
   *
   * @see Requirement 4.3
   */
  queueMessage(sessionId: string, message: string): boolean {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return false;
    }

    // Only queue messages for active sessions
    if (session.status !== 'active') {
      return false;
    }

    session.messageQueue.push(message);
    session.lastActivity = new Date();
    return true;
  }

  /**
   * Get and clear pending messages for a session
   *
   * This is called by the agent to retrieve user messages before reasoning.
   * Messages are cleared after consumption to prevent duplicate processing.
   *
   * @param sessionId - The session ID to consume messages from
   * @returns Array of pending messages (empty if session not found)
   *
   * @see Requirement 4.4
   */
  consumeMessages(sessionId: string): string[] {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return [];
    }

    // Get all pending messages and clear the queue
    const messages = [...session.messageQueue];
    session.messageQueue = [];
    session.lastActivity = new Date();
    return messages;
  }

  /**
   * Update the status of a session
   *
   * @param sessionId - The session ID to update
   * @param status - The new status
   *
   * @see Requirement 5.3
   */
  updateStatus(sessionId: string, status: SessionStatus): void {
    const session = this.sessions.get(sessionId);

    if (session) {
      session.status = status;
      session.lastActivity = new Date();
    }
  }

  /**
   * Update the current iteration number for a session
   *
   * @param sessionId - The session ID to update
   * @param iteration - The new iteration number
   */
  updateIteration(sessionId: string, iteration: number): void {
    const session = this.sessions.get(sessionId);

    if (session) {
      session.currentIteration = iteration;
      session.lastActivity = new Date();
    }
  }

  /**
   * Update the last activity timestamp for a session
   *
   * Call this to prevent session expiration during long-running operations.
   *
   * @param sessionId - The session ID to touch
   */
  touch(sessionId: string): void {
    const session = this.sessions.get(sessionId);

    if (session) {
      session.lastActivity = new Date();
    }
  }

  /**
   * Remove a session from the store
   *
   * @param sessionId - The session ID to remove
   *
   * @see Requirement 5.3
   */
  remove(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  /**
   * Get session state for reconnection support
   *
   * Returns a lightweight state object suitable for sending to reconnecting clients.
   *
   * @param sessionId - The session ID to get state for
   * @returns SessionState if found, undefined otherwise
   *
   * @see Requirement 6.4
   */
  getState(sessionId: string): SessionState | undefined {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return undefined;
    }

    return {
      id: session.id,
      status: session.status,
      currentIteration: session.currentIteration,
      pendingMessages: session.messageQueue.length,
    };
  }

  /**
   * Get the number of active sessions
   *
   * @returns The number of sessions in the store
   */
  size(): number {
    return this.sessions.size;
  }

  /**
   * Cleanup expired sessions
   *
   * Removes sessions that have not had activity for longer than the TTL.
   * This is called periodically by the cleanup interval.
   *
   * @see Requirement 5.4
   */
  cleanup(): void {
    const now = Date.now();
    const expiredIds: string[] = [];

    for (const [id, session] of this.sessions) {
      const age = now - session.lastActivity.getTime();

      if (age > this.ttlMs) {
        expiredIds.push(id);
      }
    }

    // Remove expired sessions
    for (const id of expiredIds) {
      const session = this.sessions.get(id);

      // Close the SSE connection if still open
      if (session && session.sseWriter.isOpen()) {
        session.sseWriter.close();
      }

      this.sessions.delete(id);
    }
  }

  /**
   * Start the periodic cleanup interval
   */
  private startCleanupInterval(): void {
    if (this.cleanupInterval) {
      return;
    }

    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, SESSION_CLEANUP_INTERVAL_MS);

    // Ensure the interval doesn't prevent Node.js from exiting
    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref();
    }
  }

  /**
   * Stop the cleanup interval and clear all sessions
   *
   * Call this when shutting down the server to clean up resources.
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    // Close all SSE connections
    for (const session of this.sessions.values()) {
      if (session.sseWriter.isOpen()) {
        session.sseWriter.close();
      }
    }

    this.sessions.clear();
  }
}
