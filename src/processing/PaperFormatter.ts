export function formatPaper(paper: any) {
  return {
    id: paper.id || paper.doi || paper.url || `paper_${Math.random().toString(36).substring(2, 10)}`,
    title: paper.title,
    authors: Array.isArray(paper.authors) ? paper.authors : [],
    abstract: paper.abstract ? paper.abstract.slice(0, 500) + (paper.abstract.length > 500 ? '...' : '') : null,
    doi: paper.doi || null,
    source: paper.source || 'Scholar',
    year: typeof paper.year === 'number' ? paper.year : (parseInt(paper.year, 10) || null),
    url: paper.url || '',
    pdfUrl: paper.pdfUrl,
    similarity: paper.similarity ? Number(paper.similarity.toFixed(4)) : (paper.score || 0.90),
    score: paper.similarity ? Number(paper.similarity.toFixed(4)) : (paper.score || 0.90),
  };
}
