import type {
  BasemapConnection,
  PlaceSearchConfig,
  PlaceSuggestion,
} from '../src/desktop/projectReadHost';
const userAgent = 'JieyuDesktop/1.1 (+https://github.com/Abe-Junwei/Jieyu)';
export const osmTemplate = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export function validateBasemap(raw: unknown): BasemapConnection {
  if (raw && typeof raw === 'object') {
    const { provider, template, attribution } = raw as Record<string, unknown>;
    if (provider === 'osm') return { provider };
    if (provider === 'xyz' && typeof template === 'string' && typeof attribution === 'string') {
      const value = template.trim();
      const credit = attribution.trim();
      const authority = value.split('/')[2];
      const probe = value.replace(/\{[zxy]\}/g, '0');
      const url = URL.parse(probe);
      if (
        value.length <= 2048 &&
        credit.length > 0 &&
        credit.length <= 180 &&
        authority &&
        !/[{}]/.test(authority) &&
        !/[{}\\\s\u0000-\u001f\u007f]/.test(probe) &&
        ['{z}', '{x}', '{y}'].every((part) => value.includes(part)) &&
        url?.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !value.includes('#') &&
        url.hostname.replace(/\.$/, '') !== 'tile.openstreetmap.org'
      )
        return { provider, template: value, attribution: credit };
    }
  }
  throw Error('invalid basemap connection');
}
export function validatePlaceSearchConfig(raw: unknown): PlaceSearchConfig {
  if (!raw || typeof raw !== 'object') throw Error('invalid place search settings');
  const config = raw as Record<string, unknown>;
  if (config.provider === 'locationiq' && typeof config.token === 'string') {
    const token = config.token.trim();
    if (/^pk\.[A-Za-z0-9._-]{1,500}$/.test(token)) return { provider: 'locationiq', token };
  }
  if (config.provider !== 'nominatim' || typeof config.endpoint !== 'string')
    throw Error('invalid place search settings');
  const url = URL.parse(config.endpoint.trim());
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    ['nominatim.openstreetmap.org', 'nominatim.qgis.org'].includes(url.hostname.replace(/\.$/, ''))
  ) {
    throw Error('invalid place search endpoint');
  }
  return { provider: 'nominatim', endpoint: url.href };
}

/** The request session handles tile caching. Search uses the validated device preference. */
export function distributionService(request: typeof fetch, requestTile = request) {
  let nextQuery = 0;
  let tileSlot = 0;
  async function fetchResponse(url: string, type: string, send = request) {
    try {
      return await send(url, {
        headers: { 'User-Agent': userAgent, Accept: type },
        ...(type === 'application/json' ? { cache: 'no-store' as const } : {}),
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      throw Error('map service unavailable');
    }
  }
  return {
    async tile(connection: BasemapConnection, path: unknown) {
      if (typeof path !== 'string' || !/^\d{1,2}\/\d{1,6}\/\d{1,6}$/.test(path))
        throw Error('invalid tile');
      const [z, x, y] = path.split('/').map(Number) as [number, number, number];
      if (z > 19 || x >= 2 ** z || y >= 2 ** z) throw Error('invalid tile');
      const now = Date.now();
      const slot = Math.max(now, tileSlot);
      if (slot - now > 5000) throw Error('map busy');
      tileSlot = slot + 75;
      if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
      const template = connection.provider === 'osm' ? osmTemplate : connection.template;
      const url = template
        .replaceAll('{z}', String(z))
        .replaceAll('{x}', String(x))
        .replaceAll('{y}', String(y));
      const response = await fetchResponse(url, 'image/png,image/jpeg,image/webp', requestTile);
      const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (
        !response.ok ||
        !type ||
        !['image/png', 'image/jpeg', 'image/webp'].includes(type) ||
        !response.body
      ) {
        void response.body?.cancel().catch(() => {});
        throw Error('map service unavailable');
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 4 * 1024 * 1024) throw Error('tile too large');
          chunks.push(new Uint8Array(value));
        }
      } catch {
        void reader.cancel().catch(() => {});
        throw Error('map service unavailable');
      } finally {
        reader.releaseLock();
      }
      return new Blob(chunks, { type }).arrayBuffer();
    },
    async search(config: PlaceSearchConfig | null, raw: unknown, locale: unknown) {
      if (!config) throw Error('place search is unavailable');
      config = validatePlaceSearchConfig(config);
      if (
        typeof raw !== 'string' ||
        !raw.trim() ||
        raw.length > 160 ||
        !['zh-CN', 'en-US'].includes(String(locale)) ||
        typeof locale !== 'string'
      )
        throw Error('invalid query');
      if (Date.now() < nextQuery) throw Error('search rate limited');
      nextQuery = Date.now() + 1100;
      const url = new URL(
        config.provider === 'locationiq' ? 'https://us1.locationiq.com/v1/search' : config.endpoint,
      );
      url.search = new URLSearchParams({
        q: raw.trim(),
        format: 'json',
        addressdetails: '1',
        limit: '5',
        'accept-language': locale === 'zh-CN' ? 'zh-CN,zh,en' : 'en-US,en',
        ...(config.provider === 'locationiq' ? { key: config.token } : {}),
      }).toString();
      const response = await fetchResponse(url.href, 'application/json');
      if (response.status === 404 && config.provider === 'locationiq') return [];
      if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json'))
        throw Error('place search unavailable');
      const data: unknown = await response.json().catch(() => null);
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
        const latitude = Number(row.lat);
        const longitude = Number(row.lon);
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
      return items;
    },
  };
}
