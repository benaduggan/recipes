import React from 'react'

interface BrandIconProps {
  className?: string
}

/**
 * Brand mark matching the app favicon / PWA icon (public/favicon.svg):
 * Espresso rounded square with warm butter hairline border, cream open
 * recipe book, rust title accent line, and butter ribbon bookmark.
 */
export function BrandIcon({ className }: BrandIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={className}
    >
      <rect width="512" height="512" rx="112" fill="#2B1D14" />
      <rect
        x="28"
        y="28"
        width="456"
        height="456"
        rx="90"
        fill="none"
        stroke="#E8B84B"
        strokeWidth="10"
        className="opacity-45 transition-opacity duration-150 group-hover:opacity-85"
      />
      {/* Stylized open recipe book */}
      <path
        d="M118 156 C168 134, 224 140, 256 168 C288 140, 344 134, 394 156 L394 358 C344 338, 288 344, 256 370 C224 344, 168 338, 118 358 Z"
        fill="#FAF5EB"
      />
      <line x1="256" y1="168" x2="256" y2="370" stroke="#D9C8AE" strokeWidth="6" />
      {/* Lines on left page */}
      <line
        x1="146"
        y1="206"
        x2="226"
        y2="206"
        stroke="#B8502C"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <line
        x1="146"
        y1="242"
        x2="222"
        y2="242"
        stroke="#8A7260"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.7"
      />
      <line
        x1="146"
        y1="274"
        x2="216"
        y2="274"
        stroke="#8A7260"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.7"
      />
      <line
        x1="146"
        y1="306"
        x2="204"
        y2="306"
        stroke="#8A7260"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Lines on right page */}
      <line
        x1="286"
        y1="206"
        x2="366"
        y2="206"
        stroke="#8A7260"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.7"
      />
      <line
        x1="286"
        y1="242"
        x2="358"
        y2="242"
        stroke="#8A7260"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.7"
      />
      <line
        x1="286"
        y1="274"
        x2="362"
        y2="274"
        stroke="#8A7260"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Butter ribbon bookmark */}
      <path d="M324 140 L358 140 L358 232 L341 214 L324 232 Z" fill="#E8B84B" />
    </svg>
  )
}
