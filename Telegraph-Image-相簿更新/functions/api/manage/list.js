import { jsonResponse } from '../../utils/http.js';
import { isInternalKey } from '../../utils/kv-keys.js';
import { isTrashed, photoAlbums, trashExpired, listAlbums } from '../../utils/albums.js';

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  let limit = parseInt(url.searchParams.get('limit') || '100', 10);
  if (!Number.isFinite(limit) || limit <= 0) limit = 100;
  limit = Math.min(limit, 1000);
  const cursor = url.searchParams.get('cursor') || undefined;
  const prefix = url.searchParams.get('prefix') || undefined;
  const album = url.searchParams.get('album');
  const trash = url.searchParams.get('view') === 'trash';
  const unassigned = url.searchParams.get('view') === 'unassigned';
  const known = unassigned ? new Set((await listAlbums(env)).map(a => a.id)) : null;
  const value = await env.img_url.list({ limit, cursor, prefix });
  return jsonResponse({
    ...value,
    keys: value.keys.filter(key => !isInternalKey(key.name)
      && !trashExpired(key.metadata)
      && isTrashed(key.metadata) === trash
      && (!album || photoAlbums(key.metadata).includes(album))
      && (!unassigned || !photoAlbums(key.metadata).some(id => known.has(id)))),
  });
}
