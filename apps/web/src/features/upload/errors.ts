import type { UploadError } from './use-upload'

/** Translation key (under `upload.`) for every stable upload or replacement failure reason. */
const ERR: Record<UploadError, string> = {
  too_large: 'errTooLarge',
  undecodable: 'errUndecodable',
  empty_image: 'errEmpty',
  too_complex: 'errComplex',
  item_limit: 'errItemLimit',
  byte_limit: 'errByteLimit',
  global_limit: 'errGlobal',
  rate_limited: 'errRate',
  invalid_image: 'errInvalid',
  invalid_category: 'errCategory',
  reservation_expired: 'errExpired',
  unauthenticated: 'errAuth',
  forbidden: 'errAuth',
  payload_too_large: 'errInvalid',
  conflict: 'errConflict',
  stale: 'errConflict',
  renderer_outdated: 'errGeneric',
  operation_conflict: 'errGeneric',
  not_found: 'errNotFound',
  network: 'errNetwork',
  upload_failed: 'errGeneric',
}

export const uploadErrorKey = (code: UploadError): string => ERR[code]
