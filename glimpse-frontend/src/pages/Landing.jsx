import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";

export default function Landing() {
  const { user } = useAuth();
  return <>
    <section className="editorial-hero">
      <div className="hero-heading"><p className="eyebrow"><span className="live-dot" /> THE AFTERLIFE OF A GOOD MOMENT</p>
        <h1>Life happens.<br /><span>Keep the</span> <em>feeling.</em><span className="hero-asterisk" aria-hidden="true">✳</span></h1>
        <div className="hero-bottom"><p>A thousand photos. The ones that feel like you.<br />Beautiful event galleries, with a little face-matching magic.</p><Link to={user ? "/dashboard" : "/register"} className="btn-primary">Create your gallery <span aria-hidden="true">↗</span></Link></div>
      </div>
      <div className="photo-stage">
        <div className="stage-topline"><span>THE MOMENTS BETWEEN THE POSES</span><span>GLIMPSE / VOL. 01</span></div>
        <figure className="hero-main-photo"><img src="/demo/wedding.jpg" alt="A newly married couple holding a bouquet in golden evening light" fetchPriority="high" /><figcaption><span>01 — THE BEGINNING OF EVERYTHING</span><span>Forever, in a frame.</span></figcaption></figure>
        <figure className="hero-small-photo"><img src="/demo/concert.jpg" alt="Friends gathered beneath colourful event lights" /><figcaption>GOOD PEOPLE. GREAT NIGHTS. ↗</figcaption></figure>
        <div className="photo-note"><span className="note-mark">⌗</span><div><strong>Less searching.<br />More remembering.</strong><p>Your selfie meets your gallery.</p></div></div>
        <div className="frame-stamp" aria-hidden="true">KEEP<br />THIS<br /><em>feeling.</em></div>
      </div>
    </section>
    <div className="promise-strip"><span>FULL-QUALITY ORIGINALS</span><span aria-hidden="true">✳</span><span>FACE MATCHING</span><span aria-hidden="true">✳</span><span>GOOGLE DRIVE IMPORT</span><span aria-hidden="true">✳</span><span>YOUR PEOPLE. YOUR PHOTOS.</span></div>
    <section className="story-section" id="how-it-works">
      <div className="section-heading"><p className="eyebrow">A LITTLE TECHNOLOGY. A LOT OF HEART.</p><h2>From “send me the photos”<br />to <em>“that’s so us.”</em></h2></div>
      <div className="steps-grid">{[
        ["01", "Make room for memories.", "Create an event and bring in your originals from your device or Google Drive. No resizing. No compression.", "↗"],
        ["02", "Bring your people in.", "Share your invitation. Guests sign in, give consent, and take or upload one clear selfie.", "⌗"],
        ["03", "Find the familiar faces.", "Face matching searches the event for likely matches. Browse, favourite, and download the moments you love.", "✳"],
      ].map(([number,title,body,icon]) => <article key={number} className="step-card"><div className="step-top"><span>{number} /</span><span aria-hidden="true">{icon}</span></div><h3>{title}</h3><p>{body}</p></article>)}</div>
    </section>
    <section className="selected-stories">
      <div className="section-heading horizontal"><div><p className="eyebrow">THE GALLERY, REIMAGINED</p><h2>Every story has<br /><em>its own light.</em></h2></div><Link to="/sample-galleries" className="text-link">Explore the sample galleries ↗</Link></div>
      <div className="story-grid">
        {[["wedding","The forever kind.","WEDDINGS / GOLDEN HOUR"],["lights","After the encore.","LIVE MUSIC / LATE NIGHTS"],["celebration","A reason to gather.","CELEBRATIONS / GOOD COMPANY"]].map(([image,title,label],i) => <Link to={`/sample-galleries?collection=${i}`} className="story-card" key={image}><div className="story-image"><img loading="lazy" src={`/demo/${image}.jpg`} alt={title} /><span className="story-arrow" aria-hidden="true">↗</span></div><p className="eyebrow mt-5">{label}</p><h3>{title}</h3></Link>)}
      </div>
      <p className="demo-caption">Sample collections use stock photography. Your private uploads are never used as demos.</p>
    </section>
    <section className="closing-note"><p className="eyebrow">DON’T LEAVE IT IN THE CAMERA ROLL.</p><h2>Some moments<br />deserve <em>a home.</em></h2><Link to={user ? "/dashboard" : "/register"} className="btn-primary">Let’s make yours ↗</Link><Link to="/guest-login" className="text-link">Here for your photos? Start here.</Link></section>
  </>;
}
