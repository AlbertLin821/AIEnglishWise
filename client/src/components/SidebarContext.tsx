/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

type SidebarContextValue = {
  /** True when a page (e.g. the teacher dashboard) provides a togglable sidebar. */
  available: boolean;
  open: boolean;
  setAvailable: (value: boolean) => void;
  setOpen: (value: boolean) => void;
  toggle: () => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);

  const value = useMemo<SidebarContextValue>(
    () => ({
      available,
      open,
      setAvailable,
      setOpen,
      toggle: () => setOpen((current) => !current),
    }),
    [available, open],
  );

  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function useSidebar(): SidebarContextValue {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider');
  }
  return context;
}
