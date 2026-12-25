/**
 * Lightweight Portal Lifecycle Hooks ready for Poki / CrazyGames SDK drop-in.
 * Guards against duplicate consecutive calls and runs 100% offline with zero
 * external network dependencies.
 */
function createPortalHooks() {
  let loadedSent = false;
  let gameplayActive = false;

  const getPokiSdk = () => (typeof window !== 'undefined' ? window.PokiSDK : null);
  const getCrazySdk = () => (
    typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK
      ? window.CrazyGames.SDK.game
      : null
  );

  function onGameLoaded() {
    if (loadedSent) return;
    loadedSent = true;
    try {
      const poki = getPokiSdk();
      if (poki && typeof poki.gameLoadingFinished === 'function') poki.gameLoadingFinished();
      const crazy = getCrazySdk();
      if (crazy && typeof crazy.sdkGameLoadingStop === 'function') crazy.sdkGameLoadingStop();
    } catch {
      /* Safe no-op when no portal SDK is present */
    }
  }

  function onGameplayStart() {
    if (gameplayActive) return;
    gameplayActive = true;
    try {
      const poki = getPokiSdk();
      if (poki && typeof poki.gameplayStart === 'function') poki.gameplayStart();
      const crazy = getCrazySdk();
      if (crazy && typeof crazy.gameplayStart === 'function') crazy.gameplayStart();
    } catch {
      /* Safe no-op when no portal SDK is present */
    }
  }

  function onGameplayStop() {
    if (!gameplayActive) return;
    gameplayActive = false;
    try {
      const poki = getPokiSdk();
      if (poki && typeof poki.gameplayStop === 'function') poki.gameplayStop();
      const crazy = getCrazySdk();
      if (crazy && typeof crazy.gameplayStop === 'function') crazy.gameplayStop();
    } catch {
      /* Safe no-op when no portal SDK is present */
    }
  }

  return {
    onGameLoaded,
    onGameplayStart,
    onGameplayStop,
    isGameplayActive: () => gameplayActive,
  };
}

export const portalHooks = createPortalHooks();
