import React, { useState, useEffect } from 'react';
import { CheckCircle, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
  description?: string;
}

let toastListeners: Array<(msg: ToastMessage) => void> = [];

export const toast = {
  show: (message: string, type: ToastType = 'info', description?: string) => {
    const newToast: ToastMessage = {
      id: Math.random().toString(36).substr(2, 9),
      message,
      type,
      description
    };
    toastListeners.forEach(listener => listener(newToast));
  },
  success: (message: string, description?: string) => toast.show(message, 'success', description),
  error: (message: string, description?: string) => toast.show(message, 'error', description),
  warning: (message: string, description?: string) => toast.show(message, 'warning', description),
  info: (message: string, description?: string) => toast.show(message, 'info', description)
};

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const handleNewToast = (msg: ToastMessage) => {
      setToasts(prev => [...prev, msg]);
      
      // Auto dismiss after 3.5s (0.5s shorter than the previous 4s, including cart-switch tooltips).
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== msg.id));
      }, 3500);
    };

    toastListeners.push(handleNewToast);
    return () => {
      toastListeners = toastListeners.filter(l => l !== handleNewToast);
    };
  }, []);

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const getIcon = (type: ToastType) => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'error':
        return <XCircle className="w-5 h-5 text-rose-500" />;
      case 'warning':
        return <AlertTriangle className="w-5 h-5 text-amber-500" />;
      default:
        return <Info className="w-5 h-5 text-sky-500" />;
    }
  };

  const getColorClasses = (type: ToastType) => {
    switch (type) {
      case 'success':
        return 'border-emerald-500/20 bg-emerald-50/90 dark:bg-emerald-950/40 dark:border-emerald-500/20';
      case 'error':
        return 'border-rose-500/20 bg-rose-50/90 dark:bg-rose-950/40 dark:border-rose-500/20';
      case 'warning':
        return 'border-amber-500/20 bg-amber-50/90 dark:bg-amber-950/40 dark:border-amber-500/20';
      default:
        return 'border-sky-500/20 bg-sky-50/90 dark:bg-sky-950/40 dark:border-sky-500/20';
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full">
      <AnimatePresence>
        {toasts.map(t => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`flex items-start gap-3 p-3 rounded-lg border backdrop-blur-md shadow-lg ${getColorClasses(t.type)}`}
          >
            <div className="mt-0.5 flex-shrink-0">{getIcon(t.type)}</div>
            <div className="flex-grow min-w-0">
              <h4 className="text-sm font-semibold text-foreground">{t.message}</h4>
              {t.description && (
                <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{t.description}</p>
              )}
            </div>
            <button
              onClick={() => removeToast(t.id)}
              className="flex-shrink-0 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
