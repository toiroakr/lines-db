import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateText } from 'ai';

test('the Studio agent can read a ChatGPT response through the AI SDK', async (t) => {
  const previous = process.env.E2E_OAUTH_CREDENTIALS;
  t.after(() => {
    if (previous === undefined) delete process.env.E2E_OAUTH_CREDENTIALS;
    else process.env.E2E_OAUTH_CREDENTIALS = previous;
  });
  process.env.E2E_OAUTH_CREDENTIALS = JSON.stringify({
    openai: { access: 'test-token', refresh: 'unused', expires: Date.now() + 600_000 },
  });

  // Install the mock before loading the config. The OAuth adapter captures fetch at construction.
  t.mock.method(globalThis, 'fetch', async (/** @type {Request} */ request) => {
    assert.equal(request.url, 'https://chatgpt.com/backend-api/codex/responses');
    assert.equal(request.headers.get('authorization'), 'Bearer test-token');
    const body = await request.json();
    assert.equal(body.store, false);
    assert.equal(body.stream, true);
    const response = {
      id: 'resp_test',
      model: body.model,
      created_at: 1,
      status: 'completed',
      output: [
        {
          type: 'message',
          id: 'msg_test',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'products', annotations: [] }],
        },
      ],
      usage: { input_tokens: 10, output_tokens: 1, total_tokens: 11 },
    };
    const event = { type: 'response.completed', response };
    return new Response(`data: ${JSON.stringify(event)}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  });

  const { default: config } = await import('./e2e.config.ts');
  const { text } = await generateText({
    model: config.agents.default.model,
    prompt: 'Which table has a validation warning?',
    maxRetries: 0,
  });
  assert.equal(text, 'products');
});
