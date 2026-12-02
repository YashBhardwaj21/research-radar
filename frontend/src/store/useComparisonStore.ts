import { create } from 'zustand';
import type { Paper } from '../types/paper';

interface ComparisonState {
  selectedPapers: Paper[];
  addPaper: (paper: Paper) => void;
  removePaper: (paperId: string) => void;
  clear: () => void;
}

export const useComparisonStore = create<ComparisonState>((set, get) => ({
  selectedPapers: [],
  addPaper: (paper) => {
    const { selectedPapers } = get();
    if (selectedPapers.some((p) => p.id === paper.id) || selectedPapers.length >= 4) {
      return;
    }
    set({ selectedPapers: [...selectedPapers, paper] });
  },
  removePaper: (paperId) => {
    set({ selectedPapers: get().selectedPapers.filter((p) => p.id !== paperId) });
  },
  clear: () => set({ selectedPapers: [] }),
}));
