import React from 'react';
import { useLocation } from 'react-router-dom';
import styles from './Topbar.module.css';

export const Topbar: React.FC = () => {
  const location = useLocation();

  const getPageTitle = (path: string) => {
    if (path.startsWith('/discover')) return 'Discover Research';
    if (path.startsWith('/papers')) return 'Paper Details';
    if (path.startsWith('/library')) return 'My Library';
    if (path.startsWith('/connections')) return 'Research Connections';
    if (path.startsWith('/trends')) return 'Research Trends';
    if (path.startsWith('/intelligence')) return 'Paper Intelligence';
    return 'Research Radar';
  };

  return (
    <header className={styles.topbar}>
      <div className={styles.breadcrumbs}>
        <span>Research Radar</span>
        <span>/</span>
        <span className={styles.crumbCurrent}>{getPageTitle(location.pathname)}</span>
      </div>
      <div className={styles.actions}>
        <span className={styles.subtleTag}>Academic Catalog v1.0</span>
      </div>
    </header>
  );
};
