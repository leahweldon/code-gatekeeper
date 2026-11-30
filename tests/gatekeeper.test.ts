import { describe, expect, it } from 'vitest';
import {
  PASS_MARK,
  buildGenerationPrompt,
  clampScore,
  extractJson,
  extractTopicsFromCode,
  generateAgentPrompt,
  parseGeneratedCode,
  scoreAnswerOffline,
  scoreChangeForAgentMessage,
  shouldShip,
} from '../src/lib/gatekeeper';

const reply = (obj: unknown) => `Here is your code:\n\`\`\`json\n${JSON.stringify(obj)}\n\`\`\`\nGood luck!`;

describe('reading Claude replies', () => {
  it('finds the JSON inside prose and code fences', () => {
    expect(extractJson(reply({ a: 1 }))).toEqual({ a: 1 });
  });

  it('rejects a reply with no JSON', () => {
    expect(() => extractJson('Sorry, I cannot help with that.')).toThrow(/No JSON/);
  });

  it('turns a generation reply into code and quiz blocks', () => {
    const parsed = parseGeneratedCode(reply({
      code: 'const x = 1;',
      language: 'javascript',
      blocks: [{ code: 'const x = 1;', explanation: 'Declares x.', question: 'What is x?' }],
    }));
    expect(parsed.language).toBe('javascript');
    expect(parsed.blocks).toEqual([{ id: 'block_1', code: 'const x = 1;', explanation: 'Declares x.', question: 'What is x?' }]);
  });

  it('defaults the language to TypeScript', () => {
    expect(parseGeneratedCode(reply({ code: 'x', blocks: [{ question: 'q' }] })).language).toBe('typescript');
  });

  it.each([
    [{ blocks: [{ question: 'q' }] }, /no code/],
    [{ code: 'x', blocks: [] }, /no quiz blocks/],
    [{ code: 'x', blocks: [{ explanation: 'e' }] }, /needs a question/],
  ])('rejects incomplete replies: %j', (obj, message) => {
    expect(() => parseGeneratedCode(reply(obj))).toThrow(message);
  });
});

describe('prompts', () => {
  it('puts the feature request into the generation prompt', () => {
    expect(buildGenerationPrompt('Rate limiter middleware')).toContain('Generate code for the following feature: Rate limiter middleware');
  });

  it('gives the voice agent every question with its expected answer', () => {
    const prompt = generateAgentPrompt('code()', [
      { question: 'Why?', explanation: 'Because.' },
      { question: 'How?', explanation: 'Like so.' },
    ]);
    expect(prompt).toContain('Question 1: Why?\nExpected understanding: Because.');
    expect(prompt).toContain('Question 2: How?\nExpected understanding: Like so.');
    expect(prompt).toContain('code()');
  });
});

describe('tutor topics', () => {
  it('detects the concepts used in the code', () => {
    const topics = extractTopicsFromCode('const f = async () => { try { await fetch(url) } catch (e) {} }');
    expect(topics).toEqual(expect.arrayContaining(['Async/Await & Promises', 'API Calls & HTTP Requests', 'Error Handling', 'Arrow Functions']));
  });

  it('falls back to general topics', () => {
    expect(extractTopicsFromCode('SELECT 1')).toEqual(['General JavaScript', 'Code Structure', 'Best Practices']);
  });
});

describe('live quiz scoring', () => {
  it.each([
    ['Correct! That is exactly right.', 15],
    ['Good job.', 15],
    ['PASS - you clearly understand this code!', 15],
    ['Not quite. The bucket refills over time.', -10],
    ['That is incorrect.', -10],
    ['FAIL - let\'s review some concepts', -10],
    ['Here is the next question.', 0],
  ])('%s → %i', (text, change) => {
    expect(scoreChangeForAgentMessage(text)).toBe(change);
  });

  it('keeps scores between 0 and 100', () => {
    expect(clampScore(130)).toBe(100);
    expect(clampScore(-5)).toBe(0);
  });

  it('ships at the pass mark and not below it', () => {
    expect(PASS_MARK).toBe(70);
    expect(shouldShip(70)).toBe(true);
    expect(shouldShip(69)).toBe(false);
  });
});

describe('offline answer marking', () => {
  const ideas = [['token', 'bucket'], ['refill', 'rate'], ['429', 'too many']];

  it('gives full marks when every idea is covered', () => {
    expect(scoreAnswerOffline('Each bucket refills at a fixed rate and returns 429 when empty', ideas)).toBe(100);
  });

  it('gives partial credit', () => {
    expect(scoreAnswerOffline('It uses a token bucket', ideas)).toBe(33);
  });

  it('accepts multi-word ideas and word endings', () => {
    expect(scoreAnswerOffline('The client gets Too Many Requests; tokens are refilled', ideas)).toBe(100);
  });

  it('gives nothing for an unrelated answer', () => {
    expect(scoreAnswerOffline('I am not sure', ideas)).toBe(0);
  });
});
