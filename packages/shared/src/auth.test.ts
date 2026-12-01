import { describe, expect, it } from 'vitest'
import { resetSchema, signupSchema } from './index.js'

describe('authentication input', () => {
  it('normalizes emails and rejects unexpected signup fields', () => {
    expect(
      signupSchema.parse({
        email: 'Demo@Example.com',
        password: 'ValidPassword123',
      }).email,
    ).toBe('demo@example.com')
    expect(
      signupSchema.safeParse({
        email: 'demo@example.com',
        password: 'ValidPassword123',
        role: 'ADMIN',
      }).success,
    ).toBe(false)
  })

  it('checks password bounds and reset token shape', () => {
    expect(
      signupSchema.safeParse({
        email: 'demo@example.com',
        password: '123456789012',
      }).success,
    ).toBe(false)
    expect(
      signupSchema.safeParse({
        email: 'demo@example.com',
        password: 'A1'.repeat(65),
      }).success,
    ).toBe(false)
    expect(
      resetSchema.safeParse({
        token: 'too-short',
        password: 'ValidPassword123',
      }).success,
    ).toBe(false)
    expect(
      resetSchema.safeParse({
        token: 'a'.repeat(43),
        password: 'ValidPassword123',
      }).success,
    ).toBe(true)
  })
})
