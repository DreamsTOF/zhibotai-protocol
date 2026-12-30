// Static SQL shapes, not a JavaScript evaluator. Follow lexical bindings and closed
// query builders. Unknown inputs never become trusted SQL text.
const LIMIT = 32768
const stop = Symbol('unsupported SQL shape')
function refuse() { throw stop }
function unique(xs) {
  const set = new Set(xs)
  if (set.size > LIMIT) refuse()
  return [...set]
}
function product(a, b, combine) {
  if (a.length * b.length > LIMIT * 2) refuse()
  return unique(a.flatMap(x => b.map(y => combine(x, y))))
}
const concat = (a, b) => product(a, b, (x, y) => x + y)

// Both concrete helper argument substitution and registered generic SQL
// forwarding require the same proof: no executable assignment to the formal.
// Follow ordinary assignment patterns as well as direct/property assignments.
export function immutableSqlFormal(ts, references) {
  const K = ts.SyntaxKind
  if (!references.length) return false
  for (const ref of references) {
    let lhs = ref, parent = lhs.parent
    while (parent && (
      ((ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === lhs) ||
      ((ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isNonNullExpression(parent)) && parent.expression === lhs) ||
      (ts.isArrayLiteralExpression(parent) && parent.elements.includes(lhs)) ||
      (ts.isShorthandPropertyAssignment(parent) && parent.name === lhs) ||
      (ts.isPropertyAssignment(parent) && parent.initializer === lhs) ||
      (ts.isObjectLiteralExpression(parent) && parent.properties.includes(lhs)) ||
      (ts.isSpreadElement(parent) && parent.expression === lhs) ||
      (ts.isSpreadAssignment(parent) && parent.expression === lhs)
    )) {
      lhs = parent
      parent = lhs.parent
    }
    if (!parent) continue
    if ((ts.isBinaryExpression(parent) && parent.left === lhs &&
         parent.operatorToken.kind >= K.FirstAssignment && parent.operatorToken.kind <= K.LastAssignment) ||
        (ts.isPostfixUnaryExpression(parent) && parent.operand === lhs) ||
        (ts.isPrefixUnaryExpression(parent) && parent.operand === lhs &&
         [K.PlusPlusToken, K.MinusMinusToken].includes(parent.operator)) ||
        (ts.isDeleteExpression(parent) && parent.expression === lhs) ||
        ((ts.isForOfStatement(parent) || ts.isForInStatement(parent)) && parent.initializer === lhs)) return false
  }
  return true
}

export function createSqlResolver(ts, checker, sourceFiles) {
  const K = ts.SyntaxKind
  const narrowed = Symbol("narrowed property")
  const symbolOf = node => ts.isIdentifier(node) && ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node)
  const declarations = node => {
    let sym = symbolOf(node)
    if (sym?.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym)
    return sym?.declarations ?? []
  }
  const decl = node => {
    const ds = declarations(node)
    if (ds.length !== 1) refuse()
    return ds[0]
  }
  const refsByFile = new Map()
  function refs(name) {
    const file = name.getSourceFile()
    if (!refsByFile.has(file)) {
      const index = new Map()
      function visit(n) {
        if (ts.isIdentifier(n)) {
          const symbol = symbolOf(n)
          if (!index.has(symbol)) index.set(symbol, [])
          index.get(symbol).push(n)
        }
        ts.forEachChild(n, visit)
      }
      visit(file)
      refsByFile.set(file, index)
    }
    return refsByFile.get(file).get(symbolOf(name)) ?? []
  }
  const unwrap = n => {
    while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) ||
           ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n)) n = n.expression
    return n
  }
  function literalType(n) {
    const type = checker.getTypeAtLocation(n)
    const types = type.isUnion() ? type.types : [type]
    if (!types.every(t => t.isStringLiteral())) refuse()
    if (types.some(t => !/^[a-z_][a-z_0-9]*$/i.test(t.value))) refuse()
    return unique(types.map(t => '\u0012' + t.value + '\u0012'))
  }
  function fnReturns(fn) {
    if (!fn.body) refuse()
    if (!ts.isBlock(fn.body)) return [fn.body]
    const values = []
    function visit(n) {
      if (ts.isFunctionLike(n)) return
      if (ts.isReturnStatement(n)) { if (!n.expression) refuse(); values.push(n.expression) }
      else ts.forEachChild(n, visit)
    }
    visit(fn.body)
    if (!values.length) refuse()
    return values
  }
  function checkedRecord(name, visited=new Set()) {
    if (visited.has(name)) refuse()
    const seen=new Set(visited).add(name)
    for (const r of refs(name)) {
      if (r === name) continue
      const p=r.parent
      if (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) {
        if (p.expression !== r) refuse()
        const q=p.parent
        if (ts.isBinaryExpression(q) && q.left===p && q.operatorToken.kind>=K.FirstAssignment && q.operatorToken.kind<=K.LastAssignment) refuse()
        if (ts.isDeleteExpression(q) || ts.isPostfixUnaryExpression(q) || ts.isPrefixUnaryExpression(q)) refuse()
        continue
      }
      if (ts.isBinaryExpression(p) && [K.EqualsEqualsEqualsToken,K.ExclamationEqualsEqualsToken,K.EqualsEqualsToken,K.ExclamationEqualsToken].includes(p.operatorToken.kind)) continue
      if (ts.isCallExpression(p) && ts.isIdentifier(p.expression)) {
        const fn=decl(p.expression), arg=fn.parameters?.[p.arguments.indexOf(r)]
        if (!ts.isFunctionDeclaration(fn) || !arg || !ts.isIdentifier(arg.name)) refuse()
        checkedRecord(arg.name,seen)
        continue
      }
      refuse()
    }
  }
  let active
  function evaluate(node, env, property = null) {
    const n = unwrap(node)
    if (active.size > 96 || active.has(n)) refuse()
    active.add(n)
    try { return evaluateInner(n, env, property) }
    finally { active.delete(n) }
  }
  function evaluateInner(n, env, property) {
    if (ts.isIdentifier(n)) {
      const d = decl(n)
      const field = env.get(narrowed)
      if (field?.decl === d && field.name === property) return field.values
      if (env.has(d)) {
        // Actual argument substitution is only valid for an immutable formal.
        // A reassignment or mutation in the helper would otherwise silently
        // replace the real SQL at the sink with the earlier caller argument.
        if (ts.isParameter(d) && ts.isIdentifier(d.name)) {
          if (property !== null) checkedRecord(d.name)
          if (!immutableSqlFormal(ts, refs(d.name))) refuse()
        }
        const v = env.get(d)
        if (Array.isArray(v)) { if (property !== null) refuse(); return v }
        return evaluate(v.node, v.env, property)
      }
      if (ts.isBindingElement(d) && ts.isObjectBindingPattern(d.parent) && d.parent.parent.initializer) {
        if (property !== null) refuse()
        return evaluate(d.parent.parent.initializer, env, (d.propertyName ?? d.name).text)
      }
      if (ts.isParameter(d) || (ts.isVariableDeclaration(d) && ts.isForOfStatement(d.parent.parent))) {
        if (property !== null) refuse()
        return literalType(n)
      }
      if (!ts.isVariableDeclaration(d) || !d.initializer) refuse()
      if (property !== null) checkedRecord(d.name)
      let result = evaluate(d.initializer, env, property)
      for (const ref of refs(d.name)) {
        const parent = ref.parent
        if (ts.isBinaryExpression(parent) && parent.left === ref && parent.operatorToken.kind >= K.FirstAssignment &&
            parent.operatorToken.kind <= K.LastAssignment) {
          if (property !== null || parent.operatorToken.kind !== K.PlusEqualsToken) refuse()
          // Conservatively include guarded and unconditional suffixes. Reject repeated mutations.
          for (let p = parent.parent; p && p !== d.parent.parent.parent; p = p.parent)
            if (ts.isIterationStatement(p, false) || ts.isFunctionLike(p)) refuse()
          result = unique([...result, ...concat(result, evaluate(parent.right, env))])
        }
        if (property !== null && ts.isPropertyAccessExpression(parent) && parent.expression === ref &&
            ts.isBinaryExpression(parent.parent) && parent.parent.left === parent &&
            parent.parent.operatorToken.kind >= K.FirstAssignment && parent.parent.operatorToken.kind <= K.LastAssignment) refuse()
      }
      return result
    }
    if (ts.isConditionalExpression(n)) {
      const c = unwrap(n.condition)
      if (ts.isBinaryExpression(c) && [K.EqualsEqualsEqualsToken,K.ExclamationEqualsEqualsToken].includes(c.operatorToken.kind) &&
          ts.isStringLiteralLike(c.right) && c.right.text === '' && ts.isPropertyAccessExpression(c.left) && ts.isIdentifier(c.left.expression)) {
        const d = decl(c.left.expression)
        if (ts.isVariableDeclaration(d) && d.parent.flags & ts.NodeFlags.Const) {
          const xs = evaluate(c.left,env), eq = c.operatorToken.kind === K.EqualsEqualsEqualsToken
          const branch = (body, empty) => {
            const values = xs.filter(x => (x === '') === empty)
            if (!values.length) return []
            const e = new Map(env).set(narrowed,{decl:d, name:c.left.name.text, values})
            return evaluate(body,e,property)
          }
          return unique([...branch(n.whenTrue,eq),...branch(n.whenFalse,!eq)])
        }
      }
      return unique([...evaluate(n.whenTrue,env,property), ...evaluate(n.whenFalse,env,property)])
    }
    if (ts.isCallExpression(n)) {
      if (ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'join' && property === null) {
        if (n.arguments.length !== 1 || !ts.isStringLiteralLike(n.arguments[0])) refuse()
        return joined(n.expression.expression, n.arguments[0].text, env)
      }
      if (!ts.isIdentifier(n.expression)) refuse()
      const fn = decl(n.expression)
      if (!ts.isFunctionDeclaration(fn) || !sourceFiles.includes(fn.getSourceFile())) refuse()
      const next = new Map(env)
      fn.parameters.forEach((p,i) => { if (n.arguments[i]) next.set(p,{node:n.arguments[i],env}) })
      return unique(fnReturns(fn).flatMap(r => property !== null && r.kind === K.NullKeyword ? [] : evaluate(r,next,property)))
    }
    if (property !== null) {
      if (!ts.isObjectLiteralExpression(n) || n.properties.some(p => !ts.isPropertyAssignment(p) && !ts.isShorthandPropertyAssignment(p))) refuse()
      const props = n.properties.filter(p => p.name.text === property || property === '*')
      if (!props.length) refuse()
      return unique(props.flatMap(p => {
        if (ts.isShorthandPropertyAssignment(p)) {
          const ds = checker.getShorthandAssignmentValueSymbol(p)?.declarations
          if (ds?.length !== 1 || !ds[0].initializer) refuse()
          // Recover a value reference with the declaration's lexical symbol.
          return evaluate(ds[0].name,env)
        }
        return evaluate(p.initializer,env)
      }))
    }
    if (ts.isStringLiteralLike(n) || ts.isNumericLiteral(n)) {
      if (/[\u0011\u0012]/.test(n.text)) refuse()
      return [n.text]
    }
    if (ts.isTemplateExpression(n)) {
      if ([n.head,...n.templateSpans.map(s=>s.literal)].some(p=>/[\u0011\u0012]/.test(p.text))) refuse()
      let result = [n.head.text]
      for (const s of n.templateSpans) result = concat(result,evaluate(s.expression,env)).map(x => x+s.literal.text)
      return result
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.PlusToken)
      return concat(evaluate(n.left,env),evaluate(n.right,env))
    if (ts.isPropertyAccessExpression(n)) return evaluate(n.expression,env,n.name.text)
    if (ts.isElementAccessExpression(n)) return evaluate(n.expression,env,ts.isStringLiteralLike(n.argumentExpression) ? n.argumentExpression.text : '*')
    refuse()
  }
  // Return lists of slots (one slot = alternative scalar strings). Optional pushes
  // are represented by a separate empty option in join, never by trusting a string.
  function slots(node,env,seen=new Set()) {
    const n = unwrap(node)
    if (seen.has(n) || seen.size > 48) refuse()
    const next = new Set(seen).add(n)
    if (ts.isArrayLiteralExpression(n)) return n.elements.flatMap(e => ts.isSpreadElement(e)
      ? slots(e.expression,env,next) : [{values:evaluate(e,env),optional:false}])
    if (ts.isIdentifier(n)) {
      const d = decl(n)
      if (!ts.isVariableDeclaration(d) || !d.initializer) refuse()
      const elements = slots(d.initializer,env,next)
      for (const ref of refs(d.name)) {
        if (ref === d.name) continue
        const p = ref.parent
        if (ts.isPropertyAccessExpression(p) && p.expression === ref) {
          if (p.name.text === 'push' && ts.isCallExpression(p.parent) && p.parent.expression === p) {
            for (const a of p.parent.arguments) elements.push({values:evaluate(a,env),optional:true})
            continue
          }
          if (['length','map','join','includes','indexOf'].includes(p.name.text)) continue
        }
        if (ts.isSpreadElement(p) || (ts.isForOfStatement(p) && p.expression === ref) || ts.isTypeQueryNode(p)) continue
        // Imported readonly field registries can be used as ordinary iterable input
        // outside a query; local mutable SQL vectors cannot be aliased.
        if (ts.isExportSpecifier(p)) continue
        refuse()
      }
      return elements
    }
    refuse()
  }
  function joined(node,sep,env) {
    if (![',',', ',' AND ',' OR '].includes(sep)) refuse()
    const n = unwrap(node)
    if (ts.isIdentifier(n)) {
      const d = decl(n)
      if (ts.isVariableDeclaration(d) && d.initializer && ts.isCallExpression(unwrap(d.initializer))) {
        const init=unwrap(d.initializer)
        if (ts.isPropertyAccessExpression(init.expression) && init.expression.name.text==='map') {
          if (refs(d.name).some(r=>r!==d.name && !(ts.isPropertyAccessExpression(r.parent) && r.parent.expression===r && r.parent.name.text==='join'))) refuse()
          return joined(init,sep,env)
        }
      }
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text==='map') {
      const cb=n.arguments[0]
      if (!cb || !ts.isArrowFunction(cb) || ts.isBlock(cb.body) || cb.parameters.length>1 || n.arguments.length!==1) refuse()
      if (cb.parameters.length===1) {
        let ss
        try { ss=slots(n.expression.expression,env) } catch (e) { if(e!==stop)throw e }
        if (ss) {
          const mapped=ss.map(s=>{
            const next=new Map(env).set(cb.parameters[0],s.values)
            return {values:evaluate(cb.body,next),optional:s.optional}
          })
          return joinSlots(mapped,sep)
        }
      }
      // Unknown list length only: it may repeat an identical bind marker or one of
      // the closed standalone boolean predicates. Never summarize table expressions.
      const input=n.expression.expression
      const type=checker.getTypeAtLocation(input)
      if (!(type.isUnion()?type.types:[type]).every(t=>checker.isArrayType(t)||checker.isTupleType(t))) refuse()
      const values=evaluate(cb.body,env)
      if (values.every(v=>v==='?') && sep.trim()===',') return ['','?']
      if (![' AND ',' OR '].includes(sep) || !values.every(predicate)) refuse()
      return ['','?',...values]
    }
    return joinSlots(slots(n,env),sep)
  }
  function predicate(value) {
    value = value.replace(/"[A-Za-z_][A-Za-z_0-9]*"/g,'col')
    if (/[;"`\[\]]|--|\/\*/.test(value) || /\b(?:FROM|JOIN|SELECT|WITH|UNION|UPDATE|INTO|INSERT|REPLACE|DELETE|ATTACH|PRAGMA)\b/i.test(value)) return false
    const t=value.replace(/'(?:[^']|'')*'/g,'0')
    // SQLite permits "row IN table" in addition to IN (...). The former
    // is a physical read (SQLite also accepts main.table); preserve it for
    // storage-sql instead of summarizing it as a relation-free predicate.
    if (/\bIN\b(?!\s*\()/i.test(t)) return false
    if (!/(?:[=<>?]|\bIN\s*\()/i.test(t) || t.includes("'") || /[^\w\s(),.=<>!?+*/|-]/.test(t)) return false
    let depth=0
    for (const c of t) { if(c==='(') depth++; if(c===')' && --depth<0) return false }
    return depth===0
  }
  function joinSlots(ss,sep) {
    // A conjunction of closed relation-free predicates has one access shape. Only
    // collapse at a verified WHERE/AND/OR use below, never in a target position.
    if ([' AND ',' OR '].includes(sep) && ss.every(s=>s.values.every(predicate))) return ['\u0011']
    let result=['']
    for (const {values,optional} of ss) {
      const joined=product(result,values,(a,b)=>a?a+sep+b:b)
      result=optional?unique([...result,...joined]):joined
    }
    return result
  }
  return node => {
    active=new Set()
    try { const values=evaluate(node,new Map())
      if (values.some(s=>s.includes('\u0011') && /\u0011/.test(s.replace(/\b(?:WHERE|AND|OR)\s+\u0011(?=\s|$|\))/gi,'?')))) return null
      const col=/\b(?:SET|AND|WHERE)\s+\u0012([A-Za-z_][\w]*)\u0012(?=\s*(?:=|IS\b))/gi
      const checked=values.map(s=>s.replaceAll('\u0011','?').replace(col, m=>m.replaceAll('\u0012','')))
      return checked.length && !checked.some(s=>s.includes('\u0012')) ? unique(checked) : null }
    catch(e) { if(e===stop) return null; throw e }
  }
}

