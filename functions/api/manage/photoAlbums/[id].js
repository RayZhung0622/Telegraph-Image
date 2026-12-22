import { jsonResponse } from '../../../utils/http.js';
import { setPhotoAlbums } from '../../../utils/albums.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  try {
    const { albumIds } = await request.json();
    const metadata = await setPhotoAlbums(env, params.id, albumIds);
    return metadata ? jsonResponse({ metadata }) : jsonResponse({ error: '找不到照片' }, { status: 404 });
  } catch (error) {
    return jsonResponse({ error: error.message }, { status: 400 });
  }
}
