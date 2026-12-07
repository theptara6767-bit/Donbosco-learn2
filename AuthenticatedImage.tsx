import React, { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { fetchAuthenticatedBlobUrl } from '../lib/api';

interface AuthenticatedImageProps {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
  allowZoom?: boolean;
}

export const AuthenticatedImage: React.FC<AuthenticatedImageProps> = ({
  src,
  alt,
  caption,
  className = 'max-h-72 w-auto rounded-lg border border-slate-200 dark:border-slate-700 object-contain',
  allowZoom = true,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdBlobUrl: string | null = null;
    setFailed(false);

    if (!src) {
      setResolvedUrl(null);
      return;
    }

    if (src.startsWith('/api/')) {
      fetchAuthenticatedBlobUrl(src)
        .then(({ blobUrl }) => {
          if (!active) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          createdBlobUrl = blobUrl;
          setResolvedUrl(blobUrl);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    } else {
      setResolvedUrl(src);
    }

    return () => {
      active = false;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [src]);

  if (failed || !src) {
    return null;
  }

  if (!resolvedUrl) {
    return (
      <div className="h-32 w-56 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse border border-slate-200 dark:border-slate-700" />
    );
  }

  return (
    <>
      <figure className="space-y-1.5 inline-block max-w-full">
        <div className="relative group inline-block max-w-full">
          <img
            src={resolvedUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            onClick={() => allowZoom && setZoomed(true)}
            className={`${className} ${allowZoom ? 'cursor-zoom-in' : ''}`}
          />
          {allowZoom && (
            <button
              type="button"
              onClick={() => setZoomed(true)}
              aria-label="Zoom image"
              className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-2 right-2 p-1.5 rounded-md bg-slate-900/75 text-white hover:bg-slate-900"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {caption && (
          <figcaption className="text-xs text-slate-500 dark:text-slate-400">{caption}</figcaption>
        )}
      </figure>

      {zoomed && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomed(false)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomed(false)}
              aria-label="Close zoomed image"
              className="self-end p-2 rounded-lg bg-white/15 text-white hover:bg-white/25"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={resolvedUrl}
              alt={alt}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] max-w-full rounded-xl object-contain bg-white dark:bg-slate-900"
            />
            {caption && <div className="text-xs text-slate-200">{caption}</div>}
          </div>
        </div>
      )}
    </>
  );
};
