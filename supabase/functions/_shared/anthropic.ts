import { HttpError } from './cors.ts';

const MODEL = () => Deno.env.get('ANTHROPIC_MODEL') || Deno.env.get('DEFAULT_AI_MODEL') || 'claude-sonnet-5-5';

interface ToolSpec {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/**
 * Calls Claude and forces a structured result via tool use. Returns the tool input object and token usage.
 */
export async function claudeStructured<T>(opts: {
  system: string;
  user: string;
  tool: ToolSpec;
  maxTokens?: number;
}): Promise<{ result: T; tokens: number }> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) throw new HttpError(500, 'ANTHROPIC_API_KEY is not configured on the server');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL(),
      max_tokens: opts.maxTokens ?? 4096,
      system: opts.system,
      messages: [{ role: 'user', content: opts.user }],
      tools: [opts.tool],
      tool_choice: { type: 'tool', name: opts.tool.name },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new HttpError(502, `AI provider error (${res.status}): ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  const block = (data.content || []).find((b: { type: string }) => b.type === 'tool_use');
  if (!block) throw new HttpError(502, 'AI returned no structured output');
  return { result: block.input as T, tokens: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0) };
}
