import React from 'react';

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  inverted?: boolean;
}

export const DonBoscoLogo: React.FC<LogoProps> = ({
  size = 32,
  showWordmark = true,
  inverted = false,
}) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Navy academic shield */}
        <path
          d="M20 3L34 8.2V19.6C34 28.1 28 34.9 20 37.5C12 34.9 6 28.1 6 19.6V8.2L20 3Z"
          fill="#0F294A"
          stroke="#2563EB"
          strokeWidth="1.5"
        />
        {/* Guiding star */}
        <path
          d="M20 9.5L21.5 13.5L25.5 15L21.5 16.5L20 20.5L18.5 16.5L14.5 15L18.5 13.5L20 9.5Z"
          fill="#FBBF24"
        />
        {/* Open book pages */}
        <path
          d="M11.5 21.5C14.2 21.5 17.2 22.3 20 24C22.8 22.3 25.8 21.5 28.5 21.5V28.8C25.8 28.8 22.8 29.6 20 31.2C17.2 29.6 14.2 28.8 11.5 28.8V21.5Z"
          fill="#FFFFFF"
          fillOpacity="0.95"
        />
        <path d="M20 24V31.2" stroke="#0F294A" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span
          className={`font-display text-lg font-bold tracking-tight ${
            inverted ? 'text-white' : 'text-slate-900 dark:text-white'
          }`}
        >
          DON BOSCO LEARN
        </span>
      )}
    </span>
  );
};
