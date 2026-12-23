ALTER TABLE `categories` ADD `topics_only` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE categories SET topics_only=1 WHERE normalized='10math:program' AND parent=-10;
--> statement-breakpoint
-- Preserve direct posts, if any, in a separate topic.
INSERT INTO categories(name,normalized,parent)
SELECT 'Другие материалы','10math:other',s.id FROM categories s
WHERE s.topics_only=1 AND EXISTS (
  SELECT 1 FROM records WHERE category=s.id OR category IN
    (SELECT id FROM categories WHERE normalized='10math:folder' AND parent=s.id)
);
--> statement-breakpoint
UPDATE records SET category=(SELECT id FROM categories WHERE normalized='10math:other'),revision=revision+1
WHERE category IN (SELECT id FROM categories WHERE topics_only=1 OR
  (normalized='10math:folder' AND parent IN (SELECT id FROM categories WHERE topics_only=1)));
--> statement-breakpoint
-- Apply folder preferences to its children without changing other subjects.
INSERT INTO category_preferences(person,category,favorite,hidden)
SELECT p.person,t.id,p.favorite,p.hidden FROM category_preferences p
JOIN categories f ON f.id=p.category JOIN categories t ON t.parent=f.id OR t.normalized='10math:other'
WHERE f.normalized='10math:folder' AND f.parent IN (SELECT id FROM categories WHERE topics_only=1)
ON CONFLICT(person,category) DO UPDATE SET
favorite=max(favorite,excluded.favorite),hidden=max(hidden,excluded.hidden);
--> statement-breakpoint
UPDATE categories SET parent=(SELECT id FROM categories WHERE topics_only=1)
WHERE parent IN (SELECT id FROM categories WHERE normalized='10math:folder'
 AND parent IN (SELECT id FROM categories WHERE topics_only=1));
--> statement-breakpoint
DELETE FROM categories WHERE normalized='10math:folder'
 AND parent IN (SELECT id FROM categories WHERE topics_only=1);
