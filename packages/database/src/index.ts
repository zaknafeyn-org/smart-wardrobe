export { createAppClient, type AppClient } from './client'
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
  UploadFailure,
  type UploadFailureCode,
  type UploadPayload,
} from './images'
