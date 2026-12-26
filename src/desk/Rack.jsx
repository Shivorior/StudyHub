import React from 'react';
import { Eye, Download, Star } from 'lucide-react';
import { getSlipPastel } from './palette';

export default function Rack({
  items,
  subjectName,
  bookmarks,
  rackRef,
  rackAnimKey,
  onPreview,
  onToggleBookmark,
  onDownload,
  onRackKeyDown,
  onCancelGlide,
}) {
  if (items.length === 0) {
    return (
      <div className="desk-empty-card">
        <p className="text-[15px] text-[var(--text-muted)]">
          No materials uploaded here yet.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="desk-rail" aria-hidden="true" />
      <div
        key={rackAnimKey}
        className="desk-rack"
        ref={rackRef}
        tabIndex={0}
        role="region"
        aria-label={`Hanging rack for ${subjectName || 'selected subject'}`}
        onKeyDown={onRackKeyDown}
        onWheel={onCancelGlide}
        onPointerDown={onCancelGlide}
        onTouchStart={onCancelGlide}
      >
        {items.map((item, idx) => {
          const isBookmarked = bookmarks.some((b) => b.id === item.id);
          const markerText = item.size || (item.category === 'tutorials' ? 'Sheet' : 'Notes');
          const pastel = getSlipPastel(idx);
          const enterDelayMs = Math.min(idx, 6) * 45;

          return (
            <article
              key={item.id}
              className="desk-hang"
              style={{ animationDelay: `${enterDelayMs}ms` }}
            >
              <div
                className="desk-hang-pendulum"
                style={{ animationDelay: `${enterDelayMs}ms` }}
              >
                <div className="desk-hang-sway">
                  <svg
                    className="desk-hanger"
                    viewBox="0 0 220 74"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d="M110 34V22c22-4 16-22 0-20-9 1-13 8-10 14M110 34 18 72h184z" />
                  </svg>

                  <div className="desk-slip" style={{ '--p': pastel }}>
                    <em className="desk-slip-badge" title={subjectName}>
                      {subjectName || 'Subject'}
                    </em>
                    <h4 className="desk-slip-title">{item.title}</h4>
                    {item.description && (
                      <p className="desk-slip-desc">{item.description}</p>
                    )}
                    {item.instructor && (
                      <p className="desk-slip-instructor">{item.instructor}</p>
                    )}
                    <p className="desk-slip-marker">{markerText}</p>

                    <div className="desk-slip-actions">
                      <button
                        type="button"
                        className="desk-slip-open"
                        onClick={() => onPreview(item)}
                      >
                        <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Preview</span>
                      </button>

                      <a
                        href={item.downloadUrl || item.url}
                        download
                        onClick={() => onDownload?.()}
                        className="desk-slip-icon-btn"
                        title="Download"
                        aria-label={`Download ${item.title}`}
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                      </a>

                      <button
                        type="button"
                        onClick={() => onToggleBookmark(item)}
                        className={`desk-slip-icon-btn ${isBookmarked ? 'saved' : ''}`}
                        title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Resource'}
                        aria-label={isBookmarked ? `Remove bookmark for ${item.title}` : `Bookmark ${item.title}`}
                        aria-pressed={isBookmarked}
                      >
                        <Star
                          className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <div className="desk-list" aria-label={`File list for ${subjectName || 'selected subject'}`}>
        {items.map((item, idx) => {
          const isBookmarked = bookmarks.some((b) => b.id === item.id);
          const pastel = getSlipPastel(idx);
          const metaParts = [item.size, item.instructor].filter(Boolean);

          return (
            <article key={item.id} className="desk-row" style={{ '--p': pastel }}>
              <div className="desk-row-body">
                <h4 className="desk-row-title">{item.title}</h4>
                {item.description && (
                  <p className="desk-row-desc">{item.description}</p>
                )}
                {metaParts.length > 0 && (
                  <small className="desk-row-meta">{metaParts.join(' • ')}</small>
                )}
              </div>

              <div className="desk-row-actions">
                <button
                  type="button"
                  className="desk-slip-open"
                  onClick={() => onPreview(item)}
                >
                  <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Preview</span>
                </button>

                <a
                  href={item.downloadUrl || item.url}
                  download
                  onClick={() => onDownload?.()}
                  className="desk-slip-icon-btn"
                  title="Download"
                  aria-label={`Download ${item.title}`}
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={() => onToggleBookmark(item)}
                  className={`desk-slip-icon-btn ${isBookmarked ? 'saved' : ''}`}
                  title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Resource'}
                  aria-label={isBookmarked ? `Remove bookmark for ${item.title}` : `Bookmark ${item.title}`}
                  aria-pressed={isBookmarked}
                >
                  <Star
                    className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
