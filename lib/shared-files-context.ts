import { createContext } from 'react';
import type { SharedSession } from './collaboration-session';
import type { SharedAttachment } from './collaboration-attachments';

export const SharedFiles = createContext<{
  session: SharedSession;
  assets?: SharedAttachment[];
  online: boolean;
  open: (path: string) => void;
  attach: (path: string) => void;
} | null>(null);
