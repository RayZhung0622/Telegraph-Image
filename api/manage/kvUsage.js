import { jsonResponse } from '../../utils/http.js';
import { isInternalKey } from '../../utils/kv-keys.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  if (!env.img_url) {
    return jsonResponse({ error: '尚未設定 img_url KV。' }, { status: 503 });
  }
  const cursor = new URL(request.url).searchParams.get('cursor') || undefined;
  try {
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
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = String(error?.message || '');
    const limited = /limit|quota|too many|rate/i.test(message);
    return jsonResponse({
      error: limited
        ? 'KV 清單操作可能已達額度或頻率限制，請稍後重試。'
        : 'KV 清單讀取失敗，請確認網站的 KV 綁定與服務狀態。',
    }, { status: 503 });
  }
}
