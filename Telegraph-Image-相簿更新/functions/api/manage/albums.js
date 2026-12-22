import { jsonResponse } from '../../utils/http.js';
import { listAlbums, createAlbum, deleteAlbum } from '../../utils/albums.js';

export async function onRequest({ request, env }) {
  if (request.method === 'GET') return jsonResponse({ albums: await listAlbums(env) });
  if (request.method === 'DELETE') {
    try {
      const { id } = await request.json();
      await deleteAlbum(env, id);
      return jsonResponse({ success: true });
    } catch (error) { return jsonResponse({ error: error.message }, { status: 400 }); }
  }
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  try {
    const { name, channelId } = await request.json();
    return jsonResponse({ album: await createAlbum(env, name, channelId) }, { status: 201 });
  } catch (error) {
    return jsonResponse({ error: error.message }, { status: 400 });
  }
}
