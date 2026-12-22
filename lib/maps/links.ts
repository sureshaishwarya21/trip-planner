/** "Open in Maps" links for Apple and Google Maps: plain public URLs, no key, nothing embedded. */
export function mapsLinks(p: { name: string; lat: number; lon: number }): { appleUrl: string; googleUrl: string } {
  const ll = `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  return {
    appleUrl: `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${ll}`,
    googleUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${ll}`)}`,
  };
}
