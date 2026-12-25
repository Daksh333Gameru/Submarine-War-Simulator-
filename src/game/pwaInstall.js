/**
 * Manages PWA installation prompt (beforeinstallprompt) and standalone/iOS
 * detection so installing the app boots directly into fullscreen landscape.
 */
export function createPwaInstaller(onChange) {
  let deferredPrompt = null;

  const checkInstalled = () =>
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean(window.navigator.standalone);

  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
  let installed = checkInstalled();

  const notify = () => {
    if (onChange) onChange(getState());
  };

  function getState() {
    return {
      installed,
      canInstall: Boolean(deferredPrompt) && !installed,
      isIOS: isIOS && !installed,
    };
  }

  const onBeforeInstall = (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notify();
  };

  const onInstalled = () => {
    installed = true;
    deferredPrompt = null;
    notify();
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('appinstalled', onInstalled);

  async function install() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') installed = true;
    notify();
    return outcome === 'accepted';
  }

  function dispose() {
    window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    window.removeEventListener('appinstalled', onInstalled);
  }

  return { getState, install, dispose };
}
