/**
 * Demo-only visual assets. Images are from Pexels' free-to-use photo library.
 * These are illustrative portfolio samples, not verified photos of the listed salons or staff.
 */
const pexels = (id: number, width = 1200) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${width}`;

export const SALON_COVERS = [
  pexels(6899542),
  pexels(7750090),
  pexels(4974568),
  pexels(13068380),
  pexels(6899551),
  pexels(6899549),
];

export const PORTFOLIO_BY_ZONE: Record<string, string[]> = {
  hair: [pexels(3993312), pexels(7440054), pexels(29498301), pexels(4981460)],
  hands: [pexels(4677852), pexels(7446915), pexels(8377206), pexels(6135684)],
  face: [pexels(7446923), pexels(5128233), pexels(8554941), pexels(7446923)],
  feet: [pexels(4677852), pexels(6135684)],
  body: [pexels(6899551), pexels(6899549)],
};

export function salonCoverImage(slug: string): string {
  const suffix = Number(slug.match(/-(\d{2})$/)?.[1] ?? 1);
  return SALON_COVERS[(Math.max(1, suffix) - 1) % SALON_COVERS.length]!;
}

export function specialistPortfolio(zone: string | undefined, index: number): string[] {
  const images = PORTFOLIO_BY_ZONE[zone ?? "hair"] ?? PORTFOLIO_BY_ZONE["hair"]!;
  const offset = index % images.length;
  return [...images.slice(offset), ...images.slice(0, offset)].slice(0, 3);
}
