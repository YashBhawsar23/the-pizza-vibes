-- Clean removal of development demo seed data before production launch
-- Safe to run: historical orders keep snapshot names & prices even after demo products are deleted.

DELETE FROM menu_products WHERE is_demo = TRUE;
DELETE FROM menu_categories WHERE is_demo = TRUE;
DELETE FROM orders WHERE is_demo = TRUE;
