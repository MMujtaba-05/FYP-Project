import mcmLogo from '../../assets/mcm-logo-blue.png';

/**
 * Municipal Corporation Mirpur crest.
 * `framed` puts it on a white rounded tile so it stays visible on the dark/blue headers.
 */
export default function McmLogo({ className = 'h-10 w-10', framed = false, frameClassName = '' }) {
  const img = (
    <img
      src={mcmLogo}
      alt="Municipal Corporation Mirpur, AJK"
      className={`${className} object-contain select-none`}
      draggable={false}
    />
  );
  if (!framed) return img;
  return (
    <span className={`inline-flex items-center justify-center bg-white rounded-xl p-1 shadow-sm shrink-0 ${frameClassName}`}>
      {img}
    </span>
  );
}
