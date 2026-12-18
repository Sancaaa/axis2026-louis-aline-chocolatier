import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

// ============================================================================
// LAYER 1: RAW MATERIALS & FLUCTUATING PROCUREMENT
// ============================================================================

export const rawMaterials = sqliteTable('raw_materials', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  unit: text('unit').notNull(), // 'g' | 'ml' | 'pcs'
  stockQty: integer('stock_qty').notNull().default(0),
  reorderLevel: integer('reorder_level').notNull().default(500),
  weightedAvgCost: integer('weighted_avg_cost').notNull().default(0), // IDR per base unit
  lastUnitCost: integer('last_unit_cost').notNull().default(0),
  prevUnitCost: integer('prev_unit_cost').notNull().default(0),
  shelfLifeDays: integer('shelf_life_days'), // NULL = does not expire
  updatedAt: text('updated_at').notNull(),
});

export const rawMaterialPurchases = sqliteTable('raw_material_purchases', {
  id: text('id').primaryKey(),
  rawMaterialId: text('raw_material_id')
    .notNull()
    .references(() => rawMaterials.id),
  supplier: text('supplier').notNull(),
  qtyPurchased: integer('qty_purchased').notNull(),
  totalCostIdr: integer('total_cost_idr').notNull(),
  unitCostIdr: integer('unit_cost_idr').notNull(),
  note: text('note').notNull().default(''),
  expiryDate: text('expiry_date'), // YYYY-MM-DD in WITA; a purchase row is a Lot
  remainingQty: integer('remaining_qty').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// MOLD PROFILES & LAYER 2: FINISHED GOODS SKUS
// ============================================================================

export const moldProfiles = sqliteTable('mold_profiles', {
  shape: text('shape').primaryKey(), // 'round' | 'leaf' | 'heart' | 'square' | 'pyramid'
  label: text('label').notNull(),
  cavitiesPerMold: integer('cavities_per_mold').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const skus = sqliteTable('skus', {
  id: text('id').primaryKey(),
  code: text('code'), // single char share code for pralines
  name: text('name').notNull(),
  skuType: text('sku_type').notNull(), // 'art_praline' | 'passion_praline' | 'mendiant' | 'nama' | 'box_packaging' | 'topper'
  shape: text('shape'), // nullable for non-pralines
  isMolded: integer('is_molded').notNull().default(0),
  alcohol: integer('alcohol').notNull().default(0),
  nuts: integer('nuts').notNull().default(0),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url'),
  onHand: integer('on_hand').notNull().default(0),
  reserved: integer('reserved').notNull().default(0),
  reorderLevel: integer('reorder_level').notNull().default(10),
  movingAvgCostIdr: integer('moving_avg_cost_idr').notNull().default(0),
  retailPriceIdr: integer('retail_price_idr').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  shelfLifeDays: integer('shelf_life_days'), // NULL = does not expire (packaging, toppers)
  updatedAt: text('updated_at').notNull(),
});

export const skuRecipes = sqliteTable('sku_recipes', {
  id: text('id').primaryKey(),
  skuId: text('sku_id')
    .notNull()
    .references(() => skus.id),
  rawMaterialId: text('raw_material_id')
    .notNull()
    .references(() => rawMaterials.id),
  qtyPerUnit: real('qty_per_unit').notNull(),
});

export const recipeSeedState = sqliteTable('recipe_seed_state', {
  id: text('id').primaryKey(),
  seededAt: text('seeded_at').notNull(),
});

export const flavourProfiles = sqliteTable('flavour_profiles', {
  key: text('key').primaryKey(), // '<category>:<id>'
  id: text('id').notNull(),
  skuId: text('sku_id').references(() => skus.id),
  category: text('category').notNull(), // 'art_praline' | 'passion_praline' | 'nama' | 'mendiant'
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  keyIngredientsJson: text('key_ingredients_json').notNull().default('[]'),
  flagNuts: integer('flag_nuts').notNull().default(0),
  flagFruit: integer('flag_fruit').notNull().default(0),
  flagAlcohol: integer('flag_alcohol').notNull().default(0),
  flagDairy: integer('flag_dairy').notNull().default(0),
  flagGluten: integer('flag_gluten').notNull().default(0),
  flagCoffee: integer('flag_coffee').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

// ============================================================================
// PRODUCTION BATCHES & STOCK MOVEMENT LEDGER
// ============================================================================

export const productionBatches = sqliteTable('production_batches', {
  id: text('id').primaryKey(),
  skuId: text('sku_id')
    .notNull()
    .references(() => skus.id),
  batchType: text('batch_type').notNull(), // 'molded_praline' | 'stable_production' | 'supplier_restock'
  moldsUsed: integer('molds_used'),
  theoreticalQty: integer('theoretical_qty').notNull(),
  goodQty: integer('good_qty').notNull(),
  defectQty: integer('defect_qty').notNull().default(0),
  defectReason: text('defect_reason'),
  totalMaterialCostIdr: integer('total_material_cost_idr').notNull(),
  effectiveUnitCostIdr: integer('effective_unit_cost_idr').notNull(),
  defectCostIdr: integer('defect_cost_idr').notNull().default(0),
  note: text('note').notNull().default(''),
  expiryDate: text('expiry_date'), // YYYY-MM-DD in WITA; a batch row is a Lot of the produced SKU
  remainingQty: integer('remaining_qty').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const stockMovements = sqliteTable('stock_movements', {
  id: text('id').primaryKey(),
  skuId: text('sku_id').references(() => skus.id), // nullable: NULL for Layer 1 raw-material movements
  rawMaterialId: text('raw_material_id').references(() => rawMaterials.id), // set for raw-material PURCHASE rows
  movementType: text('movement_type').notNull(), // PURCHASE | PRODUCTION_IN | PRODUCTION_DEFECT | RESTOCK_IN | RESERVE | RELEASE_FAILED | RELEASE_EXPIRED | COMMIT_OUT | CANCEL_RESTOCK | SPOILAGE | ADJUSTMENT
  qtyDeltaOnHand: integer('qty_delta_on_hand').notNull().default(0),
  qtyDeltaReserved: integer('qty_delta_reserved').notNull().default(0),
  unitCostIdr: integer('unit_cost_idr').notNull().default(0),
  referenceType: text('reference_type'),
  referenceId: text('reference_id'),
  note: text('note').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// DYNAMIC BOX, EVENT & CATALOG STUDIO
// ============================================================================

export const boxTemplates = sqliteTable('box_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  shortLabel: text('short_label').notNull(),
  pralineLine: text('praline_line').notNull().default('art'), // 'art' | 'passion' | 'mixed'
  priceIdr: integer('price_idr').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  themable: integer('themable').notNull().default(1),
  topperJson: text('topper_json'),
  cupGridJson: text('cup_grid_json'),
  slotsJson: text('slots_json').notNull(),
  packagingSkuId: text('packaging_sku_id')
    .notNull()
    .references(() => skus.id),
  isSeasonal: integer('is_seasonal').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const eventThemes = sqliteTable('event_themes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  badge: text('badge'),
  insertImage: text('insert_image').notNull(),
  sceneImage: text('scene_image').notNull(),
  ribbonPrimary: text('ribbon_primary').notNull(),
  ribbonAccent: text('ribbon_accent').notNull(),
  isActive: integer('is_active').notNull().default(1),
});

export const topperPresets = sqliteTable('topper_presets', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  textValue: text('text_value'),
  skuId: text('sku_id'),
  isActive: integer('is_active').notNull().default(1),
});

export const catalogPackages = sqliteTable('catalog_packages', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  collection: text('collection').notNull(), // 'Art Pralines' | 'Passion Pralines' | 'Events' | 'Mendiants' | 'Nama' | 'Mix & Combo' | 'Seasonal'
  productKind: text('product_kind').notNull(), // 'customizable_box' | 'standard_product' | 'combo_box'
  description: text('description').notNull(),
  priceIdr: integer('price_idr').notNull(),
  imageUrl: text('image_url').notNull(),
  boxTemplateId: text('box_template_id'),
  themeId: text('theme_id'),
  topperId: text('topper_id'),
  defaultSlotsJson: text('default_slots_json'),
  fixedComponentsJson: text('fixed_components_json'),
  optionsJson: text('options_json'),
  isFeatured: integer('is_featured').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
});

// ============================================================================
// ORDERS, FULFILLMENT & FINANCE
// ============================================================================

export const orders = sqliteTable('orders', {
  id: text('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email'),
  deliveryMethod: text('delivery_method').notNull(), // gosend_instant | gosend_sameday | arrange_own_gosend | self_pickup
  deliveryArea: text('delivery_area'),
  deliveryLat: real('delivery_lat'),
  deliveryLng: real('delivery_lng'),
  deliveryDistanceKm: real('delivery_distance_km'),
  deliveryAddress: text('delivery_address'),
  deliveryDate: text('delivery_date').notNull(),
  deliveryTimeSlot: text('delivery_time_slot').notNull(),
  deliveryBaseFeeIdr: integer('delivery_base_fee_idr').notNull().default(0),
  deliveryBufferIdr: integer('delivery_buffer_idr').notNull().default(0),
  deliveryFeeIdr: integer('delivery_fee_idr').notNull().default(0),
  subtotalIdr: integer('subtotal_idr').notNull(),
  totalIdr: integer('total_idr').notNull(),
  totalCogsIdr: integer('total_cogs_idr').notNull().default(0),
  paymentMethod: text('payment_method').notNull(), // qris | va_bca | va_mandiri | ewallet
  status: text('status').notNull(), // PENDING | PAID | PACKING | READY | COMPLETED | FAILED | EXPIRED | CANCELLED
  expiresAt: text('expires_at').notNull(),
  paidAt: text('paid_at'),
  createdAt: text('created_at').notNull(),
});

export const orderItems = sqliteTable('order_items', {
  id: text('id').primaryKey(),
  orderId: text('order_id')
    .notNull()
    .references(() => orders.id),
  orderSource: text('order_source').notNull(), // catalog_direct | catalog_swapped | full_custom
  catalogPackageId: text('catalog_package_id'),
  boxTemplateId: text('box_template_id'),
  themeId: text('theme_id'),
  topperId: text('topper_id'),
  topperText: text('topper_text'),
  giftNote: text('gift_note'),
  title: text('title').notNull(),
  qty: integer('qty').notNull().default(1),
  unitPriceIdr: integer('unit_price_idr').notNull(),
  unitCostAtSaleIdr: integer('unit_cost_at_sale_idr').notNull(),
  designPayloadJson: text('design_payload_json'),
});

export const orderItemSlots = sqliteTable('order_item_slots', {
  id: text('id').primaryKey(),
  orderItemId: text('order_item_id')
    .notNull()
    .references(() => orderItems.id),
  slotIndex: integer('slot_index'),
  skuId: text('sku_id')
    .notNull()
    .references(() => skus.id),
  qty: integer('qty').notNull().default(1),
  unitCostAtSaleIdr: integer('unit_cost_at_sale_idr').notNull(),
});

export const financeEntries = sqliteTable('finance_entries', {
  id: text('id').primaryKey(),
  entryType: text('entry_type').notNull(), // SALES_REVENUE | DELIVERY_REVENUE | COGS | PROCUREMENT | DEFECT_LOSS | SPOILAGE_LOSS | OPERATING_EXPENSE | DELIVERY_VARIANCE | REFUND
  direction: text('direction').notNull(), // INFLOW | OUTFLOW | COST_ALLOCATION
  amountIdr: integer('amount_idr').notNull(),
  referenceType: text('reference_type'),
  referenceId: text('reference_id'),
  category: text('category').notNull(),
  description: text('description').notNull(),
  createdAt: text('created_at').notNull(),
});

export const deliverySettings = sqliteTable('delivery_settings', {
  id: text('id').primaryKey(),
  originAddress: text('origin_address').notNull(),
  originLat: real('origin_lat').notNull(),
  originLng: real('origin_lng').notNull(),
  openHourWita: integer('open_hour_wita').notNull().default(9),
  closeHourWita: integer('close_hour_wita').notNull().default(19),
  instantBaseIdr: integer('instant_base_idr').notNull().default(14000),
  instantPerKmIdr: integer('instant_per_km_idr').notNull().default(3000),
  samedayBaseIdr: integer('sameday_base_idr').notNull().default(12000),
  samedayPerKmIdr: integer('sameday_per_km_idr').notNull().default(1500),
  scheduledBufferPct: integer('scheduled_buffer_pct').notNull().default(12),
  scheduledBufferMinIdr: integer('scheduled_buffer_min_idr').notNull().default(4000),
  updatedAt: text('updated_at').notNull(),
});

export const adminUsers = sqliteTable('admin_users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('owner'), // owner | kitchen
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull(),
});
