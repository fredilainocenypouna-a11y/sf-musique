import React, { useState } from 'react';
import { Music2 } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  iconSize?: 'sm' | 'md' | 'lg';
}

export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt,
  className = '',
  iconSize = 'md',
}) => {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    const iconClasses = {
      sm: 'w-4 h-4',
      md: 'w-5 h-5',
      lg: 'w-8 h-8',
    }[iconSize];

    return (
      <div
        className={`bg-gradient-to-br from-neutral-200 to-neutral-300 dark:from-neutral-800 dark:to-neutral-900 flex items-center justify-center text-neutral-400 dark:text-neutral-500 border border-neutral-200/50 dark:border-neutral-800/50 ${className}`}
        aria-label={alt}
      >
        <Music2 className={iconClasses} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
