import OpenAI from 'openai';
import { GENERATION_SYSTEM_PROMPT, REFINEMENT_SYSTEM_PROMPT } from '../prompts/system';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

export async function generateModelCode(prompt: string): Promise<string> {
  const response = await openai.chat.completions.create({
    model: 'gpt-5.2',
    messages: [
      { role: 'system', content: GENERATION_SYSTEM_PROMPT },
      { role: 'user', content: prompt }
    ],
    max_completion_tokens: 4096,
    reasoning_effort: 'medium'
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error('No response from LLM');
  }

  return extractCode(content);
}

export async function refineModelCode(existingCode: string, refinementPrompt: string): Promise<string> {
  const response = await openai.chat.completions.create({
    model: 'gpt-5.2',
    messages: [
      { role: 'system', content: REFINEMENT_SYSTEM_PROMPT },
      { role: 'user', content: `Existing code:\n\`\`\`python\n${existingCode}\n\`\`\`\n\nModification request: ${refinementPrompt}` }
    ],
    max_completion_tokens: 4096,
    reasoning_effort: 'medium'
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error('No response from LLM');
  }

  return extractCode(content);
}

function extractCode(content: string): string {
  // Extract code from markdown code blocks if present
  const codeBlockMatch = content.match(/```python\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }

  // If no code block, return the content as-is (assuming it's raw code)
  return content.trim();
}
