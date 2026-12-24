import { createDefaultMetadata, getMetadata, putMetadata, TRASH_RETENTION_MS, trashMarkerKey } from './metadata.js';
import { putShortLink } from './shortlink.js';
export { TRASH_RETENTION_MS } from './metadata.js';

export const DEFAULT_ALBUM = 'default';
const CATALOG_KEY = 'albums:catalog';

export async function listAlbums(env) {
  const entry = await env.img_url.getWithMetadata(CATALOG_KEY);
  const custom = entry?.value ? JSON.parse(entry.value) : [];
  const defaultName = await env.img_url.getWithMetadata('albums:default-name');
  return [{ id: DEFAULT_ALBUM, name: defaultName?.value || '預設相簿' }, ...custom];
}

export async function createAlbum(env, name, channelId = '') {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
    throw new Error('相簿名稱須為 1 至 80 個字元');
  }
  if (typeof channelId !== 'string' || (channelId.trim() && !/^(?:-?\d+|@[A-Za-z0-9_]{5,})$/.test(channelId.trim()))) {
    throw new Error('頻道 ID 格式錯誤');
  }
  name = name.trim().normalize('NFC');
  const albums = await listAlbums(env);
  if (albums.some(a => a.name.normalize('NFC') === name)) throw new Error('相簿名稱已存在');
  const album = { id: crypto.randomUUID(), name: name.trim(), ...(channelId.trim() ? { channelId: channelId.trim() } : {}) };
  await env.img_url.put(CATALOG_KEY, JSON.stringify([...albums.slice(1), album]));
  return album;
}

export function photoAlbums(metadata) {
  return Array.isArray(metadata?.albumIds) ? metadata.albumIds : [DEFAULT_ALBUM];
}

export function isTrashed(metadata) {
  return Number.isFinite(metadata?.trashedAt);
}

export async function setPhotoAlbums(env, id, albumIds) {
  if (!Array.isArray(albumIds) || albumIds.some(x => typeof x !== 'string')) {
    throw new Error('相簿格式錯誤');
  }
  const known = new Set((await listAlbums(env)).map(a => a.id));
  const ids = [...new Set(albumIds)];
  if (ids.some(x => !known.has(x))) throw new Error('找不到相簿');
  const metadata = await getMetadata(env, id);
  if (!metadata) return null;
  if (isTrashed(metadata)) throw new Error('請先還原照片');
  const updated = { ...metadata, albumIds: ids };
  await putMetadata(env, id, updated);
  return updated;
}

export async function moveToTrash(env, id, now = Date.now()) {
  const entry = await env.img_url.getWithMetadata(id);
  if (!entry || (entry.value == null && !entry.metadata)) return null;
  const metadata = entry.metadata || createDefaultMetadata(id);
  if (isTrashed(metadata)) return metadata;
  const updated = { ...metadata, trashedAt: now };
  await env.img_url.put(trashMarkerKey(id), '1');
  await putMetadata(env, id, updated, entry.value ?? '');
  if (metadata.shortId) {
    const expiration = Math.ceil((now + TRASH_RETENTION_MS) / 1000);
    await env.img_url.put('short:' + metadata.shortId, id, { metadata: { target: id }, expiration });
  }
  return updated;
}

export async function restorePhoto(env, id) {
  const entry = await env.img_url.getWithMetadata(id);
  const metadata = entry?.metadata;
  if (!metadata || !isTrashed(metadata) || trashExpired(metadata)) return null;
  const { trashedAt, ...updated } = metadata;
  await putMetadata(env, id, updated, entry.value ?? '');
  if (updated.shortId) await putShortLink(env, updated.shortId, id);
  await env.img_url.delete(trashMarkerKey(id));
  return updated;
}

export function trashExpired(metadata, now = Date.now()) {
  return isTrashed(metadata) && now - metadata.trashedAt >= TRASH_RETENTION_MS;
}

export async function deleteAlbum(env, id) {
  if (id === DEFAULT_ALBUM) throw new Error('預設相簿無法刪除');
  const albums = await listAlbums(env);
  if (!albums.some(a => a.id === id)) throw new Error('找不到相簿');
  await env.img_url.put(CATALOG_KEY, JSON.stringify(albums.slice(1).filter(a => a.id !== id)));
}

export async function addPhotosToAlbums(env, photoIds, albumIds) {
  if (!Array.isArray(photoIds) || !photoIds.length || photoIds.length > 100 ||
      photoIds.some(id => typeof id !== 'string') ||
      !Array.isArray(albumIds) || !albumIds.length || albumIds.some(id => typeof id !== 'string')) {
    throw new Error('請選擇照片及相簿，每批最多 100 張');
  }
  const known = new Set((await listAlbums(env)).map(a => a.id));
  if (albumIds.some(id => !known.has(id))) throw new Error('找不到相簿');
  const results = [];
  for (const id of new Set(photoIds)) {
    const metadata = await getMetadata(env, id);
    if (!metadata || isTrashed(metadata)) { results.push({ id, success: false }); continue; }
    const ids = [...new Set([...photoAlbums(metadata).filter(a => known.has(a)), ...albumIds])];
    await putMetadata(env, id, { ...metadata, albumIds: ids });
    results.push({ id, success: true });
  }
  return results;
}

export async function renameAlbum(env, id, name) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) throw new Error('相簿名稱須為 1 至 80 個字元');
  const albums = await listAlbums(env);
  if (!albums.some(a => a.id === id)) throw new Error('找不到相簿');
  if (albums.some(a => a.id !== id && a.name === name.trim())) throw new Error('相簿名稱已存在');
  if (id === DEFAULT_ALBUM) {
    await env.img_url.put('albums:default-name', name.trim());
  } else {
    await env.img_url.put(CATALOG_KEY, JSON.stringify(albums.slice(1).map(a => a.id === id ? { ...a, name: name.trim() } : a)));
  }
}
