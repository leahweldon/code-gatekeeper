// A small API server for live mode. Run it next to `npm run dev`:
//
//   cp .env.example .env    # add your keys
//   npm run server
//
// Vite forwards /api/* here, so the browser never sees a key.

import { createServer, type IncomingMessage } from 'node:http';
import { createApi } from './api';

const api = createApi(process.env);
const PORT = Number(process.env.PORT ?? 8787);
const MAX_BODY = 100_000;

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

const routes: Record<string, (body: Record<string, unknown>) => Promise<{ status: number; body: unknown }> | { status: number; body: unknown }> = {
  'GET /api/status': () => api.status(),
  'GET /api/signed-url': () => api.signedUrl(),
  'POST /api/generate': body => api.generate(body),
  'POST /api/review': body => api.review(body),
  'POST /api/ship': body => api.ship(body),
};

createServer(async (req, res) => {
  const route = routes[`${req.method} ${req.url?.split('?')[0]}`];
  let reply = { status: 404, body: { error: 'Not found' } as unknown };
  if (route) {
    try {
      reply = await route(req.method === 'POST' ? await readJson(req) : {});
    } catch (err) {
      reply = { status: 400, body: { error: err instanceof Error ? err.message : 'Bad request' } };
    }
  }
  res.writeHead(reply.status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(reply.body));
}).listen(PORT, '127.0.0.1', () => {
  const s = api.status().body as Record<string, boolean>;
  console.log(`Code Gatekeeper API on http://127.0.0.1:${PORT}`);
  console.log(`  Anthropic ${s.anthropic ? '✓' : '✗'}  ElevenLabs ${s.elevenlabs && s.agent ? '✓' : '✗'}  n8n ${s.n8n ? '✓' : '–'}`);
});
