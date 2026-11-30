// The app's single gateway to the outside world. In live mode every call goes to
// the local API server (server/index.ts), so no API key ever reaches the browser.
// In demo mode the same functions answer from the built-in samples.

import { DEMO } from '@/config/mode';
import { DEMO_SAMPLES, findSample } from '@/demo/samples';
import type { ApprovalResult, GeneratedCode } from '@/types';

export interface ServerStatus {
  anthropic: boolean;
  elevenlabs: boolean;
  agent: boolean;
  n8n: boolean;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export async function getStatus(): Promise<ServerStatus | null> {
  if (DEMO) return null;
  try {
    const res = await fetch('/api/status');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function generateCode(feature: string): Promise<GeneratedCode> {
  if (DEMO) {
    const sample = findSample(feature) ?? DEMO_SAMPLES[0];
    await new Promise(r => setTimeout(r, 700));
    return { code: sample.code, language: sample.language, blocks: sample.blocks };
  }
  return post<GeneratedCode>('/api/generate', { feature });
}

export async function getSignedUrl(): Promise<string> {
  const res = await fetch('/api/signed-url');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Could not start a voice session');
  return data.signedUrl;
}

export async function reviewCode(code: string, language: string): Promise<string> {
  if (DEMO) {
    const sample = DEMO_SAMPLES.find(s => s.code === code);
    return sample?.review ?? 'No review available for this sample.';
  }
  const { review } = await post<{ review: string }>('/api/review', { code, language });
  return review;
}

export async function ship(code: string, language: string, score: number): Promise<ApprovalResult> {
  if (DEMO) {
    return { approved: score >= 70, feedback: `Approved with a score of ${score}/100. In live mode this step can call an n8n workflow that opens a pull request.` };
  }
  return post<ApprovalResult>('/api/ship', { code, language, score });
}
