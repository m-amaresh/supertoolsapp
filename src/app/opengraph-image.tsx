import { OG_SIZE, renderCard } from "@/lib/brand-image";
import { OG_IMAGE_ALT } from "@/lib/metadata";

export const alt = OG_IMAGE_ALT;
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderCard();
}
