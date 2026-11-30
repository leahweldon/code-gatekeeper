import { describe, expect, it, vi } from 'vitest';
import { createApi } from '../server/api';

const claudeReply = (text: string) =>
  new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: 200 });

const GENERATED = JSON.stringify({
  code: 'export const add = (a: number, b: number) => a + b;',
  language: 'typescript',
  blocks: [{ code: 'add', explanation: 'Adds two numbers.', question: 'What does add return?' }],
});

describe('API server', () => {
  it('reports which keys are configured without revealing them', () => {
    const api = createApi({ ANTHROPIC_API_KEY: 'sk-ant-secret', ELEVENLABS_AGENT_ID: 'agent' });
    const { body } = api.status();
    expect(body).toEqual({ anthropic: true, elevenlabs: false, agent: true, n8n: false });
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('sends the key to Anthropic only, in a header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(claudeReply(GENERATED));
    const api = createApi({ ANTHROPIC_API_KEY: 'sk-ant-secret' }, fetchMock);
    const reply = await api.generate({ feature: 'An add function' });

    expect(reply.status).toBe(200);
    expect((reply.body as { blocks: unknown[] }).blocks).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('sk-ant-secret');
    expect(JSON.stringify(reply.body)).not.toContain('sk-ant-secret');
  });

  it('validates feature requests before calling Claude', async () => {
    const fetchMock = vi.fn();
    const api = createApi({ ANTHROPIC_API_KEY: 'k' }, fetchMock);
    expect((await api.generate({ feature: '   ' })).status).toBe(400);
    expect((await api.generate({ feature: 'x'.repeat(501) })).status).toBe(400);
    expect((await api.generate({ feature: 42 })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains what is missing when a key is not set', async () => {
    const api = createApi({});
    expect(await api.generate({ feature: 'x' })).toEqual({ status: 503, body: { error: 'ANTHROPIC_API_KEY is not set on the server.' } });
    expect((await api.signedUrl()).status).toBe(503);
  });

  it('turns Claude failures and unusable replies into 502s', async () => {
    const down = createApi({ ANTHROPIC_API_KEY: 'k' }, vi.fn().mockResolvedValue(new Response('', { status: 529 })));
    expect((await down.generate({ feature: 'x' })).status).toBe(502);
    const chatty = createApi({ ANTHROPIC_API_KEY: 'k' }, vi.fn().mockResolvedValue(claudeReply('I would rather not.')));
    expect((await chatty.generate({ feature: 'x' })).status).toBe(502);
  });

  it('gets an ElevenLabs signed URL for the configured agent', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ signed_url: 'wss://signed' })));
    const api = createApi({ ELEVENLABS_API_KEY: 'xi', ELEVENLABS_AGENT_ID: 'agent 1' }, fetchMock);
    expect(await api.signedUrl()).toEqual({ status: 200, body: { signedUrl: 'wss://signed' } });
    expect(fetchMock.mock.calls[0][0]).toContain('agent_id=agent%201');
    expect(fetchMock.mock.calls[0][1].headers['xi-api-key']).toBe('xi');
  });

  it('blocks code below the pass mark without calling the workflow', async () => {
    const fetchMock = vi.fn();
    const api = createApi({ N8N_WEBHOOK_URL: 'https://n8n.example/hook' }, fetchMock);
    const reply = await api.ship({ code: 'x', language: 'ts', score: 55 });
    expect((reply.body as { approved: boolean }).approved).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('triggers the workflow for passing code and returns its pull request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ prUrl: 'https://github.com/o/r/pull/7' })));
    const api = createApi({ N8N_WEBHOOK_URL: 'https://n8n.example/hook' }, fetchMock);
    const reply = await api.ship({ code: 'x', language: 'ts', score: 85 });
    expect(reply.body).toMatchObject({ approved: true, prUrl: 'https://github.com/o/r/pull/7' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ score: 85, approved: true });
  });

  it('approves without a workflow when none is configured', async () => {
    const reply = await createApi({}).ship({ score: 90 });
    expect(reply.body).toMatchObject({ approved: true });
  });

  it('requires a numeric score', async () => {
    expect((await createApi({}).ship({ score: '90' })).status).toBe(400);
  });
});
