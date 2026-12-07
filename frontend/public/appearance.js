try {
  const mode = localStorage.getItem('mode');
  if (mode === 'light' || mode === 'dark') {
    document.documentElement.dataset.mode = mode;
  }
} catch {
  // The HTML default follows system appearance when browser storage is unavailable.
}
