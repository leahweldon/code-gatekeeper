// The API server's routes as plain functions, so they can be tested without a
// network. Keys come from the server's environment and never leave it.

import {
  buildGenerationPrompt,
  buildReviewPrompt,
  clampScore,
  parseGeneratedCode,
  shouldShip,
} from '../src/lib/gatekeeper';

export interface Env {
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  ELEVENLABS_API_KEY?: string;
  ELEVENLABS_AGENT_ID?: string;
  N8N_WEBHOOK_URL?: string;
}

export interface Reply {
  status: number;
  body: unknown;
}

type Fetch = typeof fetch;

const DEFAULT_MODEL = 'claude-sonnet-5-5';
const MAX_FEATURE = 500;
const MAX_CODE = 20_000;

const ok = (body: unknown): Reply => ({ status: 200, body });
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

async function claude(env: Env, fetchImpl: Fetch, prompt: string, maxTokens: number): Promise<string> {
  const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY!,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Claude request failed (${res.status})`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = data.content?.find(c => c.type === 'text')?.text;
  if (!text) throw new Error('Claude returned no text');
  return text;
}

export function createApi(env: Env, fetchImpl: Fetch = fetch) {
  return {
    status(): Reply {
      return ok({
        anthropic: Boolean(env.ANTHROPIC_API_KEY),
        elevenlabs: Boolean(env.ELEVENLABS_API_KEY),
        agent: Boolean(env.ELEVENLABS_AGENT_ID),
        n8n: Boolean(env.N8N_WEBHOOK_URL),
      });
    },

    async generate(body: { feature?: unknown }): Promise<Reply> {
      const feature = typeof body.feature === 'string' ? body.feature.trim() : '';
      if (!feature) return fail(400, 'Describe the feature to generate.');
      if (feature.length > MAX_FEATURE) return fail(400, `Keep the description under ${MAX_FEATURE} characters.`);
      if (!env.ANTHROPIC_API_KEY) return fail(503, 'ANTHROPIC_API_KEY is not set on the server.');
      try {
        const text = await claude(env, fetchImpl, buildGenerationPrompt(feature), 4096);
        return ok(parseGeneratedCode(text));
      } catch (err) {
        return fail(502, err instanceof Error ? err.message : 'Code generation failed.');
      }
    },

    async review(body: { code?: unknown; language?: unknown }): Promise<Reply> {
      const code = typeof body.code === 'string' ? body.code : '';
      const language = typeof body.language === 'string' && body.language ? body.language : 'typescript';
      if (!code.trim()) return fail(400, 'There is no code to review.');
      if (code.length > MAX_CODE) return fail(400, 'That code is too long to review.');
      if (!env.ANTHROPIC_API_KEY) return fail(503, 'ANTHROPIC_API_KEY is not set on the server.');
      try {
        return ok({ review: await claude(env, fetchImpl, buildReviewPrompt(code, language), 600) });
      } catch (err) {
        return fail(502, err instanceof Error ? err.message : 'Review failed.');
      }
    },

    async signedUrl(): Promise<Reply> {
      if (!env.ELEVENLABS_API_KEY || !env.ELEVENLABS_AGENT_ID) {
        return fail(503, 'ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID must be set on the server.');
      }
      const url = `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(env.ELEVENLABS_AGENT_ID)}`;
      const res = await fetchImpl(url, { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY } });
      if (res.status === 404) return fail(502, 'ElevenLabs could not find that agent ID.');
      if (!res.ok) return fail(502, `ElevenLabs request failed (${res.status}).`);
      const { signed_url } = (await res.json()) as { signed_url?: string };
      return signed_url ? ok({ signedUrl: signed_url }) : fail(502, 'ElevenLabs returned no signed URL.');
    },

    async ship(body: { code?: unknown; language?: unknown; score?: unknown }): Promise<Reply> {
      const score = typeof body.score === 'number' ? clampScore(body.score) : NaN;
      if (Number.isNaN(score)) return fail(400, 'A quiz score is required.');
      const approved = shouldShip(score);
      if (!approved) {
        return ok({ approved, feedback: `Blocked: ${score}/100 is below the 70 pass mark. Review the code and try again.` });
      }
      if (!env.N8N_WEBHOOK_URL) {
        return ok({ approved, feedback: `Approved with ${score}/100. Set N8N_WEBHOOK_URL to trigger a workflow, such as opening a pull request.` });
      }
      const res = await fetchImpl(env.N8N_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: body.code, language: body.language, score, approved, timestamp: new Date().toISOString() }),
      });
      if (!res.ok) return fail(502, `The approval workflow failed (${res.status}).`);
      const data = (await res.json().catch(() => ({}))) as { prUrl?: string; feedback?: string };
      return ok({ approved, prUrl: data.prUrl, feedback: data.feedback ?? `Approved with ${score}/100; workflow triggered.` });
    },
  };
}
