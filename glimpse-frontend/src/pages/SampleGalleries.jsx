import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

const collections = [
  { title: "The forever kind.", label: "Weddings", description: "Golden light, small details, and the start of something wonderful.", images: ["wedding", "table", "celebration"] },
  { title: "After the encore.", label: "Live music", description: "The lights come on. The crowd comes alive. Keep a little of that energy.", images: ["lights", "concert", "festival"] },
  { title: "A reason to gather.", label: "Celebrations", description: "Good company is always worth remembering.", images: ["celebration", "festival", "table", "concert"] },
];
const descriptions = { wedding: "A couple holding a bouquet in golden evening light", table: "A beautifully arranged wedding table", celebration: "An event space ready for a celebration", concert: "A crowd gathered at a live event", festival: "People celebrating at an outdoor festival", lights: "Colourful stage lights over a concert crowd" };

export default function SampleGalleries() {
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get("collection") || 0);
  const active = Number.isInteger(requested) && requested >= 0 && requested < collections.length ? requested : 0;
  const collection = collections[active];
  const [selected, setSelected] = useState(null);
  const dialog = useRef(null);
  useEffect(() => { if (selected !== null) dialog.current?.showModal(); }, [selected]);
  const close = () => { dialog.current?.close(); setSelected(null); };
  return <div className="mx-auto max-w-6xl px-6 py-14">
    <div className="section-heading horizontal"><div><p className="eyebrow">THE GLIMPSE EDIT / SAMPLE COLLECTIONS</p><h1 className="hero-display mt-5">A feeling.<br /><em>A frame. A forever.</em></h1></div><Link to="/public-galleries" className="text-link">Browse creator-shared galleries ↗</Link></div>
    <div className="gallery-tabs" aria-label="Sample collection">{collections.map((item,index) => <button key={item.label} aria-pressed={index === active} onClick={() => setParams({ collection: index })}>{item.label}</button>)}</div>
    <div className="mb-8 flex flex-wrap justify-between items-end gap-4"><div><h2 className="font-display text-3xl">{collection.title}</h2><p className="mt-2 text-sm text-muted">{collection.description}</p></div><span className="eyebrow">{collection.images.length} PHOTOGRAPHS / DEMO</span></div>
    <div className="demo-grid">{collection.images.map((name,index) => <button key={name} className="demo-tile" onClick={() => setSelected(index)} aria-label={`View ${descriptions[name]}`}><img src={`/demo/${name}.jpg`} alt={descriptions[name]} loading="lazy" /><span>View photograph ↗</span></button>)}</div>
    <p className="demo-caption">Stock photography from Unsplash, for demonstration only. Sample images are separate from private event uploads and are not face-matched.</p>
    <div className="mt-12 border-t border-ink/20 pt-8 flex flex-wrap items-center justify-between gap-5"><p className="font-display text-2xl">Make the next collection yours.</p><Link to="/register" className="btn-primary">Create your gallery ↗</Link></div>
    <dialog ref={dialog} className="photo-dialog" onClose={() => setSelected(null)} onClick={e => { if (e.target === dialog.current) close(); }}>
      {selected !== null && <><img src={`/demo/${collection.images[selected]}.jpg`} alt={descriptions[collection.images[selected]]} /><div className="photo-dialog-bar"><span>{selected + 1} / {collection.images.length} · {collection.title}</span><div className="flex gap-3"><button aria-label="Previous photograph" onClick={() => setSelected((selected + collection.images.length - 1) % collection.images.length)}>←</button><button aria-label="Next photograph" onClick={() => setSelected((selected + 1) % collection.images.length)}>→</button><a href={`/demo/${collection.images[selected]}.jpg`} download className="self-center">Download</a><button onClick={close} aria-label="Close photograph">Close ×</button></div></div></>}
    </dialog>
  </div>;
}
