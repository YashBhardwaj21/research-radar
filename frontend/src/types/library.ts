import type { Paper } from './paper';

export type ReadingStatus = 'TO_READ' | 'IN_PROGRESS' | 'FINISHED' | 'FAVORITE';

export interface LibraryItem {
  id: string;
  paper: Paper;
  savedAt: string;
  status: ReadingStatus;
  collections: string[]; // collection IDs or names
  notes?: string;
}

export interface Collection {
  id: string;
  name: string;
  color?: string;
}
