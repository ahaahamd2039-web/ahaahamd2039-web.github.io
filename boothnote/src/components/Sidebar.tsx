import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Package, Building2, ClipboardList, Settings, Moon, Sun } from 'lucide-react';
import { useApp } from '../store/AppContext';

const navItems = [
  { to: '/',          icon: Home,          label: 'イベント一覧' },
  { to: '/goods',     icon: Package,       label: 'グッズ管理' },
  { to: '/stock',     icon: ClipboardList, label: '在庫管理' },
  { to: '/companies', icon: Building2,     label: '印刷会社' },
  { to: '/settings',  icon: Settings,      label: '設定' },
];

const Sidebar: React.FC = () => {
  const { theme, toggleTheme } = useApp();

  return (
    <aside className="
      w-52 shrink-0 flex flex-col h-screen
      bg-sidebar border-r border-border
    ">
      {/* ロゴ */}
      <div className="px-4 py-4 border-b border-border">
        <span className="text-accent font-bold text-sm">🎨 BoothNote</span>
      </div>

      {/* ナビ */}
      <nav className="flex-1 px-2 py-3 space-y-1">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors
               ${isActive
                 ? 'bg-accent text-white'
                 : 'text-muted hover:bg-surface hover:text-primary'}`
            }
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* テーマ切替 */}
      <div className="px-4 py-4 border-t border-border">
        <button
          onClick={toggleTheme}
          className="
            w-full flex items-center justify-center gap-2
            py-2 px-3 rounded-full bg-surface
            text-muted hover:text-primary transition-colors
          "
          title={theme === 'dark' ? 'ライトモードに切替' : 'ダークモードに切替'}
        >
          {theme === 'dark'
            ? <><Moon size={16} className="text-accent" /><Sun size={16} /></>
            : <><Moon size={16} /><Sun size={16} className="text-accent" /></>
          }
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
