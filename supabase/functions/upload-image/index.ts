import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  LIMITS,
  statusFor,
  uploadImage,
  UploadError,
  type ObjectStore,
  type UploadDb,
} from '../_shared/upload.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

function adapters(sb: ReturnType<typeof admin>): { db: UploadDb; store: ObjectStore } {
  const bucket = sb.storage.from('wardrobe')
  return {
    db: {
      async reserve(uid, opKey, mainBytes, thumbBytes) {
        const { data, error } = await sb.rpc('reserve_upload', {
          uid,
          op_key: opKey,
          p_main_bytes: mainBytes,
          p_thumb_bytes: thumbBytes,
        })
        if (error) throw new UploadError(error.message.trim(), statusFor(error.message.trim()))
        return data
      },
      async finalize(a) {
        const { data, error } = await sb.rpc('finalize_upload', {
          uid: a.uid,
          op_key: a.opKey,
          p_main_bytes: a.mainBytes,
          p_thumb_bytes: a.thumbBytes,
          p_width: a.width,
          p_height: a.height,
          p_thumb_width: a.thumbWidth,
          p_thumb_height: a.thumbHeight,
          p_has_alpha: a.hasAlpha,
          p_source_hash: a.sourceHash,
          p_encoded_hash: a.encodedHash,
          p_category: a.category,
          p_subcategory: a.subcategory,
          p_name: a.name,
        })
        if (error) {
          const code = error.code === '23503' ? 'invalid_category' : error.message.trim()
          throw new UploadError(code, code === 'invalid_category' ? 422 : statusFor(code))
        }
        return data
      },
      async reserveReplacement(uid, opKey, itemId, mainBytes, thumbBytes) {
        const { data, error } = await sb.rpc('reserve_replacement', {
          uid,
          op_key: opKey,
          p_item: itemId,
          p_main_bytes: mainBytes,
          p_thumb_bytes: thumbBytes,
        })
        if (error) throw new UploadError(error.message.trim(), statusFor(error.message.trim()))
        return data
      },
      async finalizeReplacement(a) {
        const { data, error } = await sb.rpc('finalize_replacement', {
          uid: a.uid,
          op_key: a.opKey,
          p_main_bytes: a.mainBytes,
          p_thumb_bytes: a.thumbBytes,
          p_width: a.width,
          p_height: a.height,
          p_thumb_width: a.thumbWidth,
          p_thumb_height: a.thumbHeight,
          p_has_alpha: a.hasAlpha,
          p_source_hash: a.sourceHash,
          p_encoded_hash: a.encodedHash,
        })
        if (error) throw new UploadError(error.message.trim(), statusFor(error.message.trim()))
        return data
      },
      async reservePreview(uid, opKey, outfitId, revision, renderer, mainBytes, thumbBytes, target) {
        const { data, error } = await sb.rpc('reserve_preview', {
          uid,
          op_key: opKey,
          p_outfit: outfitId,
          p_revision: revision,
          p_renderer: renderer,
          p_main_bytes: mainBytes,
          p_thumb_bytes: thumbBytes,
          p_target: target,
        })
        if (error) throw new UploadError(error.message.trim(), statusFor(error.message.trim()))
        return data
      },
      async finalizePreview(a) {
        const { data, error } = await sb.rpc('finalize_preview', {
          uid: a.uid,
          op_key: a.opKey,
          p_main_bytes: a.mainBytes,
          p_thumb_bytes: a.thumbBytes,
          p_width: a.width,
          p_height: a.height,
          p_thumb_width: a.thumbWidth,
          p_thumb_height: a.thumbHeight,
          p_has_alpha: a.hasAlpha,
          p_encoded_hash: a.encodedHash,
        })
        if (error) throw new UploadError(error.message.trim(), statusFor(error.message.trim()))
        return data
      },
    },
    store: {
      async size(key) {
        const slash = key.lastIndexOf('/')
        const { data, error } = await bucket.list(key.slice(0, slash), {
          search: key.slice(slash + 1),
          limit: 5,
        })
        if (error) throw new UploadError('storage_error', 502)
        const hit = data.find((o) => o.name === key.slice(slash + 1))
        return hit ? Number((hit.metadata as { size?: number } | null)?.size ?? -1) : null
      },
      async put(key, bytes) {
        const { error } = await bucket.upload(key, bytes, { contentType: 'image/webp', upsert: false })
        if (error) throw new UploadError('storage_error', 502)
      },
      async remove(keys) {
        const { error } = await bucket.remove(keys)
        if (error) throw new UploadError('storage_error', 502)
      },
    },
  }
}

const sha256Hex = async (b: Uint8Array) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  try {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) throw new UploadError('unauthenticated', 401)
    // Bound the work before reading: a declared or actual length over the cap is refused.
    const declared = Number(req.headers.get('content-length') ?? '0')
    if (!declared || declared > LIMITS.bodyBytes) throw new UploadError('payload_too_large', 413)
    const sb = admin()
    const { data: auth, error: authError } = await sb.auth.getUser(token)
    if (authError || !auth.user) throw new UploadError('unauthenticated', 401)

    const form = await req.formData() // identity comes from the JWT only; no user id is accepted from the body
    const main = form.get('main')
    const thumb = form.get('thumb')
    if (!(main instanceof File) || !(thumb instanceof File)) throw new UploadError('invalid_request')
    const text = (k: string) => (typeof form.get(k) === 'string' ? (form.get(k) as string) : null)
    const result = await uploadImage(
      { ...adapters(sb), sha256Hex },
      {
        uid: auth.user.id,
        opKey: text('operation_key') ?? '',
        main: new Uint8Array(await main.arrayBuffer()),
        thumb: new Uint8Array(await thumb.arrayBuffer()),
        sourceHash: text('source_hash') ?? '',
        category: text('category_id') ?? '',
        subcategory: text('subcategory_id') || null,
        name: text('name')?.slice(0, 120) || null,
        replaceItemId: text('item_id') || null,
        preview: text('outfit_id')
          ? {
              outfitId: text('outfit_id')!,
              revision: Number(text('outfit_revision')),
              renderer: Number(text('preview_renderer')),
              target: text('preview_target') === 'published' ? ('published' as const) : ('draft' as const),
            }
          : null,
      },
    )
    return json({ itemId: result.item_id ?? null, assetId: result.asset_id, replayed: result.replayed })
  } catch (e) {
    if (e instanceof UploadError) return json({ error: e.code }, e.status)
    console.error('upload-image failed', e instanceof Error ? e.message : 'unknown')
    return json({ error: 'internal' }, 500)
  }
})
