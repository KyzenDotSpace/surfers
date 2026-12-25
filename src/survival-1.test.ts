import { expect, test } from 'bun:test'
import { survive } from './survival.ts'

test('course 1 can be survived for three kilometres', () => {
  expect(survive(1, 3000)).toBe(3000)
}, 60000)
