const assert = require('assert');
const { createMockKV, makeContext } = require('./helpers');

describe('album membership and trash', function () {
  it('preserves legacy photos in the default album and permits multiple memberships', async function () {
    const a = await import('../functions/utils/albums.js');
    const kv = createMockKV({ 'photo.jpg': { fileName: 'photo.jpg' } });
    const env = { img_url: kv };
    assert.deepStrictEqual(a.photoAlbums(kv.snapshot('photo.jpg').metadata), ['default']);
    const album = await a.createAlbum(env, '旅行');
    await a.setPhotoAlbums(env, 'photo.jpg', ['default', album.id]);
    await a.setPhotoAlbums(env, 'photo.jpg', ['default']);
    assert.deepStrictEqual(kv.snapshot('photo.jpg').metadata.albumIds, ['default']);
    await assert.rejects(() => a.setPhotoAlbums(env, 'photo.jpg', ['unknown']));
  });

  it('restores original memberships and checks the retention period', async function () {
    const a = await import('../functions/utils/albums.js');
    const kv = createMockKV({ 'photo.jpg': { fileName: 'photo.jpg', albumIds: ['default', 'other'] } });
    const env = { img_url: kv };
    const now = Date.now();
    const trashed = await a.moveToTrash(env, 'photo.jpg', now);
    assert.strictEqual(a.trashExpired(trashed, now + a.TRASH_RETENTION_MS - 1), false);
    assert.strictEqual(a.trashExpired(trashed, now + a.TRASH_RETENTION_MS), true);
    const write = kv.operations.put.find(p => p.key === 'photo.jpg');
    assert.strictEqual(write.expiration, Math.ceil((now + a.TRASH_RETENTION_MS) / 1000));
    const restored = await a.restorePhoto(env, 'photo.jpg');
    assert.deepStrictEqual(restored.albumIds, ['default', 'other']);
    assert.strictEqual(restored.trashedAt, undefined);
  });

  it('separates all photos, album filters and trash', async function () {
    const { onRequest } = await import('../functions/api/manage/list.js');
    const kv = createMockKV({
      'a.jpg': { albumIds: ['a', 'b'] },
      'b.jpg': { albumIds: ['a'] },
      'old.jpg': {},
      'trash.jpg': { albumIds: ['b'], trashedAt: Date.now() },
      'albums:catalog': { value: '[]', metadata: null },
    });
    async function list(query) {
      const r = await onRequest(makeContext({ env: { img_url: kv },
        request: new Request('https://example.com/api/manage/list' + query) }));
      return (await r.json()).keys.map(k => k.name);
    }
    assert.deepStrictEqual(await list(''), ['a.jpg', 'b.jpg', 'old.jpg']);
    assert.deepStrictEqual(await list('?album=b'), ['a.jpg']);
    assert.deepStrictEqual(await list('?album=default'), ['old.jpg']);
    assert.deepStrictEqual(await list('?view=trash'), ['trash.jpg']);
  });

  it('expires short links with trash and restores them without expiration', async function () {
    const a = await import('../functions/utils/albums.js');
    const kv = createMockKV({ 'photo.jpg': { shortId: 'AbC123' },
      'short:AbC123': { value: 'photo.jpg', metadata: { target: 'photo.jpg' } } });
    const env = { img_url: kv };
    await a.moveToTrash(env, 'photo.jpg');
    const link = kv.operations.put.find(p => p.key === 'short:AbC123');
    assert.ok(Number.isFinite(link.expiration));
    await a.restorePhoto(env, 'photo.jpg');
    const writes = kv.operations.put.filter(p => p.key === 'short:AbC123');
    assert.strictEqual(writes[1].expiration, undefined);
    assert.strictEqual(kv.snapshot('trash:photo.jpg'), undefined);
  });

  it('does not restore expired trash', async function () {
    const a = await import('../functions/utils/albums.js');
    const kv = createMockKV({ 'expired.jpg': { trashedAt: 1 } });
    assert.strictEqual(await a.restorePhoto({ img_url: kv }, 'expired.jpg'), null);
  });

  it('does not recreate a removed photo record from its file URL', async function () {
    const { getOrCreateMetadata } = await import('../functions/utils/metadata.js');
    const kv = createMockKV({ 'trash:photo.jpg': { value: '1', metadata: null } });
    assert.strictEqual(await getOrCreateMetadata({ img_url: kv }, 'photo.jpg'), null);
    assert.strictEqual(kv.snapshot('photo.jpg'), undefined);
  });
});

describe('bulk albums and unassigned photos', function () {
  it('adds memberships without removing existing ones and deletes only the album', async function () {
    const a = await import('../functions/utils/albums.js');
    const kv = createMockKV({ 'a.jpg': {}, 'b.jpg': { albumIds: [] } });
    const env = { img_url: kv };
    const album = await a.createAlbum(env, '旅行');
    const results = await a.addPhotosToAlbums(env, ['a.jpg', 'b.jpg'], [album.id]);
    assert.ok(results.every(r => r.success));
    assert.deepStrictEqual(kv.snapshot('a.jpg').metadata.albumIds, ['default', album.id]);
    await a.deleteAlbum(env, album.id);
    assert.ok(kv.snapshot('a.jpg'));
    assert.ok(kv.snapshot('b.jpg'));
    const { onRequest } = await import('../functions/api/manage/list.js');
    const res = await onRequest(makeContext({ env,
      request: new Request('https://example.com/api/manage/list?view=unassigned') }));
    assert.deepStrictEqual((await res.json()).keys.map(k => k.name), ['b.jpg']);
    await assert.rejects(() => a.deleteAlbum(env, 'default'));
  });
});

describe('album renaming', function () {
  it('renames default and custom albums without changing membership', async function () {
    const a = await import('../functions/utils/albums.js');
    const kv = createMockKV({ 'a.jpg': { albumIds: ['default'] } });
    const env = { img_url: kv };
    const album = await a.createAlbum(env, '旅行');
    await a.renameAlbum(env, 'default', '日常');
    await a.renameAlbum(env, album.id, '旅遊');
    assert.deepStrictEqual((await a.listAlbums(env)).map(x => x.name), ['日常', '旅遊']);
    assert.deepStrictEqual(kv.snapshot('a.jpg').metadata.albumIds, ['default']);
    await assert.rejects(() => a.renameAlbum(env, album.id, '日常'));
  });
});
