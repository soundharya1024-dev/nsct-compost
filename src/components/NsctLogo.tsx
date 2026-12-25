import React from 'react';

export function NsctLogo({
  size = 48,
  variant = 'dark',
  showWordmark = true,
  subtitle = 'Organic Compost Care',
}: {
  size?: number;
  variant?: 'dark' | 'light';
  showWordmark?: boolean;
  subtitle?: string;
}) {
  const titleColor = variant === 'dark' ? '#fbf7ee' : '#163524';
  const subColor = variant === 'dark' ? '#c5dbc9' : '#4a5f52';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          overflow: 'hidden',
          background: '#f5f0e6',
          border: '2px solid rgba(229, 197, 130, 0.78)',
          boxShadow: '0 4px 12px rgba(10, 26, 17, 0.28)',
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <img
          src="/nsct-logo.jpg"
          alt="NSCT organic botanical emblem"
          style={{
            width: '104%',
            height: '104%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      </div>

      {showWordmark && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: size >= 54 ? '1.6rem' : '1.35rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: titleColor,
              lineHeight: 1.05,
            }}
          >
            NSCT
          </span>
          {subtitle && (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                letterSpacing: '0.03em',
                color: subColor,
                marginTop: 2,
              }}
            >
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
