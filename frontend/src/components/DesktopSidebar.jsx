import React from 'react';
import { Link } from 'react-router-dom';
import { LogOut, MessageSquareWarning } from 'lucide-react';

// The md+ left sidebar. Kept free of auth/firebase so a browser test can render it alone.
export default function DesktopSidebar({ navItems, activeTab, onReport, onSignOut }) {
  return (
      <aside data-testid="desktop-sidebar" className="w-[260px] bg-brand-sidebar border-r border-brand-card-border hidden md:flex flex-col z-50 transition-colors duration-300">
        <div className="flex items-center justify-center p-6 border-b border-brand-card-border h-24 shrink-0">
          <img src="/logo-coral.png" alt="Abhishri Logo" className="h-16 w-auto object-contain block dark:hidden" />
          <img src="/logo-white.png" alt="Abhishri Logo" className="h-16 w-auto object-contain hidden dark:block" />
        </div>
        
        <nav className="flex flex-col gap-1 flex-1 min-h-0 overflow-y-auto p-4">
          <div className="text-xs font-semibold text-brand-text-dim uppercase tracking-wider mb-2 px-3">Main Menu</div>
          {navItems.map((item) => {
            const path = item.id === 'dashboard' ? '/' : `/${item.id}`;
            const isActive = activeTab === item.id;
            return (
              <Link
                key={item.id}
                to={path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-primary/10 text-brand-primary' 
                    : 'text-brand-text-dim hover:bg-black/5 dark:hover:bg-white/5 hover:text-brand-text'
                }`}
              >
                <item.icon size={18} className={isActive ? 'text-brand-primary' : 'opacity-70'} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        
        <div className="p-4 border-t border-brand-card-border shrink-0 flex flex-col gap-1">
          <button
            onClick={onReport}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium text-brand-text-dim hover:bg-black/5 dark:hover:bg-white/5 hover:text-brand-text w-full transition-colors"
          >
            <MessageSquareWarning size={18} className="opacity-70" />
            Report a problem
          </button>
          <button 
            onClick={onSignOut}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium text-brand-text-dim hover:bg-black/5 dark:hover:bg-white/5 hover:text-brand-text w-full transition-colors"
          >
            <LogOut size={18} className="opacity-70 rotate-180" />
            Sign Out
          </button>
        </div>
      </aside>
  );
}
