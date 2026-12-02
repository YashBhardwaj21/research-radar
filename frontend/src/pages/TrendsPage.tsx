import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { trendService } from '../services/trendService';
import styles from './TrendsPage.module.css';

export const TrendsPage: React.FC = () => {
  const [topic, setTopic] = useState('');
  const [activeTopic, setActiveTopic] = useState('');

  const { data: trendData, isLoading, error } = useQuery({
    queryKey: ['trends', activeTopic],
    queryFn: () => trendService.getTrends(activeTopic),
    enabled: activeTopic.trim().length > 0,
  });

  const chartData = trendData?.trend || [];

  return (
    <div className={styles.trendsContainer}>
      <div>
        <h1 style={{ fontSize: '26px' }}>Research Trends</h1>
        <p className="subtle-caption">
          Analyze publication velocity, momentum, and author distributions for topics.
        </p>
      </div>

      <div style={{ display: 'flex', gap: '8px', maxWidth: '500px' }}>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Enter research topic..."
          style={{
            flex: 1,
            padding: '8px 14px',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            background: 'var(--surface-card)',
          }}
          onKeyDown={(e) => e.key === 'Enter' && setActiveTopic(topic.trim())}
        />
        <button
          onClick={() => setActiveTopic(topic.trim())}
          style={{
            background: 'var(--accent-primary)',
            color: '#fff',
            padding: '8px 16px',
            borderRadius: '4px',
            fontSize: '13px',
          }}
        >
          Analyze
        </button>
      </div>

      {!activeTopic && (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-secondary)', background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', borderRadius: '6px' }}>
          Enter a topic keyword above to analyze historical publication velocity and trends.
        </div>
      )}

      {isLoading && (
        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--ink-secondary)' }}>
          Computing trends for "{activeTopic}"...
        </div>
      )}

      {error && (
        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--ink-secondary)' }}>
          Failed to load trends: {(error as Error).message}
        </div>
      )}

      {activeTopic && !isLoading && trendData && (
        <>
          <div className={styles.metricsRow}>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Total Papers in Catalog</span>
              <span className={styles.metricValue}>{trendData.totalPapers}</span>
            </div>

            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Growth Momentum (YoY)</span>
              <span className={styles.metricValue}>
                {trendData.growthRate !== null && trendData.growthRate !== undefined
                  ? `${trendData.growthRate > 0 ? '+' : ''}${trendData.growthRate}%`
                  : 'N/A'}
              </span>
            </div>

            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Data Points</span>
              <span className={styles.metricValue}>{chartData.length}</span>
            </div>
          </div>

          <div className={styles.chartCard}>
            <span className={styles.cardTitle}>Publication Velocity (Papers / Year)</span>
            <div style={{ width: '100%', height: '300px' }}>
              {chartData.length > 0 ? (
                <ResponsiveContainer>
                  <AreaChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                    <XAxis dataKey="year" stroke="#8C96A3" fontSize={12} tickLine={false} />
                    <YAxis stroke="#8C96A3" fontSize={12} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E3E3DC',
                        borderRadius: '4px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      stroke="#315C88"
                      strokeWidth={2}
                      fill="#EBF1F7"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-secondary)' }}>
                  No historical trend points available for this topic.
                </div>
              )}
            </div>
          </div>

          <p className={styles.disclaimer}>
            * Trend statistics reflect papers indexed locally within the Research Radar catalog.
          </p>
        </>
      )}
    </div>
  );
};
