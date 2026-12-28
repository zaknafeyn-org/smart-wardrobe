export { createAppClient, reachable, type AppClient } from './client'
export { getAppMeta, type AppMeta } from './app-meta'
export {
  AccountError,
  activate,
  getAccount,
  updateNames,
  updateSettings,
  type Account,
  type Activation,
  type Settings,
  type SettingsPatch,
} from './account'
export { DataError, toDataError, type DataErrorCode } from './errors'
export {
  createCategory,
  createSubcategory,
  deleteCategory,
  deleteSubcategory,
  listTaxonomy,
  renameCategory,
  renameSubcategory,
  reorderCategories,
  reorderSubcategories,
  type Category,
  type Subcategory,
} from './taxonomy'
export {
  addEntry,
  deleteEntry,
  listDictionary,
  renameEntry,
  type DictionaryEntry,
  type DictionaryKind,
} from './dictionaries'
export {
  countAssetsWithSourceHash,
  downloadThumbnail,
  uploadItemImage,
  uploadOutfitPreview,
  UploadFailure,
  type UploadFailureCode,
  type UploadPayload,
  downloadObject,
  replaceItemImage,
} from './images'
export {
  EMPTY_FILTERS,
  PALETTE,
  SEASONS,
  bulkUpdate,
  ensureTag,
  getItem,
  listItems,
  toBulkJson,
  toListArgs,
  toPatchJson,
  updateItem,
  type BulkOp,
  type Cursor,
  type Item,
  type ItemFilters,
  type ItemPatch,
  type ItemSort,
  type UsageFilter,
  type PaletteKey,
  type Page,
  type Season,
} from './items'
export { suggestForCategory, type Suggestions } from './suggestions'
export {
  EMPTY_META,
  deleteOutfit,
  discardDraft,
  duplicateOutfit,
  garmentsFor,
  getOutfit,
  publishOutfit,
  refreshPreview,
  listOutfits,
  saveDraft,
  type GarmentRef,
  type OutfitCard,
  type OutfitCursor,
  type OutfitDoc,
  type OutfitMeta,
  type OutfitPage,
  type OutfitRecord,
  type OutfitView,
} from './outfits'
export * from './lifecycle'
export * from './admin'
export { getCapacity, type Capacity } from './capacity'
export {
  findOpenRestore,
  getOutfitsLeft,
  restoreBegin,
  restoreDictionaries,
  restoreFinish,
  restoreGarment,
  restoreOutfit,
  restoreRollback,
  restoreSettings,
  type RestoreJob,
  type RestoreMapEntry,
  type RollbackResult,
} from './restore'
export { readWardrobe, type AssetInfo, type SettingsData, type WardrobeData } from './wardrobe-data'
export {
  DEFAULT_SHARE_FIELDS,
  SHARE_FIELDS,
  createShareLink,
  digestOf,
  linkStatus,
  listShareLinks,
  newSecret,
  openShare,
  openShareImage,
  revokeShareLink,
  type CreateShare,
  type LinkStatus,
  type PublicGarment,
  type PublicShare,
  type ShareField,
  type ShareLink,
} from './share'
export * from './account-deletion'
