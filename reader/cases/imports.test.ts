import ts from 'typescript'
import { expect, it } from 'vitest'

it.each(['web/src/main.tsx', 'server/src/index.ts'])('%s reaches only the shipping reader', entry => {
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX, types: [], noLib: true, allowJs: true,
  })
  const files = program.getSourceFiles().map(file => file.fileName.replaceAll('\\', '/'))
  expect(files.some(name => name.endsWith('reader/ts/read.ts'))).toBe(true)
  expect(files.filter(name => name.endsWith('plain-read.ts'))).toEqual([])
})
