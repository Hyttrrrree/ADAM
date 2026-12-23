import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";
export const users=sqliteTable('users',{
 id:integer().primaryKey({autoIncrement:true}),email:text().notNull().unique(),
 nickname:text(),nick_key:text().unique(),bio:text().notNull().default(''),avatar:text(),
 salt:text().notNull(),password:text().notNull(),role:text().notNull(),permissions:integer(),created:integer().notNull(),
 verify_pending:integer().notNull().default(0)
});
export const emailLinks=sqliteTable('email_links',{
 token:text().primaryKey(),person:integer().notNull().references(()=>users.id,{onDelete:'cascade'}),
 purpose:text().notNull(),expires:integer().notNull()
},t=>[index('links_person_idx').on(t.person),index('links_expiry_idx').on(t.expires)])
export const removedMessages=sqliteTable('removed_messages',{
 message:integer().primaryKey(),room:text().notNull(),removed:integer().notNull()
},t=>[index('removed_room_idx').on(t.room,t.removed)])
export const sessions=sqliteTable('sessions',{
 token:text().primaryKey(),user:integer().notNull().references(()=>users.id),expires:integer().notNull()
});
export const categories=sqliteTable('categories',{
 id:integer().primaryKey({autoIncrement:true}),name:text().notNull(),normalized:text().notNull().unique(),
 caption:text().notNull().default(''),
 topicsOnly:integer('topics_only').notNull().default(0),
 parent:integer().references(()=>categories.id)
},t=>[index('categories_parent_idx').on(t.parent)]);
export const records=sqliteTable('records',{
 id:integer().primaryKey({autoIncrement:true}),author:integer().notNull().references(()=>users.id),
 title:text().notNull(),body:text().notNull(),created:integer().notNull(),
 category:integer().references(()=>categories.id),attachments:text().notNull().default('[]'),revision:integer().notNull().default(0),edited:integer()
},t=>[index('records_category_idx').on(t.category,t.id)]);
export const limits=sqliteTable('limits',{ key:text().primaryKey(), until:integer().notNull(),count:integer().notNull() });
export const comments=sqliteTable('comments',{
  id:integer().primaryKey({autoIncrement:true}),
  record:integer().notNull().references(()=>records.id,{onDelete:'cascade'}),
  author:integer().notNull().references(()=>users.id),
  body:text().notNull(),created:integer().notNull(),edited:integer(),
  parent:integer().references(()=>comments.id,{onDelete:'set null'})
},t=>[index('comments_parent_idx').on(t.parent),index('comments_record_idx').on(t.record,t.id)])
export const reactions=sqliteTable('reactions',{
  record:integer().notNull().references(()=>records.id,{onDelete:'cascade'}),
  author:integer().notNull().references(()=>users.id),emoji:text().notNull()
},t=>[primaryKey({columns:[t.record,t.author]})])
export const chats=sqliteTable('chats',{
  id:text().primaryKey(),kind:text().notNull(),name:text().notNull(),
  creator:integer().notNull().references(()=>users.id),created:integer().notNull()
})
export const chatMembers=sqliteTable('chat_members',{
  room:text().notNull(),person:integer().notNull().references(()=>users.id),seen:integer().notNull().default(0)
},t=>[primaryKey({columns:[t.room,t.person]}),index('member_person_idx').on(t.person,t.room)])
export const messages=sqliteTable('messages',{
  id:integer().primaryKey({autoIncrement:true}),room:text().notNull(),
  author:integer().notNull().references(()=>users.id),body:text().notNull(),created:integer().notNull(),
  edited:integer(),reply_to:integer().references(()=>messages.id),forwarded:integer().notNull().default(0)
},t=>[index('messages_room_idx').on(t.room,t.id)])
export const messageViews=sqliteTable('message_views',{
  message:integer().notNull().references(()=>messages.id,{onDelete:'cascade'}),
  person:integer().notNull().references(()=>users.id),viewed:integer().notNull()
},t=>[primaryKey({columns:[t.message,t.person]})])
export const friendships=sqliteTable('friendships',{
  low:integer().notNull().references(()=>users.id),high:integer().notNull().references(()=>users.id),
  sender:integer().notNull().references(()=>users.id),accepted:integer().notNull().default(0)
},t=>[primaryKey({columns:[t.low,t.high]}),index('friend_high_idx').on(t.high)])
export const commentReactions=sqliteTable('comment_reactions',{
  comment:integer().notNull().references(()=>comments.id,{onDelete:'cascade'}),
  author:integer().notNull().references(()=>users.id),emoji:text().notNull()
},t=>[primaryKey({columns:[t.comment,t.author]})])
export const preferences=sqliteTable('category_preferences',{
  person:integer().notNull().references(()=>users.id,{onDelete:'cascade'}),
  category:integer().notNull().references(()=>categories.id,{onDelete:'cascade'}),
  favorite:integer().notNull().default(0),hidden:integer().notNull().default(0)
},t=>[primaryKey({columns:[t.person,t.category]}),index('preferences_category_idx').on(t.category)])
