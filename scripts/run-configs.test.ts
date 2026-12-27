import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }

it.each([
  ['Site', 'dev'],
  ['All checks', 'check'],
  ['Browser tests', 'e2e:fresh'],
  ['Habit count', 'habits:count'],
])('%s is a valid shared configuration for %s', (name, script) => {
  const xml = readFileSync(`.run/${name}.run.xml`, 'utf8')
  const parsed = execFileSync('python3', ['-c', `
import json, sys
from xml.etree import ElementTree
root = ElementTree.parse(sys.stdin).getroot()
assert root.tag == 'component' and root.attrib['name'] == 'ProjectRunConfigurationManager'
config = root.find('configuration')
assert config is not None
print(json.dumps([
    config.attrib,
    {child.tag: child.attrib for child in config},
    [item.attrib['value'] for item in config.findall('./scripts/script')],
]))
`], { input: xml, encoding: 'utf8' })
  const [config, fields, configuredScripts] = JSON.parse(parsed)
  expect(config).toMatchObject({ name, type: 'js.build_tools.npm', factoryName: 'npm' })
  expect(fields).toMatchObject({
    'package-json': { value: '$PROJECT_DIR$/package.json' },
    command: { value: 'run' },
    'package-manager': { value: 'pnpm' },
  })
  expect(configuredScripts).toEqual([script])
  expect(scripts).toHaveProperty(script)
})
