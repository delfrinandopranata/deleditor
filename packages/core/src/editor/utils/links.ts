const WHITESPACE = /[\s\u0000-\u001f᠎]/g;

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Schemes a link may carry; Tiptap's own allow-list, so a toolbar refusal and a save-time refusal agree. */
const ALLOWED_SCHEME = /^(?:https?|ftps?|mailto|tel|callto|sms|cid|xmpp):/i;

/** Whether the value carries a scheme at all, ignoring the whitespace and control characters browsers skip over. */
export const hasScheme = (value: string): boolean =>
  HAS_SCHEME.test(value.replace(WHITESPACE, ''));

/** A value that opens with a scheme outside the allow-list (`javascript:`, `data:`, `vbscript:` ...). */
export const hasRefusedScheme = (value: string | null | undefined): boolean => {
  const compact = (value ?? '').replace(WHITESPACE, '');

  return HAS_SCHEME.test(compact) && !ALLOWED_SCHEME.test(compact);
};
