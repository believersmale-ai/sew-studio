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
    <div className="mt-8 min-w-0">
      <figure data-studio-planner-showcase className="m-0 grid min-w-0 gap-0 overflow-hidden rounded-lg border border-[#EADDE0] border-t-[3px] border-t-[#C79A45] bg-[#FCF8F6] lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:items-center lg:gap-x-3 lg:p-4">
        <div className="min-w-0 p-4 sm:p-5">
          <p className="text-xs font-bold uppercase tracking-[.14em] text-[#800020]">Inside Sewsiness</p>
          <h3 className="mt-2 font-[family-name:var(--font-serif)] text-3xl font-semibold leading-tight text-[#35121D] sm:text-4xl">Design before you sew.</h3>
          <p className="mt-3 text-sm leading-relaxed text-[#6F565D] sm:text-base">Sketch your own garment, explore fabric and colour, and keep measurements separate from the drawing.</p>
        </div>
        <div data-studio-planner-screen className="relative mx-3 aspect-[1072/753] min-w-0 overflow-hidden rounded-md border border-[#EADDE0] bg-white lg:mx-0">
          {/* Authentic app capture with fictional sample data. Clip navigation and
              lower controls to focus on drawing and separate measurements. No
              parallax here: the product screenshot must stay readable. */}
          <img src="/site/design-planner-sample.png" width={1440} height={1010} loading="lazy" decoding="async"
            alt="Actual Sewsiness Design Planner showing the front and back of a sample wrap dress, drawing tools and separate measurement fields"
            className="absolute h-auto max-w-none"
            style={{ width: "134.328358%", maxWidth: "none", left: "-29.850746%", top: "-28.02125%" }} />
        </div>
        <figcaption className="px-3 pb-3 pt-2 text-xs leading-relaxed text-[#6F565D] lg:col-start-2 lg:px-1 lg:pb-0">Actual Sewsiness Design Planner · sample garment and measurements</figcaption>
      </figure>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <figure className="m-0 min-w-0">
          <OwnerEditorialPhoto name="atelier-tablet" className="aspect-[5/3] rounded-lg" />
          <figcaption className="mt-2 text-xs font-semibold leading-snug text-[#6F565D] sm:text-sm">Manage work in the studio.</figcaption>
        </figure>
        <figure className="m-0 min-w-0">
          <OwnerEditorialPhoto name="garment-review" className="aspect-[5/3] rounded-lg" />
          <figcaption className="mt-2 text-xs font-semibold leading-snug text-[#6F565D] sm:text-sm">Review garments and plans.</figcaption>
        </figure>
        <figure className="col-span-2 m-0 grid min-w-0 grid-cols-[100px_minmax(0,1fr)] items-center gap-3 border-t border-[#EADDE0] pt-3 lg:col-span-1 lg:block lg:border-0 lg:pt-0">
          <OwnerEditorialPhoto name="digital-planning" className="aspect-[5/3] rounded-md lg:rounded-lg" />
          <figcaption className="min-w-0 text-xs leading-relaxed text-[#6F565D] lg:mt-2 sm:text-sm">
            <strong className="block font-semibold text-[#35121D]">Digital design inspiration</strong>
            Reference photograph, not a Sewsiness screen.
          </figcaption>
        </figure>
      </div>
    </div>
  );
}
