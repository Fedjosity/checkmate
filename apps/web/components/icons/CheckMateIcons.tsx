/**
 * CheckMate Official Brand Book — Custom Geometric _icons (12 icons, 24x24, 1.8px stroke).
 * Synced 1:1 with Figma file xIutc5LOvyy0nI3U4WWpRS (Page: 02 — Logo & _icons).
 */
import React from 'react';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

export function CheckMateCrownIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M3 18.5L2.2 8.2L7.8 11.8L12 4.5L16.2 11.8L21.8 8.2L21 18.5H3Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <rect x="3" y="18.5" width="18" height="2.6" rx="1.2" fill="currentColor" />
      <circle cx="12" cy="4.2" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function BlitzBoltIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M13.5 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13.5 2Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function BulletClockIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M4 12C4 7.58 7.58 4 12 4H16.5C18.98 4 21 6.02 21 8.5V15.5C21 17.98 18.98 20 16.5 20H12C7.58 20 4 16.42 4 12Z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12.5 8.5V12.5L15.5 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 9.5H5.5M1.5 12H4.5M2 14.5H5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function RapidClockIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <circle cx="12" cy="13" r="7.5" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 9V13L15 14.5M9.5 3H14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClassicHourglassIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M7 3H17M7 21H17M8 3V7L12 11.5L16 7V3M8 21V17L12 12.5L16 17V21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TournamentBracketIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M4 6H9V10H4M4 14H9V18H4M9 8H13V16H9M13 12H20" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="20" cy="12" r="2" fill="currentColor" />
    </svg>
  );
}

export function TrophyCupIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M7 4H17V10C17 12.76 14.76 15 12 15C9.24 15 7 12.76 7 10V4Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7 6H4V8.5C4 10 5.2 11 7 11M17 6H20V8.5C20 10 18.8 11 17 11M12 15V19M8.5 19H15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function WalletCardIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <rect x="3" y="6" width="18" height="13" rx="2" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.8" />
      <path d="M15 12.5H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16.5" cy="12.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function CheckMateShieldIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M12 2.5L4.5 5.8V11.2C4.5 16 7.7 20.1 12 21.8C16.3 20.1 19.5 16 19.5 11.2V5.8L12 2.5Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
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

export function DrawHandshakeIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M4 12H10L12.5 9.5L15 12H20M7 15.5L10.5 19L17 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ResignFlagIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...props}>
      <path d="M5 3V21M5 4H17L14.5 8.5L17 13H5" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
