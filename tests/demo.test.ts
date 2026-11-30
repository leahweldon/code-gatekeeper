import { describe, expect, it } from 'vitest';
import { DEMO_SAMPLES, findSample } from '../src/demo/samples';
import { scoreAnswerOffline, shouldShip } from '../src/lib/gatekeeper';

describe('demo samples', () => {
  it('cover the four suggested features', () => {
    expect(DEMO_SAMPLES.map(s => s.feature)).toEqual([
      'Rate limiter middleware',
      'User authentication with JWT tokens',
      'REST API endpoint for file uploads',
      'Database connection pool manager',
    ]);
    expect(findSample('  rate limiter MIDDLEWARE ')).toBe(DEMO_SAMPLES[0]);
  });

  it.each(DEMO_SAMPLES.map(s => [s.feature, s]))('%s: every block is part of the code and has a question', (_, sample) => {
    for (const block of sample.blocks) {
      expect(sample.code).toContain(block.code);
      expect(block.question.endsWith('?')).toBe(true);
      expect(block.ideas.length).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(DEMO_SAMPLES.map(s => [s.feature, s]))('%s: the model answers pass and a blank answer fails', (_, sample) => {
    const model = sample.blocks.map(b => scoreAnswerOffline(b.explanation, b.ideas));
    const average = model.reduce((a, b) => a + b, 0) / model.length;
    expect(shouldShip(average)).toBe(true);
    const blank = sample.blocks.map(b => scoreAnswerOffline("I don't know", b.ideas));
    expect(blank.every(s => s === 0)).toBe(true);
  });
});
