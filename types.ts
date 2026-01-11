
export enum Role {
  USER = 'user',
  MODEL = 'model',
  SYSTEM = 'system'
}

export enum Persona {
  STANDARD = 'standard',
  CODE_MASTER = 'code_master'
}

export interface MessagePart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  parts?: MessagePart[];
  timestamp: number;
  isStreaming?: boolean;
  groundingLinks?: Array<{ title: string; uri: string }>;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
  persona: Persona;
}
