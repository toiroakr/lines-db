import { describe, it, expect, vi } from 'vitest';
import { adoptPage, createStudioClient, toWriteError } from './client.js';

interface Call {
  url: string;
  init: RequestInit;
}

const answering = (body: unknown, status = 200) => {
  const calls: Call[] = [];
  const fetchFake = (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { calls, fetch: fetchFake };
};

describe('studio client', () => {
  it('asks the tables of the studio it is pointed at, presenting the token', async () => {
    const { calls, fetch } = answering({ dataDir: 'data', tables: [], problems: [] });
    const client = createStudioClient({ token: 'secret', baseUrl: '/plugins/seed/', fetch });

    const answer = await client.tables();

    expect(answer.dataDir).toBe('data');
    expect(calls[0].url).toBe('/plugins/seed/api/tables');
    expect(calls[0].init.headers).toEqual({ Authorization: 'Bearer secret' });
  });

  it('rejects a successful answer that is not JSON, instead of passing it on as the result', async () => {
    const fetch = async () => new Response('<html>proxy</html>', { status: 200 });

    await expect(createStudioClient({ token: 't', fetch }).tables()).rejects.toThrow();
  });

  it('adds the slash a mount path lacks, so the request does not land on `/seedapi/tables`', async () => {
    const { calls, fetch } = answering({});
    await createStudioClient({ token: 't', baseUrl: '/seed', fetch }).tables();
    expect(calls[0].url).toBe('/seed/api/tables');
  });

  it('reads the token again on every request, as a host may renew it', async () => {
    const { calls, fetch } = answering({});
    let token = 'first';
    const client = createStudioClient({ token: () => token, fetch });

    await client.tables();
    token = 'second';
    await client.tables();

    expect(calls.map((call) => (call.init.headers as Record<string, string>).Authorization)).toEqual([
      'Bearer first',
      'Bearer second',
    ]);
  });

  it('sends the host headers too, the token winning over one of the same name in any case', async () => {
    const { calls, fetch } = answering({});
    const client = createStudioClient({
      token: 'secret',
      headers: { 'x-host': 'embedded', authorization: 'Bearer other' },
      fetch,
    });

    await client.tables();

    expect(calls[0].init.headers).toEqual({ 'x-host': 'embedded', Authorization: 'Bearer secret' });
  });

  it('encodes the table name into the address of its schema and rows', async () => {
    const { calls, fetch } = answering({});
    const client = createStudioClient({ token: 't', fetch });

    await client.schema('a b/c');
    await client.rows('a b/c');

    expect(calls.map((call) => call.url)).toEqual(['./api/tables/a%20b%2Fc/schema', './api/tables/a%20b%2Fc/rows']);
  });

  it('posts the changes of a save as JSON', async () => {
    const { calls, fetch } = answering({});
    const client = createStudioClient({ token: 't', fetch });
    const batch = { inserts: [{ id: 1 }], updates: [], deletes: [] };

    await client.save('users', batch);

    expect(calls[0].url).toBe('./api/tables/users/changes');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(calls[0].init.body as string)).toEqual(batch);
    expect((calls[0].init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('throws what the server answered with a status when it refuses', async () => {
    const { fetch } = answering({ message: 'users.jsonl changed on disk' }, 409);
    const client = createStudioClient({ token: 't', fetch });

    await expect(client.rows('users')).rejects.toEqual({ status: 409, message: 'users.jsonl changed on disk' });
  });

  describe('check', () => {
    const batch = { inserts: [], updates: [], deletes: [] };

    it('reads a passing check as ok', async () => {
      const client = createStudioClient({ token: 't', fetch: answering({ ok: true }).fetch });

      expect(await client.check('users', batch)).toEqual({ ok: true });
    });

    it('reads a failing check with its issues', async () => {
      const issues = [{ message: 'Required', path: ['name'] }];
      const client = createStudioClient({ token: 't', fetch: answering({ ok: false, issues }).fetch });

      expect(await client.check('users', batch)).toEqual({ ok: false, message: undefined, issues });
    });

    it('reads a check that could not run as failed, not as invalid', async () => {
      const client = createStudioClient({ token: 't', fetch: answering({ message: 'boom' }, 500).fetch });

      expect(await client.check('users', batch)).toEqual({ ok: false, failed: 'boom' });
    });
  });

  describe('changes of the files', () => {
    class FakeSource {
      static last: FakeSource;
      listeners = new Map<string, Array<() => void>>();
      closed = false;
      constructor(public url: string) {
        FakeSource.last = this;
      }
      addEventListener(type: string, listener: () => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
      }
      emit(type: string) {
        for (const listener of this.listeners.get(type) ?? []) listener();
      }
      close() {
        this.closed = true;
      }
    }
    const subscribed = () => {
      let calls = 0;
      const client = createStudioClient({ token: 'a b', EventSource: FakeSource, fetch: answering({}).fetch });
      const stop = client.onChange(() => calls++);
      return { stop, calls: () => calls };
    };

    it('listens on the event stream with the token in its query', () => {
      subscribed();

      expect(FakeSource.last.url).toBe('./api/events?token=a%20b');
    });

    it('tells of a change, and of a reconnect since a change made while the stream was down sent no event', () => {
      const { calls } = subscribed();

      FakeSource.last.emit('open');
      expect(calls()).toBe(0);
      FakeSource.last.emit('changed');
      expect(calls()).toBe(1);
      FakeSource.last.emit('open');
      expect(calls()).toBe(2);
    });

    it('closes the stream when told to stop', () => {
      const { stop } = subscribed();

      stop();

      expect(FakeSource.last.closed).toBe(true);
    });
  });
});

describe('toWriteError', () => {
  it('keeps an error the server answered with as it is', () => {
    const answered = { status: 409, message: 'users.jsonl changed on disk' };

    expect(toWriteError(answered)).toBe(answered);
  });

  it('reads a request that never reached the server as an error with its message and no status', () => {
    expect(toWriteError(new TypeError('Failed to fetch'))).toEqual({ status: 0, message: 'Failed to fetch' });
  });
});

describe('adoptPage', () => {
  const pageWith = (metas: Record<string, string>) => {
    const removed: string[] = [];
    return {
      removed,
      document: {
        querySelector: (selector: string) => {
          const name = /meta\[name="([^"]+)"\]/.exec(selector)?.[1] ?? '';
          return name in metas ? { content: metas[name], remove: () => removed.push(name) } : null;
        },
      },
    };
  };
  const memory = () => {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    };
  };

  it('takes the token and the host headers the page was served with, and takes them out of the page', () => {
    const { document, removed } = pageWith({
      'studio-token': 'first',
      'studio-request-headers': JSON.stringify({ 'x-host': 'embedded' }),
    });

    const adopted = adoptPage(document, memory());

    expect(adopted).toEqual({ token: 'first', headers: { 'x-host': 'embedded' } });
    expect(removed.sort()).toEqual(['studio-request-headers', 'studio-token']);
  });

  it('keeps the token the tab already holds when the page comes without one, as on a reload', () => {
    const storage = memory();
    adoptPage(pageWith({ 'studio-token': 'first' }).document, storage);

    expect(adoptPage(pageWith({}).document, storage).token).toBe('first');
  });

  it('keeps the served token when the browser refuses the access to its storage', () => {
    const refusing = vi.spyOn(globalThis, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });

    expect(adoptPage(pageWith({ 'studio-token': 'served' }).document).token).toBe('served');
    refusing.mockRestore();
  });

  it('works with no headers and no storage', () => {
    expect(adoptPage(pageWith({ 'studio-token': 't' }).document, undefined)).toEqual({ token: 't', headers: {} });
  });
});
