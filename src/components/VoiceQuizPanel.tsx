import { useState, useCallback, useEffect } from 'react';
import { useConversation } from '@elevenlabs/react';
import { Button } from '@/components/ui/button';
import { StatusIndicator } from './StatusIndicator';
import { ScoreBar } from './ScoreBar';
import { TranscriptDisplay } from './TranscriptDisplay';
import { QuizStatus, TranscriptEntry, CodeBlock } from '@/types';
import { getSignedUrl, getStatus } from '@/services/api';
import { clampScore, generateAgentPrompt, scoreChangeForAgentMessage, shouldShip } from '@/lib/gatekeeper';
import { Mic, MicOff, Phone, PhoneOff, AlertCircle } from 'lucide-react';

interface VoiceQuizPanelProps {
  code: string;
  blocks: CodeBlock[];
  status: QuizStatus;
  onStatusChange: (status: QuizStatus) => void;
  onQuizComplete: (passed: boolean, score: number) => void;
}

export function VoiceQuizPanel({
  code,
  blocks,
  status,
  onStatusChange,
  onQuizComplete,
}: VoiceQuizPanelProps) {
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [score, setScore] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [configured, setConfigured] = useState(false);

  useEffect(() => {
    getStatus().then(s => setConfigured(Boolean(s?.elevenlabs && s?.agent)));
  }, []);

  const conversation = useConversation({
    onConnect: () => {
      console.log('Connected to ElevenLabs');
      onStatusChange('quizzing');
      addTranscriptEntry('agent', "Connected! The agent should start speaking...");
    },
    onDisconnect: () => {
      console.log('Disconnected from ElevenLabs');
      if (status === 'quizzing') {
        const passed = shouldShip(score);
        onQuizComplete(passed, score);
        onStatusChange(passed ? 'passed' : 'failed');
      }
    },
    onMessage: (message: any) => {
      console.log('ElevenLabs message:', JSON.stringify(message, null, 2));
      
      // Handle different ElevenLabs event types
      if (message.type === 'user_transcript' || message.type === 'transcript') {
        // User's speech was transcribed
        const text = message.user_transcription_event?.user_transcript || message.text || message.message;
        if (text) {
          addTranscriptEntry('user', text);
        }
      } else if (message.type === 'agent_response') {
        // Agent's response
        const text = message.agent_response_event?.agent_response || message.text || message.message;
        if (text) {
          addTranscriptEntry('agent', text);
          // The agent's verdicts ("Correct!", "Not quite") move the score
          const change = scoreChangeForAgentMessage(text);
          if (change) setScore(prev => clampScore(prev + change));
        }
      } else if (message.source && message.message) {
        // Fallback for older message format
        const role = message.source === 'ai' ? 'agent' : 'user';
        addTranscriptEntry(role, message.message);
      }
    },
    onError: (error: any) => {
      console.error('ElevenLabs error:', error);
      const errorMsg = typeof error === 'string' ? error : error?.message || 'Connection failed';
      addTranscriptEntry('agent', `Error: ${errorMsg}. Make sure your ElevenLabs agent has "Override" enabled in the agent settings.`);
    },
  });

  const addTranscriptEntry = useCallback((role: 'user' | 'agent', content: string) => {
    setTranscript(prev => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        role,
        content,
        timestamp: new Date(),
      },
    ]);
  }, []);

  const startQuiz = useCallback(async () => {
    if (!configured) {
      addTranscriptEntry('agent', 'The voice quiz needs ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID on the API server.');
      return;
    }

    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      const signed_url = await getSignedUrl();
      
      const contextPrompt = generateAgentPrompt(code, blocks);
      
      await conversation.startSession({
        signedUrl: signed_url,
        overrides: {
          agent: {
            prompt: {
              prompt: contextPrompt,
            },
            firstMessage: "Hello! I'm the Code Gatekeeper. Before this code can ship, I need to verify you understand what it does. Let's go through a few questions. Are you ready?",
          },
        },
      });
      
      setTranscript([]);
      setScore(50);
    } catch (error) {
      console.error('Failed to start quiz:', error);
      addTranscriptEntry('agent', `Failed to start: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }, [conversation, code, blocks, addTranscriptEntry, configured]);

  const endQuiz = useCallback(async () => {
    await conversation.endSession();
  }, [conversation]);

  const toggleMute = useCallback(() => {
    setIsMuted(prev => !prev);
  }, []);

  return (
    <div className="flex flex-col h-full bg-card rounded-xl border border-border overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-border space-y-4">
        <StatusIndicator status={status} score={score} />
        {status !== 'idle' && status !== 'generating' && (
          <ScoreBar score={score} />
        )}
      </div>

      {/* Transcript */}
      <TranscriptDisplay 
        entries={transcript} 
        isListening={conversation.isSpeaking}
      />

      {/* Controls */}
      <div className="p-4 border-t border-border space-y-3">
        {!configured && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/10 border border-warning/20 text-warning text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>Start the API server with ElevenLabs keys to enable the voice quiz</span>
          </div>
        )}
        
        <div className="flex gap-2">
          {conversation.status === 'disconnected' ? (
            <Button
              onClick={startQuiz}
              disabled={status === 'idle' || status === 'generating' || !configured}
              variant="glow"
              size="lg"
              className="flex-1"
            >
              <Phone className="w-5 h-5" />
              Start Quiz
            </Button>
          ) : (
            <>
              <Button
                onClick={toggleMute}
                variant={isMuted ? "destructive" : "secondary"}
                size="lg"
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </Button>
              <Button
                onClick={endQuiz}
                variant="destructive"
                size="lg"
                className="flex-1"
              >
                <PhoneOff className="w-5 h-5" />
                End Quiz
              </Button>
            </>
          )}
        </div>
        
        {conversation.status === 'connected' && (
          <p className="text-center text-xs text-muted-foreground">
            {conversation.isSpeaking ? '🔊 Agent speaking...' : '🎤 Listening...'}
          </p>
        )}
      </div>
    </div>
  );
}
