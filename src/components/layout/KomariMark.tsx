/** Komari Liquid Glass 标识：玻璃圆角方块 + 心跳折线（原创图形） */
export function KomariMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id="lg-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3aa0ff" />
          <stop offset="1" stopColor="#0060df" />
        </linearGradient>
        <linearGradient id="lg-mark-sheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#lg-mark-bg)" />
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#lg-mark-sheen)" />
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="none" stroke="#fff" strokeOpacity="0.35" />
      <path
        d="M6.5 17h4.2l2.3-5.2 3.4 9.4 2.6-6.4 1.4 2.2h5.1"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export default KomariMark;
