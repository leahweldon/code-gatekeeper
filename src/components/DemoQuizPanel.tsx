import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { StatusIndicator } from './StatusIndicator';
import { ScoreBar } from './ScoreBar';
import { TranscriptDisplay } from './TranscriptDisplay';
import { VoiceInput } from './VoiceInput';
import { QuizStatus, TranscriptEntry, CodeBlock } from '@/types';
import type { DemoBlock } from '@/demo/samples';
import { scoreAnswerOffline, shouldShip } from '@/lib/gatekeeper';
import { Play, Send, Volume2, VolumeX } from 'lucide-react';

interface DemoQuizPanelProps {
  code: string;
  blocks: CodeBlock[];
  status: QuizStatus;
  onStatusChange: (status: QuizStatus) => void;
  onQuizComplete: (passed: boolean, score: number) => void;
}

const INTRO = "I'm the Code Gatekeeper. Before this code ships, I need to check you understand it. Here's the first question.";

/**
 * The quiz without API keys: the browser reads each question aloud and answers
 * (typed or dictated) are marked against the key ideas for that block.
 */
export function DemoQuizPanel({ blocks, status, onStatusChange, onQuizComplete }: DemoQuizPanelProps) {
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [current, setCurrent] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [answer, setAnswer] = useState('');
  const [speak, setSpeak] = useState(true);
  const speakRef = useRef(speak);
  speakRef.current = speak;

  const say = useCallback((text: string) => {
    if (!speakRef.current || !('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  }, []);

  const add = useCallback((role: 'user' | 'agent', content: string) => {
    setTranscript(prev => [...prev, { id: `${Date.now()}-${Math.random()}`, role, content, timestamp: new Date() }]);
    if (role === 'agent') say(content);
  }, [say]);

  useEffect(() => {
    if (status === 'ready' || status === 'idle') {
      setTranscript([]);
      setCurrent(0);
      setScores([]);
      setAnswer('');
    }
  }, [status, blocks]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const start = () => {
    onStatusChange('quizzing');
    add('agent', `${INTRO} ${blocks[0].question}`);
  };

  const submit = () => {
    const text = answer.trim();
    if (!text) return;
    const block = blocks[current] as DemoBlock;
    add('user', text);
    setAnswer('');

    const score = scoreAnswerOffline(text, block.ideas ?? []);
    const verdict =
      score >= 67 ? 'Correct!' : score >= 34 ? `Partly right. ${block.explanation}` : `Not quite. ${block.explanation}`;
    const next = [...scores, score];
    setScores(next);

    if (current + 1 < blocks.length) {
      add('agent', `${verdict} Next question: ${blocks[current + 1].question}`);
      setCurrent(current + 1);
      return;
    }

    const final = Math.round(next.reduce((a, b) => a + b, 0) / next.length);
    const passed = shouldShip(final);
    add('agent', `${verdict} That's all ${blocks.length} questions. ${passed ? 'PASS: you clearly understand this code.' : "FAIL: let's review some concepts before it ships."}`);
    onQuizComplete(passed, final);
    onStatusChange(passed ? 'passed' : 'failed');
  };

  const score = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const quizzing = status === 'quizzing';

  return (
    <div className="flex flex-col h-full bg-card rounded-xl border border-border overflow-hidden">
      <div className="p-4 border-b border-border space-y-4">
        <StatusIndicator status={status} score={score} />
        {status !== 'idle' && status !== 'generating' && <ScoreBar score={score} />}
      </div>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <TranscriptDisplay entries={transcript} isListening={false} />
      </div>

      <div className="p-4 border-t border-border space-y-3">
        {quizzing ? (
          <>
            <p className="text-xs text-muted-foreground">
              Question {current + 1} of {blocks.length}. Answer in your own words; your answer is marked against the key ideas for that part of the code.
            </p>
            <div className="relative">
              <Textarea
                value={answer}
                onChange={e => setAnswer(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                placeholder="Type or dictate your answer…"
                className="min-h-[84px] resize-none pr-12 text-sm"
              />
              <div className="absolute right-2 top-2">
                <VoiceInput onTranscript={t => setAnswer(prev => (prev ? `${prev} ${t}` : t))} />
              </div>
            </div>
            <Button onClick={submit} disabled={!answer.trim()} variant="glow" size="lg" className="w-full">
              <Send className="w-4 h-4" />
              Submit answer
            </Button>
          </>
        ) : (
          <Button
            onClick={start}
            disabled={status !== 'ready'}
            variant="glow"
            size="lg"
            className="w-full"
          >
            <Play className="w-5 h-5" />
            Start Quiz
          </Button>
        )}
        <button
          type="button"
          onClick={() => {
            setSpeak(s => !s);
            window.speechSynthesis?.cancel();
          }}
          className="mx-auto flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          {speak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          {speak ? 'Questions are read aloud' : 'Reading aloud is off'}
        </button>
      </div>
    </div>
  );
}
