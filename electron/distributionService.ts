import type { PlaceSuggestion } from '../src/desktop/projectReadHost';
const userAgent = 'JieyuDesktop/1.1 (+https://github.com/Abe-Junwei/Jieyu)';
/** An isolated Chromium session handles HTTP caching. Never accept a host or URL from the renderer. */
export function distributionService(request: typeof fetch) {
  let nextQuery = 0;
  let tileSlot = 0;
  const results = new Map<string, PlaceSuggestion[]>();
  async function get(url: string, type: string) {
    const response = await request(url, {
      headers: { 'User-Agent': userAgent, Accept: type },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith(type))
      throw Error('map service unavailable');
    return response;
  }
  return {
    async tile(path: unknown) {
      if (typeof path !== 'string' || !/^\d{1,2}\/\d{1,6}\/\d{1,6}$/.test(path))
        throw Error('invalid tile');
      const [z, x, y] = path.split('/').map(Number) as [number, number, number];
      if (z > 19 || x >= 2 ** z || y >= 2 ** z) throw Error('invalid tile');
      const now = Date.now();
      const slot = Math.max(now, tileSlot);
      if (slot - now > 5000) throw Error('map busy');
      tileSlot = slot + 75;
      if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
      const response = await get(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, 'image/png');
      return response.arrayBuffer();
    },
    async search(raw: unknown, locale: unknown) {
      if (
        typeof raw !== 'string' ||
        !raw.trim() ||
        raw.length > 160 ||
        !['zh-CN', 'en-US'].includes(String(locale)) ||
        typeof locale !== 'string'
      )
        throw Error('invalid query');
      const params = new URLSearchParams({
        format: 'jsonv2',
        limit: '5',
        q: raw.trim(),
        'accept-language': locale,
        addressdetails: '1',
      });
      const key = params.toString();
      const cached = results.get(key);
      if (cached) return cached;
      if (Date.now() < nextQuery) throw Error('search rate limited');
      nextQuery = Date.now() + 1100;
      const response = await get(
        'https://nominatim.openstreetmap.org/search?' + key,
        'application/json',
      );
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw Error('invalid search response');
      const items: PlaceSuggestion[] = [];
      for (const row of data.slice(0, 5)) {
        if (
          !row ||
          typeof row.display_name !== 'string' ||
          typeof row.lat !== 'string' ||
          typeof row.lon !== 'string' ||
          !row.lat.trim() ||
          !row.lon.trim()
        )
          continue;
        const latitude = Number(row.lat),
          longitude = Number(row.lon);
        if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) continue;
        const country = row.address?.country_code;
        items.push({
          description: row.display_name,
          latitude,
          longitude,
          country_code:
            typeof country === 'string' && /^[a-z]{2}$/i.test(country)
              ? country.toUpperCase()
              : null,
        });
      }
      if (results.size >= 50) results.delete(results.keys().next().value!);
      results.set(key, items);
      return items;
    },
  };
}
