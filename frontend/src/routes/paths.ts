import { generatePath } from 'react-router-dom';

export const ROUTES = {
  HOME: '/',
  DISCOVER: '/discover',
  LIBRARY: '/library',
  CONNECTIONS: '/connections',
  CONNECTIONS_GRAPH: (id: string) => generatePath('/connections/:id', { id }),
  TRENDS: '/trends',
  INTELLIGENCE: '/intelligence',
  PAPER_DETAILS: (id: string) => generatePath('/papers/:id', { id }),
} as const;
