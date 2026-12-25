/**
 * Safe storage wrapper supporting Private/Incognito browsing and sandboxed iframes.
 * Wraps localStorage and sessionStorage access in try/catch blocks with automatic
 * in-memory fallback dictionaries so storage failures never throw or crash.
 */
function createSafeStore(storageKind) {
  const memoryFallback = Object.create(null);

  const getNativeStore = () => {
    try {
      if (typeof window === 'undefined') return null;
      const store = window[storageKind];
      if (!store) return null;
      const probe = '__safe_storage_probe__';
      store.setItem(probe, '1');
      store.removeItem(probe);
      return store;
    } catch {
      return null;
    }
  };

  function getItem(key, defaultValue = null) {
    try {
      const store = getNativeStore();
      if (store) {
        const val = store.getItem(key);
        if (val !== null) {
          memoryFallback[key] = val;
          return val;
        }
        return key in memoryFallback ? memoryFallback[key] : defaultValue;
      }
    } catch {
      /* Fall back to in-memory store */
    }
    return key in memoryFallback ? memoryFallback[key] : defaultValue;
  }

  function setItem(key, value) {
    const str = String(value);
    memoryFallback[key] = str;
    try {
      const store = getNativeStore();
      if (store) store.setItem(key, str);
      return true;
    } catch {
      return false;
    }
  }

  function removeItem(key) {
    delete memoryFallback[key];
    try {
      const store = getNativeStore();
      if (store) store.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  return { getItem, setItem, removeItem };
}

export const safeLocalStorage = createSafeStore('localStorage');
export const safeSessionStorage = createSafeStore('sessionStorage');

export const safeStorage = {
  getItem: (key, defaultValue = null) => safeLocalStorage.getItem(key, defaultValue),
  setItem: (key, value) => safeLocalStorage.setItem(key, value),
  removeItem: (key) => safeLocalStorage.removeItem(key),
  local: safeLocalStorage,
  session: safeSessionStorage,
};
