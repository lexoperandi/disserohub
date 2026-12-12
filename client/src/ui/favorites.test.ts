import { describe, expect, it, vi } from 'vitest';
import type { RecentSession } from '../../../shared/types';
import { agentSession, FAVORITES_KEY, FavoritesStore, MAX_FAVORITES, parseFavorites, sessionKey, splitFavorites } from './favorites';

const recent: RecentSession = {
  account: 'a', sessionId: '1', projectDir: 'projeto', project: '/projeto', title: 'Assunto reservado',
  lastAt: 100, size: 150, open: true, agentId: 'live',
};

describe('Favoritas do histórico', () => {
  it('grava só os identificadores e usa sempre os detalhes da lista atual', () => {
    const data = new Map<string, string>();
    const storage = () => ({
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); },
    });
    const store = new FavoritesStore(storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.toggle(recent);
    expect(listener).toHaveBeenCalledOnce();
    expect(JSON.parse(data.get(FAVORITES_KEY)!)).toEqual([{ account: 'a', sessionId: '1' }]);
    const saved = new FavoritesStore(storage).all();
    expect(splitFavorites(saved, [])).toEqual({ favorites: [], rest: [] });
    const other = { ...recent, account: 'b' };
    const current = { ...recent, title: 'Novo título', open: false, agentId: undefined };
    expect(splitFavorites(saved, [other, current])).toEqual({ favorites: [current], rest: [other] });
    unsubscribe();
    store.toggle(current);
    expect(listener).toHaveBeenCalledOnce();
    expect(new FavoritesStore(storage).all()).toEqual([]);
  });

  it('descarta registros inválidos, repetições e campos extras e limita a lista', () => {
    const rows = [null, 3, {}, { account: ' ', sessionId: '1' }, recent, recent];
    expect(parseFavorites(rows)).toEqual([{ account: 'a', sessionId: '1' }]);
    expect(parseFavorites('texto')).toEqual([]);
    expect(sessionKey({ account: 'x:y', sessionId: 'z' })).not.toBe(sessionKey({ account: 'x', sessionId: 'y:z' }));
    const store = new FavoritesStore(() => undefined);
    for (let i = 0; i <= MAX_FAVORITES; i++) store.toggle({ account: 'a', sessionId: String(i) });
    expect(store.all()).toHaveLength(MAX_FAVORITES);
    expect(store.all()[0].sessionId).toBe(String(MAX_FAVORITES));
    expect(store.has(sessionKey({ account: 'a', sessionId: '0' }))).toBe(false);
  });

  it('mantém a escolha em memória quando o armazenamento falha', () => {
    const store = new FavoritesStore(() => { throw new Error('indisponível'); });
    store.toggle(recent);
    expect(store.has(sessionKey(recent))).toBe(true);
    store.toggle(recent);
    expect(store.all()).toEqual([]);
  });

  it('a gaveta exige acesso ao histórico e uma sessão principal identificada', () => {
    const main = { kind: 'main', account: recent.account, sessionId: recent.sessionId } as const;
    expect(agentSession(main, true)).toEqual({ account: 'a', sessionId: '1' });
    expect(agentSession(main, false)).toBeNull();
    expect(agentSession({ ...main, kind: 'sub' }, true)).toBeNull();
    expect(agentSession({ ...main, sessionId: '' }, true)).toBeNull();
  });
});
