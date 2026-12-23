import motion from "./editorial-motion.module.css";

// Additional illustrative photography; the original atelier chapters, brand images,
// administrator-managed imagery and actual shop photographs remain untouched.
const EDITORIAL_PHOTOS = {
  costing: { alt: "Tailoring patterns, scissors and fabric on a cutting table", width: 960, height: 641, position: "object-center" },
  fittings: { alt: "A dressmaker taking shoulder measurements during a fitting", width: 640, height: 960, position: "object-[center_45%]" },
  materials: { alt: "Hands measuring patterned fabric with a tape measure", width: 960, height: 640, position: "object-center" },
  academy: { alt: "Fashion designers collaborating in a bright working atelier", width: 960, height: 640, position: "object-center" },
  story: { alt: "A fashion designer working at a warmly lit studio table", width: 960, height: 640, position: "object-center" },
  resources: { alt: "Hands checking precise measurements on a dress form", width: 960, height: 640, position: "object-center" },
} as const;

export function EditorialPhoto({ name, className = "" }: { name: keyof typeof EDITORIAL_PHOTOS; className?: string }) {
  const photo = EDITORIAL_PHOTOS[name];
  return (
    <div data-editorial-frame className={`relative overflow-hidden bg-[#EDE4D9] ${motion.photoFrame} ${className}`}>
      <img
        data-editorial-photo={name}
        src={`/site/editorial/${name}.webp`}
        alt={photo.alt}
        width={photo.width}
        height={photo.height}
        loading="lazy"
        decoding="async"
        className={`absolute inset-0 size-full object-cover ${photo.position}`}
      />
    </div>
  );
}

