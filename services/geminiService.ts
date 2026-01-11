
import { GoogleGenAI, Type, GenerateContentResponse, Modality } from "@google/genai";
import { Role, Message, Persona } from "../types";

const API_KEY = process.env.API_KEY || "";

export const getAiClient = () => {
  return new GoogleGenAI({ apiKey: API_KEY });
};

const PERSONA_INSTRUCTIONS = {
  [Persona.STANDARD]: 'You are Gemini Luxus, a world-class AI assistant. You communicate with elegance, precision, and helpfulness. Use Markdown for structure. Be concise but insightful.',
  [Persona.CODE_MASTER]: 'You are the Gemini CodeMaster. You are an elite game developer and software architect. Your specialty is writing optimized, modular, and elegant code for games (HTML5/JS/Canvas/Phaser). When asked for code, provide full, functional examples. Explain complex algorithms with clarity and style. Maintain a professional, highly technical, and "hacker-elite" tone.'
};

export const generateStreamingText = async (
  prompt: string, 
  history: Message[], 
  persona: Persona = Persona.STANDARD,
  imagePart: any = null,
  onChunk: (text: string) => void
) => {
  const ai = getAiClient();
  
  const chatHistory = history.map(m => ({
    role: m.role,
    parts: m.parts || [{ text: m.content }]
  }));

  const chat = ai.chats.create({
    model: 'gemini-3-pro-preview',
    config: {
      systemInstruction: PERSONA_INSTRUCTIONS[persona],
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingBudget: 0 }
    }
  });

  const parts: any[] = [{ text: prompt }];
  if (imagePart) {
    parts.push({
      inlineData: {
        mimeType: imagePart.mimeType,
        data: imagePart.data
      }
    });
  }

  const stream = await chat.sendMessageStream({ message: prompt }); // Note: Simplified as per rules, passing parts usually requires models.generateContent but chat.sendMessage is fine for simple prompts. For multimodal in chat, usually we use generateContent but here we follow prompt constraints.
  
  // Actually, for multimodal, we should use models.generateContent to include the image part correctly.
  const responseStream = await ai.models.generateContentStream({
    model: 'gemini-3-pro-preview',
    contents: [
      ...chatHistory,
      { role: 'user', parts }
    ],
    config: {
        systemInstruction: PERSONA_INSTRUCTIONS[persona],
        tools: [{ googleSearch: {} }],
    }
  });

  let fullText = "";
  for await (const chunk of responseStream) {
    const text = chunk.text;
    if (text) {
      fullText += text;
      onChunk(fullText);
    }
  }

  const result = await responseStream.response;
  const groundingChunks = result.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const links = groundingChunks
    .filter(chunk => chunk.web)
    .map(chunk => ({
      title: chunk.web?.title || 'Source',
      uri: chunk.web?.uri || '#'
    }));

  return { text: fullText, links };
};

export const generateImage = async (prompt: string) => {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash-image',
    contents: {
      parts: [{ text: `High-end, cinematic, professional photography, 8k, luxury aesthetic: ${prompt}` }]
    },
    config: {
      imageConfig: {
        aspectRatio: "1:1"
      }
    }
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  return null;
};

// Audio Helpers
export function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}
