/**
 * Unit tests for SSEWriter class
 *
 * Tests the SSE formatting, header initialization, heartbeat,
 * and connection state management.
 */

import { describe, it, expect, vi, Mock } from 'vitest';
import { Response } from 'express';
import { SSEWriter } from '../sseWriter';
import { StreamEvent, ThinkingEvent, CompleteEvent, ErrorEvent } from '../types';

// Mock Express Response
function createMockResponse(): {
  res: Partial<Response>;
  written: string[];
  headers: Record<string, string>;
  ended: boolean;
  simulateClose: () => void;
} {
  const written: string[] = [];
  const headers: Record<string, string> = {};
  let ended = false;
  let closeHandler: (() => void) | null = null;

  const res: Partial<Response> = {
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
      return res as Response;
    }),
    flushHeaders: vi.fn(),
    write: vi.fn((data: string) => {
      if (ended) {
        throw new Error('Cannot write after end');
      }
      written.push(data);
      return true;
    }),
    end: vi.fn(() => {
      ended = true;
      return res as Response;
    }),
    on: vi.fn((event: string, handler: () => void) => {
      if (event === 'close') {
        closeHandler = handler;
      }
      return res as Response;
    }),
  };

  // Function to simulate client disconnect by calling the registered close handler
  const simulateClose = () => {
    if (closeHandler) {
      closeHandler();
    }
  };

  return { res, written, headers, ended, simulateClose };
}

describe('SSEWriter', () => {
  describe('initialize', () => {
    it('should set correct SSE headers', () => {
      const { res, headers } = createMockResponse();
      const writer = new SSEWriter(res as Response);

      writer.initialize();

      expect(headers['Content-Type']).toBe('text/event-stream');
      expect(headers['Cache-Control']).toBe('no-cache');
      expect(headers['Connection']).toBe('keep-alive');
    });

    it('should set X-Accel-Buffering header to disable buffering', () => {
      const { res, headers } = createMockResponse();
      const writer = new SSEWriter(res as Response);

      writer.initialize();

      expect(headers['X-Accel-Buffering']).toBe('no');
    });

    it('should flush headers immediately', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);

      writer.initialize();

      expect(res.flushHeaders).toHaveBeenCalled();
    });

    it('should register close event handler', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);

      writer.initialize();

      expect(res.on).toHaveBeenCalledWith('close', expect.any(Function));
    });

    it('should not initialize if already closed', () => {
      const { res, simulateClose } = createMockResponse();
      const writer = new SSEWriter(res as Response);

      writer.initialize();
      // Simulate client disconnect
      simulateClose();

      // Reset mock to check if initialize is called again
      (res.setHeader as Mock).mockClear();

      writer.initialize();

      expect(res.setHeader).not.toHaveBeenCalled();
    });
  });

  describe('write', () => {
    it('should format thinking event correctly', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const event: ThinkingEvent = {
        type: 'thinking',
        message: 'Analyzing the prompt...',
        timestamp: 1699000001000,
      };

      writer.write(event);

      expect(written).toHaveLength(1);
      expect(written[0]).toBe(
        `event: thinking\ndata: ${JSON.stringify(event)}\n\n`
      );
    });

    it('should format complete event correctly', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const event: CompleteEvent = {
        type: 'complete',
        code: 'from build123d import *',
        parameters: [{ name: 'height', value: 10, unit: 'mm', min: 1, max: 100, step: 1 }],
        totalIterations: 3,
        finalScore: 8,
        timestamp: 1699000030000,
      };

      writer.write(event);

      expect(written).toHaveLength(1);
      expect(written[0]).toMatch(/^event: complete\n/);
      expect(written[0]).toMatch(/\ndata: /);
      expect(written[0]).toMatch(/\n\n$/);
    });

    it('should format error event correctly', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const event: ErrorEvent = {
        type: 'error',
        message: 'Generation timeout',
        code: 'TIMEOUT',
        timestamp: 1699000300000,
      };

      writer.write(event);

      expect(written).toHaveLength(1);
      expect(written[0]).toBe(
        `event: error\ndata: ${JSON.stringify(event)}\n\n`
      );
    });

    it('should not write if connection is closed', () => {
      const { res, written, simulateClose } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Simulate client disconnect
      simulateClose();

      const event: ThinkingEvent = {
        type: 'thinking',
        message: 'This should not be written',
        timestamp: Date.now(),
      };

      writer.write(event);

      expect(written).toHaveLength(0);
    });

    it('should handle write errors gracefully', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Make write throw an error
      (res.write as Mock).mockImplementation(() => {
        throw new Error('Connection reset');
      });

      const event: ThinkingEvent = {
        type: 'thinking',
        message: 'Test message',
        timestamp: Date.now(),
      };

      // Should not throw
      expect(() => writer.write(event)).not.toThrow();

      // Should mark connection as closed
      expect(writer.isOpen()).toBe(false);
    });

    it('should write multiple events in sequence', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const events: StreamEvent[] = [
        { type: 'thinking', message: 'First', timestamp: 1 },
        { type: 'thinking', message: 'Second', timestamp: 2 },
        { type: 'thinking', message: 'Third', timestamp: 3 },
      ];

      events.forEach((event) => writer.write(event));

      expect(written).toHaveLength(3);
      events.forEach((event, index) => {
        expect(written[index]).toBe(
          `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
        );
      });
    });
  });

  describe('heartbeat', () => {
    it('should write heartbeat comment in correct format', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      writer.heartbeat();

      expect(written).toHaveLength(1);
      expect(written[0]).toBe(':heartbeat\n\n');
    });

    it('should not write heartbeat if connection is closed', () => {
      const { res, written, simulateClose } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Simulate client disconnect
      simulateClose();

      writer.heartbeat();

      expect(written).toHaveLength(0);
    });

    it('should handle heartbeat write errors gracefully', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Make write throw an error
      (res.write as Mock).mockImplementation(() => {
        throw new Error('Connection reset');
      });

      // Should not throw
      expect(() => writer.heartbeat()).not.toThrow();

      // Should mark connection as closed
      expect(writer.isOpen()).toBe(false);
    });
  });

  describe('close', () => {
    it('should end the response', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      writer.close();

      expect(res.end).toHaveBeenCalled();
    });

    it('should mark connection as closed', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      expect(writer.isOpen()).toBe(true);

      writer.close();

      expect(writer.isOpen()).toBe(false);
    });

    it('should not call end multiple times', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      writer.close();
      writer.close();
      writer.close();

      expect(res.end).toHaveBeenCalledTimes(1);
    });

    it('should handle end errors gracefully', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Make end throw an error
      (res.end as Mock).mockImplementation(() => {
        throw new Error('Already closed');
      });

      // Should not throw
      expect(() => writer.close()).not.toThrow();
    });
  });

  describe('isOpen', () => {
    it('should return true initially after initialize', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      expect(writer.isOpen()).toBe(true);
    });

    it('should return false after close', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      writer.close();

      expect(writer.isOpen()).toBe(false);
    });

    it('should return false after client disconnect', () => {
      const { res, simulateClose } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Simulate client disconnect
      simulateClose();

      expect(writer.isOpen()).toBe(false);
    });

    it('should return false after write error', () => {
      const { res } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      // Make write throw an error
      (res.write as Mock).mockImplementation(() => {
        throw new Error('Connection reset');
      });

      writer.write({ type: 'thinking', message: 'test', timestamp: Date.now() });

      expect(writer.isOpen()).toBe(false);
    });
  });

  describe('SSE format compliance', () => {
    it('should produce valid SSE format with event and data fields', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const event: ThinkingEvent = {
        type: 'thinking',
        message: 'Test',
        timestamp: 123,
      };

      writer.write(event);

      // SSE format: event: {type}\ndata: {json}\n\n
      const sseRegex = /^event: \w+\ndata: .+\n\n$/;
      expect(written[0]).toMatch(sseRegex);
    });

    it('should produce valid JSON in data field', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const event: ThinkingEvent = {
        type: 'thinking',
        message: 'Test with "quotes" and special chars: \n\t',
        timestamp: 123,
      };

      writer.write(event);

      // Extract data field
      const dataMatch = written[0].match(/^event: \w+\ndata: (.+)\n\n$/);
      expect(dataMatch).not.toBeNull();

      // Should be valid JSON
      const parsed = JSON.parse(dataMatch![1]);
      expect(parsed.type).toBe('thinking');
      expect(parsed.message).toBe('Test with "quotes" and special chars: \n\t');
    });

    it('should handle events with complex nested objects', () => {
      const { res, written } = createMockResponse();
      const writer = new SSEWriter(res as Response);
      writer.initialize();

      const event: StreamEvent = {
        type: 'tool_call',
        tool: 'search_docs',
        input: {
          query: 'cylinder',
          nested: { deep: { value: [1, 2, 3] } },
        },
        timestamp: 123,
      };

      writer.write(event);

      // Extract and parse data
      const dataMatch = written[0].match(/^event: \w+\ndata: (.+)\n\n$/);
      const parsed = JSON.parse(dataMatch![1]);

      expect(parsed.input.nested.deep.value).toEqual([1, 2, 3]);
    });
  });
});
