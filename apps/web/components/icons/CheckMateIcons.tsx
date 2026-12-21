/**
 * Custom CheckMate Brand Icon Suite (Zero third-party generic UI icon dependency).
 * Bold, geometric silhouettes engineered for dark-mode high-speed chess readability.
 */
import React from 'react';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

export function CheckMateCrownIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path
        d="M3 18.5L2.2 8.2L7.8 11.8L12 4.5L16.2 11.8L21.8 8.2L21 18.5H3Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="3" y="18.5" width="18" height="2.6" rx="1.2" fill="currentColor" />
      <circle cx="12" cy="4.2" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function BlitzBoltIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path
        d="M13.5 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13.5 2Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BulletClockIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path
        d="M4 12C4 7.58 7.58 4 12 4H16.5C18.98 4 21 6.02 21 8.5V15.5C21 17.98 18.98 20 16.5 20H12C7.58 20 4 16.42 4 12Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M12.5 8.5V12.5L15.5 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 9.5H5.5M1.5 12H4.5M2 14.5H5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function TournamentBracketIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path
        d="M4 6H9V10H4M4 14H9V18H4M9 8H13V16H9M13 12H20"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="12" r="2" fill="currentColor" />
    </svg>
  );
}

export function CheckMateShieldIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path
        d="M12 2.5L4.5 5.8V11.2C4.5 16 7.7 20.1 12 21.8C16.3 20.1 19.5 16 19.5 11.2V5.8L12 2.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M8.8 12.2L11 14.4L15.5 9.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlayerProfileIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <circle cx="12" cy="8.2" r="3.6" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 19.5C5.9 15.8 8.6 14 12 14C15.4 14 18.1 15.8 19 19.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
