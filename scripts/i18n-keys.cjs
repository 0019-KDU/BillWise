// Lists every English text BillWise can show, for the translation dictionaries.
// Used by the unit test (every text must have a Sinhala entry) and by translators:
//   node scripts/i18n-keys.cjs            print all texts
//   node scripts/i18n-keys.cjs --missing  print texts with no Sinhala entry
const ts = require('typescript')
const fs = require('fs')
const path = require('path')

function walk(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) =>
      d.isDirectory()
        ? walk(path.join(dir, d.name))
        : /\.tsx?$/.test(d.name)
          ? [path.join(dir, d.name)]
          : []
    )
}

/** Turn `text ${a.b} more` into `text {b} more`, matching how the screens translate it. */
function templateKey(node, sf) {
  let out = node.head.text
  const used = new Set()
  for (const span of node.templateSpans) {
    const expr = span.expression.getText(sf)
    let name = (expr.match(/(\w+)(\(\))?\W*$/) || [, 'value'])[1]
    for (let i = 2; used.has(name); i++) name = name.replace(/\d*$/, String(i))
    used.add(name)
    out += `{${name}}` + span.literal.text
  }
  return out
}

function strings(node, sf) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text]
  if (ts.isTemplateExpression(node)) return [templateKey(node, sf)]
  if (ts.isConditionalExpression(node))
    return [...strings(node.whenTrue, sf), ...strings(node.whenFalse, sf)]
  if (ts.isParenthesizedExpression(node)) return strings(node.expression, sf)
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return [] // joined text is not translated as one piece
  return []
}

const MESSAGE_CALLS = new Set([
  'AppError',
  'rule',
  'notFound',
  'conflict',
  'forbidden',
  'validation',
  'Error'
])
const keys = new Set()
const addAll = (list) => list.filter((s) => /[A-Za-z]{2}/.test(s)).forEach((s) => keys.add(s))

for (const file of [...walk('src/renderer/src'), ...walk('src/main'), ...walk('src/shared')]) {
  if (file.includes(`${path.sep}i18n`)) continue
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const isMainOrShared = !file.includes('renderer')
  const visit = (n) => {
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const callee = n.expression.getText(sf)
      const name = callee.split('.').pop()
      const args = n.arguments || []
      if (['t', 'tr'].includes(callee) && args[0]) addAll(strings(args[0], sf))
      // Messages the main process sends to the screens: AppError('CODE', 'text'), rule('text') …
      if (isMainOrShared && MESSAGE_CALLS.has(name) && !file.includes('scripts')) {
        // AppError('CODE', 'message', 'field'); rule('message', 'field'): only the message.
        const msg = name === 'AppError' ? args[1] : args[0]
        if (msg) addAll(strings(msg, sf))
      }
      // Zod messages: .min(3, 'text'), .refine(fn, 'text'), { message: 'text' }
      if (file.endsWith('schemas.ts') && ts.isPropertyAccessExpression(n.expression) && args[1])
        addAll(strings(args[1], sf))
    }
    if (
      file.endsWith('schemas.ts') &&
      ts.isPropertyAssignment(n) &&
      n.name.getText(sf) === 'message'
    )
      addAll(strings(n.initializer, sf))
    if (
      file.endsWith('schemas.ts') &&
      ts.isVariableDeclaration(n) &&
      /MESSAGE$/.test(n.name.getText(sf)) &&
      n.initializer
    )
      addAll(strings(n.initializer, sf))
    // Label tables shown through t(): *_LABELS, ACTION_LABEL, menu ITEMS, ROLE_OPTIONS
    if (
      ts.isVariableDeclaration(n) &&
      /_LABELS?$|^ITEMS$|^ROLE_OPTIONS$/.test(n.name.getText(sf)) &&
      n.initializer
    ) {
      const scan = (m) => {
        if (
          (ts.isPropertyAssignment(m) && ['label', 'group'].includes(m.name.getText(sf))) ||
          (ts.isPropertyAssignment(m) && /_LABELS?$/.test(n.name.getText(sf)))
        )
          addAll(strings(m.initializer, sf))
        ts.forEachChild(m, scan)
      }
      scan(n.initializer)
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
}

/** Keys of the Sinhala dictionary, read with the TypeScript parser (quoted or not). */
function siKeys() {
  const file = 'src/shared/i18n/si.ts'
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const out = []
  const visit = (n) => {
    if (ts.isPropertyAssignment(n)) out.push(n.name.text)
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return out
}

const list = [...keys].sort()
module.exports = list
if (require.main === module) {
  if (process.argv.includes('--missing')) {
    const si = new Set(siKeys())
    for (const k of list) if (!si.has(k)) console.log(k)
  } else for (const k of list) console.log(k)
}
