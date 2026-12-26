import { renderIcon } from "@/lib/brand-image";

// For Google Search, which asks for more than 48px and lists no SVG support.
export const size = { width: 192, height: 192 };
export const contentType = "image/png";

export default function Icon() {
  return renderIcon(size.width);
}
