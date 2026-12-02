import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import cytoscape from 'cytoscape';
import { Maximize2, ZoomIn, ZoomOut, ArrowLeft } from 'lucide-react';
import { paperService } from '../services/paperService';
import styles from './ConnectionsPage.module.css';

export const ConnectionsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const [selectedNode, setSelectedNode] = useState<{ id: string; title: string; year?: number | null } | null>(null);

  const { data: network, isLoading, error } = useQuery({
    queryKey: ['paper-network', id],
    queryFn: () => paperService.getNetwork(id!, 1),
    enabled: !!id,
  });

  useEffect(() => {
    if (!containerRef.current) return;

    const elements: cytoscape.ElementDefinition[] = [];

    if (network && network.nodes.length > 0) {
      network.nodes.forEach((node) => {
        elements.push({
          data: {
            id: node.id,
            label: node.title.length > 28 ? node.title.slice(0, 28) + '...' : node.title,
            fullTitle: node.title,
            year: node.year,
            isFocus: node.id === id,
          },
        });
      });

      network.edges.forEach((edge, i) => {
        elements.push({
          data: {
            id: edge.id || `e-${i}`,
            source: edge.source || (edge as any).from,
            target: edge.target || (edge as any).to,
            relationship: edge.relationship,
          },
        });
      });
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': '#FFFFFF',
            'border-color': '#315C88',
            'border-width': 2,
            label: 'data(label)',
            'font-family': 'Inter, sans-serif',
            'font-size': '11px',
            color: '#1A222B',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            width: 24,
            height: 24,
          },
        },
        {
          selector: 'node[?isFocus]',
          style: {
            'background-color': '#315C88',
            'border-color': '#26496C',
            'border-width': 4,
            width: 32,
            height: 32,
            color: '#315C88',
            'font-weight': 'bold',
          },
        },
        {
          selector: 'edge[relationship = "cites"]',
          style: {
            'line-color': '#1E3A5F',
            'target-arrow-color': '#1E3A5F',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            width: 2.2,
          },
        },
        {
          selector: 'edge[relationship = "co-author"]',
          style: {
            'line-color': '#2B8A3E',
            'line-style': 'dashed',
            width: 1.5,
          },
        },
        {
          selector: 'edge[relationship = "similar-topic"]',
          style: {
            'line-color': '#315C88',
            width: 1.5,
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        padding: 40,
      },
    });

    cy.on('tap', 'node', (evt) => {
      const node = evt.target;
      setSelectedNode({
        id: node.data('id'),
        title: node.data('fullTitle'),
        year: node.data('year'),
      });
    });

    cyRef.current = cy;

    return () => {
      cy.destroy();
    };
  }, [network, id]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <Link to="/discover" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--ink-secondary)', marginBottom: '4px' }}>
            <ArrowLeft size={14} /> Back to search
          </Link>
          <h1 style={{ fontSize: '24px' }}>Research Connections</h1>
          <p className="subtle-caption">
            Explore relationships between papers through co-authorship and thematic similarity.
          </p>
        </div>

        {selectedNode && (
          <div style={{ background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', padding: '8px 14px', borderRadius: '4px', fontSize: '13px' }}>
            Selected: <strong>{selectedNode.title}</strong>{' '}
            <Link to={`/papers/${selectedNode.id}`} style={{ color: 'var(--accent-primary)', textDecoration: 'underline', marginLeft: '8px' }}>
              View Details →
            </Link>
          </div>
        )}
      </div>

      {!id ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-secondary)', background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', borderRadius: '6px' }}>
          <p>No paper selected. Open a paper from Discover to view its connection graph.</p>
          <Link to="/discover" style={{ color: 'var(--accent-primary)', textDecoration: 'underline', marginTop: '8px', display: 'inline-block' }}>
            Go to Discover →
          </Link>
        </div>
      ) : (
        <div className={styles.canvasContainer}>
          <div className={styles.controlsBar}>
            <button className={styles.controlBtn} onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.2)} title="Zoom In">
              <ZoomIn size={15} />
            </button>
            <button className={styles.controlBtn} onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.8)} title="Zoom Out">
              <ZoomOut size={15} />
            </button>
            <button className={styles.controlBtn} onClick={() => cyRef.current?.fit()} title="Fit View">
              <Maximize2 size={15} />
            </button>
          </div>

          <div className={styles.legend}>
            <div className={styles.legendItem}>
              <div className={styles.dot} style={{ background: '#315C88' }} />
              <span>Focus Paper</span>
            </div>
            <div className={styles.legendItem}>
              <div className={styles.dot} style={{ background: '#2B8A3E' }} />
              <span>Author Connection (dashed)</span>
            </div>
            <div className={styles.legendItem}>
              <div className={styles.dot} style={{ background: '#315C88' }} />
              <span>Thematic Neighbor</span>
            </div>
          </div>

          {isLoading && (
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 20, color: 'var(--ink-secondary)', fontSize: '13px' }}>
              Building connection graph...
            </div>
          )}

          {error && (
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 20, color: 'var(--ink-secondary)', fontSize: '13px' }}>
              Connection network unavailable for this paper.
            </div>
          )}

          <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
        </div>
      )}
    </div>
  );
};
