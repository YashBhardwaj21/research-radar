import { NavLink } from 'react-router-dom';
import {
  Compass,
  Bookmark,
  GitFork,
  TrendingUp,
  BrainCircuit,
  BookOpenCheck
} from 'lucide-react';
import { ROUTES } from '../../routes/paths';
import styles from './NavigationSidebar.module.css';

const navItems = [
  { label: 'Discover', path: ROUTES.DISCOVER, icon: Compass },
  { label: 'My Library', path: ROUTES.LIBRARY, icon: Bookmark },
  { label: 'Connections', path: ROUTES.CONNECTIONS, icon: GitFork },
  { label: 'Trends', path: ROUTES.TRENDS, icon: TrendingUp },
  { label: 'Intelligence', path: ROUTES.INTELLIGENCE, icon: BrainCircuit },
];

export const NavigationSidebar: React.FC = () => {
  return (
    <aside className={styles.sidebar}>
      <div className={styles.brand}>
        <BookOpenCheck className={styles.brandIcon} strokeWidth={2.2} />
        <span className={styles.brandTitle}>Research Radar</span>
      </div>

      <nav className={styles.nav}>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
              }
            >
              <Icon className={styles.navIcon} strokeWidth={2} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className={styles.footer}>
        <div className={styles.avatar}>R</div>
        <div className={styles.userInfo}>Researcher Workspace</div>
      </div>
    </aside>
  );
};
