
import React, { useState, useEffect, useRef } from 'react';
import { Role, Message, Conversation, Persona } from './types';
import { generateStreamingText, generateImage } from './services/geminiService';
import { IconSend, IconPlus, IconImage, IconMic, IconSidebar, IconUser, IconBot, IconCode, IconEye } from './components/Icons';
import VoiceOverlay from './components/VoiceOverlay';

const App: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const saved = localStorage.getItem('conversations');
    return saved ? JSON.parse(saved) : [{
      id: 'default',
      title: 'New Discussion',
      messages: [],
      updatedAt: Date.now(),
      persona: Persona.STANDARD
    }];
  });
  const [activeId, setActiveId] = useState('default');
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showVoice, setShowVoice] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState<string | null>(null);
  
  // Vision States
  const [visionStream, setVisionStream] = useState<MediaStream | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConversation = conversations.find(c => c.id === activeId) || conversations[0];

  useEffect(() => {
    localStorage.setItem('conversations', JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation.messages, streamingMessage]);

  const toggleVision = async () => {
    if (visionStream) {
      visionStream.getTracks().forEach(track => track.stop());
      setVisionStream(null);
      return;
    }

    try {
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      let stream: MediaStream;
      
      if (isMobile) {
        // Mobile: Camera Vision
        stream = await navigator.mediaDevices.getUserMedia({ 
          video: { facingMode: 'environment' }, 
          audio: false 
        });
      } else {
        // PC: Screen Vision
        stream = await navigator.mediaDevices.getDisplayMedia({ 
          video: true, 
          audio: false 
        });
      }
      
      setVisionStream(stream);
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      console.error("Vision Access Denied:", err);
    }
  };

  const captureFrame = () => {
    if (videoRef.current && canvasRef.current) {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      setCapturedImage(dataUrl);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent, customPrompt?: string) => {
    e?.preventDefault();
    const prompt = customPrompt || inputValue.trim();
    if (!prompt || isLoading) return;

    const currentImage = capturedImage;
    setCapturedImage(null); // Clear snapshot after sending

    const userMessage: Message = {
      id: Date.now().toString(),
      role: Role.USER,
      content: prompt,
      parts: currentImage ? [{ inlineData: { mimeType: 'image/jpeg', data: currentImage.split(',')[1] } }, { text: prompt }] : undefined,
      timestamp: Date.now()
    };

    const updatedMessages = [...activeConversation.messages, userMessage];
    
    setConversations(prev => prev.map(c => 
      c.id === activeId 
        ? { ...c, messages: updatedMessages, updatedAt: Date.now(), title: c.messages.length === 0 ? prompt.slice(0, 30) : c.title }
        : c
    ));
    setInputValue('');
    setIsLoading(true);

    try {
      if (prompt.toLowerCase().startsWith('/image ') || prompt.toLowerCase().includes('generate an image of')) {
        const imageUrl = await generateImage(prompt.replace('/image ', ''));
        if (imageUrl) {
          const modelMessage: Message = {
            id: (Date.now() + 1).toString(),
            role: Role.MODEL,
            content: 'I have crafted this visualization for you:',
            parts: [{ inlineData: { mimeType: 'image/png', data: imageUrl.split(',')[1] } }],
            timestamp: Date.now()
          };
          updateConversation(modelMessage);
        }
      } else {
        setStreamingMessage("");
        const imagePart = currentImage ? { mimeType: 'image/jpeg', data: currentImage.split(',')[1] } : null;
        const result = await generateStreamingText(prompt, updatedMessages, activeConversation.persona, imagePart, (chunk) => {
          setStreamingMessage(chunk);
        });

        const modelMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: Role.MODEL,
          content: result.text,
          groundingLinks: result.links,
          timestamp: Date.now()
        };
        updateConversation(modelMessage);
        setStreamingMessage(null);
      }
    } catch (error) {
      console.error(error);
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: Role.MODEL,
        content: "I apologize, but a technical interruption occurred. Shall we try again?",
        timestamp: Date.now()
      };
      updateConversation(errorMessage);
      setStreamingMessage(null);
    } finally {
      setIsLoading(false);
    }
  };

  const updateConversation = (message: Message) => {
    setConversations(prev => prev.map(c => 
      c.id === activeId 
        ? { ...c, messages: [...c.messages, message], updatedAt: Date.now() }
        : c
    ));
  };

  const createNewChat = () => {
    const newId = Date.now().toString();
    setConversations(prev => [
      { id: newId, title: 'New Discussion', messages: [], updatedAt: Date.now(), persona: Persona.STANDARD },
      ...prev
    ]);
    setActiveId(newId);
  };

  const setPersona = (persona: Persona) => {
    setConversations(prev => prev.map(c => 
      c.id === activeId ? { ...c, persona } : c
    ));
  };

  const deleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (conversations.length === 1) return;
    setConversations(prev => prev.filter(c => c.id !== id));
    if (activeId === id) setActiveId(conversations.find(c => c.id !== id)?.id || '');
  };

  const isCodeMode = activeConversation.persona === Persona.CODE_MASTER;
  const accentBorder = isCodeMode ? 'border-emerald-500/30' : 'border-indigo-500/30';

  return (
    <div className={`flex h-screen w-full bg-[#050505] overflow-hidden text-gray-200 ${isCodeMode ? 'theme-code' : ''}`}>
      {/* Sidebar */}
      <aside className={`transition-all duration-500 bg-[#080808] border-r border-white/5 flex flex-col ${sidebarOpen ? 'w-80' : 'w-0 overflow-hidden opacity-0'}`}>
        <div className="p-6 space-y-4">
          <button 
            onClick={createNewChat}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 transition-all text-sm font-semibold tracking-wide text-white"
          >
            <IconPlus className="w-4 h-4" />
            NEW DISCUSSION
          </button>

          <div className="p-1 bg-[#111] rounded-xl border border-white/5 flex gap-1">
             <button onClick={() => setPersona(Persona.STANDARD)} className={`flex-1 flex items-center justify-center py-2 rounded-lg text-[11px] font-bold transition-all ${!isCodeMode ? 'bg-indigo-600 text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}>STANDARD</button>
             <button onClick={() => setPersona(Persona.CODE_MASTER)} className={`flex-1 flex items-center justify-center py-2 rounded-lg text-[11px] font-bold transition-all ${isCodeMode ? 'bg-emerald-600 text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}>CODE MASTER</button>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto px-4 space-y-2 custom-scrollbar">
          <p className="text-[10px] font-bold text-gray-600 uppercase tracking-[0.2em] px-2 mb-2">History</p>
          {conversations.sort((a,b) => b.updatedAt - a.updatedAt).map(chat => (
            <div key={chat.id} onClick={() => setActiveId(chat.id)} className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer text-sm transition-all duration-300 ${activeId === chat.id ? 'bg-white/10 shadow-lg' : 'hover:bg-white/5 text-gray-500'}`}>
              <div className="flex items-center gap-2 truncate flex-1">
                 {chat.persona === Persona.CODE_MASTER && <IconCode className="w-3 h-3 text-emerald-500 shrink-0" />}
                 <span className="truncate font-medium">{chat.title}</span>
              </div>
              <button onClick={(e) => deleteChat(chat.id, e)} className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 transition-opacity">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative h-full bg-gradient-to-b from-[#080808] to-[#050505]">
        <header className="h-20 flex items-center justify-between px-8 border-b border-white/5 shrink-0 z-20 backdrop-blur-2xl bg-[#080808]/80 sticky top-0">
          <div className="flex items-center gap-6">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2.5 hover:bg-white/5 rounded-xl transition-all border border-transparent hover:border-white/10">
              <IconSidebar className="w-5 h-5 text-gray-400" />
            </button>
            <h1 className="font-bold text-lg tracking-tight text-white flex items-center gap-3">
              {isCodeMode ? 'Code Master' : 'Gemini Luxus'}
              <span className={`text-[10px] bg-white/5 border px-2 py-0.5 rounded-full font-bold uppercase tracking-widest ${isCodeMode ? 'border-emerald-500/20 text-emerald-400' : 'border-indigo-500/20 text-indigo-400'}`}>v3 Pro</span>
            </h1>
          </div>
          <div className="flex items-center gap-4">
             <button onClick={() => setShowVoice(true)} className="group p-2.5 bg-white text-black rounded-full transition-all hover:scale-105 active:scale-95 flex items-center gap-2 px-6 shadow-xl shadow-white/5">
              <IconMic className="w-4 h-4" />
              <span className="text-sm font-bold tracking-tight">Voice Mode</span>
            </button>
          </div>
        </header>

        {/* Vision Live Preview (PC Window / Mobile Feed) */}
        {visionStream && (
          <div className="absolute top-24 right-8 w-64 aspect-video bg-black border border-white/10 rounded-2xl overflow-hidden shadow-2xl z-30 group">
             <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
             <div className="absolute inset-0 bg-indigo-500/5 pointer-events-none neural-scan"></div>
             <div className="absolute top-2 right-2 flex gap-1">
                <button onClick={captureFrame} className="p-1.5 bg-white text-black rounded-lg hover:bg-gray-200 shadow-lg"><IconEye className="w-3.5 h-3.5" /></button>
                <button onClick={toggleVision} className="p-1.5 bg-red-500 text-white rounded-lg hover:bg-red-600 shadow-lg"><IconPlus className="w-3.5 h-3.5 rotate-45" /></button>
             </div>
             <p className="absolute bottom-2 left-2 text-[8px] font-black text-white/50 uppercase tracking-widest">Live Neural Stream</p>
          </div>
        )}

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-6 md:p-12 custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-12">
            {activeConversation.messages.length === 0 ? (
              <div className="h-[65vh] flex flex-col items-center justify-center text-center space-y-10">
                <div className="relative">
                  <div className={`absolute inset-0 blur-[120px] opacity-20 rounded-full scale-150 animate-pulse ${isCodeMode ? 'bg-emerald-600' : 'bg-indigo-600'}`}></div>
                  <div className="w-24 h-24 rounded-[2.5rem] bg-[#111] border border-white/10 flex items-center justify-center shadow-[0_0_50px_rgba(255,255,255,0.05)] relative overflow-hidden group">
                    <div className={`absolute inset-0 bg-gradient-to-br from-transparent opacity-0 group-hover:opacity-100 transition-opacity ${isCodeMode ? 'to-emerald-500/10' : 'to-indigo-500/10'}`}></div>
                    {isCodeMode ? <IconCode className="w-12 h-12 text-white" /> : <IconBot className="w-12 h-12 text-white" />}
                  </div>
                </div>
                <div className="space-y-4">
                  <h2 className="text-4xl md:text-5xl font-black text-white tracking-tighter">{isCodeMode ? "Initialize Game Engine." : "Welcome to Excellence."}</h2>
                  <p className="text-gray-500 text-lg max-w-md mx-auto font-medium">{isCodeMode ? "Specify your mechanics and assets." : "How may I assist your creative or analytical journey today?"}</p>
                </div>
              </div>
            ) : (
              activeConversation.messages.map((msg) => (
                <div key={msg.id} className={`flex gap-6 md:gap-8 ${msg.role === Role.USER ? 'flex-row-reverse' : ''}`}>
                  <div className={`shrink-0 w-10 h-10 rounded-2xl flex items-center justify-center border transition-transform hover:scale-105 ${msg.role === Role.USER ? 'bg-indigo-600 border-indigo-400/50 shadow-lg shadow-indigo-600/20' : 'bg-[#151515] border-white/10 shadow-lg shadow-black/50'}`}>
                    {msg.role === Role.USER ? <IconUser className="w-6 h-6 text-white" /> : <IconBot className="w-6 h-6 text-white" />}
                  </div>
                  <div className={`flex flex-col max-w-[85%] ${msg.role === Role.USER ? 'items-end' : ''}`}>
                    <div className={`px-6 py-4 rounded-3xl text-[16px] leading-[1.6] transition-all ${msg.role === Role.USER ? 'bg-[#1a1a1a] text-gray-100 rounded-tr-none border border-white/5' : 'text-gray-200 rounded-tl-none font-medium'}`}>
                      <div className="prose prose-invert max-w-none whitespace-pre-wrap">{msg.content}</div>
                      {msg.parts?.map((part, i) => (
                        part.inlineData && (
                          <div key={i} className="mt-6 group relative">
                            <div className={`absolute -inset-1 rounded-2xl blur opacity-20 group-hover:opacity-40 transition duration-1000 ${isCodeMode ? 'bg-gradient-to-r from-emerald-500 to-teal-500' : 'bg-gradient-to-r from-indigo-500 to-purple-500'}`}></div>
                            <img src={`data:${part.inlineData.mimeType};base64,${part.inlineData.data}`} alt="Visual context" className="rounded-xl w-full max-w-xl border border-white/10 shadow-2xl relative" />
                          </div>
                        )
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
            {streamingMessage !== null && (
              <div className="flex gap-6 md:gap-8">
                <div className="shrink-0 w-10 h-10 rounded-2xl flex items-center justify-center border bg-[#151515] border-white/10 overflow-hidden relative"><IconBot className="w-6 h-6 text-white relative z-10" /></div>
                <div className="flex flex-col max-w-[85%]"><div className="px-6 py-4 rounded-3xl text-[16px] leading-[1.6] text-gray-200 rounded-tl-none font-medium"><div className="whitespace-pre-wrap">{streamingMessage}</div></div></div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Area */}
        <div className="p-8 shrink-0">
          <div className="max-w-3xl mx-auto relative">
            {capturedImage && (
              <div className="absolute -top-32 left-0 animate-in slide-in-from-bottom-4 duration-300">
                <div className="relative group">
                  <img src={capturedImage} className="w-24 h-24 object-cover rounded-xl border-2 border-indigo-500 shadow-xl" />
                  <button onClick={() => setCapturedImage(null)} className="absolute -top-2 -right-2 p-1 bg-red-500 rounded-full text-white shadow-lg"><IconPlus className="w-3 h-3 rotate-45" /></button>
                </div>
              </div>
            )}
            <form onSubmit={handleSendMessage} className={`relative bg-[#151515]/80 backdrop-blur-3xl border border-white/10 rounded-[2rem] overflow-hidden transition-all duration-500 shadow-2xl group focus-within:${accentBorder}`}>
              <textarea value={inputValue} onChange={(e) => setInputValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }} placeholder={isCodeMode ? "Initialize build..." : "Inquire or create..."} className="w-full bg-transparent p-6 pr-44 min-h-[64px] max-h-60 resize-none focus:outline-none text-[16px] placeholder:text-gray-600 font-medium" rows={1} />
              <div className="absolute right-4 bottom-3.5 flex items-center gap-2">
                <button type="button" onClick={toggleVision} title="Neural Vision" className={`p-3 rounded-2xl transition-all active:scale-95 ${visionStream ? 'text-white bg-indigo-600 shadow-lg shadow-indigo-500/20' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}>
                  <IconEye className="w-5 h-5" />
                </button>
                <button type="button" onClick={() => setInputValue('/image ')} className="p-3 text-gray-500 hover:text-white rounded-2xl hover:bg-white/5 transition-all"><IconImage className="w-5 h-5" /></button>
                <button type="submit" disabled={!inputValue.trim() || isLoading} className={`p-3 rounded-2xl transition-all shadow-xl active:scale-95 ${!inputValue.trim() || isLoading ? 'text-gray-700 bg-white/5' : `text-black bg-white hover:bg-gray-200`}`}><IconSend className="w-5 h-5" /></button>
              </div>
            </form>
          </div>
        </div>
      </main>

      <canvas ref={canvasRef} className="hidden" />

      {showVoice && (
        <VoiceOverlay onClose={() => setShowVoice(false)} onTranscription={(text) => handleSendMessage(undefined, text)} />
      )}
      
      <style>{`
        .neural-scan {
          background: linear-gradient(0deg, transparent 0%, rgba(99, 102, 241, 0.4) 50%, transparent 100%);
          background-size: 100% 20px;
          animation: scan 3s linear infinite;
        }
        @keyframes scan {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(400%); }
        }
      `}</style>
    </div>
  );
};

export default App;
