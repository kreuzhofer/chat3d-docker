import OpenAI from 'openai';
import { GENERATION_SYSTEM_PROMPT, REFINEMENT_SYSTEM_PROMPT } from '../prompts/system';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const BUILD123D_URL = process.env.BUILD123D_URL || 'http://build123d:30222';
const MAX_VALIDATION_ATTEMPTS = parseInt(process.env.MAX_VALIDATION_ATTEMPTS || '3');

interface ValidateResult {
  success: boolean;
  error?: string;
}

async function validateCode(code: string): Promise<ValidateResult> {
  try {
    const response = await fetch(`${BUILD123D_URL}/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });
    return await response.json() as ValidateResult;
  } catch (error) {
    return { success: false, error: String(error) };
  }
}

export async function generateModelCode(prompt: string, referenceUrl?: string): Promise<string> {
  const userMessage = referenceUrl 
    ? `${prompt}\n\nReference URL for inspiration: ${referenceUrl}`
    : prompt;

  let code = await callLLM(GENERATION_SYSTEM_PROMPT, userMessage);
  
  // Validation loop
  for (let attempt = 0; attempt < MAX_VALIDATION_ATTEMPTS; attempt++) {
    const result = await validateCode(code);
    if (result.success) {
      return code;
    }
    
    // Try to fix the code
    const fixPrompt = `The following code has an error:\n\`\`\`python\n${code}\n\`\`\`\n\nError: ${result.error}\n\nPlease fix the code.`;
    code = await callLLM(REFINEMENT_SYSTEM_PROMPT, fixPrompt);
  }
  
  return code; // Return best attempt even if validation failed
}

export async function refineModelCode(existingCode: string, refinementPrompt: string): Promise<string> {
  const userMessage = `Existing code:\n\`\`\`python\n${existingCode}\n\`\`\`\n\nModification request: ${refinementPrompt}`;
  return callLLM(REFINEMENT_SYSTEM_PROMPT, userMessage);
}

async function callLLM(systemPrompt: string, userMessage: string): Promise<string> {
  const response = await openai.chat.completions.create({
    model: process.env.AGENT_MODEL || 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage }
    ],
    max_completion_tokens: 4096
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error('No response from LLM');
  }

  return extractCode(content);
}

function extractCode(content: string): string {
  const codeBlockMatch = content.match(/```python\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  return content.trim();
}
