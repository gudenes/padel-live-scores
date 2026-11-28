import {parse,toSql} from 'pgsql-ast-parser'
const types=new Set(['member','select','table','ref','integer','numeric','string','null','boolean','call','binary','unary','case','cast','list','INNER JOIN','LEFT JOIN','RIGHT JOIN','FULL JOIN','CROSS JOIN'])
const functions=new Set(['count','sum','avg','min','max','round','abs','coalesce','nullif','lower','upper','length','trim','date_part','date_trunc','jsonb_array_length','jsonb_extract_path_text'])
const operators=new Set(['->','->>','+','-','*','/','%','=','!=','<>','>','<','>=','<=','AND','OR','LIKE','NOT LIKE','ILIKE','NOT ILIKE','IN','NOT IN','NOT','IS NULL','IS NOT NULL','IS TRUE','IS FALSE','IS NOT TRUE','IS NOT FALSE'])
export function validateSportsSql(sql:string, tables:ReadonlySet<string>){
 if(typeof sql!=='string'||sql.length>6000)throw Error('Use a SELECT query under 6,000 characters.')
 let ast;try{ast=parse(sql)}catch{throw Error('Unsupported SQL syntax. Use a simple PostgreSQL SELECT.')}
 if(ast.length!==1||ast[0].type!=='select')throw Error('Only one SELECT statement is allowed; no custom CTEs or writes.')
 let nodes=0
 function visit(value:unknown,depth=0){
  if(++nodes>1000||depth>35)throw Error('Query is too complex.')
  if(!value||typeof value!=='object')return
  if(Array.isArray(value)){for(const item of value)visit(item,depth+1);return}
  // AST shape is checked below before names or operators are accepted.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const n=value as Record<string,any>
  if('schema' in n)throw Error('Schema-qualified names are not allowed. Use the available sports tables.')
  if(n.type&&!types.has(n.type))throw Error('This SQL operation is not supported.')
  if(n.type==='select'&&Object.keys(n).some(k=>!['type','columns','from','where','groupBy','having','orderBy','limit','distinct'].includes(k)))throw Error('Only read-only SELECT clauses are allowed.')
  if(n.type==='table'&&(!tables.has(n.name?.name)||Object.keys(n).some(k=>!['type','name','join'].includes(k))))throw Error('Only available sports tables may be queried.')
  if(n.type==='call'&&(!functions.has(n.function?.name?.toLowerCase())||n.over))throw Error('This SQL function is not allowed.')
  if((n.type==='binary'||n.type==='unary'||n.type==='member')&&!operators.has(n.op))throw Error('This SQL operator is not allowed.')
  if(n.type==='cast'&&(!['integer','int','bigint','numeric','decimal','float','double precision','text','date','timestamp','timestamptz','boolean'].includes(n.to?.name)||n.to?.arrayOf||n.to?.config))throw Error('This cast is not allowed.')
  for(const child of Object.values(n))visit(child,depth+1)
 }
 visit(ast[0]);return toSql.statement(ast[0])
}
