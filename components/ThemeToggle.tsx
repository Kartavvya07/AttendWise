import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains('dark'));
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributeFilter: ['class'] });
    sync();
    return () => observer.disconnect();
  }, []);

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-11"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => {
        const theme = dark ? 'light' : 'dark';
        try { localStorage.setItem('attendwise-theme', theme); } catch { /* Storage can be disabled. */ }
        document.documentElement.classList.toggle('dark', !dark);
      }}
    >
      {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}
