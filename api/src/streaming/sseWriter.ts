/**
 * SSE Writer for streaming events to clients
 *
 * Handles formatting and writing Server-Sent Events (SSE) to the HTTP response.
 * Implements the SSE protocol with proper headers, event formatting, and connection management.
 *
 * @see Requirements 1.6, 2.7
 */

import { Response } from 'express';
import { StreamEvent, SSEWriter as ISSEWriter } from './types';

/**
 * SSE Writer class that manages writing events to an HTTP response stream
 *
 * SSE Format Requirements:
 * - Headers: Content-Type: text/event-stream, Cache-Control: no-cache, Connection: keep-alive
 * - Events: event: {eventType}\ndata: {jsonPayload}\n\n
 * - Heartbeat: :heartbeat\n\n (comment format)
 */
export class SSEWriter implements ISSEWriter {
  private res: Response;
  private closed: boolean = false;

  /**
   * Create a new SSEWriter
   * @param res - Express Response object to write SSE events to
   */
  constructor(res: Response) {
    this.res = res;
  }

  /**
   * Initialize SSE headers on the response
   * Must be called before writing any events
   *
   * Sets required headers:
   * - Content-Type: text/event-stream
   * - Cache-Control: no-cache
   * - Connection: keep-alive
   *
   * @see Requirement 1.6
   */
  initialize(): void {
    if (this.closed) {
      return;
    }

    // Set SSE-specific headers
    this.res.setHeader('Content-Type', 'text/event-stream');
    this.res.setHeader('Cache-Control', 'no-cache');
    this.res.setHeader('Connection', 'keep-alive');

    // Disable response buffering for real-time streaming
    this.res.setHeader('X-Accel-Buffering', 'no');

    // Flush headers immediately
    this.res.flushHeaders();

    // Listen for connection close
    this.res.on('close', () => {
      this.closed = true;
    });
  }

  /**
   * Write a typed event to the SSE stream
   *
   * Formats the event as:
   * event: {eventType}
   * data: {jsonPayload}
   *
   * @param event - The StreamEvent to write
   * @see Requirement 2.7
   */
  write(event: StreamEvent): void {
    if (this.closed) {
      return;
    }

    try {
      // Format as SSE: event type on first line, JSON data on second line
      const eventType = event.type;
      const jsonPayload = JSON.stringify(event);

      const sseMessage = `event: ${eventType}\ndata: ${jsonPayload}\n\n`;

      this.res.write(sseMessage);
    } catch (error) {
      // If write fails, mark connection as closed
      // This handles cases where the client disconnected
      this.closed = true;
    }
  }

  /**
   * Send a heartbeat comment to keep the connection alive
   *
   * Heartbeats are SSE comments (lines starting with :) that don't
   * trigger events on the client but prevent connection timeouts.
   *
   * Format: :heartbeat\n\n
   *
   * @see Requirement 6.2
   */
  heartbeat(): void {
    if (this.closed) {
      return;
    }

    try {
      // SSE comments start with a colon
      this.res.write(':heartbeat\n\n');
    } catch (error) {
      // If write fails, mark connection as closed
      this.closed = true;
    }
  }

  /**
   * Close the SSE connection
   *
   * Ends the HTTP response stream. After calling close(),
   * no more events can be written.
   */
  close(): void {
    if (this.closed) {
      return;
    }

    this.closed = true;

    try {
      this.res.end();
    } catch (error) {
      // Ignore errors when closing - connection may already be closed
    }
  }

  /**
   * Check if the connection is still open
   *
   * @returns true if the connection is open and events can be written
   * @see Requirement 6.1
   */
  isOpen(): boolean {
    return !this.closed;
  }
}
