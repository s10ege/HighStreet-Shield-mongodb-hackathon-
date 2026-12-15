// Tiny DOM helper: builds elements with textContent only, so shop names and
// recall titles from external APIs can never inject HTML.
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  const { className, text, ...attrs } = props;
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  children.filter(Boolean).forEach((child) => node.append(child));
  return node;
}
