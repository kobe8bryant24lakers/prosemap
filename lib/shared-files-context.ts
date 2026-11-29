import { createContext } from 'react';
import type { SharedSession } from './collaboration-session';
import type { SharedAttachment } from './collaboration-attachments';

export const SharedFiles = createContext<{ session: SharedSession; assets: SharedAttachment[]; online: boolean } | null>(null);
