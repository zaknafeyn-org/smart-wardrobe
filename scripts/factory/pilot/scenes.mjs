/**
 * The fixed screens the factory can show, and the synthetic account behind them. The list belongs
 * to the factory: a task cannot add a screen, a step or data to it.
 */
import { encodePng } from './png.mjs'

const wide = { width: 1280, height: 800 }
const phone = { width: 390, height: 844 }
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const owner = id(1)
const garment = id(101)

// Dialogs scroll inside themselves, so they get a viewport tall enough to show all of their content.
const screens = [
  { name: 'clothes', title: 'Clothes', path: '/clothes' },
  {
    name: 'clothes-filters',
    title: 'Clothes, filters open',
    path: '/clothes',
    click: 'Filters',
    height: 1700,
  },
  { name: 'clothes-item', title: 'Item details', path: `/clothes?item=${garment}`, height: 1500 },
  { name: 'clothes-edit', title: 'Edit item', path: `/clothes/${garment}/edit` },
  { name: 'clothes-select', title: 'Clothes, selecting', path: '/clothes', click: 'Select' },
  { name: 'clothes-empty', title: 'Clothes, empty', path: '/clothes', account: 'empty' },
  { name: 'clothes-add', title: 'Add clothes', path: '/clothes/new' },
  { name: 'outfits', title: 'Outfits', path: '/outfits' },
  { name: 'outfit-new', title: 'New outfit', path: '/outfits/new' },
  { name: 'collections', title: 'Collections', path: '/collections' },
  { name: 'profile', title: 'Profile', path: '/profile' },
  { name: 'categories', title: 'Categories', path: '/profile/categories' },
  { name: 'dictionaries', title: 'Tags, locations and colors', path: '/profile/dictionaries' },
  { name: 'import', title: 'Import', path: '/profile/import' },
  { name: 'export', title: 'Export', path: '/profile/export' },
  { name: 'sign-in', title: 'Sign in', path: '/clothes', account: 'none' },
]

export const scenes = screens.flatMap(({ name, height, ...screen }) =>
  Object.entries({ desktop: wide, phone }).map(([device, size]) => ({
    ...screen,
    name: `${name}-${device}`,
    device,
    viewport: { ...size, height: height ?? size.height },
  })),
)

/** Any time after the synthetic data; fixed so that dates on screen never differ between captures. */
export const now = Date.parse('2026-01-15T12:00:00Z')

export const session = {
  access_token: 'synthetic',
  refresh_token: 'synthetic',
  token_type: 'bearer',
  expires_in: 315_360_000,
  expires_at: now / 1000 + 315_360_000,
  user: {
    id: owner,
    aud: 'authenticated',
    email: 'sample@example.test',
    app_metadata: {},
    user_metadata: {},
  },
}

const stamp = '2026-01-10T09:00:00.000000+00:00'
const seeds = ['Tops', 'Bottoms', 'Shoes', 'Outerwear']
const categories = seeds.map((label, i) => ({ id: id(11 + i), seed_key: null, label, rank: i }))
const subcategories = [
  { id: id(21), parent_id: id(11), seed_key: null, label: 'T-shirts', rank: 0 },
  { id: id(22), parent_id: id(11), seed_key: null, label: 'Shirts', rank: 1 },
  { id: id(23), parent_id: id(12), seed_key: null, label: 'Jeans', rank: 0 },
]
const tags = ['Casual', 'Office', 'Sport'].map((label, i) => ({ id: id(31 + i), label }))
const locations = ['Closet', 'Drawer'].map((label, i) => ({ id: id(41 + i), label }))
const colors = [
  { id: id(51), label: 'Dusty rose', hex: '#c48a8f' },
  { id: id(52), label: 'Sea foam', hex: '#8fc4b0' },
]
const garments = [
  ['Striped T-shirt', 0, [['white', 'navy'], [0]], [180, 60, 60]],
  ['Linen shirt', 0, [['beige'], [1]], [214, 196, 160]],
  ['Straight jeans', 1, [['blue'], [0]], [70, 100, 150]],
  ['Wool trousers', 1, [['grey'], [1]], [120, 120, 125]],
  ['Running shoes', 2, [['multicolor'], [2]], [230, 140, 60]],
  ['Leather boots', 2, [['brown'], []], [110, 75, 50]],
  ['Rain jacket', 3, [['yellow'], [2]], [225, 190, 70]],
  ['Winter coat with a long name', 3, [['black'], [0, 1]], [45, 45, 50]],
]
const items = garments.map(([name, category, [palette, tagged]], i) => ({
  id: id(101 + i),
  name,
  category_id: categories[category].id,
  subcategory_id: subcategories.find((s) => s.parent_id === categories[category].id)?.id ?? null,
  size: ['S', 'M', '32', '42'][category],
  brand: 'Sample brand',
  location_id: locations[i % 2].id,
  seasons: [['spring', 'summer'], ['autumn'], ['winter']][i % 3],
  notes: i ? null : 'Synthetic example item.',
  favorite: i % 3 === 0,
  archived_at: null,
  created_at: stamp,
  updated_at: stamp,
  revision: 1,
  thumb_key: `${owner}/${i}/thumb.webp`,
  main_key: `${owner}/${i}/main.webp`,
  tag_ids: tagged.map((t) => tags[t].id),
  color_ids: i % 4 === 0 ? [colors[0].id] : [],
  palette_keys: palette,
  cursor_key: stamp,
}))
const outfits = ['Weekend walk', 'Office day'].map((title, i) => ({
  id: id(201 + i),
  revision: 1,
  title,
  favorite: i === 0,
  ratio: '4:5',
  background: null,
  preview_thumb_key: `${owner}/${i}/thumb.webp`,
  preview_stale: false,
  layer_count: 3,
  has_draft: false,
  has_published: true,
  updated_at: stamp,
  cursor_key: stamp,
}))

const tables = {
  memberships: [{ role: 'user', status: 'active' }],
  profiles: [{ email_normalized: 'sample@example.test', first_name: 'Sample', last_name: 'Person' }],
  user_settings: [
    {
      user_id: owner,
      locale: 'en',
      theme: 'light',
      borders: true,
      card_mode: 'detailed',
      columns_phone: 2,
      columns_tablet: 4,
      columns_desktop: 4,
      batch_size: 25,
    },
  ],
  user_quotas: [{ max_items: 500, max_bytes: 100_000_000 }],
  usage: [{ item_count: items.length, reserved_items: 0, stored_bytes: 4_000_000, reserved_bytes: 0 }],
  categories,
  subcategories,
  tags,
  locations,
  colors,
}
const functions = {
  list_items: ({ p_id: wanted, p_archived: archived }) =>
    wanted ? items.filter((item) => item.id === wanted) : archived ? [] : items,
  list_outfits: ({ p_view: view }) => (view === 'published' ? outfits : []),
  garments_for: ({ p_ids: ids }) =>
    items.filter((item) => ids.includes(item.id)).map((item) => ({ ...item, archived: false })),
  taxonomy_item_counts: () =>
    categories.map((category) => ({
      category_id: category.id,
      subcategory_id: null,
      item_count: items.filter((item) => item.category_id === category.id).length,
    })),
}
const own = ['list_items', 'list_outfits', 'taxonomy_item_counts']

/** A flat garment-like picture, so cards show something without any photograph. */
function picture([r, g, b]) {
  const [w, h] = [120, 160]
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = y > 20 && y < 145 && Math.abs(x - 60) < (y < 60 ? 45 : 28)
      if (inside) raw.set([r, g, b, 255], y * (w * 4 + 1) + 1 + x * 4)
    }
  }
  return encodePng(w, h, raw)
}

/** Answers one request the app makes to its service. Unknown requests get an empty result. */
export function answer(path, body, account) {
  const stored = /\/storage\/v1\/object\/.*\/(\d+)\/\w+\.webp$/.exec(path)
  if (stored) return { image: picture(garments[Number(stored[1])]?.[3] ?? [150, 150, 150]) }
  const [, call] = /\/rest\/v1\/rpc\/(\w+)$/.exec(path) ?? []
  if (call)
    return { json: account === 'empty' && own.includes(call) ? [] : (functions[call]?.(body ?? {}) ?? []) }
  const [, table] = /\/rest\/v1\/(\w+)$/.exec(path) ?? []
  return { json: tables[table] ?? [] }
}
