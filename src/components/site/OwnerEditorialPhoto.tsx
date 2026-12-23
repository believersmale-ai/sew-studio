// Photographs supplied by the site owner, supplemental to the original
// collection. The software workspace photograph is not a product screenshot.
const photos = {
  "fabric-rolls": { width: 540, height: 534, alt: "Neatly stacked purple and floral patterned fabric rolls" },
  "printed-textiles": { width: 181, height: 278, alt: "Colourful patterned textiles displayed at a fabric market" },
  "digital-planning": { width: 588, height: 330, alt: "Illustrative computer screen with digital garment designs" },
  "atelier-tablet": { width: 588, height: 354, alt: "Fashion professional using a tablet beside a dress form" },
  "garment-review": { width: 588, height: 351, alt: "Fashion professional making notes beside a garment rack" },
} as const;

export function OwnerEditorialPhoto({ name, className = "" }: { name: keyof typeof photos; className?: string }) {
  const photo = photos[name];
  return (
    <div data-editorial-frame className={`relative overflow-hidden bg-[#EDE4D9] ${className}`}>
      <img data-editorial-owner-photo={name} src={`/site/owner-editorial/${name}.webp`} alt={photo.alt}
        width={photo.width} height={photo.height} loading="lazy" decoding="async"
        className="absolute inset-0 size-full object-cover object-center" />
    </div>
  );
}

// Keep the fabric details legible by using the narrow low-resolution source
// at its natural portrait proportion rather than stretching it to a hero.
export function FabricDetails() {
  return (
    <figure className="m-0 mt-4 grid grid-cols-[3fr_2fr] gap-2 overflow-hidden">
      <OwnerEditorialPhoto name="fabric-rolls" className="aspect-square" />
      <OwnerEditorialPhoto name="printed-textiles" className="aspect-[2/3]" />
      <figcaption className="col-span-2 text-xs text-[#6F565D]">Fabric, texture and colour.</figcaption>
    </figure>
  );
}

export function StudioWorkPhotos() {
  return (
    <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      <figure className="col-span-2 m-0 min-w-0 sm:col-span-1">
        <OwnerEditorialPhoto name="atelier-tablet" className="aspect-[5/3] rounded-lg" />
        <figcaption className="mt-2 text-xs font-medium text-[#6F565D]">Working in the studio.</figcaption>
      </figure>
      <figure className="m-0 min-w-0">
        <OwnerEditorialPhoto name="digital-planning" className="aspect-[5/3] rounded-lg" />
        <figcaption className="mt-2 text-xs font-medium text-[#6F565D]">Illustrative digital garment planning — not a Sewsiness screen.</figcaption>
      </figure>
      <figure className="m-0 min-w-0">
        <OwnerEditorialPhoto name="garment-review" className="aspect-[5/3] rounded-lg" />
        <figcaption className="mt-2 text-xs font-medium text-[#6F565D]">Reviewing garments and plans.</figcaption>
      </figure>
    </div>
  );
}
