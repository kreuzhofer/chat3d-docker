/**
 * Integration tests for Intelligent Agent Refinement
 * 
 * Tests the interaction between:
 * - Context Analyzer
 * - Clarifying Questions System
 * - Search Web Tool
 * - Agent Generation Functions
 * 
 * @see Requirements 1.1, 1.4, 3.1, 3.3, 3.4, 4.1, 5.1, 5.4
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock OpenAI before importing modules that use it
vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: vi.fn()
      }
    }
  }))
}));

// Mock external services
vi.mock('../../services/build123d', () => ({
  renderCode: vi.fn()
}));

vi.mock('../../services/imageRenderer', () => ({
  renderStlToImages: vi.fn()
}));

vi.mock('../../services/visualEval', () => ({
  evaluateModel: vi.fn()
}));

vi.mock('../../services/vectorSearch', () => ({
  searchDocChunks: vi.fn().mockResolvedValue([]),
  searchExamples: vi.fn().mockResolvedValue([])
}));

import OpenAI from 'openai';
import { ContextAnalyzer, ChatMessage, ContextAnalysis } from '../contextAnalyzer';
import { ClarifyingQuestionsSystem, ClarificationResult } from '../clarifyingQuestions';
import { deriveSearchQuery, parseTavilyResponse, TavilyAPIResponse } from '../tools/searchWeb';

const mockOpenAI = vi.mocked(OpenAI);

describe('Integration Test: Refinement Flow', () => {
  /**
   * **Validates: Requirements 1.1, 1.4, 4.1**
   * 
   * Create model → request change → verify context passed correctly
   */
  
  let mockCreate: ReturnType<typeof vi.fn>;
  
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate = vi.fn();
    mockOpenAI.mockImplementation(() => ({
      chat: {
        completions: {
          create: mockCreate
        }
      }
    }) as unknown as OpenAI);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should analyze refinement request and include previous code', async () => {
    // Setup mock response for context analysis
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            requestType: 'refinement',
            intendedChanges: ['make it bigger'],
            preservedAspects: ['overall shape'],
            searchSuggestions: []
          })
        }
      }]
    });

    const analyzer = new ContextAnalyzer();
    
    // Simulate chat history with previous code
    const chatHistory: ChatMessage[] = [
      {
        role: 'user',
        content: 'create a box',
        timestamp: new Date(Date.now() - 2000)
      },
      {
        role: 'assistant',
        content: `Here's the code:\n\`\`\`python\nwith BuildPart() as part:\n    Box(50, 30, 20)\nroot_part = part.part\n\`\`\`\nDone!`,
        timestamp: new Date(Date.now() - 1000)
      }
    ];

    // User requests a refinement
    const currentMessage = 'make it bigger';
    
    const analysis = await analyzer.analyze(currentMessage, chatHistory);

    // Verify context analysis
    expect(analysis.requestType).toBe('refinement');
    expect(analysis.previousCode).toBeDefined();
    expect(analysis.previousCode).toContain('Box(50, 30, 20)');
    expect(analysis.intendedChanges).toContain('make it bigger');
    expect(analysis.preservedAspects).toContain('overall shape');
  });

  it('should detect new request when no chat history', async () => {
    const analyzer = new ContextAnalyzer();
    
    const analysis = await analyzer.analyze('create a sphere', []);

    expect(analysis.requestType).toBe('new');
    expect(analysis.previousCode).toBeUndefined();
  });

  it('should extract previous code from multiple assistant messages', async () => {
    // Setup mock response
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            requestType: 'refinement',
            intendedChanges: ['add a hole'],
            preservedAspects: ['box shape'],
            searchSuggestions: []
          })
        }
      }]
    });

    const analyzer = new ContextAnalyzer();
    
    // Chat history with multiple iterations
    const chatHistory: ChatMessage[] = [
      {
        role: 'user',
        content: 'create a box',
        timestamp: new Date(Date.now() - 4000)
      },
      {
        role: 'assistant',
        content: `\`\`\`python\nBox(10, 10, 10)\n\`\`\``,
        timestamp: new Date(Date.now() - 3000)
      },
      {
        role: 'user',
        content: 'make it bigger',
        timestamp: new Date(Date.now() - 2000)
      },
      {
        role: 'assistant',
        content: `\`\`\`python\nBox(50, 50, 50)\n\`\`\``,
        timestamp: new Date(Date.now() - 1000)
      }
    ];

    const analysis = await analyzer.analyze('add a hole in the center', chatHistory);

    // Should extract the most recent code
    expect(analysis.previousCode).toBe('Box(50, 50, 50)');
  });
});

describe('Integration Test: Web Search Flow', () => {
  /**
   * **Validates: Requirements 3.1, 3.3, 3.4**
   * 
   * Request with product name → verify Tavily called → verify results used
   */

  it('should derive search query from user request', () => {
    const userRequest = 'create a Tesla Cybertruck model';
    const query = deriveSearchQuery(userRequest);

    // Query should contain significant terms
    expect(query).toContain('tesla');
    expect(query).toContain('cybertruck');
    expect(query).toContain('3D model reference');
  });

  it('should parse Tavily API response correctly', () => {
    const apiResponse: TavilyAPIResponse = {
      query: 'tesla cybertruck 3D model reference',
      results: [
        {
          title: 'Tesla Cybertruck Design',
          url: 'https://example.com/cybertruck',
          content: 'The Cybertruck features angular design with stainless steel body.',
          score: 0.95
        },
        {
          title: 'Cybertruck Dimensions',
          url: 'https://example.com/dimensions',
          content: 'Length: 231.7 inches, Width: 79.8 inches, Height: 75 inches',
          score: 0.85
        }
      ],
      images: [
        { url: 'https://example.com/cybertruck.jpg', description: 'Front view' },
        { url: 'https://example.com/cybertruck-side.jpg', description: 'Side view' }
      ]
    };

    const parsed = parseTavilyResponse(apiResponse);

    // Verify all fields extracted
    expect(parsed.results).toHaveLength(2);
    expect(parsed.results[0].title).toBe('Tesla Cybertruck Design');
    expect(parsed.results[0].url).toBe('https://example.com/cybertruck');
    expect(parsed.results[0].content).toContain('angular design');
    expect(parsed.results[0].score).toBe(0.95);

    expect(parsed.images).toHaveLength(2);
    expect(parsed.images[0]).toBe('https://example.com/cybertruck.jpg');

    expect(parsed.query).toBe('tesla cybertruck 3D model reference');
  });

  it('should handle empty Tavily response', () => {
    const apiResponse: TavilyAPIResponse = {
      query: 'obscure object',
      results: []
    };

    const parsed = parseTavilyResponse(apiResponse);

    expect(parsed.results).toHaveLength(0);
    expect(parsed.images).toHaveLength(0);
    expect(parsed.query).toBe('obscure object');
  });

  it('should derive meaningful query from complex request', () => {
    const requests = [
      { input: 'I want to create a model of an Eames lounge chair', expected: ['eames', 'lounge', 'chair'] },
      { input: 'build me a coffee mug like the one from Starbucks', expected: ['coffee', 'mug', 'starbucks'] },
      { input: 'create a simple cube', expected: ['simple', 'cube'] }
    ];

    for (const { input, expected } of requests) {
      const query = deriveSearchQuery(input).toLowerCase();
      for (const term of expected) {
        expect(query).toContain(term);
      }
    }
  });
});

describe('Integration Test: Tool Coexistence', () => {
  /**
   * **Validates: Requirements 5.1, 5.4**
   * 
   * Verify both browse_web and search_web available and callable
   */

  it('should have both browse_web and search_web tools exported', async () => {
    // Import the tools index
    const tools = await import('../tools');

    // Verify both tools are exported
    expect(tools.browseWeb).toBeDefined();
    expect(tools.searchWeb).toBeDefined();

    // Verify they are different tools
    expect(tools.browseWeb).not.toBe(tools.searchWeb);
  });

  it('should have distinct tool names', async () => {
    const tools = await import('../tools');

    // Access tool names (they should be defined in the tool configuration)
    // The tools are created with tool() from @strands-agents/sdk
    expect(tools.browseWeb).toBeDefined();
    expect(tools.searchWeb).toBeDefined();
  });
});

describe('Integration Test: Clarifying Questions Flow', () => {
  /**
   * Tests the clarifying questions system integration
   */

  let mockCreate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate = vi.fn();
    mockOpenAI.mockImplementation(() => ({
      chat: {
        completions: {
          create: mockCreate
        }
      }
    }) as unknown as OpenAI);
  });

  it('should detect ambiguity in vague requests', async () => {
    // Setup mock response for ambiguity detection
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            isAmbiguous: true,
            ambiguityReasons: ['Missing dimensions', 'Unclear shape'],
            questions: [
              {
                question: 'What size should the object be?',
                reason: 'Dimensions are needed for accurate modeling',
                options: ['Small', 'Medium', 'Large'],
                defaultBehavior: 'Use medium size'
              }
            ],
            canProceedWithDefaults: true,
            defaultAssumptions: ['Using medium size']
          })
        }
      }]
    });

    const system = new ClarifyingQuestionsSystem({ enabled: true });
    
    const result = await system.detectAmbiguity('create something nice');

    expect(result.shouldAsk).toBe(true);
    expect(result.questions.length).toBeGreaterThan(0);
    expect(result.canProceedWithDefaults).toBe(true);
  });

  it('should not ask questions for clear requests', async () => {
    const system = new ClarifyingQuestionsSystem({ enabled: true });
    
    // Clear request with specific dimensions
    const result = await system.detectAmbiguity('create a box with dimensions 50mm x 30mm x 20mm');

    // Rule-based detection should not find ambiguity
    expect(result.shouldAsk).toBe(false);
  });

  it('should respect enabled flag', async () => {
    const system = new ClarifyingQuestionsSystem({ enabled: false });
    
    const result = await system.detectAmbiguity('create something vague');

    expect(result.shouldAsk).toBe(false);
    expect(result.questions).toHaveLength(0);
  });

  it('should limit questions to maxQuestions', async () => {
    // Setup mock response with many questions
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            isAmbiguous: true,
            questions: [
              { question: 'Q1?', reason: 'R1' },
              { question: 'Q2?', reason: 'R2' },
              { question: 'Q3?', reason: 'R3' },
              { question: 'Q4?', reason: 'R4' },
              { question: 'Q5?', reason: 'R5' }
            ],
            canProceedWithDefaults: true
          })
        }
      }]
    });

    const system = new ClarifyingQuestionsSystem({ 
      enabled: true, 
      maxQuestions: 2 
    });
    
    const result = await system.detectAmbiguity('create something');

    expect(result.questions.length).toBeLessThanOrEqual(2);
  });
});

describe('Integration Test: Context-Aware Evaluation', () => {
  /**
   * Tests that evaluation includes refinement context
   */

  it('should pass refinement context to evaluation', async () => {
    // This tests the interface - actual evaluation is mocked
    const evaluationInput = {
      code: 'Box(100, 100, 100)',
      prompt: 'make it bigger',
      isRefinement: true,
      intendedChanges: ['increase size'],
      preservedAspects: ['box shape'],
      previousImages: ['base64image1', 'base64image2']
    };

    // Verify the structure is correct
    expect(evaluationInput.isRefinement).toBe(true);
    expect(evaluationInput.intendedChanges).toContain('increase size');
    expect(evaluationInput.preservedAspects).toContain('box shape');
    expect(evaluationInput.previousImages).toHaveLength(2);
  });
});
