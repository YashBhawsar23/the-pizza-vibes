-- The Pizza Vibes: Development Seed Data (clearly marked with is_demo = TRUE where applicable)
-- Run supabase/remove_seed.sql before going live to remove demo menu items and sample data.

-- Default Restaurant Settings
INSERT INTO restaurant_settings (
  id, restaurant_name, address, phone, whatsapp_number, gstin,
  gst_percentage, tax_inclusive, google_review_url, default_prep_time_minutes,
  opening_time, closing_time, ordering_enabled, currency, timezone, invoice_prefix, order_prefix
) VALUES (
  1,
  'The Pizza Vibes',
  'Shop 12, Artisan Hub, MG Road, Bengaluru, Karnataka 560001',
  '+91 98765 43210',
  '919876543210',
  '',
  5.00,
  FALSE,
  'https://g.page/r/the-pizza-vibes/review',
  20,
  '11:00',
  '23:30',
  TRUE,
  'INR',
  'Asia/Kolkata',
  'INV-PV',
  'PV'
) ON CONFLICT (id) DO NOTHING;

-- Sample Restaurant Tables (with non-sequential unguessable QR tokens)
INSERT INTO restaurant_tables (table_number, display_name, capacity, qr_token, is_active) VALUES
  ('Table 01', 'Window Booth 01', 4, 'TBL01-PV8K3M9X4R', TRUE),
  ('Table 02', 'Window Booth 02', 4, 'TBL02-PV5N7Q2W8L', TRUE),
  ('Table 03', 'Center Table 03', 4, 'TBL03-PV9H4T6Z1P', TRUE),
  ('Table 04', 'Lounge Table 04', 6, 'TBL04-PV2D6Y8B3M', TRUE),
  ('Table 05', 'Patio Table 05', 2, 'TBL05-PV7C1V5F9J', TRUE),
  ('Table 06', 'Family Table 06', 8, 'TBL06-PV3G9S4A6N', TRUE)
ON CONFLICT (table_number) DO NOTHING;

-- Sample Menu Categories (is_demo = TRUE)
INSERT INTO menu_categories (id, name, slug, description, display_order, is_active, is_demo) VALUES
  ('11111111-1111-4111-8111-111111111101', 'Wood-Fired Pizzas', 'pizzas', 'Hand-stretched sourdough crusts baked fresh to order', 1, TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111102', 'Garlic Breads', 'garlic-bread', 'Warm oven-baked breads brushed with roasted garlic butter', 2, TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111103', 'Artisan Pasta', 'pasta', 'Slow-simmered sauces tossed with al dente penne & spaghetti', 3, TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111104', 'Burgers & Sandwiches', 'burgers-sandwiches', 'Crispy patties and toasted paninis with house sauces', 4, TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111105', 'Beverages', 'beverages', 'Chilled café coolers, cold coffees & sparkling sodas', 5, TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111106', 'Desserts', 'desserts', 'Sweet finishes crafted in our café kitchen', 6, TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111107', 'Café Combos', 'combos', 'Curated meal pairings for sharing', 7, TRUE, TRUE)
ON CONFLICT (slug) DO NOTHING;

-- Sample Menu Products (all prices in integer paise; sample prices only)
INSERT INTO menu_products (
  id, category_id, name, slug, description, image_url,
  base_price_paise, food_type, is_available, is_in_stock, is_bestseller, is_new, display_order, is_demo
) VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'Margherita Pizza',
    'margherita-pizza',
    'San Marzano style tomato sauce, fresh buffalo mozzarella, aromatic basil leaves and extra-virgin olive oil.',
    '/images/menu/margherita.svg',
    24900, 'VEG', TRUE, TRUE, TRUE, FALSE, 1, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111101',
    'Farmhouse Pizza',
    'farmhouse-pizza',
    'Crisp bell peppers, sweet golden corn, red onions, button mushrooms and rich mozzarella over herb tomato sauce.',
    '/images/menu/farmhouse.svg',
    32900, 'VEG', TRUE, TRUE, TRUE, FALSE, 2, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111101',
    'Cheese Burst Pizza',
    'cheese-burst-pizza',
    'Double-layered molten cheddar-mozzarella stuffed crust topped with Italian herbs and roasted garlic drizzle.',
    '/images/menu/cheese-burst.svg',
    37900, 'VEG', TRUE, TRUE, TRUE, TRUE, 3, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111101',
    'Smoked Pepperoni Classic',
    'smoked-pepperoni-classic',
    'Savory chicken pepperoni slices baked until crisp over tangy pizza sauce and aged mozzarella.',
    '/images/menu/pepperoni.svg',
    41900, 'NON_VEG', TRUE, TRUE, FALSE, TRUE, 4, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222205',
    '11111111-1111-4111-8111-111111111102',
    'Garlic Bread',
    'garlic-bread',
    'Six freshly baked artisan breadsticks brushed with roasted garlic herb butter and served with marinara dip.',
    '/images/menu/garlic-bread.svg',
    14900, 'VEG', TRUE, TRUE, TRUE, FALSE, 1, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222206',
    '11111111-1111-4111-8111-111111111102',
    'Stuffed Cheesy Garlic Bread',
    'stuffed-cheesy-garlic-bread',
    'Pull-apart garlic bread stuffed with melted mozzarella, sweet corn and pickled jalapenos.',
    '/images/menu/cheesy-garlic-bread.svg',
    18900, 'VEG', TRUE, TRUE, FALSE, FALSE, 2, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222207',
    '11111111-1111-4111-8111-111111111103',
    'White Sauce Pasta',
    'white-sauce-pasta',
    'Creamy parmesan alfredo penne tossed with broccoli florets, olives, bell peppers and toasted garlic bread.',
    '/images/menu/white-pasta.svg',
    26900, 'VEG', TRUE, TRUE, TRUE, FALSE, 1, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222208',
    '11111111-1111-4111-8111-111111111104',
    'Peri Peri Crunch Burger',
    'peri-peri-crunch-burger',
    'Crispy herb-spiced veg patty, melted cheddar slice, caramelized onions and smoky peri-peri mayo in a brioche bun.',
    '/images/menu/burger.svg',
    17900, 'VEG', TRUE, TRUE, FALSE, TRUE, 1, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222209',
    '11111111-1111-4111-8111-111111111104',
    'Pesto Grilled Panini',
    'pesto-grilled-panini',
    'Toasted sourdough panini layered with basil pesto, sun-dried tomatoes, mozzarella and rocket leaves.',
    '/images/menu/sandwich.svg',
    19900, 'VEG', TRUE, TRUE, FALSE, FALSE, 2, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222210',
    '11111111-1111-4111-8111-111111111105',
    'Cold Coffee',
    'cold-coffee',
    'Double-shot espresso blended with chilled velvety milk, Madagascar vanilla and cocoa dust.',
    '/images/menu/cold-coffee.svg',
    13900, 'VEG', TRUE, TRUE, TRUE, FALSE, 1, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222211',
    '11111111-1111-4111-8111-111111111105',
    'Mint Mojito Cooler',
    'mint-mojito-cooler',
    'Fresh muddled mint leaves, zesty lime juice and sparkling club soda over crushed ice.',
    '/images/menu/mojito.svg',
    11900, 'VEG', TRUE, TRUE, FALSE, FALSE, 2, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222212',
    '11111111-1111-4111-8111-111111111106',
    'Chocolate Brownie',
    'chocolate-brownie',
    'Warm dark chocolate walnut brownie served with rich Belgian chocolate fudge drizzle.',
    '/images/menu/brownie.svg',
    15900, 'EGG', TRUE, TRUE, TRUE, FALSE, 1, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222213',
    '11111111-1111-4111-8111-111111111107',
    'Pizza Vibes Duo Combo',
    'pizza-vibes-duo-combo',
    '1 Medium Farmhouse Pizza + 1 Classic Garlic Bread + 2 Chilled Cold Coffees.',
    '/images/menu/combo.svg',
    64900, 'VEG', TRUE, TRUE, TRUE, TRUE, 1, TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- Customization Groups for Pizzas (Margherita, Farmhouse, Cheese Burst, Pepperoni)
INSERT INTO product_customization_groups (id, product_id, name, selection_type, is_required, min_selections, max_selections, display_order) VALUES
  ('33333333-3333-4333-8333-333333333101', '22222222-2222-4222-8222-222222222201', 'Size', 'SINGLE', TRUE, 1, 1, 1),
  ('33333333-3333-4333-8333-333333333102', '22222222-2222-4222-8222-222222222201', 'Crust', 'SINGLE', TRUE, 1, 1, 2),
  ('33333333-3333-4333-8333-333333333201', '22222222-2222-4222-8222-222222222202', 'Size', 'SINGLE', TRUE, 1, 1, 1),
  ('33333333-3333-4333-8333-333333333202', '22222222-2222-4222-8222-222222222202', 'Crust', 'SINGLE', TRUE, 1, 1, 2),
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222203', 'Size', 'SINGLE', TRUE, 1, 1, 1),
  ('33333333-3333-4333-8333-333333333401', '22222222-2222-4222-8222-222222222204', 'Size', 'SINGLE', TRUE, 1, 1, 1),
  ('33333333-3333-4333-8333-333333333402', '22222222-2222-4222-8222-222222222204', 'Crust', 'SINGLE', TRUE, 1, 1, 2)
ON CONFLICT DO NOTHING;

-- Customization Options for Size & Crust
INSERT INTO product_customization_options (group_id, name, price_delta_paise, is_default, is_available, display_order) VALUES
  -- Margherita Size & Crust
  ('33333333-3333-4333-8333-333333333101', 'Regular (7")', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333101', 'Medium (10")', 10000, FALSE, TRUE, 2),
  ('33333333-3333-4333-8333-333333333101', 'Large (12")', 20000, FALSE, TRUE, 3),
  ('33333333-3333-4333-8333-333333333102', 'Classic Hand-Tossed', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333102', 'Thin Crust', 3000, FALSE, TRUE, 2),
  ('33333333-3333-4333-8333-333333333102', 'Cheese Burst', 9000, FALSE, TRUE, 3),

  -- Farmhouse Size & Crust
  ('33333333-3333-4333-8333-333333333201', 'Regular (7")', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333201', 'Medium (10")', 12000, FALSE, TRUE, 2),
  ('33333333-3333-4333-8333-333333333201', 'Large (12")', 22000, FALSE, TRUE, 3),
  ('33333333-3333-4333-8333-333333333202', 'Classic Hand-Tossed', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333202', 'Thin Crust', 3000, FALSE, TRUE, 2),
  ('33333333-3333-4333-8333-333333333202', 'Cheese Burst', 9000, FALSE, TRUE, 3),

  -- Cheese Burst Size
  ('33333333-3333-4333-8333-333333333301', 'Medium (10")', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333301', 'Large (12")', 15000, FALSE, TRUE, 2),

  -- Pepperoni Size & Crust
  ('33333333-3333-4333-8333-333333333401', 'Regular (7")', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333401', 'Medium (10")', 13000, FALSE, TRUE, 2),
  ('33333333-3333-4333-8333-333333333401', 'Large (12")', 24000, FALSE, TRUE, 3),
  ('33333333-3333-4333-8333-333333333402', 'Classic Hand-Tossed', 0, TRUE, TRUE, 1),
  ('33333333-3333-4333-8333-333333333402', 'Thin Crust', 3000, FALSE, TRUE, 2),
  ('33333333-3333-4333-8333-333333333402', 'Cheese Burst', 9000, FALSE, TRUE, 3);

-- Extra Toppings / Add-ons
INSERT INTO product_addons (product_id, name, price_paise, is_available, display_order) VALUES
  ('22222222-2222-4222-8222-222222222201', 'Extra Mozzarella Cheese', 5500, TRUE, 1),
  ('22222222-2222-4222-8222-222222222201', 'Black Olives', 4000, TRUE, 2),
  ('22222222-2222-4222-8222-222222222201', 'Pickled Jalapenos', 3500, TRUE, 3),

  ('22222222-2222-4222-8222-222222222202', 'Extra Mozzarella Cheese', 5500, TRUE, 1),
  ('22222222-2222-4222-8222-222222222202', 'Black Olives', 4000, TRUE, 2),
  ('22222222-2222-4222-8222-222222222202', 'Pickled Jalapenos', 3500, TRUE, 3),
  ('22222222-2222-4222-8222-222222222202', 'Roasted Mushrooms', 4500, TRUE, 4),

  ('22222222-2222-4222-8222-222222222203', 'Extra Mozzarella Cheese', 5500, TRUE, 1),
  ('22222222-2222-4222-8222-222222222203', 'Pickled Jalapenos', 3500, TRUE, 2),

  ('22222222-2222-4222-8222-222222222204', 'Extra Mozzarella Cheese', 5500, TRUE, 1),
  ('22222222-2222-4222-8222-222222222204', 'Black Olives', 4000, TRUE, 2),

  ('22222222-2222-4222-8222-222222222207', 'Extra Parmesan', 4500, TRUE, 1),
  ('22222222-2222-4222-8222-222222222207', 'Garlic Bread Side (2 pcs)', 6000, TRUE, 2),

  ('22222222-2222-4222-8222-222222222210', 'Hazelnut Syrup Shot', 3000, TRUE, 1),
  ('22222222-2222-4222-8222-222222222210', 'Vanilla Ice Cream Scoop', 4500, TRUE, 2),

  ('22222222-2222-4222-8222-222222222212', 'Vanilla Ice Cream Scoop', 5000, TRUE, 1);
