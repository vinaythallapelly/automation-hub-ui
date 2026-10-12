import React, { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { ToastContainer } from './ui/Toast';
import { AnimatePresence, motion } from 'framer-motion';

export const AppLayout: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  // Sync sidebar collapse to localStorage
  useEffect(() => {
    const saved = localStorage.getItem('b44_sidebar_collapsed');
    if (saved) {
      setSidebarCollapsed(saved === 'true');
    }
  }, []);

  const handleCollapse = (collapsed: boolean) => {
    setSidebarCollapsed(collapsed);
    localStorage.setItem('b44_sidebar_collapsed', String(collapsed));
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background">
      {/* Toast Alert Registry */}
      <ToastContainer />

      {/* Sidebar Nav */}
      <Sidebar collapsed={sidebarCollapsed} setCollapsed={handleCollapse} />

      {/* Main Panel Shell */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden relative">
        {/* Global Header */}
        <Header />

        {/* Content Outlet scroll area */}
        <main className="flex-grow overflow-y-auto overflow-x-hidden p-6 bg-background/95 dark:bg-background/98">
          <AnimatePresence mode="wait">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.2 }}
              className="w-full max-w-[1400px] mx-auto space-y-6"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};
