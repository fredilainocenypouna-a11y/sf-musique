// Mini-lecteur flottant (application Windows uniquement)
export const hasDesktopBridge = (): boolean =>
  typeof window !== 'undefined' && !!(window as any).sf?.mini;

export function toggleMiniPlayer(): void {
  const on = !document.documentElement.classList.contains('mini');
  document.documentElement.classList.toggle('mini', on);
  (window as any).sf?.mini(on);
}
