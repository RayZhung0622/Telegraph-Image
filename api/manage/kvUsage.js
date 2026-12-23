import { jsonResponse } from '../../utils/http.js';
import { isInternalKey } from '../../utils/kv-keys.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  const cursor = new URL(request.url).searchParams.get('cursor') || undefined;
  const page = await env.img_url.list({ limit: 1000, cursor });
  const encoder = new TextEncoder();
  let bytes = 0;
  for (const key of page.keys) {
    bytes += encoder.encode(key.name).length;
    if (key.metadata != null) bytes += encoder.encode(JSON.stringify(key.metadata)).length;
  }
  return jsonResponse({
    keys: page.keys.length,
    photos: page.keys.filter(key => !isInternalKey(key.name)).length,
    bytes,
    cursor: page.list_complete ? null : page.cursor,
  });
}
