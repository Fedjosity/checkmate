import fs from 'fs';
import path from 'path';

const SAFE_TEMPLATE_NAME = /^[a-zA-Z0-9_-]+(\.html)?$/;
const TEMPLATES_DIR = path.resolve(__dirname, '../templates');
const templateCache = new Map<string, string>();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderEmailTemplate(
  templateName: string,
  variables: Record<string, string | number>
): string {
  if (!SAFE_TEMPLATE_NAME.test(templateName)) {
    throw new Error(`Invalid email template name: ${templateName}`);
  }

  const fileName = templateName.endsWith('.html') ? templateName : `${templateName}.html`;
  let templateHtml = templateCache.get(fileName);

  if (templateHtml === undefined) {
    const resolvedPath = path.resolve(TEMPLATES_DIR, fileName);
    if (!resolvedPath.startsWith(`${TEMPLATES_DIR}${path.sep}`)) {
      throw new Error(`Template path outside templates directory: ${templateName}`);
    }
    templateHtml = fs.readFileSync(resolvedPath, 'utf-8');
    templateCache.set(fileName, templateHtml);
  }

  let html = templateHtml;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`\\{\\{${escapeRegex(key)}\\}\\}`, 'g');
    const safeVal = escapeHtml(String(value));
    html = html.replace(regex, () => safeVal);
  }

  return html;
}
