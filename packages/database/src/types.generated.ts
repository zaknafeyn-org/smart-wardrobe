
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "allowlist": {
                  Row: {
                    "added_by": string | null,"created_at": string,"email_normalized": string,"initial_role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"email_normalized": string,"initial_role"?: string
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"email_normalized"?: string,"initial_role"?: string
                  }
                  Relationships: [
                    
                  ]
                },"app_meta": {
                  Row: {
                    "key": string,"updated_at": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value": string
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"actor": string | null,"created_at": string,"details": NonNullable<Json>,"id": number,"target": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: never,"target"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: never,"target"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"id": string,"label": string | null,"owner": string,"rank": number,"seed_key": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label"?: string | null,"owner": string,"rank"?: number,"seed_key"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string | null,"owner"?: string,"rank"?: number,"seed_key"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"clothing_colors": {
                  Row: {
                    "color_id": string | null,"item_id": string,"owner": string,"palette_key": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "color_id"?: string | null,"item_id": string,"owner": string,"palette_key"?: string | null
                  }
                  Update: {
                    "color_id"?: string | null,"item_id"?: string,"owner"?: string,"palette_key"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clothing_colors_owner_color_id_fkey"
      columns: ["owner","color_id"]
isOneToOne: false
      referencedRelation: "colors"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "clothing_colors_owner_item_id_fkey"
      columns: ["owner","item_id"]
isOneToOne: false
      referencedRelation: "clothing_items"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"clothing_items": {
                  Row: {
                    "archived_at": string | null,"brand": string | null,"category_id": string,"created_at": string,"favorite": boolean,"id": string,"image_id": string | null,"location_id": string | null,"name": string | null,"name_sort": string | null,"notes": string | null,"owner": string,"revision": number,"seasons": (string)[],"size": string | null,"subcategory_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"brand"?: string | null,"category_id": string,"created_at"?: string,"favorite"?: boolean,"id"?: string,"image_id"?: string | null,"location_id"?: string | null,"name"?: string | null,"name_sort"?: never,"notes"?: string | null,"owner": string,"revision"?: number,"seasons"?: (string)[],"size"?: string | null,"subcategory_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"brand"?: string | null,"category_id"?: string,"created_at"?: string,"favorite"?: boolean,"id"?: string,"image_id"?: string | null,"location_id"?: string | null,"name"?: string | null,"name_sort"?: never,"notes"?: string | null,"owner"?: string,"revision"?: number,"seasons"?: (string)[],"size"?: string | null,"subcategory_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clothing_items_owner_category_id_fkey"
      columns: ["owner","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "clothing_items_owner_category_id_subcategory_id_fkey"
      columns: ["owner","category_id","subcategory_id"]
isOneToOne: false
      referencedRelation: "subcategories"
      referencedColumns: ["owner","parent_id","id"]
    },{
      foreignKeyName: "clothing_items_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "clothing_items_owner_image_id_fkey"
      columns: ["owner","image_id"]
isOneToOne: false
      referencedRelation: "image_assets"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "clothing_items_owner_location_id_fkey"
      columns: ["owner","location_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"clothing_tags": {
                  Row: {
                    "item_id": string,"owner": string,"tag_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "item_id": string,"owner": string,"tag_id": string
                  }
                  Update: {
                    "item_id"?: string,"owner"?: string,"tag_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clothing_tags_owner_item_id_fkey"
      columns: ["owner","item_id"]
isOneToOne: false
      referencedRelation: "clothing_items"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "clothing_tags_owner_tag_id_fkey"
      columns: ["owner","tag_id"]
isOneToOne: false
      referencedRelation: "tags"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"colors": {
                  Row: {
                    "created_at": string,"hex": string | null,"id": string,"label": string,"normalized": string | null,"owner": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"hex"?: string | null,"id"?: string,"label": string,"normalized"?: never,"owner": string
                  }
                  Update: {
                    "created_at"?: string,"hex"?: string | null,"id"?: string,"label"?: string,"normalized"?: never,"owner"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "colors_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"global_capacity": {
                  Row: {
                    "max_bytes": number,"max_items": number,"reserved_bytes": number,"reserved_items": number,"singleton": boolean,"stored_bytes": number,"stored_items": number
                  }
                  ComputedFields: never
                  Insert: {
                    "max_bytes"?: number,"max_items"?: number,"reserved_bytes"?: number,"reserved_items"?: number,"singleton"?: boolean,"stored_bytes"?: number,"stored_items"?: number
                  }
                  Update: {
                    "max_bytes"?: number,"max_items"?: number,"reserved_bytes"?: number,"reserved_items"?: number,"singleton"?: boolean,"stored_bytes"?: number,"stored_items"?: number
                  }
                  Relationships: [
                    
                  ]
                },"image_assets": {
                  Row: {
                    "created_at": string,"delete_attempts": number,"delete_lease_until": string | null,"encoded_hash": string,"has_alpha": boolean,"height": number,"id": string,"kind": string,"main_bytes": number,"main_key": string,"owner": string,"revision": number,"source_hash": string,"state": string,"thumb_bytes": number,"thumb_height": number,"thumb_key": string,"thumb_width": number,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delete_attempts"?: number,"delete_lease_until"?: string | null,"encoded_hash": string,"has_alpha": boolean,"height": number,"id": string,"kind"?: string,"main_bytes": number,"main_key": string,"owner": string,"revision"?: number,"source_hash": string,"state"?: string,"thumb_bytes": number,"thumb_height": number,"thumb_key": string,"thumb_width": number,"width": number
                  }
                  Update: {
                    "created_at"?: string,"delete_attempts"?: number,"delete_lease_until"?: string | null,"encoded_hash"?: string,"has_alpha"?: boolean,"height"?: number,"id"?: string,"kind"?: string,"main_bytes"?: number,"main_key"?: string,"owner"?: string,"revision"?: number,"source_hash"?: string,"state"?: string,"thumb_bytes"?: number,"thumb_height"?: number,"thumb_key"?: string,"thumb_width"?: number,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "image_assets_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "consumed_at": string | null,"consumed_by": string | null,"email_normalized": string,"expires_at": string,"id": string,"issued_at": string,"issued_by": string | null,"revoked_at": string | null,"token_digest": string
                  }
                  ComputedFields: never
                  Insert: {
                    "consumed_at"?: string | null,"consumed_by"?: string | null,"email_normalized": string,"expires_at": string,"id"?: string,"issued_at"?: string,"issued_by"?: string | null,"revoked_at"?: string | null,"token_digest": string
                  }
                  Update: {
                    "consumed_at"?: string | null,"consumed_by"?: string | null,"email_normalized"?: string,"expires_at"?: string,"id"?: string,"issued_at"?: string,"issued_by"?: string | null,"revoked_at"?: string | null,"token_digest"?: string
                  }
                  Relationships: [
                    
                  ]
                },"locations": {
                  Row: {
                    "created_at": string,"id": string,"label": string,"normalized": string | null,"owner": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label": string,"normalized"?: never,"owner": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string,"normalized"?: never,"owner"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "locations_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "activated_at": string,"deletion_counted": boolean,"deletion_lease_until": string | null,"role": string,"source": string,"status": string,"status_changed_at": string,"taxonomy_seeded_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string,"deletion_counted"?: boolean,"deletion_lease_until"?: string | null,"role"?: string,"source": string,"status"?: string,"status_changed_at"?: string,"taxonomy_seeded_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "activated_at"?: string,"deletion_counted"?: boolean,"deletion_lease_until"?: string | null,"role"?: string,"source"?: string,"status"?: string,"status_changed_at"?: string,"taxonomy_seeded_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"outfit_items": {
                  Row: {
                    "center_x": number,"center_y": number,"clothing_id": string,"flip_x": boolean,"height": number,"owner": string,"rotation": number,"version": string,"width": number,"z": number
                  }
                  ComputedFields: never
                  Insert: {
                    "center_x": number,"center_y": number,"clothing_id": string,"flip_x": boolean,"height": number,"owner": string,"rotation": number,"version": string,"width": number,"z": number
                  }
                  Update: {
                    "center_x"?: number,"center_y"?: number,"clothing_id"?: string,"flip_x"?: boolean,"height"?: number,"owner"?: string,"rotation"?: number,"version"?: string,"width"?: number,"z"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "outfit_items_owner_clothing_id_fkey"
      columns: ["owner","clothing_id"]
isOneToOne: false
      referencedRelation: "clothing_items"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "outfit_items_owner_version_fkey"
      columns: ["owner","version"]
isOneToOne: false
      referencedRelation: "outfit_versions"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"outfit_ops": {
                  Row: {
                    "created_at": string,"omitted": number,"op_key": string,"outfit": string,"owner": string,"revision": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"omitted"?: number,"op_key": string,"outfit": string,"owner": string,"revision": number
                  }
                  Update: {
                    "created_at"?: string,"omitted"?: number,"op_key"?: string,"outfit"?: string,"owner"?: string,"revision"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "outfit_ops_owner_outfit_fkey"
      columns: ["owner","outfit"]
isOneToOne: false
      referencedRelation: "outfits"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"outfit_tags": {
                  Row: {
                    "owner": string,"tag_id": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "owner": string,"tag_id": string,"version": string
                  }
                  Update: {
                    "owner"?: string,"tag_id"?: string,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outfit_tags_owner_tag_id_fkey"
      columns: ["owner","tag_id"]
isOneToOne: false
      referencedRelation: "tags"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "outfit_tags_owner_version_fkey"
      columns: ["owner","version"]
isOneToOne: false
      referencedRelation: "outfit_versions"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"outfit_versions": {
                  Row: {
                    "background": string | null,"created_at": string,"description": string | null,"favorite": boolean,"id": string,"kind": string,"mood": string | null,"occasion": string | null,"outfit": string,"owner": string,"preview_asset": string | null,"preview_renderer": number | null,"preview_snapshot": (string)[] | null,"published_at": string | null,"ratio": string,"schema_version": number,"seasons": (string)[],"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "background"?: string | null,"created_at"?: string,"description"?: string | null,"favorite"?: boolean,"id"?: string,"kind": string,"mood"?: string | null,"occasion"?: string | null,"outfit": string,"owner": string,"preview_asset"?: string | null,"preview_renderer"?: number | null,"preview_snapshot"?: (string)[] | null,"published_at"?: string | null,"ratio": string,"schema_version"?: number,"seasons"?: (string)[],"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "background"?: string | null,"created_at"?: string,"description"?: string | null,"favorite"?: boolean,"id"?: string,"kind"?: string,"mood"?: string | null,"occasion"?: string | null,"outfit"?: string,"owner"?: string,"preview_asset"?: string | null,"preview_renderer"?: number | null,"preview_snapshot"?: (string)[] | null,"published_at"?: string | null,"ratio"?: string,"schema_version"?: number,"seasons"?: (string)[],"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outfit_versions_owner_outfit_fkey"
      columns: ["owner","outfit"]
isOneToOne: false
      referencedRelation: "outfits"
      referencedColumns: ["owner","id"]
    },{
      foreignKeyName: "outfit_versions_owner_preview_asset_fkey"
      columns: ["owner","preview_asset"]
isOneToOne: false
      referencedRelation: "image_assets"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"outfits": {
                  Row: {
                    "created_at": string,"id": string,"owner": string,"revision": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"owner": string,"revision"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"owner"?: string,"revision"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outfits_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email_normalized": string,"first_name": string | null,"last_name": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email_normalized": string,"first_name"?: string | null,"last_name"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"email_normalized"?: string,"first_name"?: string | null,"last_name"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"purge_ops": {
                  Row: {
                    "created_at": string,"item_id": string,"op_key": string,"owner": string,"result": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"item_id": string,"op_key": string,"owner": string,"result": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"item_id"?: string,"op_key"?: string,"owner"?: string,"result"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "purge_ops_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"quota_defaults": {
                  Row: {
                    "max_bytes": number,"max_items": number,"max_links": number,"max_outfits": number,"revision": number,"singleton": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "max_bytes"?: number,"max_items"?: number,"max_links"?: number,"max_outfits"?: number,"revision"?: number,"singleton"?: boolean
                  }
                  Update: {
                    "max_bytes"?: number,"max_items"?: number,"max_links"?: number,"max_outfits"?: number,"revision"?: number,"singleton"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"reservations": {
                  Row: {
                    "asset_id": string | null,"attempts": number,"created_at": string,"expires_at": string,"id": string,"item_id": string | null,"lease_until": string | null,"main_bytes": number,"main_key": string,"operation_key": string,"outfit_id": string | null,"outfit_revision": number | null,"owner": string,"personal_bytes": number,"physical_bytes": number,"preview_assets": (string)[] | null,"preview_target": string | null,"published": boolean,"renderer_version": number | null,"replaces_asset_id": string | null,"replaces_item_id": string | null,"reserved_items": number,"state": string,"thumb_bytes": number,"thumb_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id"?: string | null,"attempts"?: number,"created_at"?: string,"expires_at": string,"id"?: string,"item_id"?: string | null,"lease_until"?: string | null,"main_bytes": number,"main_key": string,"operation_key": string,"outfit_id"?: string | null,"outfit_revision"?: number | null,"owner": string,"personal_bytes": number,"physical_bytes": number,"preview_assets"?: (string)[] | null,"preview_target"?: string | null,"published"?: boolean,"renderer_version"?: number | null,"replaces_asset_id"?: string | null,"replaces_item_id"?: string | null,"reserved_items": number,"state"?: string,"thumb_bytes": number,"thumb_key": string
                  }
                  Update: {
                    "asset_id"?: string | null,"attempts"?: number,"created_at"?: string,"expires_at"?: string,"id"?: string,"item_id"?: string | null,"lease_until"?: string | null,"main_bytes"?: number,"main_key"?: string,"operation_key"?: string,"outfit_id"?: string | null,"outfit_revision"?: number | null,"owner"?: string,"personal_bytes"?: number,"physical_bytes"?: number,"preview_assets"?: (string)[] | null,"preview_target"?: string | null,"published"?: boolean,"renderer_version"?: number | null,"replaces_asset_id"?: string | null,"replaces_item_id"?: string | null,"reserved_items"?: number,"state"?: string,"thumb_bytes"?: number,"thumb_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reservations_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"restore_jobs": {
                  Row: {
                    "backup_hash": string,"created_at": string,"id": string,"owner": string,"state": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "backup_hash": string,"created_at"?: string,"id"?: string,"owner": string,"state"?: string,"updated_at"?: string
                  }
                  Update: {
                    "backup_hash"?: string,"created_at"?: string,"id"?: string,"owner"?: string,"state"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "restore_jobs_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"restore_map": {
                  Row: {
                    "created": boolean,"job": string,"kind": string,"local_id": string,"new_id": string,"owner": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created": boolean,"job": string,"kind": string,"local_id": string,"new_id": string,"owner": string
                  }
                  Update: {
                    "created"?: boolean,"job"?: string,"kind"?: string,"local_id"?: string,"new_id"?: string,"owner"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "restore_map_owner_job_fkey"
      columns: ["owner","job"]
isOneToOne: false
      referencedRelation: "restore_jobs"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"share_links": {
                  Row: {
                    "allow_download": boolean,"created_at": string,"expires_at": string | null,"fields": (string)[],"id": string,"outfit": string,"owner": string,"revoked_at": string | null,"token_digest": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_download"?: boolean,"created_at"?: string,"expires_at"?: string | null,"fields"?: (string)[],"id"?: string,"outfit": string,"owner": string,"revoked_at"?: string | null,"token_digest": string
                  }
                  Update: {
                    "allow_download"?: boolean,"created_at"?: string,"expires_at"?: string | null,"fields"?: (string)[],"id"?: string,"outfit"?: string,"owner"?: string,"revoked_at"?: string | null,"token_digest"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "share_links_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "share_links_owner_outfit_fkey"
      columns: ["owner","outfit"]
isOneToOne: false
      referencedRelation: "outfits"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"subcategories": {
                  Row: {
                    "created_at": string,"id": string,"label": string | null,"owner": string,"parent_id": string,"rank": number,"seed_key": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label"?: string | null,"owner": string,"parent_id": string,"rank"?: number,"seed_key"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string | null,"owner"?: string,"parent_id"?: string,"rank"?: number,"seed_key"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "subcategories_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "subcategories_owner_parent_id_fkey"
      columns: ["owner","parent_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["owner","id"]
    }
                  ]
                },"tags": {
                  Row: {
                    "created_at": string,"id": string,"label": string,"normalized": string | null,"owner": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label": string,"normalized"?: never,"owner": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string,"normalized"?: never,"owner"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tags_owner_fkey"
      columns: ["owner"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"usage": {
                  Row: {
                    "active_links": number,"item_count": number,"outfit_count": number,"reserved_bytes": number,"reserved_items": number,"revision": number,"stored_bytes": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_links"?: number,"item_count"?: number,"outfit_count"?: number,"reserved_bytes"?: number,"reserved_items"?: number,"revision"?: number,"stored_bytes"?: number,"user_id": string
                  }
                  Update: {
                    "active_links"?: number,"item_count"?: number,"outfit_count"?: number,"reserved_bytes"?: number,"reserved_items"?: number,"revision"?: number,"stored_bytes"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "usage_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"user_quotas": {
                  Row: {
                    "max_bytes": number,"max_items": number,"max_links": number,"max_outfits": number,"revision": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "max_bytes": number,"max_items": number,"max_links": number,"max_outfits": number,"revision"?: number,"user_id": string
                  }
                  Update: {
                    "max_bytes"?: number,"max_items"?: number,"max_links"?: number,"max_outfits"?: number,"revision"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_quotas_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "memberships"
      referencedColumns: ["user_id"]
    }
                  ]
                },"user_settings": {
                  Row: {
                    "batch_size": number,"borders": boolean,"card_mode": string,"columns_desktop": number,"columns_phone": number,"columns_tablet": number,"locale": string,"theme": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_size"?: number,"borders"?: boolean,"card_mode"?: string,"columns_desktop"?: number,"columns_phone"?: number,"columns_tablet"?: number,"locale"?: string,"theme"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "batch_size"?: number,"borders"?: boolean,"card_mode"?: string,"columns_desktop"?: number,"columns_phone"?: number,"columns_tablet"?: number,"locale"?: string,"theme"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "activate":
{ Args: { "invitation_token"?: string }; Returns: Json
                           },
"admin_add_allowlist":
{ Args: { "p_email": string,"p_role"?: string }; Returns: undefined
                           },
"admin_audit":
{ Args: { "p_before"?: number,"p_limit"?: number }; Returns: Json
                           },
"admin_capacity":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_members":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_remove_allowlist":
{ Args: { "p_email": string }; Returns: undefined
                           },
"admin_set_defaults":
{ Args: { "p_bytes": number,"p_items": number,"p_links": number,"p_outfits": number }; Returns: undefined
                           },
"admin_set_global":
{ Args: { "p_bytes": number,"p_items": number }; Returns: undefined
                           },
"admin_set_quota":
{ Args: { "p_bytes": number,"p_items": number,"p_links": number,"p_outfits": number,"p_user": string }; Returns: undefined
                           },
"admin_set_role":
{ Args: { "p_role": string,"p_user": string }; Returns: undefined
                           },
"admin_set_status":
{ Args: { "p_status": string,"p_user": string }; Returns: undefined
                           },
"begin_account_deletion":
{ Args: { "p_user": string }; Returns: string
                           },
"bulk_update":
{ Args: { "p_ids": (string)[],"p_op": Json }; Returns: number
                           },
"claim_deleting_accounts":
{ Args: { "lease"?: string,"p_limit"?: number }; Returns: {
              "user_id": string
            }[]
                           },
"claim_expired_reservations":
{ Args: { "lease"?: string,"p_limit"?: number }; Returns: {
              "asset_id": string | null,
"attempts": number,
"created_at": string,
"expires_at": string,
"id": string,
"item_id": string | null,
"lease_until": string | null,
"main_bytes": number,
"main_key": string,
"operation_key": string,
"outfit_id": string | null,
"outfit_revision": number | null,
"owner": string,
"personal_bytes": number,
"physical_bytes": number,
"preview_assets": (string)[] | null,
"preview_target": string | null,
"published": boolean,
"renderer_version": number | null,
"replaces_asset_id": string | null,
"replaces_item_id": string | null,
"reserved_items": number,
"state": string,
"thumb_bytes": number,
"thumb_key": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "reservations"
        isOneToOne: false
        isSetofReturn: true
      } },
"claim_pending_assets":
{ Args: { "lease"?: string,"p_limit"?: number }; Returns: {
              "id": string,"main_bytes": number,"main_key": string,"owner": string,"thumb_bytes": number,"thumb_key": string
            }[]
                           },
"create_invitation":
{ Args: { "invitee_email": string }; Returns: string
                           },
"create_share_link":
{ Args: { "p_digest": string,"p_download": boolean,"p_expires": string,"p_fields": (string)[],"p_outfit": string }; Returns: string
                           },
"delete_category":
{ Args: { "category": string,"dest_category"?: string,"dest_subcategory"?: string }; Returns: number
                           },
"delete_outfit":
{ Args: { "p_expected": number,"p_outfit": string }; Returns: undefined
                           },
"delete_subcategory":
{ Args: { "dest_category"?: string,"dest_subcategory"?: string,"subcategory": string }; Returns: number
                           },
"deletion_impact":
{ Args: { "p_item": string }; Returns: Json
                           },
"discard_draft":
{ Args: { "p_expected": number,"p_outfit": string }; Returns: number
                           },
"duplicate_outfit":
{ Args: { "p_new": string,"p_op": string,"p_source": string }; Returns: Json
                           },
"finalize_preview":
{ Args: { "op_key": string,"p_encoded_hash": string,"p_has_alpha": boolean,"p_height": number,"p_main_bytes": number,"p_thumb_bytes": number,"p_thumb_height": number,"p_thumb_width": number,"p_width": number,"uid": string }; Returns: Json
                           },
"finalize_replacement":
{ Args: { "op_key": string,"p_encoded_hash": string,"p_has_alpha": boolean,"p_height": number,"p_main_bytes": number,"p_source_hash": string,"p_thumb_bytes": number,"p_thumb_height": number,"p_thumb_width": number,"p_width": number,"uid": string }; Returns: Json
                           },
"finalize_upload":
{ Args: { "op_key": string,"p_category": string,"p_encoded_hash": string,"p_has_alpha": boolean,"p_height": number,"p_main_bytes": number,"p_name": string,"p_source_hash": string,"p_subcategory": string,"p_thumb_bytes": number,"p_thumb_height": number,"p_thumb_width": number,"p_width": number,"uid": string }; Returns: Json
                           },
"finish_account_deletion":
{ Args: { "p_user": string }; Returns: undefined
                           },
"garments_for":
{ Args: { "p_ids": (string)[] }; Returns: {
              "archived": boolean,"id": string,"main_key": string,"name": string,"thumb_key": string
            }[]
                           },
"get_outfit":
{ Args: { "p_id": string }; Returns: Json
                           },
"hook_before_user_created":
{ Args: { "event": Json }; Returns: Json
                           },
"list_items":
{ Args: { "p_archived"?: boolean,"p_category"?: string,"p_color_ids"?: (string)[],"p_cursor_id"?: string,"p_cursor_key"?: string,"p_favorite"?: boolean,"p_id"?: string,"p_limit"?: number,"p_location_ids"?: (string)[],"p_palette"?: (string)[],"p_search"?: string,"p_seasons"?: (string)[],"p_sizes"?: (string)[],"p_sort"?: string,"p_subcategory"?: string,"p_tag_ids"?: (string)[],"p_usage"?: string }; Returns: {
              "archived_at": string,"brand": string,"category_id": string,"color_ids": (string)[],"created_at": string,"cursor_key": string,"favorite": boolean,"id": string,"location_id": string,"main_key": string,"name": string,"notes": string,"palette_keys": (string)[],"revision": number,"seasons": (string)[],"size": string,"subcategory_id": string,"tag_ids": (string)[],"thumb_key": string,"updated_at": string
            }[]
                           },
"list_outfits":
{ Args: { "p_cursor_id"?: string,"p_cursor_key"?: string,"p_favorite"?: boolean,"p_garments"?: (string)[],"p_limit"?: number,"p_match"?: string,"p_view"?: string }; Returns: {
              "background": string,"cursor_key": string,"favorite": boolean,"has_draft": boolean,"has_published": boolean,"id": string,"layer_count": number,"preview_stale": boolean,"preview_thumb_key": string,"ratio": string,"revision": number,"title": string,"updated_at": string
            }[]
                           },
"publish_outfit":
{ Args: { "p_expected": number,"p_outfit": string,"p_preview_op": string }; Returns: number
                           },
"purge_item":
{ Args: { "p_item": string,"p_observed": Json,"p_op": string }; Returns: Json
                           },
"refresh_preview":
{ Args: { "p_outfit": string,"p_preview_op": string,"p_published_at": string }; Returns: undefined
                           },
"release_asset":
{ Args: { "p_asset": string }; Returns: undefined
                           },
"release_reservation":
{ Args: { "res": string }; Returns: undefined
                           },
"reorder_categories":
{ Args: { "ordered_ids": (string)[] }; Returns: undefined
                           },
"reorder_subcategories":
{ Args: { "ordered_ids": (string)[],"parent": string }; Returns: undefined
                           },
"reserve_preview":
{ Args: { "op_key": string,"p_main_bytes": number,"p_outfit": string,"p_renderer": number,"p_revision": number,"p_target"?: string,"p_thumb_bytes": number,"ttl"?: string,"uid": string }; Returns: {
              "asset_id": string | null,
"attempts": number,
"created_at": string,
"expires_at": string,
"id": string,
"item_id": string | null,
"lease_until": string | null,
"main_bytes": number,
"main_key": string,
"operation_key": string,
"outfit_id": string | null,
"outfit_revision": number | null,
"owner": string,
"personal_bytes": number,
"physical_bytes": number,
"preview_assets": (string)[] | null,
"preview_target": string | null,
"published": boolean,
"renderer_version": number | null,
"replaces_asset_id": string | null,
"replaces_item_id": string | null,
"reserved_items": number,
"state": string,
"thumb_bytes": number,
"thumb_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "reservations"
        isOneToOne: true
        isSetofReturn: false
      } },
"reserve_replacement":
{ Args: { "op_key": string,"p_item": string,"p_main_bytes": number,"p_thumb_bytes": number,"ttl"?: string,"uid": string }; Returns: {
              "asset_id": string | null,
"attempts": number,
"created_at": string,
"expires_at": string,
"id": string,
"item_id": string | null,
"lease_until": string | null,
"main_bytes": number,
"main_key": string,
"operation_key": string,
"outfit_id": string | null,
"outfit_revision": number | null,
"owner": string,
"personal_bytes": number,
"physical_bytes": number,
"preview_assets": (string)[] | null,
"preview_target": string | null,
"published": boolean,
"renderer_version": number | null,
"replaces_asset_id": string | null,
"replaces_item_id": string | null,
"reserved_items": number,
"state": string,
"thumb_bytes": number,
"thumb_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "reservations"
        isOneToOne: true
        isSetofReturn: false
      } },
"reserve_upload":
{ Args: { "op_key": string,"p_main_bytes": number,"p_thumb_bytes": number,"ttl"?: string,"uid": string }; Returns: {
              "asset_id": string | null,
"attempts": number,
"created_at": string,
"expires_at": string,
"id": string,
"item_id": string | null,
"lease_until": string | null,
"main_bytes": number,
"main_key": string,
"operation_key": string,
"outfit_id": string | null,
"outfit_revision": number | null,
"owner": string,
"personal_bytes": number,
"physical_bytes": number,
"preview_assets": (string)[] | null,
"preview_target": string | null,
"published": boolean,
"renderer_version": number | null,
"replaces_asset_id": string | null,
"replaces_item_id": string | null,
"reserved_items": number,
"state": string,
"thumb_bytes": number,
"thumb_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "reservations"
        isOneToOne: true
        isSetofReturn: false
      } },
"resolve_share":
{ Args: { "p_client": string,"p_digest": string }; Returns: Json
                           },
"resolve_share_image":
{ Args: { "p_client": string,"p_digest": string }; Returns: Json
                           },
"restore_begin":
{ Args: { "p_hash": string }; Returns: Json
                           },
"restore_dictionaries":
{ Args: { "p_doc": Json,"p_job": string }; Returns: undefined
                           },
"restore_finish":
{ Args: { "p_job": string }; Returns: undefined
                           },
"restore_garment":
{ Args: { "p_doc": Json,"p_item": string,"p_job": string,"p_local": string }; Returns: string
                           },
"restore_outfit":
{ Args: { "p_doc": Json,"p_job": string,"p_local": string }; Returns: string
                           },
"restore_rollback":
{ Args: { "p_job": string }; Returns: Json
                           },
"restore_settings":
{ Args: { "p_doc": Json,"p_job": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "invitation_id": string }; Returns: undefined
                           },
"revoke_share_link":
{ Args: { "p_id": string }; Returns: undefined
                           },
"save_draft":
{ Args: { "p_doc": Json,"p_expected": number,"p_op": string,"p_outfit": string }; Returns: number
                           },
"suggest_for_category":
{ Args: { "p_category": string,"p_limit"?: number }; Returns: {
              "kind": string,"ref": string,"uses": number
            }[]
                           },
"taxonomy_item_counts":
{ Args: Record<PropertyKey, never>; Returns: {
              "category_id": string,"item_count": number,"subcategory_id": string
            }[]
                           },
"update_item":
{ Args: { "p_expected": number,"p_id": string,"p_patch": Json }; Returns: number
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
