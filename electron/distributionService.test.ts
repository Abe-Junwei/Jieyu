import { expect, it, vi } from 'vitest';
import { distributionService } from './distributionService';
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
  for (const path of ['https://example.org', '1/2/0', '20/0/0', '0/0/0?q=a', '0/0/-1'])
    await expect(service.tile(path)).rejects.toThrow();
  await expect(service.search(' ', 'en-US')).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await service.tile('0/0/0');
  expect(send).toHaveBeenCalledWith(
    'https://tile.openstreetmap.org/0/0/0.png',
    expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
  );
  const result = await service.search('A&B', 'en-US');
  expect(result).toEqual([{ description: 'Zero', latitude: 0, longitude: 0, country_code: 'CN' }]);
  expect(String(send.mock.calls[1]![0])).toContain('q=A%26B');
  expect(await service.search('A&B', 'en-US')).toEqual(result);
  await expect(service.search('Another', 'zh-CN')).rejects.toThrow('rate limited');
  expect(send).toHaveBeenCalledTimes(2);
});
