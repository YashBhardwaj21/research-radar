import React from 'react';
import { NavigationSidebar } from './NavigationSidebar';
import { Topbar } from './Topbar';
import styles from './PageShell.module.css';

interface PageShellProps {
  children: React.ReactNode;
}

export const PageShell: React.FC<PageShellProps> = ({ children }) => {
  return (
    <div className={styles.pageShell}>
      <NavigationSidebar />
      <div className={styles.mainContent}>
        <Topbar />
        <main className={styles.contentWrapper}>{children}</main>
      </div>
    </div>
  );
};
