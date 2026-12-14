import { expect, it, vi } from 'vitest';
import { distributionService, validateBasemap } from './distributionService';
it('allows only bounded tiles and explicit, throttled, encoded searches', async () => {
  const send = vi.fn(async (url: RequestInfo | URL) =>
    String(url).includes('tile.openstreetmap.org')
      ? new Response('image', { headers: { 'content-type': 'image/png' } })
      : Response.json([
          { display_name: 'Zero', lat: '0', lon: '0', address: { country_code: 'cn' } },
          { lat: '91', lon: '0', display_name: 'Invalid' },
        ]),
  );
  const service = distributionService(send);
  const config = { provider: 'locationiq', token: 'pk.synthetic' } as const;
  for (const path of ['https://example.org', '1/2/0', '20/0/0', '0/0/0?q=a', '0/0/-1'])
    await expect(service.tile({ provider: 'osm' }, path)).rejects.toThrow();
  await expect(service.search(config, ' ', 'en-US')).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await service.tile({ provider: 'osm' }, '0/0/0');
  expect(send).toHaveBeenCalledWith(
    'https://tile.openstreetmap.org/0/0/0.png',
    expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
  );
  const result = await service.search(config, 'A&B', 'en-US');
  expect(result).toEqual([{ description: 'Zero', latitude: 0, longitude: 0, country_code: 'CN' }]);
  expect(send).toHaveBeenNthCalledWith(
    2,
    expect.stringMatching(
      /^https:\/\/us1\.locationiq\.com\/v1\/search\?q=A%26B.*&key=pk\.synthetic$/,
    ),
    expect.objectContaining({ cache: 'no-store', redirect: 'error' }),
  );
  await expect(service.search(config, 'Another', 'zh-CN')).rejects.toThrow('rate limited');
  expect(send).toHaveBeenCalledTimes(2);
});

it('substitutes a validated HTTPS XYZ connection and caps raster bodies', async () => {
  for (const template of [
    'http://tiles.example.test/{z}/{x}/{y}.png',
    'https://{x}.example.test/{z}/{y}.png',
    'https://user@tiles.example.test/{z}/{x}/{y}.png',
    'https://tiles.example.test/{z}/{x}/{-y}.png',
    'https://tile.openstreetmap.org./{z}/{x}/{y}.png',
  ])
    expect(() => validateBasemap({ provider: 'xyz', template, attribution: 'Test' })).toThrow();
  const connection = validateBasemap({
    provider: 'xyz',
    template: 'https://tiles.example.test/{z}/{x}/{y}?key=synthetic',
    attribution: 'Test',
  });
  const fetchTile = vi.fn(
    async () =>
      new Response(new Uint8Array(4 * 1024 * 1024 + 1), {
        headers: { 'content-type': 'image/webp' },
      }),
  );
  await expect(distributionService(fetchTile).tile(connection, '3/4/5')).rejects.toThrow(
    'map service unavailable',
  );
  expect(fetchTile).toHaveBeenCalledWith(
    'https://tiles.example.test/3/4/5?key=synthetic',
    expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
  );
});

it.each([
  'http://search.example.test/search',
  'https://token@search.example.test/search',
  'https://search.example.test/search?apiKey=key',
  'https://nominatim.openstreetmap.org./search',
  'https://nominatim.qgis.org/search',
])('rejects invalid or shared search endpoints (%s)', async (endpoint) => {
  const send = vi.fn<typeof fetch>();
  await expect(
    distributionService(send).search({ provider: 'nominatim', endpoint }, 'Public place', 'en-US'),
  ).rejects.toThrow('invalid place search endpoint');
  expect(send).not.toHaveBeenCalled();
});

it('queries an explicitly configured Nominatim service without forwarding a token', async () => {
  const send = vi.fn(async () => Response.json([]));
  const service = distributionService(send);
  await expect(service.search(null, '周庄镇', 'zh-CN')).rejects.toThrow('unavailable');
  await expect(
    service.search({ provider: 'locationiq', token: 'sk.synthetic' }, '周庄镇', 'zh-CN'),
  ).rejects.toThrow('invalid');
  expect(send).not.toHaveBeenCalled();
  await expect(
    service.search(
      { provider: 'nominatim', endpoint: 'https://search.example.test/search' },
      '周庄镇',
      'zh-CN',
    ),
  ).resolves.toEqual([]);
  const url = new URL(String((send.mock.calls as unknown[][])[0]![0]));
  expect(url.host).toBe('search.example.test');
  expect(url.searchParams.get('q')).toBe('周庄镇');
  expect(url.searchParams.has('key')).toBe(false);
});
