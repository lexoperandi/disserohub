import { describe, expect, it } from 'vitest';
import { FileFetcher } from './fetcher';

describe('FileFetcher: contabilidade do cache', () => {
  it('leituras concorrentes do mesmo caminho substituem os bytes e preservam os demais arquivos', async () => {
    const f = new FileFetcher();
    f.poll(); // o auxiliar está presente
    const paths = ['/a/x.png', '/a/y.png', '/a/x.png'];
    const values = ['primeira', 'outra', 'segunda versão'];
    const pending = paths.map((path) => f.get(path));
    const requests = f.poll();
    expect(requests.map((request) => request.path)).toEqual(paths);
    for (const [i, request] of requests.entries()) {
      f.ack({ results: [{ id: request.id, ok: true, data: Buffer.from(values[i]).toString('base64') }] });
    }
    await Promise.all(pending);
    expect(await f.get(paths[0])).toEqual({ data: Buffer.from(values[2]) });
    expect(await f.get(paths[1])).toEqual({ data: Buffer.from(values[1]) });
    expect(f.poll()).toHaveLength(0);
    expect((f as unknown as { cacheBytes: number }).cacheBytes).toBe(Buffer.byteLength(values[1] + values[2]));
  });
});
