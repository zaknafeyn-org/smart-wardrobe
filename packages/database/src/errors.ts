/** Stable error codes the UI can translate. Never exposes server messages. */
export type DataErrorCode =
  | 'duplicate_name'
  | 'invalid_name'
  | 'destination_required'
  | 'invalid_destination'
  | 'stale_order'
  | 'stale'
  | 'invalid_selection'
  | 'invalid_reference'
  | 'not_found'
  | 'outfit_limit'
  | 'invalid_composition'
  | 'archived_garment'
  | 'operation_conflict'
  | 'name_required'
  | 'no_active_garments'
  | 'not_archived'
  | 'impact_changed'
  | 'conflict'
  | 'not_published'
  | 'link_limit'
  | 'invalid_input'
  | 'self_change'
  | 'last_admin'
  | 'not_active'
  | 'forbidden'
  | 'request_failed'

export class DataError extends Error {
  constructor(readonly code: DataErrorCode) {
    super(code)
  }
}

interface PgLike {
  code?: string
  message?: string
}
export function toDataError(e: PgLike | null | undefined): DataError {
  switch (e?.code) {
    case '23505':
      return new DataError('duplicate_name')
    case '23514':
    case '22001':
      return new DataError('invalid_name')
    case '23503':
      return new DataError('invalid_reference')
    case '42501':
      return new DataError('forbidden')
    case '22023':
      return new DataError('invalid_input')
    case 'P0001': {
      const m = e.message ?? ''
      for (const c of [
        'destination_required',
        'invalid_destination',
        'stale_order',
        'stale',
        'invalid_selection',
        'invalid_reference',
        'duplicate_name',
        'invalid_name',
        'not_found',
        'outfit_limit',
        'invalid_composition',
        'archived_garment',
        'operation_conflict',
        'name_required',
        'no_active_garments',
        'not_archived',
        'impact_changed',
        'not_published',
        'link_limit',
        'self_change',
        'last_admin',
        'not_active',
        'conflict',
      ] as const)
        if (m.includes(c)) return new DataError(c)
      return new DataError('request_failed')
    }
    default:
      return new DataError('request_failed')
  }
}
