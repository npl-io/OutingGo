import { describe, expect, it } from 'vitest'
import {
  validateEmail,
  validateFullName,
  validatePassword,
  validatePhone,
} from '../src/lib/validation'

describe('validateEmail', () => {
  it('requires a non-empty email after trimming', () => {
    expect(validateEmail('')).toBe('Email is required')
    expect(validateEmail('   ')).toBe('Email is required')
  })

  it('rejects malformed email addresses', () => {
    for (const invalid of ['abc', 'abc@', '@example.com', 'a@b', 'a b@example.com']) {
      expect(validateEmail(invalid)).toBe('Enter a valid email address')
    }
  })

  it('accepts valid emails including surrounding whitespace', () => {
    expect(validateEmail('user@example.com')).toBeNull()
    expect(validateEmail('  user.name+1@sub.domain.vn  ')).toBeNull()
  })
})

describe('validatePassword', () => {
  it('requires a non-empty password', () => {
    expect(validatePassword('')).toBe('Password is required')
  })

  it('rejects passwords shorter than 8 characters', () => {
    expect(validatePassword('Abc1234')).toBe('Password must be at least 8 characters')
  })

  it('requires at least one letter and one digit', () => {
    expect(validatePassword('Abcdefgh')).toBe(
      'Password must contain at least one letter and one digit',
    )
    expect(validatePassword('12345678')).toBe(
      'Password must contain at least one letter and one digit',
    )
    expect(validatePassword('!@#$%^&*')).toBe(
      'Password must contain at least one letter and one digit',
    )
  })

  it('enforces the 72-byte UTF-8 limit (not just character length)', () => {
    expect(validatePassword(`a1${'x'.repeat(70)}`)).toBeNull()
    expect(validatePassword(`a1${'x'.repeat(71)}`)).toBe('Password must be at most 72 bytes')

    // 'é' is 2 bytes in UTF-8: 2 + 35*2 = 72 bytes (valid), 2 + 36*2 = 74 bytes (invalid)
    expect(validatePassword(`a1${'é'.repeat(35)}`)).toBeNull()
    expect(validatePassword(`a1${'é'.repeat(36)}`)).toBe('Password must be at most 72 bytes')
  })

  it('accepts a valid password', () => {
    expect(validatePassword('Password1')).toBeNull()
  })
})

describe('validateFullName', () => {
  it('requires a non-empty name after trimming', () => {
    expect(validateFullName('')).toBe('Full name is required')
    expect(validateFullName('   ')).toBe('Full name is required')
  })

  it('enforces 2 to 100 characters on the trimmed name', () => {
    expect(validateFullName(' A ')).toBe('Full name must be at least 2 characters')
    expect(validateFullName('An')).toBeNull()
    expect(validateFullName(`  ${'a'.repeat(100)}  `)).toBeNull()
    expect(validateFullName('a'.repeat(101))).toBe('Full name must be at most 100 characters')
  })
})

describe('validatePhone', () => {
  it('treats empty or whitespace-only phone as optional', () => {
    expect(validatePhone('')).toBeNull()
    expect(validatePhone('   ')).toBeNull()
  })

  it('accepts 8 to 20 digits with an optional leading plus', () => {
    expect(validatePhone('12345678')).toBeNull()
    expect(validatePhone('12345678901234567890')).toBeNull()
    expect(validatePhone(' +84901234567 ')).toBeNull()
  })

  it('rejects out-of-range lengths or non-digit characters', () => {
    for (const invalid of ['1234567', '1'.repeat(21), '090-123-4567', '090 123 4567', '84+90123456', 'abcdefgh']) {
      expect(validatePhone(invalid)).toBe('Enter a valid phone number')
    }
  })
})