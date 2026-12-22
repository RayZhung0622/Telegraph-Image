import { jsonResponse } from '../../../utils/http.js';
import { restorePhoto } from '../../../utils/albums.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  const metadata = await restorePhoto(env, params.id);
  return metadata ? jsonResponse({ metadata }) : jsonResponse({ error: '找不到垃圾桶照片' }, { status: 404 });
}
