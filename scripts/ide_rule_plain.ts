// Our WebStorm rule, a rate never stands without its count, for a computer without WebStorm. It reads the patterns from WebStorm's own profile,
// so there is one rule and not two.
import { readFileSync } from 'node:fs'
import ts from 'typescript'

export const PROFILE = readFileSync(new URL('../.idea/inspectionProfiles/Project_Default.xml', import.meta.url), 'utf8')

/** The lines that break the rule. */
export function badLines(fileName: string, text: string, profile = PROFILE): number[] {
  const searches = Array.from(profile.matchAll(/<searchConfiguration\b[^>]*>([\s\S]*?)<\/searchConfiguration>/g), (match) => match[1]!)
  const groups = searches.map((search) => Array.from(search.matchAll(/<constraint\b[^>]*\bregexp="([^"]*)"[^>]*\/?\s*>/g), (match) =>
    match[1]!.replace(/&(lt|gt|amp|quot|apos);/g, (_, entity: string) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[entity]!)))
  if (groups.length !== 3 || groups[0]?.length !== 1 || groups[1]?.length !== 2 || groups[2]?.length !== 1)
    throw new Error('The inspection profile must have three searches with 1, 2 and 1 regexp values.')

  const compile = (raw: string) => {
    const dotAll = raw.startsWith('(?s)')
    try {
      return new RegExp(`^(?:${dotAll ? raw.slice(4) : raw})$`, dotAll ? 's' : '')
    } catch {
      throw new Error('The inspection profile has a regexp that cannot be used.')
    }
  }
  const templateCount = compile(groups[0]![0]!)
  const jsxCount = compile(groups[1]![0]!)
  const jsxAfter = compile(groups[1]![1]!)
  const templatePercent = compile(groups[2]![0]!)
  const suppressId = profile.match(/<searchConfiguration\b[^>]*\bsuppressId="([^"]+)"/)?.[1]
  const kind = /\.tsx$/i.test(fileName) ? ts.ScriptKind.TSX : /\.jsx$/i.test(fileName) ? ts.ScriptKind.JSX : /\.js$/i.test(fileName) ? ts.ScriptKind.JS : ts.ScriptKind.TS
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind)
  const lines = new Set<number>()
  const sourceLines = text.split(/\r?\n/)
  const lineOf = (position: number) => source.getLineAndCharacterOfPosition(position).line + 1

  const visit = (node: ts.Node) => {
    if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const value = node.getText(source)
      if (templateCount.test(value) || templatePercent.test(value)) lines.add(lineOf(node.getStart(source)))
    }
    if (ts.isJsxElement(node)) {
      for (const child of node.children) {
        if (ts.isJsxExpression(child) && child.expression && jsxCount.test(child.getText(source)) && jsxAfter.test(text.slice(child.end, node.end)))
          lines.add(lineOf(child.getStart(source)))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return Array.from(lines).filter((line) => sourceLines[line - 2]?.trim() !== `// noinspection ${suppressId}`).sort((a, b) => a - b)
}
