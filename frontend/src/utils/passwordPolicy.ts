export const NEW_PASSWORD_PATTERN = '[0-9]{6,8}';
export const NEW_PASSWORD_MESSAGE = 'Enter a password with 6 to 8 digits.';
export const newPasswordInput = {
  autoComplete: 'new-password',
  inputMode: 'numeric',
  pattern: NEW_PASSWORD_PATTERN,
  minLength: 6,
  maxLength: 8,
} as const;
