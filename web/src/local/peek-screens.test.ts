import { expect, test } from 'vitest'
import { peekScreenResult, peekScreens } from '../../e2e/peek-screens.ts'

test('reports each player and the shared screen once', () => {
  expect(peekScreens).toEqual([1, 2, 3, 4, 5, 'screen'])
  expect(peekScreenResult()).toBe('Our tests check 6 screens for hidden information before the reveal.')
})

test('the count follows the screen list', () => {
  expect(peekScreenResult([1, 'screen'])).toBe('Our tests check 2 screens for hidden information before the reveal.')
})
