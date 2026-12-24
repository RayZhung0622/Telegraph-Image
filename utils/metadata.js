export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export function trashMarkerKey(id) { return 'trash:' + id; }

export const LIST_TYPE = {
  NONE: 'None',
  WHITE: 'White',
  BLOCK: 'Block',
};

export const LABEL = {
  NONE: 'None',
  ADULT: 'adult',
};

export function createDefaultMetadata(id, overrides = {}) {
  return {
    TimeStamp: Date.now(),
    ListType: LIST_TYPE.NONE,
    Label: LABEL.NONE,
    liked: false,
    fileName: id,
    fileSize: 0,
    ...overrides,
  };
}

export function normalizeMetadata(metadata, id) {
  return {
    ListType: metadata.ListType || LIST_TYPE.NONE,
    Label: metadata.Label || LABEL.NONE,
    TimeStamp: metadata.TimeStamp || Date.now(),
    liked: metadata.liked !== undefined ? metadata.liked : false,
    fileName: metadata.fileName || id,
    fileSize: metadata.fileSize || 0,
    ...(metadata.provider ? { provider: metadata.provider } : {}),
    ...(metadata.shortId ? { shortId: metadata.shortId } : {}),
    ...(Array.isArray(metadata.albumIds) ? { albumIds: metadata.albumIds } : {}),
    ...(Number.isFinite(metadata.trashedAt) ? { trashedAt: metadata.trashedAt } : {}),
    ...(metadata.source ? { source: metadata.source } : {}),
  };
}

export async function getMetadata(env, id) {
  const record = await env.img_url.getWithMetadata(id);
  return record?.metadata || null;
}

export async function getOrCreateMetadata(env, id) {
  const record = await env.img_url.getWithMetadata(id);

  if (record?.metadata) {
    if (Number.isFinite(record.metadata.trashedAt)
        && Date.now() >= record.metadata.trashedAt + TRASH_RETENTION_MS) return null;
    return normalizeMetadata(record.metadata, id);
  }

  const marker = await env.img_url.getWithMetadata(trashMarkerKey(id));
  if (marker?.value) return null;

  const metadata = createDefaultMetadata(id);
  await putMetadata(env, id, metadata);
  return metadata;
}

export async function putMetadata(env, id, metadata, value = '') {
  const options = { metadata };
  if (Number.isFinite(metadata.trashedAt)) {
    const expires = Math.ceil((metadata.trashedAt + TRASH_RETENTION_MS) / 1000);
    // KV requires an expiration at least 60 seconds in the future.
    if (expires - Math.floor(Date.now() / 1000) < 60) return;
    options.expiration = expires;
  }
  await env.img_url.put(id, value, options);
}

export async function updateMetadata(env, id, updater) {
  const metadata = await getMetadata(env, id);
  if (!metadata) return null;

  const updated = updater(metadata);
  await putMetadata(env, id, updated);
  return updated;
}

export function isBlocked(metadata) {
  return metadata.ListType === LIST_TYPE.BLOCK || metadata.Label === LABEL.ADULT;
}

export function isWhitelisted(metadata) {
  return metadata.ListType === LIST_TYPE.WHITE;
}
