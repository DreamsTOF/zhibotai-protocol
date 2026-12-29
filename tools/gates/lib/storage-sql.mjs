// SQLite relation scanner, not an executor or a general SQL validator. Groups are
// nested first so commas in function arguments cannot masquerade as joins.
const IDENT = /^[A-Za-z_][A-Za-z0-9_$]*$/
const CLAUSE = new Set('where group having order limit offset window union intersect except returning set values select on'.split(' '))
const JOIN = new Set('natural left right full cross inner outer'.split(' '))
const RESERVED = new Set([...CLAUSE, ...JOIN, ...'as join from using indexed not with recursive insert into delete update replace by'.split(' ')])
const word = token => token?.kind === 'word' ? token.value : ''
const is = (token, value) => word(token) === value
const sym = (token, value) => token?.kind === 'symbol' && token.value === value
const group = token => token?.kind === 'group'
const bad = what => { throw new Error(what) }

function lex(text) {
  const root = [], stack = [root]
  const pattern = /\s+|--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|[A-Za-z_][A-Za-z0-9_$]*|[0-9]+(?:\.[0-9]+)?|[(),.;?*+\-/%<>=!|&~:@$^]/gy
  for (let i = 0; i < text.length;) {
    pattern.lastIndex = i
    const m = pattern.exec(text)
    if (!m || (text.startsWith('/*', i) && !m[0].startsWith('/*'))) bad('unsupported or unterminated SQL token at offset ' + i)
    const t = m[0]
    i = pattern.lastIndex
    if (/^\s|^--|^\/\*/.test(t)) continue
    const out = stack.at(-1)
    if (t === '(') {
      if (stack.length >= 100) bad('SQL nesting limit')
      const body = []
      out.push({kind: 'group', body})
      stack.push(body)
    } else if (t === ')') {
      if (stack.length === 1) bad('unexpected SQL close parenthesis')
      stack.pop()
    } else if (t[0] === "'") out.push({kind: 'string'})
    else if (['"', '`', '['].includes(t[0])) {
      const quote = t[0]
      const value = t.slice(1, -1).replaceAll(quote + quote, quote).toLowerCase()
      out.push({kind: 'quoted', value})
    } else if (IDENT.test(t)) out.push({kind: 'word', value: t.toLowerCase()})
    else out.push({kind: 'symbol', value: t})
  }
  if (stack.length !== 1) bad('unclosed SQL parentheses')
  return root
}

function name(token) {
  if (token?.kind === 'quoted' && IDENT.test(token.value)) return token.value
  if (token?.kind === 'word' && !RESERVED.has(token.value)) return token.value
  bad('expected a static SQLite identifier')
}

function relation(tokens, start) {
  let i = start
  let table = name(tokens[i++])
  const qualified = sym(tokens[i], '.')
  if (qualified) {
    if (table !== 'main') bad('only main-schema relations are supported')
    table = name(tokens[++i])
    i++
  }
  if (sym(tokens[i], '.')) bad('unsupported qualified SQLite identifier')
  return {table, qualified, i}
}

export function sqlAccesses(sql) {
  try {
    if (typeof sql !== 'string' || sql.includes('\u0001') || sql.includes('\u0000')) bad('unresolved SQL fragment')
    const tokens = lex(sql)
    if (sym(tokens.at(-1), ';')) tokens.pop()
    const accesses = new Map()
    function note(target, mode, scope) {
      if (mode === 'read' && !target.qualified && scope.has(target.table)) return
      accesses.set(mode + ':' + target.table, {table: target.table, mode})
    }
    function isQuery(tokens) {
      return ['select', 'values', 'with'].includes(word(tokens[0]))
    }
    function inside(token, scope) {
      if (isQuery(token.body)) statement(token.body, scope, true)
      else expressions(token.body, scope)
    }
    function expressionItem(tokens, i, scope) {
      const t = tokens[i]
      if (group(t)) inside(t, scope)
      else if (sym(t, ';')) bad('multiple SQL statements are not supported')
      else if (is(t, 'in') && !group(tokens[i + 1])) {
        // SQLite also accepts "expr IN table" without writing a subquery.
        const target = relation(tokens, i + 1)
        if (group(tokens[target.i])) bad('table-valued functions are unsupported')
        note(target, 'read', scope)
        return target.i
      }
      return i + 1
    }
    function expressions(tokens, scope) {
      for (let i = 0; i < tokens.length;) i = expressionItem(tokens, i, scope)
    }
    function tables(tokens, start, scope) {
      let i = start
      function source() {
        if (group(tokens[i])) {
          const body = tokens[i++].body
          if (isQuery(body)) statement(body, scope, true)
          else if (tables(body, 0, scope) !== body.length) bad('unsupported grouped relation')
        } else {
          const target = relation(tokens, i)
          i = target.i
          if (group(tokens[i])) bad('table-valued functions are unsupported')
          note(target, 'read', scope)
        }
        if (is(tokens[i], 'as')) { name(tokens[i + 1]); i += 2 }
        else if (tokens[i]?.kind === 'quoted' || (word(tokens[i]) && !RESERVED.has(word(tokens[i])))) { name(tokens[i]); i++ }
        if (is(tokens[i], 'indexed') && is(tokens[i + 1], 'by')) { name(tokens[i + 2]); i += 3 }
        else if (is(tokens[i], 'not') && is(tokens[i + 1], 'indexed')) i += 2
      }
      source()
      while (i < tokens.length) {
        const k = word(tokens[i])
        if (sym(tokens[i], ',')) { i++; source(); continue }
        if (k === 'join' || JOIN.has(k)) {
          while (JOIN.has(word(tokens[i]))) i++
          if (!is(tokens[i++], 'join')) bad('unsupported JOIN syntax')
          source()
          continue
        }
        if (k === 'using') {
          if (!group(tokens[i + 1])) bad('expected USING column list')
          expressions(tokens[i + 1].body, scope)
          i += 2
          continue
        }
        if (k === 'on' && !is(tokens[i + 1], 'conflict')) {
          i++
          while (i < tokens.length && !sym(tokens[i], ',') && !JOIN.has(word(tokens[i])) &&
            !CLAUSE.has(word(tokens[i])) && !is(tokens[i], 'join')) i = expressionItem(tokens, i, scope)
          continue
        }
        if (CLAUSE.has(k)) break
        bad('unsupported token after SQLite relation')
      }
      return i
    }
    function statement(tokens, inherited, readOnly = false) {
      const scope = new Set(inherited)
      let i = 0
      if (is(tokens[i], 'with')) {
        i++
        if (is(tokens[i], 'recursive')) i++
        const bodies = []
        do {
          const alias = name(tokens[i++])
          scope.add(alias)
          if (group(tokens[i])) i++
          if (!is(tokens[i++], 'as')) bad('expected CTE AS')
          if (is(tokens[i], 'not')) i++
          if (is(tokens[i], 'materialized')) i++
          if (!group(tokens[i])) bad('expected CTE body')
          bodies.push(tokens[i++].body)
          if (!sym(tokens[i], ',')) break
          i++
        } while (i < tokens.length)
        for (const body of bodies) statement(body, scope, true)
      }
      const op = word(tokens[i++])
      if (op !== 'select' && op !== 'values') {
        if (readOnly || !['insert', 'replace', 'update', 'delete'].includes(op)) bad('unsupported SQL operation: ' + op)
        if ((op === 'insert' || op === 'update') && is(tokens[i], 'or')) {
          if (!['abort','fail','ignore','replace','rollback'].includes(word(tokens[i + 1]))) bad('unrecognized conflict resolution')
          i += 2
        }
        if ((op === 'insert' || op === 'replace') && !is(tokens[i++], 'into')) bad('expected INSERT/REPLACE INTO')
        if (op === 'delete' && !is(tokens[i++], 'from')) bad('expected DELETE FROM')
        const target = relation(tokens, i)
        note(target, 'write', scope)
        i = target.i
      }
      while (i < tokens.length) {
        if (is(tokens[i], 'from')) i = tables(tokens, i + 1, scope)
        else if (is(tokens[i], 'with')) { statement(tokens.slice(i), scope, true); break }
        else i = expressionItem(tokens, i, scope)
      }
    }
    statement(tokens, new Set())
    return {accesses: [...accesses.values()], problems: []}
  } catch (error) {
    return {accesses: [], problems: [error.message]}
  }
}
