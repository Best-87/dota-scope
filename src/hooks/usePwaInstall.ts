import { useState, useEffect } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Check if app is already running as installed PWA
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isStandalone) {
      setIsInstalled(true);
      return;
    }

    const stored = (window as unknown as { __dotascopeInstallPrompt?: BeforeInstallPromptEvent }).__dotascopeInstallPrompt;
    if (stored) { setDeferredPrompt(stored); setIsInstallable(true); }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setIsInstallable(true);
    };
    const storedHandler = () => {
      const p = (window as unknown as { __dotascopeInstallPrompt?: BeforeInstallPromptEvent }).__dotascopeInstallPrompt;
      if (p) { setDeferredPrompt(p); setIsInstallable(true); }
    };

    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('dotascope-install-available', storedHandler);

    const installedHandler = () => {
      setIsInstalled(true);
      setIsInstallable(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('appinstalled', installedHandler);

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('dotascope-install-available', storedHandler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  const installApp = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstallable(false);
      }
      setDeferredPrompt(null);
      (window as unknown as { __dotascopeInstallPrompt?: unknown }).__dotascopeInstallPrompt = null;
      return choice.outcome === 'accepted';
    } catch (err) {
      console.warn('[PWA] Error prompt:', err);
      return false;
    }
  };

  return { isInstallable, isInstalled, canPrompt: !!deferredPrompt, installApp };
}
