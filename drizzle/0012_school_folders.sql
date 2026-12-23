-- Grades, subjects and branches are navigation. Keep existing author folders intact.
UPDATE categories SET topics_only=1 WHERE id<0 OR parent<0
 OR EXISTS (SELECT 1 FROM categories child WHERE child.parent=categories.id);
--> statement-breakpoint
-- No extra ADAM folder above an existing set of topics unless direct posts need a home.
INSERT INTO categories(name,normalized,parent)
SELECT 'ADAM',c.id||char(10)||'adam',c.id FROM categories c
WHERE c.id>0 AND c.topics_only=1
 AND (NOT EXISTS (SELECT 1 FROM categories child WHERE child.parent=c.id)
      OR EXISTS (SELECT 1 FROM records r WHERE r.category=c.id))
 AND NOT EXISTS (SELECT 1 FROM categories f WHERE f.parent=c.id AND lower(f.name)='adam' AND f.topics_only=0);
--> statement-breakpoint
UPDATE records SET category=(
  SELECT min(f.id) FROM categories f WHERE f.parent=records.category AND f.topics_only=0 AND lower(f.name)='adam'
),revision=revision+1
WHERE category IN (SELECT id FROM categories WHERE id>0 AND topics_only=1);
