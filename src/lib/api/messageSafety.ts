export type ContactDetailType = "link" | "email" | "phone";

export function getContactDetailTypes(content: string): ContactDetailType[] {
  const normalized = content
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s*(?:\[at\]|\(at\))\s*/gi, "@")
    .replace(/\s*(?:\[dot\]|\(dot\))\s*/gi, ".");
  const types: ContactDetailType[] = [];
  const withoutEmails = normalized.replace(
    /\b[A-Z0-9._%+-]+\s*@\s*[A-Z0-9.-]+\s*\.\s*[A-Z]{2,}\b/gi,
    " ",
  );

  if (
    /\b(?:https?:\/\/|www\.)\S+/i.test(withoutEmails) ||
    /\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|co|edu|gov|app|dev|me|info|biz|uk|ca|au|us|ai|design|studio)\b(?:\/\S*)?/i.test(withoutEmails)
  ) {
    types.push("link");
  }

  if (/\b[A-Z0-9._%+-]+\s*@\s*[A-Z0-9.-]+\s*\.\s*[A-Z]{2,}\b/i.test(normalized)) {
    types.push("email");
  }

  if (
    /(?<![\p{L}\d])\+?\d(?:[\s().-]*\d){7,14}(?![\p{L}\d])/u.test(normalized)
  ) {
    types.push("phone");
  }

  return types;
}

export function getContactDetailWarning(types: ContactDetailType[]) {
  if (types.length === 0) return "";
  const details = types.map((type) => ({
    link: "external links",
    email: "email addresses",
    phone: "phone numbers",
  })[type]);
  const finalDetail = details.pop();
  const joined = details.length
    ? `${details.join(", ")} and ${finalDetail}`
    : finalDetail;

  return `Please keep conversations on Coursevia. ${joined} aren't allowed in messages.`;
}

export function redactContactDetails(content: string) {
  const types = getContactDetailTypes(content);
  if (types.length === 0) return content;

  let redacted = content
    .replace(
      /\b[A-Z0-9._%+-]+\s*(?:@|\[at\]|\(at\))\s*[A-Z0-9.-]+\s*(?:\.|\[dot\]|\(dot\))\s*[A-Z]{2,}\b/gi,
      "[contact details hidden]",
    )
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[contact details hidden]")
    .replace(
      /\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\s*(?:\[dot\]|\(dot\))\s*)+(?:com|net|org|io|co|edu|gov|app|dev|me|info|biz|uk|ca|au|us|ai|design|studio)\b(?:\/\S*)?/gi,
      "[contact details hidden]",
    )
    .replace(
      /\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|co|edu|gov|app|dev|me|info|biz|uk|ca|au|us|ai|design|studio)\b(?:\/\S*)?/gi,
      "[contact details hidden]",
    );

  if (types.includes("phone")) {
    redacted = redacted.replace(
      /(?<![\p{L}\d])\+?\d(?:[\s().-]*\d){7,14}(?![\p{L}\d])/gu,
      "[contact details hidden]",
    );
  }

  return redacted;
}
