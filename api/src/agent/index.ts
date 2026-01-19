import { Agent } from '@strands-agents/sdk';
import { OpenAIModel } from '@strands-agents/sdk/openai';
import { searchDocs, searchExamples, browseWeb, validateCode } from './tools';
import { AGENT_SYSTEM_PROMPT, buildContextPrompt } from './prompts';
import { searchDocChunks, searchExamples as searchExamplesDb } from '../services/vectorSearch';

const model = new OpenAIModel({ 
  modelId: process.env.AGENT_MODEL || 'gpt-4o'
});

export const codeGenAgent = new Agent({
  model,
  tools: [searchDocs, searchExamples, browseWeb, validateCode],
  systemPrompt: AGENT_SYSTEM_PROMPT
});

export interface GenerateResult {
  code: string;
  validated: boolean;
  error?: string;
}

export async function generateWithAgent(prompt: string, referenceUrl?: string): Promise<GenerateResult> {
  console.log(`[Agent] Starting generation for prompt: ${prompt.slice(0, 100)}...`);
  if (referenceUrl) console.log(`[Agent] Reference URL: ${referenceUrl}`);
  
  // Pre-fetch relevant context
  console.log('[Agent] Pre-fetching relevant documentation...');
  const [docResults, exampleResults] = await Promise.all([
    searchDocChunks(prompt, 5),
    searchExamplesDb(prompt, 3)
  ]);
  
  const docs = docResults.map(d => `[${d.source}]: ${d.content}`);
  const examples = exampleResults.map(e => `// ${e.description}\n${e.code}`);
  
  console.log(`[Agent] Found ${docs.length} docs, ${examples.length} examples`);
  
  const contextPrompt = buildContextPrompt(docs, examples);
  
  const userMessage = referenceUrl 
    ? `${prompt}\n\nReference URL for inspiration: ${referenceUrl}${contextPrompt}`
    : `${prompt}${contextPrompt}`;
  
  try {
    const result = await codeGenAgent.invoke(userMessage);
    
    // Extract text from last message
    let text = '';
    const lastMsg = result.lastMessage;
    if (lastMsg?.content) {
      for (const block of lastMsg.content) {
        if (typeof block === 'object' && 'text' in block && typeof block.text === 'string') {
          text = block.text;
          break;
        }
      }
    }
    
    const code = extractCode(text);
    const hasError = text.toLowerCase().includes('validation failed') || 
                     text.toLowerCase().includes('could not fix');
    
    console.log(`[Agent] Generation complete. Validated: ${!hasError}, Code length: ${code.length}`);
    
    return {
      code,
      validated: !hasError,
      error: hasError ? 'Code validation failed after max attempts' : undefined
    };
  } catch (err) {
    console.error('[Agent] Error during generation:', err);
    throw err;
  }
}

function extractCode(content: string): string {
  const codeBlockMatch = content.match(/```python\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  return content.trim();
}
