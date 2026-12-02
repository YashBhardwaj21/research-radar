import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LibraryItem, ReadingStatus, Collection } from '../types/library';
import type { Paper } from '../types/paper';

interface LibraryState {
  items: LibraryItem[];
  collections: Collection[];
  savePaper: (paper: Paper) => void;
  removePaper: (paperId: string) => void;
  updateStatus: (paperId: string, status: ReadingStatus) => void;
  addCollection: (name: string) => void;
  assignToCollection: (paperId: string, collectionId: string) => void;
  isSaved: (paperId: string) => boolean;
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      items: [],
      collections: [],
      savePaper: (paper) => {
        const { items } = get();
        if (items.some((item) => item.paper.id === paper.id)) return;
        try {
          set({
            items: [
              ...items,
              {
                id: paper.id,
                paper: {
                  id: paper.id,
                  title: paper.title,
                  source: paper.source,
                  year: paper.year,
                  authors: paper.authors,
                  doi: paper.doi,
                  url: paper.url,
                  abstract: paper.abstract ? paper.abstract.slice(0, 1000) : null, // bounded length for local quota protection
                },
                savedAt: new Date().toISOString(),
                status: 'TO_READ',
                collections: [],
              },
            ],
          });
        } catch (err) {
          console.warn('Storage quota exceeded; unable to save paper locally:', err);
        }
      },
      removePaper: (paperId) => {
        set({ items: get().items.filter((item) => item.paper.id !== paperId) });
      },
      updateStatus: (paperId, status) => {
        set({
          items: get().items.map((item) =>
            item.paper.id === paperId ? { ...item, status } : item
          ),
        });
      },
      addCollection: (name) => {
        set({
          collections: [
            ...get().collections,
            { id: name.toLowerCase().replace(/\s+/g, '-'), name },
          ],
        });
      },
      assignToCollection: (paperId, collectionId) => {
        set({
          items: get().items.map((item) => {
            if (item.paper.id === paperId) {
              const collections = item.collections.includes(collectionId)
                ? item.collections
                : [...item.collections, collectionId];
              return { ...item, collections };
            }
            return item;
          }),
        });
      },
      isSaved: (paperId) => get().items.some((item) => item.paper.id === paperId),
    }),
    {
      name: 'research_radar_library',
      version: 1,
    }
  )
);
