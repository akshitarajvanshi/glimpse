/**
 * The one visual signature carried through the whole app: camera
 * viewfinder corner brackets, echoing "AI locking onto a face." Wrap
 * any box with it — a selfie capture frame, an upload dropzone, a
 * matched photo tile.
 *
 * `active` pulses the brackets (used while scanning/matching is in
 * progress); `color` sets the bracket color to match context (pink for
 * guest-facing, ink for organiser-facing, amber for a "found it" state).
 */
export default function Viewfinder({ children, active = false, color = "text-pink", className = "", ...rest }) {
  return (
    <div className={`viewfinder ${color} ${active ? "animate-bracket-pulse" : ""} ${className}`} {...rest}>
      <span className="vf-tl" aria-hidden="true" />
      <span className="vf-tr" aria-hidden="true" />
      {children}
    </div>
  );
}
