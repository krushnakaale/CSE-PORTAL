import React, { useEffect, useState } from 'react';
import { Entry, User } from '../types';
import { Navbar } from '../components/navigation/Navbar';
import { Footer } from '../components/navigation/Footer';
import { GlobalSearchModal } from '../components/navigation/GlobalSearchModal';

export function PublicLayout({
  user,
  entries,
  children,
  formOnly = false,
}: {
  user: User | null;
  entries: Entry[];
  children: React.ReactNode;
  formOnly?: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (formOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formOnly]);

  if (formOnly) {
    return (
      <main id="main-content" className="grid min-h-dvh w-full grid-cols-[minmax(0,1fr)] items-center px-3 py-4 sm:px-6 sm:py-6">
        {children}
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col pb-[calc(58px+env(safe-area-inset-bottom))] lg:pb-0">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>

      <Navbar user={user} onOpenSearch={() => setSearchOpen(true)} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-2.5 sm:px-6 sm:py-5 lg:px-14 lg:py-7"
      >
        {children}
      </main>

      <Footer user={user} />
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        entries={entries}
      />
    </div>
  );
}
