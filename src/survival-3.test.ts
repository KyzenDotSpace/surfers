import { expect, test } from 'bun:test'
import { survive } from './survival.ts'

test('course 3 can be survived for three kilometres', () => {
  expect(survive(3, 3000)).toBe(3000)
}, 60000)
