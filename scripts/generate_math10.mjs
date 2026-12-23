import {writeFile} from 'node:fs/promises'
import {topics,math10Subject,math10Body} from '../src/math10.js'

const quote=value=>`'${String(value).replaceAll("'","''")}'`
const lines=[
  `INSERT OR IGNORE INTO categories(name,normalized,caption,parent) SELECT ${quote(math10Subject.name)},${quote(math10Subject.normalized)},${quote(math10Subject.caption)},-10 WHERE EXISTS (SELECT 1 FROM categories WHERE id=-10);`,
  "--> statement-breakpoint"
]
for(const [index,topic] of topics.entries()){
  const normalized=`10math:topic:${index}`
  lines.push(
    `INSERT OR IGNORE INTO categories(name,normalized,caption,parent) SELECT ${quote(topic.name)},${quote(normalized)},${quote('Конспект и 30 задач по теме.')},s.id FROM categories s WHERE s.normalized=${quote(math10Subject.normalized)};`,
    "--> statement-breakpoint",
    `INSERT INTO records(author,title,body,created,category,attachments) SELECT u.id,${quote(topic.name)},${quote(math10Body(topic))},CAST(strftime('%s','now') AS INTEGER)*1000,c.id,'[]' FROM users u JOIN categories c ON c.normalized=${quote(normalized)} WHERE u.id=(SELECT MIN(id) FROM users) AND NOT EXISTS (SELECT 1 FROM records r WHERE r.category=c.id AND r.title=${quote(topic.name)});`,
    "--> statement-breakpoint"
  )
}
lines.pop()
await writeFile('drizzle/0008_math10_program.sql',lines.join('\n'))
