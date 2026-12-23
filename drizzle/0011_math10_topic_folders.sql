-- Only the built-in maths topics with an ADAM folder are navigation pages.
UPDATE categories SET topics_only=1
WHERE normalized GLOB '10math:topic:[0-9]*'
  AND parent IN (SELECT id FROM categories WHERE parent=-10 AND normalized='10math:program')
  AND EXISTS (SELECT 1 FROM categories folder WHERE folder.parent=categories.id AND lower(folder.name)='adam');
--> statement-breakpoint
-- Preserve direct posts and their discussions when moving them into the folder.
UPDATE records SET category=(
  SELECT min(id) FROM categories WHERE parent=records.category AND lower(name)='adam'
),revision=revision+1
WHERE category IN (SELECT id FROM categories WHERE topics_only=1 AND normalized GLOB '10math:topic:[0-9]*');
