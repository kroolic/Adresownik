import { useId } from 'react';

interface AppLogoProps {
  size?: number;
  className?: string;
}

export function AppLogo({ size = 30, className = '' }: AppLogoProps) {
  const clipId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="40" height="40" rx="9" />
        </clipPath>
      </defs>

      {/* Blue rounded square background */}
      <rect width="40" height="40" rx="9" fill="#1d4ed8" />

      {/* Subtle accent highlight arc in upper-right corner */}
      <g clipPath={`url(#${clipId})`}>
        <circle cx="36.8" cy="4.8" r="20.8" fill="#38bdf8" fillOpacity="0.28" />
      </g>

      {/* Outer soft radar ring */}
      <circle
        cx="20"
        cy="20"
        r="12.2"
        stroke="#ffffff"
        strokeOpacity="0.32"
        strokeWidth="1.5"
      />

      {/* Inner radar ring / address node */}
      <circle cx="19.2" cy="20.4" r="6.2" stroke="#ffffff" strokeWidth="2.3" />

      {/* Center pulse dot */}
      <circle cx="19.2" cy="20.4" r="2.5" fill="#ffffff" />

      {/* Radar diagonal sweep line */}
      <line
        x1="23.6"
        y1="16"
        x2="28.5"
        y2="11.2"
        stroke="#bae6fd"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Upper-right radar node */}
      <circle cx="29.5" cy="10.5" r="2.3" fill="#7dd3fc" />
    </svg>
  );
}
