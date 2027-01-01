interface AppLogoProps {
  size?: number;
  className?: string;
}

export function AppLogo({ size = 30, className = '' }: AppLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="adresownik-logo-grad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="9" fill="url(#adresownik-logo-grad)" />
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" stroke="white" strokeOpacity="0.18" strokeWidth="1.5" />
      {/* Outer OSINT radar arc */}
      <path
        d="M27.8 18A9.8 9.8 0 1 1 24.4 10.55"
        stroke="white"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Radar pulse dot */}
      <circle cx="27.2" cy="11.2" r="2.2" fill="#bae6fd" />
      {/* Inner @ / contact node */}
      <circle cx="17.8" cy="18" r="4.1" stroke="white" strokeWidth="2.1" />
      <path
        d="M21.9 15.6V19.6C21.9 21.1 23 22 24.4 22C26.2 22 27.6 20.4 27.8 18"
        stroke="white"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
