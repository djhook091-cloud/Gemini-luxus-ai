
import React, { useEffect, useRef, useState } from 'react';
import { getAiClient, decode, encode, decodeAudioData } from '../services/geminiService';
import { Modality, LiveServerMessage, Blob } from '@google/genai';

interface VoiceOverlayProps {
  onClose: () => void;
  onTranscription: (text: string) => void;
}

const VoiceOverlay: React.FC<VoiceOverlayProps> = ({ onClose, onTranscription }) => {
  const [status, setStatus] = useState<'connecting' | 'listening' | 'speaking' | 'interrupted'>('connecting');
  const audioContextRef = useRef<{
    input: AudioContext;
    output: AudioContext;
  } | null>(null);
  const nextStartTimeRef = useRef(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const sessionRef = useRef<any>(null);

  useEffect(() => {
    const startVoice = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        audioContextRef.current = { input: inputCtx, output: outputCtx };

        const ai = getAiClient();
        const sessionPromise = ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-12-2025',
          callbacks: {
            onopen: () => {
              setStatus('listening');
              const source = inputCtx.createMediaStreamSource(stream);
              const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
              
              scriptProcessor.onaudioprocess = (e) => {
                const inputData = e.inputBuffer.getChannelData(0);
                const l = inputData.length;
                const int16 = new Int16Array(l);
                for (let i = 0; i < l; i++) {
                  int16[i] = inputData[i] * 32768;
                }
                const pcmBlob: Blob = {
                  data: encode(new Uint8Array(int16.buffer)),
                  mimeType: 'audio/pcm;rate=16000',
                };
                sessionPromise.then(session => {
                  session.sendRealtimeInput({ media: pcmBlob });
                });
              };

              source.connect(scriptProcessor);
              scriptProcessor.connect(inputCtx.destination);
            },
            onmessage: async (message: LiveServerMessage) => {
              const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
              if (base64Audio) {
                setStatus('speaking');
                const outCtx = audioContextRef.current?.output;
                if (!outCtx) return;

                nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outCtx.currentTime);
                const audioBuffer = await decodeAudioData(decode(base64Audio), outCtx, 24000, 1);
                const source = outCtx.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(outCtx.destination);
                
                source.addEventListener('ended', () => {
                  sourcesRef.current.delete(source);
                  if (sourcesRef.current.size === 0) setStatus('listening');
                });

                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;
                sourcesRef.current.add(source);
              }

              if (message.serverContent?.interrupted) {
                setStatus('interrupted');
                sourcesRef.current.forEach(s => s.stop());
                sourcesRef.current.clear();
                nextStartTimeRef.current = 0;
                setTimeout(() => setStatus('listening'), 800);
              }
            },
            onerror: (e) => console.error('Luxus Voice Error:', e),
            onclose: () => console.log('Luxus Voice Closed'),
          },
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
            },
            systemInstruction: 'You are Gemini Luxus in voice mode. Be elegant, concise, and highly conversational. Speak with warmth and intelligence.',
          },
        });

        sessionRef.current = await sessionPromise;
      } catch (err) {
        console.error('Failed to start Luxus Voice:', err);
        onClose();
      }
    };

    startVoice();

    return () => {
      if (sessionRef.current) sessionRef.current.close();
      if (audioContextRef.current) {
        audioContextRef.current.input.close();
        audioContextRef.current.output.close();
      }
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-[#050505] flex flex-col items-center justify-center p-12 transition-all duration-1000 animate-in fade-in zoom-in-95">
      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-2xl text-center space-y-16">
        
        {/* Luxus Aura Visualizer */}
        <div className="relative w-80 h-80 flex items-center justify-center">
          {/* Layered Glows */}
          <div className={`absolute inset-0 bg-indigo-600 rounded-full blur-[100px] transition-all duration-1000 opacity-20 scale-150 ${status === 'speaking' ? 'animate-pulse' : ''}`}></div>
          <div className={`absolute inset-0 bg-white rounded-full blur-[140px] transition-all duration-1000 opacity-10 ${status === 'listening' ? 'scale-110' : 'scale-50'}`}></div>
          
          {/* Inner Morphing Shape */}
          <div className={`relative w-40 h-40 rounded-full bg-white transition-all duration-700 shadow-[0_0_60px_rgba(255,255,255,0.2)] flex items-center justify-center overflow-hidden
            ${status === 'connecting' ? 'scale-50 opacity-20' : 'scale-100 opacity-100'}
            ${status === 'interrupted' ? 'bg-red-500 shadow-red-500/50' : ''}
          `}>
             <div className="flex gap-1.5 items-end h-12">
                {[...Array(5)].map((_, i) => (
                  <div 
                    key={i} 
                    className={`w-1.5 rounded-full bg-black transition-all duration-300
                      ${status === 'speaking' ? 'animate-waveform' : 'h-1.5'}
                    `}
                    style={{ 
                      animationDelay: `${i * 0.1}s`,
                      height: status === 'speaking' ? '40px' : status === 'listening' ? '8px' : '2px'
                    }}
                  ></div>
                ))}
             </div>
          </div>
        </div>
        
        <div className="space-y-4">
          <h2 className="text-3xl font-black text-white tracking-tighter uppercase">
            {status === 'connecting' ? 'Initiating...' : 
             status === 'interrupted' ? 'Listening...' : 
             status === 'speaking' ? 'Gemini Luxus' : 'Awaiting Inquiry'}
          </h2>
          <p className="text-indigo-400 font-bold text-xs uppercase tracking-[0.4em] opacity-80">
            Advanced Neural Audio Stream
          </p>
        </div>
      </div>

      <button 
        onClick={onClose}
        className="mb-16 px-16 py-5 rounded-full bg-white/5 hover:bg-white/10 text-white font-bold text-sm tracking-[0.2em] transition-all border border-white/10 hover:border-white/20 active:scale-95 uppercase shadow-2xl"
      >
        Close Session
      </button>

      <style>{`
        @keyframes waveform {
          0%, 100% { height: 10px; }
          50% { height: 48px; }
        }
        .animate-waveform {
          animation: waveform 0.6s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
};

export default VoiceOverlay;
