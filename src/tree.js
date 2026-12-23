// Iterative traversal keeps navigation independent of the JavaScript call stack.
export function flattenCategories(categories,root=null){
  const children=new Map()
  for(const node of categories){
    const key=node.parent??null
    if(!children.has(key))children.set(key,[])
    children.get(key).push(node)
  }
  const result=[],stack=[]
  function pushChildren(parent,depth){
    const rows=children.get(parent)||[]
    for(let i=rows.length-1;i>=0;i--)stack.push({node:rows[i],depth})
  }
  pushChildren(root,0)
  while(stack.length){
    const {node,depth}=stack.pop()
    result.push({...node,depth})
    pushChildren(node.id,depth+1)
  }
  return result
}
export function ancestors(categories,item){
  const byId=new Map(categories.map(c=>[c.id,c]))
  const path=[]
  for(let parent=byId.get(item?.parent);parent;parent=byId.get(parent.parent))path.push(parent)
  return path.reverse()
}

// Process each parent before its children, including deeply nested topics.
export function categoryScope(categories){
  const hidden=new Set(),favorites=new Set()
  for(const node of flattenCategories(categories)){
    if(node.hidden||hidden.has(node.parent))hidden.add(node.id)
    if(node.favorite||favorites.has(node.parent))favorites.add(node.id)
  }
  return {hidden,favorites}
}
